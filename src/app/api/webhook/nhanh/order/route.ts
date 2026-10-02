// Webhook nhận cập nhật từ Nhanh.vn: TRẠNG THÁI đơn (+ sự kiện thanh toán COD sau này).
//
// CHỊU CẢ v2.0 LẪN v3.0 (2 bản khác cấu trúc — đọc token/orderId/status ở nhiều vị trí):
//  • Xác thực token: v3 gửi ở HEADER `Authorization`; v2 gửi ở BODY `webhooksVerifyToken`.
//    Đọc CẢ HAI, đối chiếu env NHANH_WEBHOOK_TOKEN (timing-safe).
//  • Request VERIFY (Nhanh test callback khi lưu webhook): event `webhooksEnabled` —
//    KHÔNG mang dữ liệu đơn → trả 200 (để Nhanh lưu được) nhưng VẪN kiểm token; request
//    CÓ DỮ LIỆU mà thiếu/sai token → 401. Không nới thành "ai POST cũng ghi được".
//  • orderId: v3 `data.info.id` · v2 `data.orderId` · (fallback `b.orderId`).
//  • status: v3 `data.info.status` (int 40/54/56/59/60/61/63/64) · v2 `data.status`
//    (chuỗi "New/Confirming/Success/..."). mapNhanhStatus xử được cả số lẫn chuỗi.
//  ⚠️ v2.0 (cả API đẩy đơn lẫn webhook) NGƯNG HỖ TRỢ SAU 30-11-2026 → nên bật webhook v3.0.
//
// COD: HIỆN GIỮ NHẬP TAY (đã chốt với QL). Webhook KHÔNG tự set cod_paid vì tên field
// COD của Nhanh chưa xác nhận với payload thật → chỉ log breadcrumb + lưu rawResponse.
// Sau khi soi payload đơn thật đầu tiên sẽ xác định đúng field rồi mới bật auto.
import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings, shippingOrders } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { jsonError } from "@/lib/api";
import { mapNhanhStatus } from "@/lib/nhanh";
import { apDungTrangThai, capNhatMotDonTuNhanh } from "@/lib/nhanh-order-status";
import { keuNhapDonNhanhMoi } from "@/lib/don-nhanh-moi";
import { dongBoSanPhamTuWebhook } from "@/lib/nhanh-product-sync";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { type ShippingStatusValue } from "@/lib/shipping-meta";

/**
 * Dò tín hiệu CÓ THỂ liên quan "hãng VC hoàn tiền COD về shop" — CHỈ để GHI LOG,
 * KHÔNG tự đánh dấu cod_paid. Lý do: tên field COD của Nhanh CHƯA xác nhận với payload
 * thật; chủ đã chốt "payload không đủ để kết luận → giữ nhập tay". Sau khi thấy payload
 * đơn THẬT đầu tiên (rawResponse đã lưu) sẽ xác định đúng field rồi mới bật auto.
 *
 * LƯU Ý: KHÔNG dùng `moneyTransfer` — đó là tiền khách trả TRƯỚC (prepaid, CRM tự gửi
 * lúc tạo đơn), không phải COD hãng VC hoàn → coi nó là "đã thu COD" sẽ cộng nhầm tiền.
 */
function detectCodHint(
  b: Record<string, unknown>,
  data: Record<string, unknown>,
): string | null {
  const truthyFlag = (v: unknown) =>
    v === true || v === 1 || v === "1" || String(v).toLowerCase() === "true";
  for (const key of ["codPaid", "isCodPaid", "codReceived"]) {
    if (truthyFlag(b[key]) || truthyFlag(data[key])) return key;
  }
  for (const key of ["codTransfer", "carrierCodTransfer", "carrierPaidAmount", "moneyCodPaid"]) {
    const n = Number(b[key] ?? data[key]);
    if (Number.isFinite(n) && n > 0) return `${key}=${n}`;
  }
  return null;
}

/** Token webhook do Nhanh gửi — v3 ở header Authorization, v2 ở body webhooksVerifyToken. */
function extractToken(req: NextRequest, b: Record<string, unknown>): string {
  const header = (req.headers.get("authorization") ?? "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (header) return header;
  return typeof b.webhooksVerifyToken === "string" ? b.webhooksVerifyToken : "";
}

/**
 * So khớp token timing-safe. Guard theo độ dài BYTE (Buffer), không phải String.length
 * (UTF-16 code unit) — tránh token cùng số ký tự nhưng khác số byte (ký tự đa byte) làm
 * timingSafeEqual ném RangeError, đồng thời bỏ luôn length-oracle.
 */
function tokenMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

/**
 * Đọc body webhook: JSON thuần hoặc form-urlencoded (dữ liệu trong field `data`).
 * Trả null nếu không đọc được — chỗ gọi tự trả 400.
 */
async function docBody(req: NextRequest): Promise<unknown> {
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  try {
    if (ct.includes("application/json")) return await req.json();
    if (
      ct.includes("application/x-www-form-urlencoded") ||
      ct.includes("multipart/form-data")
    ) {
      const form = await req.formData();
      const raw = form.get("data");
      if (typeof raw === "string") {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }
      // Không có field `data` → gom mọi field thành object phẳng.
      const obj: Record<string, unknown> = {};
      for (const [k, v] of form.entries()) obj[k] = typeof v === "string" ? v : null;
      return Object.keys(obj).length ? obj : null;
    }
    // Không rõ content-type: thử JSON, rồi thử parse text.
    const text = await req.text();
    if (!text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      const params = new URLSearchParams(text);
      const raw = params.get("data");
      if (raw) {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }
      const obj: Record<string, unknown> = {};
      for (const [k, v] of params.entries()) obj[k] = v;
      return Object.keys(obj).length ? obj : null;
    }
  } catch {
    return null;
  }
}

/** Token webhook RIÊNG của các job có app Nhanh riêng — giải mã, nhớ 60s. */
const gw = globalThis as unknown as { __nhanhWh?: { luc: number; ds: string[] } };
async function tokenWebhookRieng(): Promise<string[]> {
  if (gw.__nhanhWh && Date.now() - gw.__nhanhWh.luc < 60_000) return gw.__nhanhWh.ds;
  const rows = await db
    .select({ c: nhanhSettings.webhookTokenCipher })
    .from(nhanhSettings)
    .where(isNotNull(nhanhSettings.webhookTokenCipher));
  const ds: string[] = [];
  for (const r of rows) {
    try {
      const t = decryptSecret(r.c!);
      if (t) ds.push(t);
    } catch {
      /* khoá hỏng → bỏ qua, không làm chết webhook của job khác */
    }
  }
  gw.__nhanhWh = { luc: Date.now(), ds };
  return ds;
}

export async function POST(req: NextRequest) {
  try {
    // Nhanh bắn webhook ở NHIỀU dạng: JSON thuần, hoặc form-urlencoded với dữ liệu
    // nằm trong field `data` (chuỗi JSON). Chỉ đọc JSON thì ~50% request trả 400 →
    // CRM không nhận được tin "đã giao" → khách nhận hàng rồi mà vẫn kẹt "chưa giao",
    // không chia được cho CSKH (đúng ca chị QL báo 04/08/2026).
    const body = await docBody(req);
    if (!body || typeof body !== "object") return jsonError(400, "invalid_json");
    const b = body as Record<string, unknown>;

    // Xác thực token — FAIL-CLOSED. Endpoint này công khai (proxy bỏ qua /api/webhook/*),
    // nên KHÔNG có token là từ chối luôn (503), tuyệt đối không chạy tiếp — chống giả
    // mạo trạng thái giao + deliveredAt + đối soát tiền. So sánh timing-safe.
    // 01/10/2026 — job có APP Nhanh riêng (HC COS) → webhook của app đó mang token riêng
    // (nhanh_settings.webhook_token_cipher). Hợp lệ = khớp token chung HOẶC một token riêng.
    const expected = process.env.NHANH_WEBHOOK_TOKEN;
    const rieng = await tokenWebhookRieng();
    if (!expected && rieng.length === 0) {
      console.error(
        "[nhanh webhook] NHANH_WEBHOOK_TOKEN chưa cấu hình — từ chối (fail-closed).",
      );
      return jsonError(503, "webhook_not_configured");
    }
    const given = extractToken(req, b);
    const tokenValid =
      (!!expected && tokenMatches(given, expected)) || rieng.some((t) => tokenMatches(given, t));

    // ── Request VERIFY khi Nhanh lưu/test webhook: event webhooksEnabled/Disabled ──
    // KHÔNG mang dữ liệu đơn → không ghi gì → trả 200 để Nhanh lưu được webhook. Vẫn
    // đòi token đúng để lộ misconfig ngay lúc bật (tránh mọi event thật sau đó 401).
    const event = typeof b.event === "string" ? b.event : "";
    if (event === "webhooksEnabled" || event === "webhooksDisabled") {
      if (!tokenValid) return jsonError(401, "invalid_token");
      return NextResponse.json({ ok: true, verified: true });
    }

    // Mọi request CÓ DỮ LIỆU thật: bắt buộc token hợp lệ (không nới lỏng).
    if (!tokenValid) return jsonError(401, "invalid_token");

    // SẢN PHẨM / TỒN KHO đổi bên Nhanh (02/10/2026 — chủ: mã SP mới phải tự lên CRM): không
    // mang đơn nào → kéo lại danh mục SAU khi trả lời (Nhanh chờ tối đa vài giây), trả 200
    // ngay. Cần bật nhóm sự kiện Sản phẩm/Tồn kho trong cấu hình webhook app Nhanh.
    if (/^(product|inventory)/i.test(event)) {
      after(() => dongBoSanPhamTuWebhook().catch((e) => console.error("[nhanh webhook] đồng bộ SP lỗi:", e)));
      return NextResponse.json({ ok: true, dongBoSanPham: true });
    }

    // orderId: v3 data.info.id · v2 data.orderId · fallback data.id / b.orderId
    const data = (b.data ?? b) as Record<string, unknown>;
    const info = (data.info ?? {}) as Record<string, unknown>;
    const rawOrderId = info.id ?? data.orderId ?? data.id ?? b.orderId;
    const nhanhOrderId =
      rawOrderId != null && String(rawOrderId).trim() !== ""
        ? String(rawOrderId)
        : null;
    if (!nhanhOrderId) return jsonError(400, "order_id_required");

    // CẬP NHẬT TỨC THÌ (02/10/2026 — chủ: "sửa trên Nhanh thì CRM cập nhật ngay"). Sau khi trả
    // lời Nhanh: hỏi lại Nhanh đúng đơn này (body webhook thiếu COD / thành tiền dòng) rồi áp
    // như cron — giá, thêm/bớt SP, quà, COD, trạng thái. CRM chưa có đơn → đơn gõ tay trên
    // Nhanh của người đã khai tên Nhanh: nhập ngay (lib/don-nhanh-moi.ts). Lỗi → cron đỡ.
    after(async () => {
      try {
        // Nhịp webhook (giống webhook-pancake): biết Nhanh còn gọi hay đã ngừng — /dashboard.
        await ghiNhipCron("webhook-nhanh", true, `${event || "?"} · đơn ${nhanhOrderId}`).catch(() => {});
        const kq = await capNhatMotDonTuNhanh(nhanhOrderId);
        if (kq === "khong_co") await keuNhapDonNhanhMoi();
      } catch (e) {
        console.error(`[nhanh webhook] cập nhật tức thì đơn ${nhanhOrderId} lỗi:`, e);
      }
    });

    const order = await db.query.shippingOrders.findFirst({
      where: eq(shippingOrders.nhanhOrderId, nhanhOrderId),
      orderBy: desc(shippingOrders.createdAt),
    });
    // Không tìm thấy đơn (vd đơn tạo ngoài CRM) → 200 để Nhanh không retry mãi.
    if (!order) return NextResponse.json({ ok: true, ignored: true });

    // ── Trạng thái: v3 info.status (int) · v2 data.status (chuỗi) · fallback statusCode.
    //    mapNhanhStatus xử cả số lẫn chuỗi; không nhận diện được → cho_xac_nhan (an toàn). ──
    const rawStatus =
      info.status ?? data.statusCode ?? data.status ?? b.statusCode ?? b.status;
    const hasStatus = rawStatus != null && String(rawStatus).trim() !== "";
    const nextStatus: ShippingStatusValue | null = hasStatus
      ? mapNhanhStatus(rawStatus)
      : null;
    const statusChanged = nextStatus != null && nextStatus !== order.status;

    // ── COD: KHÔNG tự đánh dấu — chỉ log breadcrumb (giữ nhập tay tới khi xác nhận
    //    field thật của Nhanh). Đối soát COD vẫn nhập tay ở /reconcile. ──
    const codHint = detectCodHint(b, data);
    if (codHint) {
      console.info(
        `[nhanh webhook] đơn ${nhanhOrderId} có TÍN HIỆU tiền (${codHint}) — GIỮ nhập tay, ` +
          `chờ đối chiếu field payload thật rồi mới bật auto cod_paid.`,
      );
    }

    const effectiveStatus: ShippingStatusValue = nextStatus ?? order.status;

    // Không đổi trạng thái (sửa đơn / retry / chỉ event thanh toán) → 200. KHÔNG ghi body
    // webhook vào raw_response nữa (02/10/2026): body khác khuôn order/list, ghi vào làm mất
    // dòng SP Nhanh mà doanh thu đang đọc. Bản đầy đủ do after() ở trên ghi.
    if (!statusChanged) {
      return NextResponse.json({ ok: true, status: order.status, unchanged: true });
    }

    // 05/08/2026 — DÙNG CHUNG với cron đồng bộ trạng thái (lib/nhanh-order-status.ts).
    // Có HAI đường ghi trạng thái vào cùng một chỗ: webhook này (tức thì, khi Nhanh
    // chịu bắn) và cron kéo về (lưới đỡ, vì Nhanh đang không bắn). Hai đường mà viết
    // hai đoạn riêng thì sớm muộn lệch nhau — ví dụ một bên ghi mốc ngày giao, một bên
    // quên → báo cáo chăm sóc lại sai. Gộp về một hàm để không thể lệch.
    await apDungTrangThai({
      orderId: order.id,
      leadId: order.leadId,
      nhanhOrderId,
      trangThaiCu: order.status,
      trangThaiMoi: nextStatus!,
      daCoNgayGiao: Boolean(order.shippedAt),
      raw: body,
      nguon: "webhook",
    });

    return NextResponse.json({ ok: true, status: effectiveStatus });
  } catch (e) {
    console.error("nhanh webhook error:", e);
    return jsonError(500, "internal_error");
  }
}

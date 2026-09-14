import "server-only";
import { and, desc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";
import { leadActivities, leads, shippingOrders, type User } from "@/db/schema";
import { isNhanhV3Configured, mapNhanhStatus, postV3 } from "@/lib/nhanh";
import { SHIPPING_META, type ShippingStatusValue } from "@/lib/shipping-meta";

// ════════════════════════════════════════════════════════════════════════════
// KÉO TRẠNG THÁI ĐƠN TỪ NHANH VỀ (không chờ webhook)
//
// VÌ SAO CẦN: CRM có sẵn webhook nhận cập nhật trạng thái và nó chạy đúng (05/08/2026
// đã bắn thử: token sai → 401, token đúng → 200, ánh xạ trạng thái chuẩn). Nhưng suốt
// 3 ngày KHÔNG có một request nào từ Nhanh — webhook chỉ bật/tắt được trong trang quản
// trị Nhanh, API v3 không có endpoint nào để đọc hay đặt (đã dò /webhook/list,
// /webhooks/list, /setting/webhook, /webhook/get — đều không tồn tại).
//
// Hệ quả nếu không có gì bù: đơn sale lên nằm mãi ở "chờ xác nhận", sale mất niềm tin
// và quay về lên đơn tay — đúng cái đang xảy ra (đơn 817332273 tạo 31/07 kẹt 5 ngày).
//
// Cách bù: định kỳ hỏi Nhanh trạng thái của những đơn CHƯA kết thúc. Rẻ vì `order/list`
// nhận `filters.ids` — hỏi đúng những đơn cần, không quét cả danh sách theo ngày.
//
// Webhook vẫn giữ nguyên: nếu Nhanh bật lại thì cập nhật tức thì, cron chỉ là lưới đỡ.
// Hai đường ghi cùng một chỗ nên phải cùng logic — dùng chung `apDungTrangThai()`.
// ════════════════════════════════════════════════════════════════════════════

/** Trạng thái ĐÃ KẾT THÚC — không hỏi lại, đơn không đổi nữa. */
const TRANG_THAI_KET = ["da_giao", "huy", "tra_hang"] as const;

/** Số đơn hỏi mỗi lượt gọi Nhanh. Giữ nhỏ để một đơn lỗi không kéo đổ cả mẻ. */
const CO_MOI_ME = 50;

/**
 * Chỉ hỏi đơn trong N ngày gần đây. Đơn cũ hơn mà vẫn chưa kết thúc gần như chắc chắn
 * là đơn hỏng/bỏ dở — hỏi mãi chỉ tốn lượt gọi API mà không bao giờ đổi.
 */
const SO_NGAY_TRUY = 60;

export type KetQuaDongBoTrangThai = {
  ok: boolean;
  soDonHoi: number;
  soDoiTrangThai: number;
  soGiuNguyen: number;
  /**
   * Đơn Nhanh KHÔNG trả về nữa = đã bị xóa bên đó, trong khi CRM vẫn coi là đơn đang mở.
   * Đếm RIÊNG chứ không gộp vào "giữ nguyên": gộp lại thì một đơn biến mất trông y hệt
   * một đơn bình thường không đổi trạng thái, và không ai biết CRM đang giữ dữ liệu ma.
   * (05/08/2026 gặp thật: đơn 818850926 đã bị xóa trên Nhanh.)
   */
  soKhongConTrenNhanh: number;
  khongConTrenNhanh: string[];
  doiCuThe: { nhanhOrderId: string; tu: string; sang: string }[];
  loi?: string;
};

/**
 * Ghi trạng thái mới cho một đơn: cập nhật đơn, ghi nhật ký lead, và đánh mốc ngày giao.
 * TÁCH RIÊNG để webhook và cron không bao giờ lệch nhau về hành vi.
 *
 * `coalesce` khi ghi deliveredAt: giữ mốc giao ĐẦU TIÊN — đơn giao lại (-r2, đổi trả)
 * không được đè ngày giao gốc, vì mốc đó là căn cứ lọc chăm sóc lại của resale.
 */
export async function apDungTrangThai(opts: {
  orderId: number;
  leadId: number;
  nhanhOrderId: string;
  trangThaiCu: ShippingStatusValue;
  trangThaiMoi: ShippingStatusValue;
  daCoNgayGiao: boolean;
  raw: unknown;
  nguon: "webhook" | "dong-bo";
}): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(shippingOrders)
      .set({
        status: opts.trangThaiMoi,
        // Ngày xác nhận = lần đầu rời `cho_xac_nhan`. `coalesce` giữ mốc cũ nếu đã có
        // (đơn nhảy da_xac_nhan → dang_giao không được ghi đè).
        ...(opts.trangThaiCu === "cho_xac_nhan" && opts.trangThaiMoi !== "cho_xac_nhan"
          ? { confirmedAt: sql`coalesce(${shippingOrders.confirmedAt}, ${now})` }
          : {}),
        ...(opts.trangThaiMoi === "da_giao" && !opts.daCoNgayGiao
          ? { shippedAt: now }
          : {}),
        rawResponse: opts.raw as object,
        updatedAt: now,
      })
      .where(eq(shippingOrders.id, opts.orderId));

    await tx.insert(leadActivities).values({
      leadId: opts.leadId,
      userId: null,
      type: "note",
      content:
        `Nhanh cập nhật đơn ${opts.nhanhOrderId}: ` +
        `${SHIPPING_META[opts.trangThaiMoi].label}` +
        (opts.nguon === "dong-bo" ? " (đồng bộ định kỳ)" : ""),
    });

    if (opts.trangThaiMoi === "da_giao") {
      await tx
        .update(leads)
        .set({
          deliveredAt: sql`coalesce(${leads.deliveredAt}, ${now})`,
          updatedAt: now,
        })
        .where(eq(leads.id, opts.leadId));
    }
  });
}

type DonNhanh = {
  info?: { id?: number | string; status?: number | string };
  id?: number | string;
  status?: number | string;
};

/** Hỏi Nhanh trạng thái hiện tại của một mẻ đơn (theo id). */
async function hoiTrangThai(ids: string[]): Promise<Map<string, DonNhanh>> {
  const j = (await postV3("/order/list", {
    filters: { ids: ids.map((s) => Number(s)).filter(Number.isFinite) },
    paginator: { size: Math.min(ids.length, 100) },
  })) as { code?: number; data?: DonNhanh[] } | null;

  const map = new Map<string, DonNhanh>();
  if (!j || j.code !== 1 || !Array.isArray(j.data)) return map;
  for (const o of j.data) {
    const id = o.info?.id ?? o.id;
    if (id != null) map.set(String(id), o);
  }
  return map;
}

export async function dongBoTrangThaiDon(): Promise<KetQuaDongBoTrangThai> {
  const RONG: KetQuaDongBoTrangThai = {
    ok: true, soDonHoi: 0, soDoiTrangThai: 0, soGiuNguyen: 0,
    soKhongConTrenNhanh: 0, khongConTrenNhanh: [], doiCuThe: [],
  };
  if (!isNhanhV3Configured()) {
    return { ...RONG, ok: false, loi: "Chưa cấu hình Nhanh v3" };
  }

  const canHoi = await db
    .select({
      id: shippingOrders.id,
      leadId: shippingOrders.leadId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      status: shippingOrders.status,
      shippedAt: shippingOrders.shippedAt,
    })
    .from(shippingOrders)
    .where(
      and(
        isNotNull(shippingOrders.nhanhOrderId),
        eq(shippingOrders.isMock, false),
        notInArray(shippingOrders.status, [...TRANG_THAI_KET]),
        sql`${shippingOrders.createdAt} >= now() - interval '${sql.raw(String(SO_NGAY_TRUY))} days'`,
      ),
    )
    .orderBy(desc(shippingOrders.createdAt))
    .limit(500);

  if (canHoi.length === 0) return RONG;

  const doiCuThe: KetQuaDongBoTrangThai["doiCuThe"] = [];
  const khongCon: string[] = [];
  let giuNguyen = 0;

  for (let i = 0; i < canHoi.length; i += CO_MOI_ME) {
    const me = canHoi.slice(i, i + CO_MOI_ME);
    let ketQua: Map<string, DonNhanh>;
    try {
      ketQua = await hoiTrangThai(me.map((d) => d.nhanhOrderId!));
    } catch (e) {
      // Một mẻ hỏng KHÔNG được làm hỏng cả lượt chạy: những mẻ khác vẫn cập nhật được,
      // mẻ này lượt sau hỏi lại.
      console.error("[dong bo trang thai] mẻ lỗi:", e);
      continue;
    }

    for (const don of me) {
      const o = ketQua.get(String(don.nhanhOrderId));
      if (!o) {
        // Nhanh không còn đơn này. TUYỆT ĐỐI không tự đổi trạng thái hay xóa ở CRM —
        // đơn có thể là đơn thật đã bị xóa nhầm bên Nhanh, tự dọn là mất dấu vết tiền.
        // Chỉ nêu tên để người soi.
        khongCon.push(String(don.nhanhOrderId));
        continue;
      }
      const raw = o.info?.status ?? o.status;
      if (raw == null || String(raw).trim() === "") {
        giuNguyen += 1;
        continue;
      }
      const moi = mapNhanhStatus(raw);
      if (moi === don.status) {
        giuNguyen += 1;
        continue;
      }
      await apDungTrangThai({
        orderId: don.id,
        leadId: don.leadId,
        nhanhOrderId: String(don.nhanhOrderId),
        trangThaiCu: don.status,
        trangThaiMoi: moi,
        daCoNgayGiao: Boolean(don.shippedAt),
        raw: o,
        nguon: "dong-bo",
      });
      doiCuThe.push({
        nhanhOrderId: String(don.nhanhOrderId),
        tu: don.status,
        sang: moi,
      });
    }
  }

  return {
    ok: true,
    soDonHoi: canHoi.length,
    soDoiTrangThai: doiCuThe.length,
    soGiuNguyen: giuNguyen,
    soKhongConTrenNhanh: khongCon.length,
    khongConTrenNhanh: khongCon.slice(0, 50),
    doiCuThe: doiCuThe.slice(0, 50),
  };
}

/**
 * Đơn đã lên Nhanh nhưng nằm quá lâu ở "chờ xác nhận" — kho chưa xử lý, cần người xem.
 *
 * BẮT BUỘC truyền `user` để lọc KHÁCH SỈ. 11/08/2026 bản đầu thiếu bộ lọc này nên tên
 * khách và mã đơn của khách sỉ (sếp giữ riêng, cam kết "biến mất khỏi mọi màn hình của
 * telesale, quản lý và resale") hiện thẳng trên thẻ cảnh báo ở dashboard của QL.
 */
export async function donKetLau(user: Pick<User, "role">, soGio = 24) {
  return db
    .select({
      id: shippingOrders.id,
      leadId: shippingOrders.leadId,
      projectId: shippingOrders.projectId,
      nhanhOrderId: shippingOrders.nhanhOrderId,
      customerName: shippingOrders.customerName,
      createdAt: shippingOrders.createdAt,
    })
    .from(shippingOrders)
    .where(
      and(
        isNotNull(shippingOrders.nhanhOrderId),
        eq(shippingOrders.isMock, false),
        inArray(shippingOrders.status, ["cho_xac_nhan"]),
        sql`${shippingOrders.createdAt} <= now() - interval '${sql.raw(String(soGio))} hours'`,
        hideWholesaleByLeadCond(user, shippingOrders.leadId),
      ),
    )
    .orderBy(shippingOrders.createdAt)
    .limit(100);
}

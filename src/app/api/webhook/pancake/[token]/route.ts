import { after, NextRequest, NextResponse } from "next/server";
import { and, eq, or } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { channelAccounts, conversations } from "@/db/schema";
import {
  dongBoDuTinPancake,
  keoPancakeMotPage,
} from "@/lib/hop-thu-pancake";
import { guiTinMoiNgay } from "@/lib/thong-bao/quet";
import { ghiNhipCron } from "@/lib/cron-heartbeat";

// ════════════════════════════════════════════════════════════════════════════
// WEBHOOK PANCAKE — tin về TỨC THÌ thay vì chờ cron mỗi phút.
//
// Spec: https://developer.pancake.biz/openapi/webhook.yaml (tải 14/09/2026). Pancake POST
// JSON `{ page_id, event_type, data: { conversation, message } }`, cần trả HTTP 200.
//
// HAI ĐIỀU SPEC KHÔNG CÓ mà mình phải tự lo:
//
//  1. KHÔNG CÓ CHỮ KÝ. Ai biết URL là POST được bất kỳ thứ gì. Nên:
//     • URL mang một token bí mật (đoạn [token] này), so bằng timingSafeEqual.
//     • Nội dung tin KHÔNG lấy từ payload. Webhook chỉ là tín hiệu "page X vừa có
//       chuyện" → CRM tự kéo lại từ API Pancake bằng page_access_token. Payload giả cùng
//       lắm gây một lượt kéo thừa, không ghi được một chữ nào vào CSDL.
//  2. KHÔNG NÓI PHẢI TRẢ LỜI TRONG BAO LÂU. Trả 200 ngay, việc kéo chạy SAU (`after`) —
//     Pancake mà timeout là nó gửi lại hoặc tắt webhook, cả hai đều tệ.
//
// Bật ở phía Pancake cần: (a) liên hệ support để mở tính năng cho page, (b) 1 connection
// slot/page trong gói, (c) dán URL này vào Settings → Tools của page. Ba bước đều cần
// quản trị Pancake — không tự làm được từ CRM.
// ════════════════════════════════════════════════════════════════════════════

function tokenDung(given: string): boolean {
  const expected = process.env.PANCAKE_WEBHOOK_TOKEN;
  if (!expected || expected.length < 16) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Pancake gọi GET để "verify endpoint URL" — 200 là đủ. */
export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) {
  const { token } = await ctx.params;
  if (!tokenDung(token)) {
    // 02/10/2026: webhook ngừng từ 29/09 mà không biết Pancake còn gọi không — ghi lại lần gọi
    // SAI địa chỉ/khoá (Pancake giữ link cũ) thay vì 404 im lặng. Không ghi khoá.
    await ghiNhipCron("webhook-pancake-sai-token", false, `gọi với khoá sai (dài ${token.length})`);
    return new NextResponse("not found", { status: 404 });
  }
  return NextResponse.json({ ok: true, dich_vu: "hc-crm", kenh: "pancake" });
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) {
  const { token } = await ctx.params;
  // Sai token → 404 y như đường dẫn không tồn tại, không lộ là có endpoint.
  if (!tokenDung(token)) return new NextResponse("not found", { status: 404 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const pageId = String(body?.page_id ?? "");
  const eventType = String(body?.event_type ?? "");
  // NHỊP WEBHOOK (28/09/2026): ghi MỌI lần Pancake gọi đúng địa chỉ — kể cả loại sự kiện ta
  // bỏ qua — để màn Kênh chat trả lời được "Pancake có gọi tới không, gửi loại gì".
  await ghiNhipCron(
    "webhook-pancake",
    true,
    `${eventType || "?"} · page ${pageId || "?"} · khoá: ${Object.keys(body ?? {}).slice(0, 8).join(",")}`,
  );
  if (!pageId) return NextResponse.json({ ok: true, boQua: "thieu_page_id" });

  // Chỉ để ý sự kiện có tin/hội thoại; post, subscription, connect_status thì ghi nhận.
  if (eventType !== "messaging" && eventType !== "conversation") {
    return NextResponse.json({ ok: true, boQua: eventType || "khong_ro_loai" });
  }

  const data = (body?.data ?? {}) as Record<string, unknown>;
  const hoiThoai = (data.conversation ?? {}) as Record<string, unknown>;
  const convId = hoiThoai.id ? String(hoiThoai.id) : null;
  const khachId = (hoiThoai.from as Record<string, unknown> | undefined)?.id
    ? String((hoiThoai.from as Record<string, unknown>).id)
    : null;

  // Trả 200 NGAY; phần kéo chạy sau khi phản hồi đã đi.
  after(async () => {
    try {
      const tk = await db.query.channelAccounts.findFirst({
        where: and(
          eq(channelAccounts.nhaCungCap, "pancake"),
          eq(channelAccounts.externalId, pageId),
          eq(channelAccounts.active, true),
        ),
        columns: { id: true, syncedAt: true, ten: true },
      });
      // Page lạ (chưa nối vào job nào) → không làm gì. Không log nội dung payload.
      if (!tk) return;

      // ĐƯỜNG NHANH (28/09/2026 — chủ: "không muốn bị delay"; đo trước đó: khách gửi
      // 18:04:15, CRM có tin 18:04:46 và hộp thư/thông báo còn chờ lượt kéo 2 phút):
      //   1. hội thoại đã có → kéo tin CỦA RIÊNG NÓ ngay (cập nhật tin cuối luôn);
      //   2. khách mới chưa có hội thoại → kéo danh sách ngay rồi kéo tin;
      //   3. gửi thông báo ngay;
      //   4. sau cùng mới đồng bộ danh sách page (chặn dội 10 giây).
      const t0 = Date.now();
      const timHt = () =>
        convId || khachId
          ? db.query.conversations.findFirst({
              where: and(
                eq(conversations.channelAccountId, tk.id),
                or(
                  ...(convId ? [eq(conversations.externalId, convId)] : []),
                  ...(khachId ? [eq(conversations.khachExternalId, khachId)] : []),
                ),
              ),
              columns: { id: true },
            })
          : Promise.resolve(undefined);
      let ht = await timHt();
      let daKeoDs = false;
      // KHÁCH NHẮN LẦN ĐẦU: Pancake bắn webhook trước khi hội thoại kịp vào danh sách của
      // họ (đo 28/09: khách mới chờ 26–45 giây, khách cũ 4–6 giây). Kéo danh sách, chưa thấy
      // thì thử lại tối đa 4 lần cách 2,5 giây thay vì bỏ cho lượt cron sau.
      for (let lan = 0; !ht && lan < 5 && (convId || khachId); lan++) {
        if (lan > 0) await new Promise((r) => setTimeout(r, 2500));
        await keoPancakeMotPage(tk.id, 1);
        daKeoDs = true;
        ht = await timHt();
      }
      const t1 = Date.now();
      const kq = ht ? await dongBoDuTinPancake(ht.id, 2) : null;
      const t2 = Date.now();
      const daBao = await guiTinMoiNgay();
      const t3 = Date.now();
      const vuaKeo =
        tk.syncedAt != null && Date.now() - tk.syncedAt.getTime() < 10_000;
      if (!daKeoDs && !vuaKeo) await keoPancakeMotPage(tk.id, 1);
      console.log(
        `[webhook pancake] ${tk.ten}: tìm ${t1 - t0}ms${daKeoDs ? " (kéo ds)" : ""} · tin ${t2 - t1}ms (+${kq?.tinMoi ?? 0}) · báo ${t3 - t2}ms (${daBao} máy)`,
      );
    } catch (e) {
      console.error("[webhook pancake]", pageId, e instanceof Error ? e.message : e);
    }
  });

  return NextResponse.json({ ok: true });
}

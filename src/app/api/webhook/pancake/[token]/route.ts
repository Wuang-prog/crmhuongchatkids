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
  if (!tokenDung(token)) return new NextResponse("not found", { status: 404 });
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

      // Kéo vỏ 60 hội thoại mới nhất — nhưng CHẶN DỘI: webhook lúc bận bắn hàng chục
      // lần/phút cho cùng page; vừa kéo trong 15 giây thì thôi, lượt vừa rồi đã có nó.
      const vuaKeo =
        tk.syncedAt != null && Date.now() - tk.syncedAt.getTime() < 15_000;
      if (!vuaKeo) await keoPancakeMotPage(tk.id, 1);

      // Kéo ĐỦ tin của đúng hội thoại này — đây là phần "tức thì" người dùng thấy.
      if (convId || khachId) {
        const ht = await db.query.conversations.findFirst({
          where: and(
            eq(conversations.channelAccountId, tk.id),
            or(
              ...(convId ? [eq(conversations.externalId, convId)] : []),
              ...(khachId ? [eq(conversations.khachExternalId, khachId)] : []),
            ),
          ),
          columns: { id: true },
        });
        if (ht) await dongBoDuTinPancake(ht.id, 2);
      }
      // Thông báo đẩy tin mới NGAY (chống trùng từng tin ở lib/thong-bao/quet.ts).
      await guiTinMoiNgay();
    } catch (e) {
      console.error("[webhook pancake]", pageId, e instanceof Error ? e.message : e);
    }
  });

  return NextResponse.json({ ok: true });
}

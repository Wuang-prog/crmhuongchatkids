// NHẬN ĐƠN WEB huongchatkids.vn (29/09/2026) — lib/web-ket-noi*.ts.
// Web tĩnh gửi `fetch(url, { method: "POST", mode: "no-cors", body: JSON })` nên không đọc
// được phản hồi: luôn trả 200 nhanh; tạo khách + chuyển tiếp sang Google Sheet cũ chạy nền.
// Token trên đường dẫn chỉ chống rác (web là trang công khai, ai xem mã nguồn cũng thấy) —
// nội dung đơn chỉ tạo KHÁCH CHỜ CHIA, không lên đơn, không đụng tiền.
import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { docDonWeb } from "@/lib/web-ket-noi";
import { duAnChoDon, nhanDonWeb, quaGioiHan } from "@/lib/web-ket-noi-db";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { baoSauNoi } from "@/lib/mot-sdt";

const TOI_DA_BYTE = 64 * 1024;

function tokenDung(t: string): boolean {
  const e = process.env.WEB_ORDER_TOKEN;
  if (!e || e.length < 16) return false;
  const a = Buffer.from(t);
  const b = Buffer.from(e);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!tokenDung(token)) return new NextResponse("not found", { status: 404 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
  if (quaGioiHan(`don:${ip}`, 20, 10 * 60_000)) return NextResponse.json({ ok: false, error: "qua_nhieu" }, { status: 429 });

  const text = await req.text().catch(() => "");
  if (!text || text.length > TOI_DA_BYTE) return NextResponse.json({ ok: false, error: "rong_hoac_qua_lon" }, { status: 400 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "khong_phai_json" }, { status: 400 });
  }
  // ?thu=1: kiểm tra đường nối — tạo khách nhưng KHÔNG chuyển sang Google Sheet của shop.
  const thu = req.nextUrl.searchParams.get("thu") === "1";

  // Chuyển NGUYÊN đơn sang Apps Script cũ (giữ Google Sheet như trước) — chạy nền.
  const gas = process.env.WEB_GAS_URL;
  if (gas && !thu) {
    after(async () => {
      try {
        await fetch(gas, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: text,
          redirect: "follow",
          signal: AbortSignal.timeout(20_000),
        });
      } catch (e) {
        console.error("[web-don] chuyển sang Google Sheet lỗi", (e as Error).message);
      }
    });
  }

  const d = docDonWeb(raw);
  if (!d) return NextResponse.json({ ok: true, boQua: "thieu_sdt" });
  const duAn = await duAnChoDon(d.doiTac);
  if (!duAn) return NextResponse.json({ ok: false, error: "chua_cau_hinh_job" }, { status: 500 });
  const kq = await nhanDonWeb(d, duAn.id);
  await ghiNhipCron("web-don", true, `${d.ma}${thu ? " (thử)" : ""} → khách #${kq.leadId}${kq.moi ? " mới" : ""}`);

  // Báo admin + QL của job: có đơn web mới cần chia / lên đơn.
  if (kq.moi && !thu) {
    after(async () => {
      // Khách đã có hồ sơ → báo người đang chăm (QL đã được báo ngay dưới).
      await baoSauNoi(duAn.id, kq.noi ?? null, { boQuaQl: true });
      try {
        const ql = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.active, true),
              sql`(${users.role} = 'admin' or (${users.role} = 'ql' and exists (
                select 1 from project_members pm where pm.user_id = ${users.id} and pm.project_id = ${duAn.id})))`,
            ),
          );
        const tien = d.tong ? ` · ${d.tong.toLocaleString("vi-VN")}đ` : "";
        await guiThongBao(
          ql.map((u) => ({
            userId: u.id,
            noiDung: {
              tieuDe: d.loai === "callback" ? "📞 Khách web xin gọi lại" : `🛒 Đơn web mới${tien}`,
              noiDung: `${d.ten}${kq.khachCu ? " (khách cũ)" : ""} — ${d.sanPham.map((x) => x.ten).join(", ").slice(0, 100) || "mở để xem"}`,
              url: `/lead/${kq.leadId}`,
              tag: `web-${kq.leadId}`,
            },
          })),
          null,
        );
      } catch (e) {
        console.error("[web-don] báo QL lỗi", (e as Error).message);
      }
    });
  }
  return NextResponse.json({ ok: true, leadId: kq.leadId, moi: kq.moi });
}

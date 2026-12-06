// MỞ ĐÚNG CUỘC TRÒ CHUYỆN FACEBOOK CỦA KHÁCH (06/12/2026) — nút "FB" ở /khach-theo-san-pham. Quyền như
// trang đó: admin / QL / CSKH cả job, nhân viên chỉ khách mình gọi / chăm. Dò hội thoại: lib/khach-facebook.ts.
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { laXemTatCa } from "@/lib/khach-theo-sp";
import { duoi9, hoiThoaiFbDaNoi, hoiThoaiFbQuaTin } from "@/lib/khach-facebook";
import { linkMoFacebook } from "@/lib/mo-facebook";
import { canSeeWholesale } from "@/lib/wholesale";

const trangBao = (chu: string) =>
  new NextResponse(
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Không tìm thấy</title></head>` +
      `<body style="font-family:system-ui,sans-serif;background:#0b1220;color:#e5e7eb;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px">` +
      `<div style="max-width:420px;text-align:center"><p style="font-size:16px;line-height:1.5">${chu}</p>` +
      `<button onclick="window.close()" style="margin-top:12px;padding:8px 16px;border-radius:8px;border:1px solid #374151;background:#111827;color:#e5e7eb">Đóng</button></div></body></html>`,
    { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh", "sale_page");
  if (error) return error;
  const leadId = Number(req.nextUrl.searchParams.get("lead"));
  if (!Number.isInteger(leadId) || leadId <= 0) return jsonError(400, "thieu_id");

  const r = await db.execute<{
    project_id: number; phone: string | null; assigned_to: number | null; resale_user_id: number | null;
    wholesale: boolean; an_luc: string | null;
  }>(sql`select project_id, phone, assigned_to, resale_user_id, wholesale, an_luc from leads where id = ${leadId}`);
  const l = r.rows[0];
  if (!l) return jsonError(404, "khong_thay");
  if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(Number(l.project_id))) {
    return jsonError(403, "khong_du_quyen");
  }
  if (l.an_luc && user.role !== "admin") return jsonError(403, "khong_du_quyen");
  if (l.wholesale && !canSeeWholesale(user)) return jsonError(403, "khong_du_quyen");
  if (!laXemTatCa(user) && l.assigned_to !== user.id && l.resale_user_id !== user.id) return jsonError(403, "khong_du_quyen");

  const d9 = duoi9(l.phone);
  if (!d9) return trangBao("Khách này chưa có số điện thoại hợp lệ nên không dò được cuộc trò chuyện Facebook.");
  const projectId = Number(l.project_id);
  const conversationId = (await hoiThoaiFbDaNoi(projectId, [d9])).get(d9) ?? (await hoiThoaiFbQuaTin(projectId, d9));
  if (!conversationId) {
    return trangBao("Chưa thấy cuộc trò chuyện Facebook nào của số này — khách có thể chưa từng nhắn page, hoặc nhắn mà chưa để lại số. Liên hệ khách qua Gọi / Zalo nhé.");
  }
  const kq = await linkMoFacebook(conversationId);
  if (!kq) return trangBao("Không mở được cuộc trò chuyện này.");
  const res = NextResponse.redirect(kq.url, 302);
  res.headers.set("x-mo-facebook", kq.cach);
  res.headers.set("cache-control", "no-store");
  return res;
}

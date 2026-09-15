// NGẮT MỘT PAGE KHỎI JOB — GIỮ NGUYÊN LỊCH SỬ.
//
// Vì sao cần: nối bằng nick admin (quản lý cả chục page của agency) thì /me/accounts
// trả VỀ HẾT, và hệ thống gắn tất cả vào một job. Phải cho gỡ thủ công những page
// không thuộc job này — nếu không, một job ôm cả page của dự án khác.
//
// SỰ CỐ 15/09/2026: bản cũ XOÁ CẢ hội thoại + tin nhắn của page khi gỡ. Sáng 15/09 có
// người bấm × để nối lại page qua Pancake → 69.399 hội thoại + 7.792 tin, nhãn, ghi chú,
// người phụ trách bay sạch; phải khôi phục từ dump 08:00. Lịch sử chat với khách là tài
// sản của job, KHÔNG BAO GIỜ xoá theo một cú bấm. Giờ chỉ đặt `active=false`: cron
// ngừng kéo, hộp thư ẩn page; nối lại (cùng kenh+external_id) là mọi thứ về nguyên chỗ.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole, vaiTroDat, QUAN_LY_JOB } from "@/lib/scope";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isInteger(id)) return jsonError(400, "thieu_id");

  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, id),
  });
  if (!tk) return jsonError(404, "khong_thay");

  // Chỉ quản trị job / QL của ĐÚNG job chứa page này mới gỡ được.
  const vaiTro = await getProjectRole(user, tk.projectId);
  if (!vaiTroDat(vaiTro, QUAN_LY_JOB)) return jsonError(403, "khong_du_quyen");

  await db
    .update(channelAccounts)
    .set({ active: false, syncedAt: null })
    .where(
      and(
        eq(channelAccounts.id, id),
        eq(channelAccounts.projectId, tk.projectId),
      ),
    );

  return NextResponse.json({ ok: true, giuLichSu: true });
}

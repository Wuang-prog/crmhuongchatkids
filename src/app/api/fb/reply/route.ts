// TRẢ LỜI TIN KHÁCH — gửi qua page rồi lưu lại vào CRM.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { guiTinTraLoi } from "@/lib/hop-thu-meta";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  const text = typeof body?.text === "string" ? body.text : "";
  if (!Number.isInteger(conversationId) || !text.trim()) {
    return jsonError(400, "thieu_du_lieu");
  }

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");

  // Phải là thành viên của job chứa hội thoại mới trả lời được.
  const vaiTro = await getProjectRole(user, ht.projectId);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  const kq = await guiTinTraLoi(conversationId, text, user.id);
  if (!kq.ok) return jsonError(400, kq.loi);
  return NextResponse.json({ ok: true });
}

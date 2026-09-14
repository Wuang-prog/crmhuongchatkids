// GÁN hội thoại vào một LEAD theo số điện thoại — để "kết nối lên đơn".
//
// Không tự tạo lead ở đây: chỉ nối với lead ĐÃ CÓ trong cùng job. Nối xong, màn hội
// thoại hiện nút sang trang lead, nơi đã có sẵn luồng lên đơn / đẩy Nhanh.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, leads } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { normalizePhone } from "@/lib/phone";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  const phone = normalizePhone(typeof body?.phone === "string" ? body.phone : "");
  if (!Number.isInteger(conversationId) || phone.length < 9) {
    return jsonError(400, "thieu_du_lieu");
  }

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  const vaiTro = await getProjectRole(user, ht.projectId);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  const lead = await db.query.leads.findFirst({
    where: and(eq(leads.projectId, ht.projectId), eq(leads.phone, phone)),
    columns: { id: true },
  });
  if (!lead) return jsonError(404, "khong_thay_lead");

  await db
    .update(conversations)
    .set({ leadId: lead.id })
    .where(eq(conversations.id, conversationId));
  return NextResponse.json({ ok: true, leadId: lead.id });
}

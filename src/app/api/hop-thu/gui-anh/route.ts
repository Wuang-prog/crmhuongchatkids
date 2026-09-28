// GỬI ẢNH CHO KHÁCH (28/09/2026) — multipart: conversationId + 1..5 tệp `anh`.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { guiAnhPancake } from "@/lib/hop-thu-pancake";

const TOI_DA_ANH = 5;
const TOI_DA_BYTE = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
  if (error) return error;

  const fd = await req.formData().catch(() => null);
  if (!fd) return jsonError(400, "thieu_du_lieu");
  const conversationId = Number(fd.get("conversationId"));
  const tep = fd.getAll("anh").filter((x): x is File => x instanceof File && x.size > 0);
  if (!Number.isInteger(conversationId) || tep.length === 0) {
    return jsonError(400, "thieu_du_lieu");
  }
  if (tep.length > TOI_DA_ANH) return jsonError(400, "qua_nhieu_anh");
  if (tep.some((f) => !f.type.startsWith("image/"))) return jsonError(400, "chi_gui_anh");
  if (tep.some((f) => f.size > TOI_DA_BYTE)) return jsonError(400, "anh_qua_lon");

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");

  const kq = await guiAnhPancake(conversationId, tep);
  if (!kq.ok) return jsonError(400, kq.loi);
  return NextResponse.json({ ok: true });
}

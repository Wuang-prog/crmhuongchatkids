// GỬI ẢNH CHO KHÁCH (28/09/2026) — multipart: conversationId + tệp `anh` (từ máy) và/hoặc
// `url` (chọn từ "Ảnh gần đây"). Tổng 1..5 ảnh.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { guiAnhPancake } from "@/lib/hop-thu-pancake";
import { layAnhGanDay, quenAnhGanDay } from "@/lib/anh-gan-day";

const TOI_DA_ANH = 5;
const TOI_DA_BYTE = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
  if (error) return error;

  const fd = await req.formData().catch(() => null);
  if (!fd) return jsonError(400, "thieu_du_lieu");
  const conversationId = Number(fd.get("conversationId"));
  const tep = fd.getAll("anh").filter((x): x is File => x instanceof File && x.size > 0);
  const urls = fd.getAll("url").filter((x): x is string => typeof x === "string" && x.length > 0);
  if (!Number.isInteger(conversationId) || tep.length + urls.length === 0) {
    return jsonError(400, "thieu_du_lieu");
  }
  if (tep.length + urls.length > TOI_DA_ANH) return jsonError(400, "qua_nhieu_anh");
  if (tep.some((f) => !f.type.startsWith("image/"))) return jsonError(400, "chi_gui_anh");
  if (tep.some((f) => f.size > TOI_DA_BYTE)) return jsonError(400, "anh_qua_lon");

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");

  // Ảnh từ thư viện: CHỈ nhận link có trong "Ảnh gần đây" của job — không để máy chủ đi
  // tải một đường dẫn bất kỳ người gọi đưa vào.
  if (urls.length) {
    const thuVien = new Set((await layAnhGanDay(ht.projectId)).map((a) => a.url));
    if (urls.some((u) => !thuVien.has(u))) return jsonError(400, "anh_khong_trong_thu_vien");
    for (const u of urls) {
      const r = await fetch(u, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!r?.ok) return jsonError(502, "khong_tai_duoc_anh");
      const b = await r.blob();
      if (b.size > TOI_DA_BYTE) return jsonError(400, "anh_qua_lon");
      const ten = u.split("/").pop() || "anh.jpg";
      tep.push(new File([b], ten, { type: b.type || "image/jpeg" }));
    }
  }

  const kq = await guiAnhPancake(conversationId, tep);
  if (!kq.ok) return jsonError(400, kq.loi);
  quenAnhGanDay(ht.projectId);
  return NextResponse.json({ ok: true });
}

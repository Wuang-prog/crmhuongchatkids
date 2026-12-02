// GỬI ẢNH CHO KHÁCH (28/09/2026) — multipart: conversationId + tệp `anh` (từ máy) và/hoặc
// `url` (chọn từ "Ảnh gần đây" / ảnh của mẫu tin nhanh). Tổng 1..10 ảnh.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, tinNhanNhanh } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";
import { guiAnhPancake } from "@/lib/hop-thu-pancake";
import { guiAnhZalo } from "@/lib/hop-thu-zalo";
import { laHoiThoaiZalo } from "@/lib/quyen-zalo-oa";
import { layAnhGanDay, quenAnhGanDay } from "@/lib/anh-gan-day";

// 10 ảnh — mẫu tin nhanh có tới 9 ảnh (fb.xanh), gửi một lượt như Pancake.
const TOI_DA_ANH = 10;
const TOI_DA_BYTE = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page (28/09/2026).
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");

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

  // Hội thoại Zalo OA → quyền Zalo OA; page → quyền hộp thư (lib/quyen-zalo-oa.ts).
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");

  // Ảnh từ thư viện: CHỈ nhận link có trong "Ảnh gần đây" của job — không để máy chủ đi
  // tải một đường dẫn bất kỳ người gọi đưa vào.
  if (urls.length) {
    // Thư viện = Ảnh gần đây + ảnh của các mẫu tin nhắn nhanh trong job.
    const mauAnh = await db
      .select({ anh: tinNhanNhanh.anh })
      .from(tinNhanNhanh)
      .where(eq(tinNhanNhanh.projectId, ht.projectId));
    const thuVien = new Set([
      ...(await layAnhGanDay(ht.projectId)).map((a) => a.url),
      ...mauAnh.flatMap((m) => m.anh),
    ]);
    if (urls.some((u) => !thuVien.has(u))) return jsonError(400, "anh_khong_trong_thu_vien");
    // Tải SONG SONG — mẫu 9 ảnh mà tải lần lượt là chờ cả chục giây.
    const tai = await Promise.all(
      urls.map(async (u) => {
        const r = await fetch(u, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
        if (!r?.ok) return null;
        const b = await r.blob();
        return { u, b };
      }),
    );
    for (const x of tai) {
      if (!x) return jsonError(502, "khong_tai_duoc_anh");
      if (x.b.size > TOI_DA_BYTE) return jsonError(400, "anh_qua_lon");
      tep.push(new File([x.b], x.u.split("/").pop() || "anh.jpg", { type: x.b.type || "image/jpeg" }));
    }
  }

  // Zalo OA (02/12/2026): tải lên Zalo + tin tư vấn dạng ảnh (lib/hop-thu-zalo.ts).
  const kq = (await laHoiThoaiZalo(conversationId))
    ? await guiAnhZalo(conversationId, tep, user.id)
    : await guiAnhPancake(conversationId, tep);
  if (!kq.ok) return jsonError(400, kq.loi);
  quenAnhGanDay(ht.projectId);
  return NextResponse.json({ ok: true });
}

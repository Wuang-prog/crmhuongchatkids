// ẢNH KHO KIẾN THỨC (09/11/2026): admin / quản lý job tải ảnh sản phẩm lên một mục. Xem lib/ai/anh-san-pham.ts.
import { count, eq } from "drizzle-orm";
import { after, NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { khoKienThuc, khoKienThucAnh } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { docVectorAnhKho } from "@/lib/ai/anh-san-pham";
import { ANH_KHO_BYTE_TOI_DA, ANH_KHO_TOI_DA_MOI_MUC, loaiAnhTuByte } from "@/lib/ai/hoi-ai-thuan";
import { getProjectRole } from "@/lib/scope";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const { id } = await ctx.params;
  const khoId = Number(id);
  if (!Number.isInteger(khoId) || khoId <= 0) return jsonError(400, "id_sai", "Mục không hợp lệ.");
  const muc = await db.query.khoKienThuc.findFirst({ where: eq(khoKienThuc.id, khoId), columns: { id: true, projectId: true } });
  if (!muc) return jsonError(404, "khong_thay", "Không thấy mục này.");
  const vt = await getProjectRole(user, muc.projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") return jsonError(403, "khong_du_quyen", "Chỉ admin / quản lý job được thêm ảnh.");
  if (req.headers.get("content-type") !== "image/jpeg") return jsonError(400, "anh_loi", "Ảnh không hợp lệ.");

  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > ANH_KHO_BYTE_TOI_DA) return jsonError(400, "anh_loi", "Ảnh quá lớn, hãy thử ảnh khác.");
  if (loaiAnhTuByte(buf) !== "image/jpeg") return jsonError(400, "anh_loi", "Ảnh không hợp lệ.");

  const [da] = await db.select({ n: count() }).from(khoKienThucAnh).where(eq(khoKienThucAnh.khoId, khoId));
  if (da.n >= ANH_KHO_TOI_DA_MOI_MUC) return jsonError(400, "du_anh", `Mỗi mục tối đa ${ANH_KHO_TOI_DA_MOI_MUC} ảnh.`);

  const [dong] = await db
    .insert(khoKienThucAnh)
    .values({ khoId, projectId: muc.projectId, duLieu: buf.toString("base64"), taoBoi: user.id })
    .returning({ id: khoKienThucAnh.id });
  // Tính vector ngay để SIMI so được sau vài giây; lỗi thì cron làm lại.
  after(() => docVectorAnhKho(dong.id).catch((e) => console.error("[kho kiến thức] tính vector ảnh lỗi:", e)));
  return NextResponse.json({ ok: true, id: dong.id });
}

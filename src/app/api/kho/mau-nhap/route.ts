import { NextRequest } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { nhanhProducts } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { cuaHangCuaJob, jobCungCuaHang } from "@/lib/kho";
import { layMocKho, soLieuKhoCrm } from "@/lib/kho-crm";
import { phanHoiBang } from "@/lib/xuat-excel";

/**
 * FILE MẪU NHẬP KHO (19/10/2026 — chủ: "cho phép nhập kho tồn bằng file excel"). Mọi mã đang bán
 * của cửa hàng job + tồn CRM hiện tại; điền cột "Số lượng" rồi tải lên ở tab Kho → Nhập từ Excel.
 * Admin / QL / kho. Đọc lại bằng lib/kho-nhap-file.ts.
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "kho");
  if (error) return error;
  const projectId = Number(req.nextUrl.searchParams.get("project"));
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
  if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return jsonError(403, "not_member_of_project");
  const ch = await cuaHangCuaJob(projectId);
  if (!ch) return jsonError(404, "chua_cam_nhanh");
  const moc = await layMocKho(ch.khoa);
  const crm = moc ? await soLieuKhoCrm(ch.khoa, await jobCungCuaHang(ch.khoa), moc.mocLuc) : null;
  const sp = await db
    .select({ nhanhId: nhanhProducts.nhanhId, ma: nhanhProducts.code, ten: nhanhProducts.name })
    .from(nhanhProducts)
    .where(and(eq(nhanhProducts.businessId, ch.khoa), eq(nhanhProducts.active, true)))
    .orderBy(asc(nhanhProducts.name));
  // Mẫu tồn đầu (05/11/2026): thêm cột Giá trị tồn cho admin. Các vai trò khác không xem được tiền nên không có cột này.
  const coGiaTri = req.nextUrl.searchParams.get("che_do") === "ton_dau" && user.role === "admin";
  return phanHoiBang({
    req,
    tenFile: `mau-nhap-kho-${new Date().toISOString().slice(0, 10)}`,
    tenSheet: "Nhap kho",
    header: coGiaTri ? ["Mã sản phẩm", "Tên sản phẩm", "Tồn hiện tại", "Số lượng", "Giá trị tồn", "Ghi chú"] : ["Mã sản phẩm", "Tên sản phẩm", "Tồn hiện tại", "Số lượng", "Ghi chú"],
    rows: sp.map((s) => {
      const x = crm?.get(String(s.nhanhId));
      const ton = x ? x.nhap - x.daGiao : 0;
      return coGiaTri ? [s.ma ?? "", s.ten, ton, null, null, null] : [s.ma ?? "", s.ten, ton, null, null];
    }),
  });
}

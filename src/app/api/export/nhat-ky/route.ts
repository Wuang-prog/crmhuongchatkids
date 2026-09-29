// XUẤT NHẬT KÝ LÀM VIỆC ra Excel (29/09/2026) — cùng bộ lọc + quyền với trang /nhat-ky
// (admin/QL cả đội, nhân viên của mình). lib/nhat-ky-lam-viec.ts.
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { formatCsvDateTime } from "@/lib/format";
import { STATUS_META, type LeadStatusValue } from "@/lib/status-meta";
import { dichNoiDungNhatKy } from "@/lib/nhat-ky-doc";
import { docLoc, docNhatKy } from "@/lib/nhat-ky-lam-viec";
import { phanHoiBang } from "@/lib/xuat-excel";

const TEN_LOAI: Record<string, string> = {
  note: "Ghi chú",
  cham_soc: "Chăm sóc",
  goi: "Gọi",
  doi_trang_thai: "Đổi trạng thái",
  len_don: "Lên đơn",
  tai_mua: "Tái mua",
};

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser();
    if (error) return error;
    const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
    const projectId = Number(sp.project);
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) return jsonError(403, "not_member_of_project");
    }
    const loc = docLoc(sp);
    const ds = await docNhatKy(projectId, user, loc, 20000);
    const header = [
      "Lúc ghi",
      "Nhân viên",
      "Khách",
      "SĐT",
      "Thẻ",
      "Loại khách",
      "Ngày giao",
      "Trạng thái",
      "Loại việc",
      "Nội dung",
    ];
    const rows = ds.map((d) => [
      formatCsvDateTime(new Date(d.luc)),
      d.nhanVien,
      d.ten,
      d.sdt,
      d.nhan.join(", "),
      d.laChamSoc ? "Resale" : "Telesale",
      d.ngayGiao ? formatCsvDateTime(new Date(d.ngayGiao)) : "",
      STATUS_META[d.trangThai as LeadStatusValue]?.label ?? d.trangThai,
      TEN_LOAI[d.loai] ?? d.loai,
      dichNoiDungNhatKy(d.loai, d.noiDung),
    ]);
    return phanHoiBang({
      req,
      tenFile: `nhat-ky-${project.slug}-${loc.tu}${loc.den !== loc.tu ? `_${loc.den}` : ""}`,
      tenSheet: "Nhat ky",
      header,
      rows,
    });
  } catch (e) {
    console.error("export nhat-ky error:", e);
    return jsonError(500, "internal_error");
  }
}

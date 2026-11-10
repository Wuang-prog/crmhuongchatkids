// XUẤT EXCEL DOANH THU CTV (10/11/2026 — chủ: "tổng hợp doanh thu đơn về của từng CTV để tính lương"). Hai sheet: Tổng hợp theo CTV
// + Chi tiết từng đơn. Số cùng nguồn trang /doanh-thu-ctv (lib/doanh-thu-ctv.ts). Admin / QL / kế toán trong job mình.
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { baoCaoCtv } from "@/lib/doanh-thu-ctv";
import { tongThongKeDoiTac } from "@/lib/don-web-thuan";
import { laMaDoiTac } from "@/lib/web-ket-noi";
import { taoExcelNhieuSheet } from "@/lib/xuat-excel";

const ngay = (d: Date) => vnDateString(d).split("-").reverse().join("/");
const gio = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "ke_toan");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return jsonError(403, "not_member_of_project");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    const ctvRaw = sp.get("ctv");
    const ctv = laMaDoiTac(ctvRaw) ? ctvRaw : "";
    const ky = resolvePeriod(sp.get("period") ?? "month", sp.get("from") ?? undefined, sp.get("to") ?? undefined);
    const bc = await baoCaoCtv(projectId, ky.from, ky.to);
    const tong = ctv ? bc.tong.filter((t) => t.ma === ctv) : bc.tong;
    const dong = ctv ? bc.dong.filter((d) => d.ctv === ctv) : bc.dong;
    const t = tongThongKeDoiTac(tong);
    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dau = (ten: string) => [
      `${ten} — ${project.name}${ctv ? ` · CTV ${ctv}` : ""}`,
      `${ky.label}: đơn khách đặt trên web từ ${ngay(ky.from)} đến ${ngay(ky.to)} · xuất lúc ${xuatLuc}`,
      "Mỗi đơn web chỉ tính đơn Nhanh ĐẦU. Doanh thu tính lương = tiền hàng đơn giao thành công.",
    ];

    const buf = await taoExcelNhieuSheet([
      {
        ten: "Tong hop CTV",
        tieuDe: dau("TỔNG HỢP DOANH THU CTV"),
        header: ["Mã CTV", "Đơn web", "Giá trị đặt web", "Chưa lên đơn", "Đang xử lý", "Hoàn / huỷ", "Giao thành công", "Doanh thu tính lương"],
        kieuCot: ["chu", "so", "tien", "so", "so", "so", "so", "tien"],
        rows: [
          ...tong.map((x) => [x.ma, x.soDon, x.giaTriWeb, x.chuaLen, x.dangXuLy, x.hoanHuy, x.daGiao, x.doanhThuDaGiao]),
          [`TỔNG (${tong.length} CTV)`, t.soDon, t.giaTriWeb, t.chuaLen, t.dangXuLy, t.hoanHuy, t.daGiao, t.doanhThuDaGiao],
        ],
      },
      {
        ten: "Chi tiet don",
        tieuDe: dau("CHI TIẾT ĐƠN CTV"),
        header: ["Ngày đặt", "Mã CTV", "Mã đơn web", "Khách", "Giá trị đặt web", "Mã đơn Nhanh", "Trạng thái Nhanh", "Tiền hàng", "Tính lương", "Doanh thu tính lương"],
        kieuCot: ["chu", "chu", "chu", "chu", "tien", "chu", "chu", "tien", "chu", "tien"],
        rows: dong.map((d) => [
          gio(d.luc),
          d.ctv,
          d.maWeb,
          d.khach,
          d.giaTriWeb,
          d.don?.ma ?? "chưa lên đơn",
          d.don?.tenTrangThai ?? "",
          d.don?.tien ?? null,
          d.tinhLuong ? "Có" : d.don && ["huy", "tra_hang"].includes(d.don.trangThai) ? "Không" : "Chờ giao",
          d.tinhLuong ? (d.don?.tien ?? 0) : 0,
        ]),
      },
    ]);
    const ten = `doanh-thu-ctv-${project.slug}${ctv ? `-${ctv}` : ""}-${vnDateString(ky.from)}-${vnDateString(ky.to)}`;
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${ten}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[export doanh-thu-ctv]", e);
    return jsonError(500, "export_failed", "Không tạo được file — thử lại sau ít phút.");
  }
}

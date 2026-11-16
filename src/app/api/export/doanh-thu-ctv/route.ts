// XUẤT EXCEL DOANH THU CTV / ĐỐI TÁC (10/11/2026; 16/11/2026 — chủ: "doanh thu của các CTV, đối tác hãy cho tôi công cụ xuất excel").
//   GET /api/export/doanh-thu-ctv?project=&period=&from=&to=&ctv=     → một job
//   GET /api/export/doanh-thu-ctv?tatCaJob=1&period=&from=&to=&ctv=   → mọi job người xem được (đơn đối tác đi job riêng: TAM → HC COS)
// Sheet: Tổng hợp theo CTV (kèm job) · Chi tiết đơn · MỖI CTV một sheet (gửi CTV đối chiếu / tính lương).
// Số cùng nguồn trang /doanh-thu-ctv (lib/doanh-thu-ctv.ts). Admin / QL / kế toán; người không phải admin chỉ job mình là thành viên.
import { NextRequest } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { baoCaoCtv, type DongCtv } from "@/lib/doanh-thu-ctv";
import { tongThongKeDoiTac, type ThongKeDoiTac } from "@/lib/don-web-thuan";
import { laMaDoiTac } from "@/lib/web-ket-noi";
import { taoExcelNhieuSheet, type SheetExcel } from "@/lib/xuat-excel";

const ngay = (d: Date) => vnDateString(d).split("-").reverse().join("/");
const gio = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });
const tinhLuong = (d: DongCtv) => (d.tinhLuong ? "Có" : d.don && ["huy", "tra_hang"].includes(d.don.trangThai) ? "Không" : d.don ? "Chờ giao" : "Chưa lên đơn");

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "ke_toan");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const tatCaJob = sp.get("tatCaJob") === "1";
    const thanhVien = user.role === "admin" ? null : await getMemberProjectIds(user.id);
    let ids: number[];
    if (tatCaJob) {
      ids = thanhVien ?? (await db.select({ id: projects.id }).from(projects)).map((p) => p.id);
    } else {
      const projectId = Number(sp.get("project"));
      if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
      if (thanhVien && !thanhVien.includes(projectId)) return jsonError(403, "not_member_of_project");
      ids = [projectId];
    }
    const dsJob = ids.length ? await db.select({ id: projects.id, name: projects.name, slug: projects.slug }).from(projects).where(inArray(projects.id, ids)) : [];
    if (!dsJob.length) return jsonError(404, "project_not_found");
    const ctvRaw = sp.get("ctv");
    const ctv = laMaDoiTac(ctvRaw) ? ctvRaw : "";
    const ky = resolvePeriod(sp.get("period") ?? "month", sp.get("from") ?? undefined, sp.get("to") ?? undefined);

    // Từng job một (đơn web, đơn Nhanh, ghép đều theo job).
    const theoJob = await Promise.all(dsJob.map(async (j) => ({ j, bc: await baoCaoCtv(j.id, ky.from, ky.to) })));
    const tong: (ThongKeDoiTac & { job: string })[] = theoJob.flatMap(({ j, bc }) => bc.tong.filter((t) => !ctv || t.ma === ctv).map((t) => ({ ...t, job: j.name })));
    const dong: (DongCtv & { job: string })[] = theoJob.flatMap(({ j, bc }) => bc.dong.filter((d) => !ctv || d.ctv === ctv).map((d) => ({ ...d, job: j.name })));
    tong.sort((a, b) => b.doanhThuDaGiao - a.doanhThuDaGiao || a.ma.localeCompare(b.ma));
    const t = tongThongKeDoiTac(tong);
    const tenPhamVi = tatCaJob ? (dsJob.length > 1 ? `Tất cả job (${dsJob.map((j) => j.name).join(", ")})` : dsJob[0].name) : dsJob[0].name;
    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dau = (ten: string) => [
      `${ten} — ${tenPhamVi}${ctv ? ` · CTV ${ctv}` : ""}`,
      `${ky.label}: đơn khách đặt trên web từ ${ngay(ky.from)} đến ${ngay(ky.to)} · xuất lúc ${xuatLuc}`,
      "Mỗi đơn web chỉ tính đơn Nhanh ĐẦU (đơn gộp nhiều đơn web chia theo tỷ lệ). Doanh thu tính lương = phần hàng web của đơn giao thành công, không gồm upsale.",
    ];
    const headerChiTiet = ["Job", "Ngày đặt", "Mã CTV", "Mã đơn web", "Khách", "Giá trị đặt web", "Mã đơn Nhanh", "Trạng thái Nhanh", "Tiền hàng (phần web)", "Upsale (không tính CTV)", "Tính lương", "Doanh thu tính lương"];
    const kieuChiTiet: SheetExcel["kieuCot"] = ["chu", "chu", "chu", "chu", "chu", "tien", "chu", "chu", "tien", "tien", "chu", "tien"];
    const dongChiTiet = (d: DongCtv & { job: string }) => [
      d.job,
      gio(d.luc),
      d.ctv,
      d.maWeb,
      d.khach,
      d.giaTriWeb,
      d.don?.ma ?? "chưa lên đơn",
      d.don?.tenTrangThai ?? "",
      d.don?.tien ?? null,
      d.don?.upsale || null,
      tinhLuong(d),
      d.tinhLuong ? (d.don?.tien ?? 0) : 0,
    ];

    const sheets: SheetExcel[] = [
      {
        ten: "Tong hop CTV",
        tieuDe: dau("TỔNG HỢP DOANH THU CTV / ĐỐI TÁC"),
        header: ["Mã CTV", "Job", "Đơn web", "Giá trị đặt web", "Chưa lên đơn", "Đang xử lý", "Hoàn / huỷ", "Giao thành công", "Doanh thu tính lương"],
        kieuCot: ["chu", "chu", "so", "tien", "so", "so", "so", "so", "tien"],
        rows: [
          ...tong.map((x) => [x.ma, x.job, x.soDon, x.giaTriWeb, x.chuaLen, x.dangXuLy, x.hoanHuy, x.daGiao, x.doanhThuDaGiao]),
          [`TỔNG (${new Set(tong.map((x) => x.ma)).size} CTV)`, "", t.soDon, t.giaTriWeb, t.chuaLen, t.dangXuLy, t.hoanHuy, t.daGiao, t.doanhThuDaGiao],
        ],
      },
      {
        ten: "Chi tiet don",
        tieuDe: dau("CHI TIẾT ĐƠN CTV / ĐỐI TÁC"),
        header: headerChiTiet,
        kieuCot: kieuChiTiet,
        rows: dong.map(dongChiTiet),
      },
      // Mỗi CTV một sheet — gửi riêng cho từng CTV đối chiếu.
      ...[...new Set(dong.map((d) => d.ctv))].sort().map((ma) => {
        const cua = dong.filter((d) => d.ctv === ma);
        return {
          ten: `CTV ${ma}`,
          tieuDe: dau(`DOANH THU CTV ${ma}`),
          header: headerChiTiet,
          kieuCot: kieuChiTiet,
          rows: [
            ...cua.map(dongChiTiet),
            [
              `TỔNG ${cua.length} đơn web`, "", "", "", "",
              cua.reduce((s, d) => s + d.giaTriWeb, 0),
              "", "",
              cua.reduce((s, d) => s + (d.don?.tien ?? 0), 0),
              cua.reduce((s, d) => s + (d.don?.upsale ?? 0), 0),
              `${cua.filter((d) => d.tinhLuong).length} đơn tính`,
              cua.reduce((s, d) => s + (d.tinhLuong ? (d.don?.tien ?? 0) : 0), 0),
            ],
          ],
        } satisfies SheetExcel;
      }),
    ];

    const buf = await taoExcelNhieuSheet(sheets);
    const ten = `doanh-thu-ctv-${tatCaJob ? "tat-ca-job" : dsJob[0].slug}${ctv ? `-${ctv}` : ""}-${vnDateString(ky.from)}-${vnDateString(ky.to)}`;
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

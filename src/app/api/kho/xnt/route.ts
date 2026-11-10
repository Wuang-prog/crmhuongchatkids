// XUẤT EXCEL BÁO CÁO KHO (10/11/2026 — làm tiếp phần báo cáo xuất nhập tồn theo mẫu phần mềm kế toán chủ gửi).
//   GET /api/kho/xnt?project=&period=&from=&to=&q=          → Tổng hợp tồn kho (mọi mã khớp từ khoá)
//   GET /api/kho/xnt?project=&pid=<mã Nhanh>&period=&from=&to= → Sổ chi tiết vật tư hàng hoá của một mã
// Số CÙNG nguồn với trang (lib/kho-so.ts). Admin / QL / kho trong job mình; cột giá trị chỉ admin (luật giá vốn 30/10/2026).
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { cuaHangCuaJob } from "@/lib/kho";
import { layMocKho } from "@/lib/kho-crm";
import { soChiTietMa, tongHopTonKho } from "@/lib/kho-so";
import { congXnt, locTheoTuKhoa } from "@/lib/kho-so-thuan";
import { boDau } from "@/lib/ai/hoi-ai-thuan";
import { taoExcelNhieuSheet, type SheetExcel } from "@/lib/xuat-excel";

const ngay = (d: Date) => vnDateString(d).split("-").reverse().join("/");

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "kho");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return jsonError(403, "not_member_of_project");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    const ch = await cuaHangCuaJob(projectId);
    const moc = ch ? await layMocKho(ch.khoa) : null;
    if (!ch || !moc) return jsonError(404, "chua_co_moc_kho", "Cửa hàng chưa có mốc tồn kho.");

    const ky = resolvePeriod(sp.get("period") ?? undefined, sp.get("from") ?? undefined, sp.get("to") ?? undefined);
    const xemTien = user.role === "admin";
    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dongKy = `${ky.label}: từ ngày ${ngay(ky.from)} đến ngày ${ngay(ky.to)} · xuất lúc ${xuatLuc}`;
    /** Cặp cột Số lượng (+ Giá trị nếu admin) cho từng nhóm. */
    const cap = (ten: string) => (xemTien ? [`${ten} - Số lượng`, `${ten} - Giá trị`] : [`${ten} - Số lượng`]);
    const so = (sl: number, gt: number) => (xemTien ? [sl, gt] : [sl]);
    const pidRaw = sp.get("pid");

    let sheet: SheetExcel;
    let tenFile: string;
    if (pidRaw) {
      const pid = Number(pidRaw);
      if (!Number.isInteger(pid) || pid <= 0) return jsonError(400, "pid_khong_hop_le");
      const { sp: hang, so: soCt } = await soChiTietMa(ch.khoa, pid, ky.from, ky.to);
      const header = ["Ngày", "Số chứng từ", "Diễn giải", ...(xemTien ? ["Đơn giá"] : []), ...cap("Nhập"), ...cap("Xuất"), ...cap("Tồn")];
      const trong = (n: number) => Array<null>(n).fill(null);
      sheet = {
        ten: "So chi tiet",
        tieuDe: [
          `SỔ CHI TIẾT VẬT TƯ HÀNG HOÁ — ${project.name}`,
          `Mã hàng: ${hang?.ma ?? `#${pid}`} · Tên hàng: ${hang?.ten ?? "Không còn trong danh mục"}${hang?.dvt ? ` · ĐVT: ${hang.dvt}` : ""}`,
          dongKy,
        ],
        header,
        kieuCot: ["chu", "chu", "chu", ...header.slice(3).map((h) => (/Giá trị|Đơn giá/.test(h) ? ("tien" as const) : ("so" as const)))],
        rows: [
          ["Số dư đầu kỳ", null, null, ...trong(xemTien ? 1 : 0), ...trong(xemTien ? 4 : 2), ...so(soCt.dau.sl, soCt.dau.gt)],
          ...soCt.dong.map((d) => [
            ngay(new Date(d.luc)),
            d.chungTu,
            d.dienGiai,
            ...(xemTien ? [d.donGia || null] : []),
            ...so(d.nhapSl, d.nhapGt),
            ...so(d.xuatSl, d.xuatGt),
            ...so(d.tonSl, d.tonGt),
          ]),
          [`Cộng phát sinh (${soCt.dong.length} chứng từ)`, null, null, ...trong(xemTien ? 1 : 0), ...so(soCt.cuoi.nhapSl, soCt.cuoi.nhapGt), ...so(soCt.cuoi.xuatSl, soCt.cuoi.xuatGt), ...trong(xemTien ? 2 : 1)],
          ["Số dư cuối kỳ", null, null, ...trong(xemTien ? 1 : 0), ...trong(xemTien ? 4 : 2), ...so(soCt.cuoi.cuoiSl, soCt.cuoi.cuoiGt)],
        ],
      };
      tenFile = `so-chi-tiet-${(hang?.ma ?? String(pid)).replace(/[^A-Za-z0-9._-]/g, "_")}-${vnDateString(ky.from)}-${vnDateString(ky.to)}`;
    } else {
      const ds = locTheoTuKhoa(await tongHopTonKho(ch.khoa, ky.from, ky.to), sp.get("q") ?? "", boDau);
      const tong = congXnt(ds);
      const header = ["Mã hàng", "Tên hàng", "ĐVT", ...cap("Đầu kỳ"), ...cap("Nhập kho"), ...cap("Xuất kho"), ...cap("Cuối kỳ")];
      sheet = {
        ten: "Tong hop ton kho",
        tieuDe: [`TỔNG HỢP TỒN KHO — ${project.name}`, dongKy],
        header,
        kieuCot: ["chu", "chu", "chu", ...header.slice(3).map((h) => (/Giá trị/.test(h) ? ("tien" as const) : ("so" as const)))],
        rows: [
          ...ds.map((r) => [r.ma ?? `#${r.nhanhId}`, r.ten, r.dvt, ...so(r.dauSl, r.dauGt), ...so(r.nhapSl, r.nhapGt), ...so(r.xuatSl, r.xuatGt), ...so(r.cuoiSl, r.cuoiGt)]),
          [`Tổng cộng (${ds.length} mã)`, null, null, ...so(tong.dauSl, tong.dauGt), ...so(tong.nhapSl, tong.nhapGt), ...so(tong.xuatSl, tong.xuatGt), ...so(tong.cuoiSl, tong.cuoiGt)],
        ],
      };
      tenFile = `tong-hop-ton-kho-${project.slug}-${vnDateString(ky.from)}-${vnDateString(ky.to)}`;
    }

    const buf = await taoExcelNhieuSheet([sheet]);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${tenFile}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[export kho xnt]", e);
    return jsonError(500, "export_failed", "Không tạo được file — thử lại sau ít phút.");
  }
}

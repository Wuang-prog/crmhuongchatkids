// XUẤT EXCEL CHI PHÍ (12/11/2026 — chủ: "tải file báo cáo chi phí dưới dạng excel", kèm tách Meta Kids / Mommy và lọc theo page).
// Ba sheet: Tổng hợp (theo loại + Meta theo page) · Theo page (loại × Kids / Mommy / Website / Chung) · Sổ chi phí.
// Cùng nguồn trang /chi-phi (lib/bao-cao-chi-phi.ts). Admin / QL / kế toán / marketing trong job mình; QL / marketing chỉ chi phí PR.
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { resolvePeriod } from "@/lib/format";
import { kyThanhNgay } from "@/lib/chi-phi";
import { baoCaoChiPhi } from "@/lib/bao-cao-chi-phi";
import { bangLoaiPage, docLocPage, nhanPage, pageCuaDong, PAGE_WEB } from "@/lib/chi-phi-page";
import { LOAI_CHI_PHI, nhanLoaiChiPhi } from "@/lib/tai-chinh";
import { taoExcelNhieuSheet, type SheetExcel } from "@/lib/xuat-excel";

const ngayVn = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "ke_toan", "marketing");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return jsonError(403, "not_member_of_project");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    const loc = docLocPage(sp.get("page"));
    const { from, to, label } = resolvePeriod(sp.get("period") ?? "month", sp.get("from") ?? undefined, sp.get("to") ?? undefined);
    const { tu, den } = kyThanhNgay(from, to);
    const bc = await baoCaoChiPhi(projectId, tu, den, user, loc?.page ?? null);
    const metaTay = (bc.tong.theoLoai.ads_meta ?? 0) > 0;
    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dau = (ten: string) => [
      `${ten} — ${project.name}${loc ? ` · page ${loc.page}` : ""}`,
      `${label}: ${ngayVn(tu)} – ${ngayVn(den)} · xuất lúc ${xuatLuc}${bc.day ? "" : " · chỉ chi phí PR"}`,
    ];

    const tongHop: SheetExcel = {
      ten: "Tong hop",
      tieuDe: dau("BÁO CÁO CHI PHÍ"),
      header: ["Khoản", "Nhóm", "Số tiền", "Tỷ trọng (%)", "Ghi chú"],
      kieuCot: ["chu", "chu", "tien", "pt", "chu"],
      rows: [
        ...(loc?.page === PAGE_WEB
          ? []
          : [["Quảng cáo Meta (tự lấy)", "PR", bc.metaTuLay, null, bc.meta.ok ? (metaTay ? "Chỉ đối chiếu — kỳ này đã nhập tay, không cộng" : "Đã cộng vào tổng") : bc.meta.loi]]),
        ...LOAI_CHI_PHI.filter((l) => bc.day || l.nhom === "pr").map((l) => {
          const v = bc.tong.theoLoai[l.loai] ?? 0;
          return [l.nhan, l.nhom === "pr" ? "PR" : "Vận hành", v, bc.tongXem > 0 && v ? Math.round((v / bc.tongXem) * 1000) / 10 : null, ""];
        }),
        [bc.day ? "TỔNG CHI PHÍ" : "TỔNG CHI PHÍ PR", "", bc.tongXem, null, ""],
        ...(bc.day ? [["Trong đó: PR", "", bc.kq.chiPhiPr, null, ""], ["Trong đó: vận hành", "", bc.kq.chiPhiVanHanh, null, ""]] : []),
        [],
        ["QUẢNG CÁO META / FACEBOOK THEO PAGE"],
        ["Page", "Nhập tay (sổ)", "Meta tự lấy", "Tính vào chi phí"],
        ...bc.metaTheoPage.map((x) => [x.page ? nhanPage(x.page) : "Chưa chọn page", x.nhapTay, x.tuLay, metaTay ? x.nhapTay : (x.tuLay ?? 0)]),
        ["Meta tự lấy chia page theo tên campaign: KBHC = Kids by HC, HCMAB = Mommy And Baby."],
      ],
    };
    const { cot: COT_PAGE, dong: bang } = bangLoaiPage(bc.soDu);
    const theoPage: SheetExcel = {
      ten: "Theo page",
      tieuDe: [...dau("SỔ NHẬP TAY THEO PAGE"), "Quảng cáo Web chưa chọn page tính vào Website."],
      header: ["Loại", ...COT_PAGE.map((p) => nhanPage(p)), "Tổng"],
      kieuCot: ["chu", ...COT_PAGE.map(() => "tien" as const), "tien"],
      rows: [
        ...bang.map((d) => [d.nhan, ...d.theoPage, d.tong]),
        ["TỔNG", ...COT_PAGE.map((_, i) => bang.reduce((t, d) => t + d.theoPage[i], 0)), bang.reduce((t, d) => t + d.tong, 0)],
      ],
    };
    const so: SheetExcel = {
      ten: "So chi phi",
      tieuDe: dau("SỔ CHI PHÍ"),
      header: ["Ngày", "Loại", "Nhóm", "Page", "Ghi chú", "Người nhập", "Số tiền"],
      kieuCot: ["chu", "chu", "chu", "chu", "chu", "chu", "tien"],
      rows: [
        ...bc.so.map((r) => [
          ngayVn(r.ngay),
          nhanLoaiChiPhi(r.loai),
          LOAI_CHI_PHI.find((l) => l.loai === r.loai)?.nhom === "pr" ? "PR" : "Vận hành",
          nhanPage(pageCuaDong(r)),
          r.ghiChu ?? "",
          r.nguoiNhap ?? "",
          r.soTien,
        ]),
        ["TỔNG", "", "", "", "", "", bc.so.reduce((t, r) => t + r.soTien, 0)],
      ],
    };

    const buf = await taoExcelNhieuSheet(loc ? [tongHop, so] : [tongHop, theoPage, so]);
    const ten = `chi-phi-${project.slug}${loc ? `-${loc.khoa}` : ""}-${tu}-${den}`;
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${ten}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[export chi-phi]", e);
    return jsonError(500, "export_failed", "Không tạo được file — thử lại sau ít phút.");
  }
}

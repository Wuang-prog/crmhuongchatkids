// XUẤT EXCEL SẢN LƯỢNG THEO THÁNG (17/11/2026). Cùng nguồn trang /bao-cao-san-luong (lib/san-luong-thang.ts).
// Sheet Số lượng (mỗi SP × 12 tháng + cả năm + tặng); có thêm sheet Doanh thu với vai trò xem được tiền (không phải kho).
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { vnDateString } from "@/lib/format";
import { sanLuongTheoThang, type NguonSanLuong } from "@/lib/san-luong-thang";
import { boDau } from "@/lib/ai/hoi-ai-thuan";
import { docSapXep, sapXepDong } from "@/lib/san-luong-sap-xep";
import { taoExcelNhieuSheet, type SheetExcel } from "@/lib/xuat-excel";

const NHAN_NGUON: Record<NguonSanLuong, string> = { tat_ca: "Tất cả nguồn", doi_ban: "Đội bán (đơn Nhanh)", shopee: "Shopee" };

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "ke_toan", "kho");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return jsonError(403, "not_member_of_project");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    const namNay = Number(vnDateString().slice(0, 4));
    const namRaw = Number(sp.get("nam"));
    const nam = Number.isInteger(namRaw) && namRaw >= 2024 && namRaw <= namNay ? namRaw : namNay;
    const nguonRaw = sp.get("nguon") as NguonSanLuong | null;
    const nguon: NguonSanLuong = nguonRaw && nguonRaw in NHAN_NGUON ? nguonRaw : "tat_ca";
    const q = (sp.get("q") ?? "").trim();
    const coTien = user.role !== "kho";

    const bc = await sanLuongTheoThang(projectId, nam, nguon, user);
    const tim = boDau(q.toLowerCase());
    // Đúng thứ tự đang xem trên trang (17/11/2026).
    const dong = sapXepDong(
      tim ? bc.dong.filter((d) => boDau(`${d.maHang ?? ""} ${d.ten}`.toLowerCase()).includes(tim)) : bc.dong,
      docSapXep(sp.get("sx"), sp.get("chieu")),
      coTien && sp.get("xem") === "tien",
    );
    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dau = (t: string) => [
      `${t} — ${project.name} — năm ${nam}`,
      `${NHAN_NGUON[nguon]}${q ? ` · tìm "${q}"` : ""} · xuất lúc ${xuatLuc}`,
      "Đơn tính doanh thu (đội bán: theo ngày lên đơn; Shopee: theo ngày tạo), trừ huỷ / hoàn. Dòng 0đ là quà tặng, không cộng vào sản lượng.",
    ];
    const thang = Array.from({ length: 12 }, (_, i) => `T${i + 1}`);
    const tong = (f: (d: (typeof dong)[number]) => number[]) => Array.from({ length: 12 }, (_, i) => dong.reduce((s, d) => s + f(d)[i], 0));
    const sheets: SheetExcel[] = [
      {
        ten: "So luong",
        tieuDe: dau("SẢN LƯỢNG THEO THÁNG (số lượng)"),
        header: ["Mã hàng", "Mã SP Nhanh", "Tên hàng", ...thang, "Cả năm", "Tặng (0đ)"],
        kieuCot: ["chu", "chu", "chu", ...thang.map(() => "so" as const), "so", "so"],
        rows: [
          ...dong.map((d) => [d.maHang ?? "", d.id.startsWith("ten:") ? "" : d.id, d.ten, ...d.sl.map((v) => v || null), d.tongSl, d.tang || null]),
          ["TỔNG", "", `${dong.length} mã`, ...tong((d) => d.sl), dong.reduce((s, d) => s + d.tongSl, 0), dong.reduce((s, d) => s + d.tang, 0)],
        ],
      },
    ];
    if (coTien) {
      sheets.push({
        ten: "Doanh thu",
        tieuDe: dau("DOANH THU THEO THÁNG (tiền hàng sau chiết khấu)"),
        header: ["Mã hàng", "Mã SP Nhanh", "Tên hàng", ...thang, "Cả năm"],
        kieuCot: ["chu", "chu", "chu", ...thang.map(() => "tien" as const), "tien"],
        rows: [
          ...dong.map((d) => [d.maHang ?? "", d.id.startsWith("ten:") ? "" : d.id, d.ten, ...d.tien.map((v) => v || null), d.tongTien]),
          ["TỔNG", "", `${dong.length} mã`, ...tong((d) => d.tien), dong.reduce((s, d) => s + d.tongTien, 0)],
        ],
      });
    }
    const buf = await taoExcelNhieuSheet(sheets);
    const ten = `san-luong-${project.slug}-${nam}${nguon !== "tat_ca" ? `-${nguon}` : ""}`;
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${ten}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[export san-luong]", e);
    return jsonError(500, "export_failed", "Không tạo được file — thử lại sau ít phút.");
  }
}

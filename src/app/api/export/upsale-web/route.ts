// XUẤT EXCEL UPSALE WEBSITE (16/11/2026 — kế toán đối chiếu đơn web gốc ↔ đơn Nhanh sau upsale, tách doanh thu Web / Upsale).
// Hai sheet: Đối chiếu (một đơn một dòng) · Chi tiết dòng SP (web gốc và Nhanh, dòng nào upsale). Cùng nguồn trang /upsale-web.
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { baoCaoUpsaleWeb, type DongUpsaleWeb } from "@/lib/upsale-web";
import { taoExcelNhieuSheet } from "@/lib/xuat-excel";

const gio = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });
const ngay = (d: Date) => vnDateString(d).split("-").reverse().join("/");

const LOC: Record<string, (d: DongUpsaleWeb) => boolean> = {
  co_chenh: (d) => (d.chenh ?? 0) > 1000,
  da_gan: (d) => d.upsale > 0,
  chua_gan: (d) => (d.chenh ?? 0) > 1000 && d.upsale === 0 && !d.huyHoan,
  giam: (d) => (d.chenh ?? 0) < -1000,
};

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
    const ky = resolvePeriod(sp.get("period") ?? "month", sp.get("from") ?? undefined, sp.get("to") ?? undefined);
    const loc = LOC[sp.get("loc") ?? ""];
    const ds = (await baoCaoUpsaleWeb(projectId, ky.from, ky.to)).filter((d) => !loc || loc(d));
    const tinh = ds.filter((d) => !d.huyHoan);
    const xuatLuc = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const dau = (t: string) => [
      `${t} — ${project.name}`,
      `${ky.label}: đơn khách đặt web từ ${ngay(ky.from)} đến ${ngay(ky.to)} · xuất lúc ${xuatLuc}`,
      "Chênh lệch = tiền hàng Nhanh − tiền hàng web (sau giảm, không gồm ship). Nguồn Web = tiền hàng Nhanh − upsale. Đơn huỷ / hoàn: Tính = Không.",
    ];
    const buf = await taoExcelNhieuSheet([
      {
        ten: "Doi chieu",
        tieuDe: dau("ĐỐI CHIẾU UPSALE WEBSITE"),
        header: ["Ngày đặt web", "Mã đơn web", "Khách", "CTV", "SP đơn web", "Tiền hàng web", "Mã đơn Nhanh", "Trạng thái Nhanh", "Người lên đơn", "SP đơn Nhanh", "Tiền hàng Nhanh", "Chênh lệch", "Upsale", "Người upsale", "Admin gán", "Nguồn Web", "Tính doanh thu"],
        kieuCot: ["chu", "chu", "chu", "chu", "chu", "tien", "chu", "chu", "chu", "chu", "tien", "tien", "tien", "chu", "chu", "tien", "chu"],
        rows: [
          ...ds.map((d) => [
            gio(d.web.luc),
            d.web.ma,
            d.web.ten,
            d.web.maDoiTac ?? "",
            d.web.sanPham.map((p) => `${p.ten} × ${p.sl}`).join("; "),
            d.web.tienHang,
            d.don.ma,
            d.don.tenTrangThai,
            d.don.nguoiLen ?? "lên trên Nhanh",
            d.don.dong.map((p) => `${p.upsale ? "[UPSALE] " : ""}${p.ten} × ${p.sl}`).join("; "),
            d.don.tienHang,
            d.chenh,
            d.upsale || null,
            d.nguoiUpsale ?? "",
            d.ganTay ? `${d.ganTay.boi ?? ""} ${gio(d.ganTay.luc)}` : "",
            d.don.tienHang - d.upsale,
            d.huyHoan ? "Không" : "Có",
          ]),
          [
            `TỔNG (${tinh.length} đơn tính)`, "", "", "", "",
            tinh.reduce((t, d) => t + (d.web.tienHang ?? 0), 0),
            "", "", "", "",
            tinh.reduce((t, d) => t + d.don.tienHang, 0),
            tinh.reduce((t, d) => t + (d.chenh ?? 0), 0),
            tinh.reduce((t, d) => t + d.upsale, 0),
            "", "",
            tinh.reduce((t, d) => t + d.don.tienHang - d.upsale, 0),
            "",
          ],
        ],
      },
      {
        ten: "Chi tiet dong SP",
        tieuDe: dau("CHI TIẾT DÒNG SẢN PHẨM"),
        header: ["Mã đơn web", "Mã đơn Nhanh", "Bên", "Sản phẩm", "SL", "Thành tiền", "Loại"],
        kieuCot: ["chu", "chu", "chu", "chu", "so", "tien", "chu"],
        rows: ds.flatMap((d) => [
          ...d.web.sanPham.map((p) => [d.web.ma, d.don.ma, "Đơn web", p.ten, p.sl, p.gia * p.sl, "Khách đặt web"]),
          ...d.don.dong.map((p) => [d.web.ma, d.don.ma, "Đơn Nhanh", p.ten, p.sl, p.thanhTien, p.upsale ? "Upsale" : "Hàng web"]),
        ]),
      },
    ]);
    const ten = `upsale-website-${project.slug}-${vnDateString(ky.from)}-${vnDateString(ky.to)}`;
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${ten}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[export upsale-web]", e);
    return jsonError(500, "export_failed", "Không tạo được file — thử lại sau ít phút.");
  }
}

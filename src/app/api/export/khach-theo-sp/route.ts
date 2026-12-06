// XUẤT "KHÁCH ĐÃ MUA SẢN PHẨM" ra Excel (30/10/2026) — đúng bộ lọc + phạm vi của trang /khach-theo-san-pham:
// admin / QL cả job, nhân viên chỉ khách mình gọi / chăm (lib/khach-theo-sp.ts).
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { danhMucSpJob, khachDaMuaSp, laXemTatCa } from "@/lib/khach-theo-sp";
import { docBoLoc } from "@/lib/khach-theo-sp-thuan";
import { duoi9 } from "@/lib/khach-facebook";
import { phanHoiBang } from "@/lib/xuat-excel";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh", "sale_page");
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(projectId)) return jsonError(403, "not_member_of_project");

    const b = docBoLoc(Object.fromEntries(sp));
    if (!b.sp.length) return jsonError(400, "chua_chon_san_pham");
    const [dm, ds] = await Promise.all([danhMucSpJob(projectId), khachDaMuaSp(projectId, b, { tatCa: laXemTatCa(user), user })]);
    if (sp.get("meta") === "1") {
      // TỆP ĐỐI TƯỢNG META (06/12/2026): tải lên Ads Manager → Đối tượng tuỳ chỉnh → Danh sách khách hàng.
      // Meta tự băm + khớp SĐT với tài khoản Facebook, không trả về là ai. Chỉ admin / QL (danh sách SĐT cả job).
      if (user.role !== "admin" && user.role !== "ql") return jsonError(403, "khong_du_quyen");
      const so = [...new Set(ds.map((k) => duoi9(k.sdt)).filter((d): d is string => Boolean(d)))];
      const csv = ["phone,country", ...so.map((d) => `84${d},VN`)].join("\r\n");
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="doi-tuong-meta-${project.slug}-${new Date().toISOString().slice(0, 10)}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const ten = new Map(dm.map((s) => [s.nhanhId, s.ten]));
    const ngay = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const moTa = `Đã mua: ${b.sp.map((i) => ten.get(i) ?? i).join(" / ")}${b.tru.length ? ` · chưa mua: ${b.tru.map((i) => ten.get(i) ?? i).join(" / ")}` : ""}`;
    return phanHoiBang({
      req,
      tenFile: `khach-theo-san-pham-${project.slug}-${new Date().toISOString().slice(0, 10)}`,
      tenSheet: "Khach theo SP",
      header: ["Khách", "SĐT", "Lần mua", "Số lượng", "Mua đầu tiên", "Mua gần nhất", "Số ngày từ lần gần nhất", "Tổng đã mua", "Người gọi", "Người chăm", moTa],
      rows: ds.map((k) => [
        k.ten,
        k.sdt ?? "",
        k.soLan,
        k.soLuong,
        ngay(k.dauTien),
        ngay(k.ganNhat),
        Math.floor((Date.now() - Date.parse(k.ganNhat)) / 86_400_000),
        k.tongMua,
        k.nguoiGoi ?? "",
        k.nguoiCham ?? "",
        "",
      ]),
    });
  } catch (e) {
    console.error("export khach-theo-sp error:", e);
    return jsonError(500, "internal_error");
  }
}

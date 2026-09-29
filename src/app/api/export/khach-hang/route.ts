// XUẤT THÔNG TIN KHÁCH HÀNG ra Excel (29/09/2026). CÙNG PHẠM VI với màn "Thông tin khách
// hàng" (/khach-hang): admin/QL cả job; telesale/CSKH khách mình gọi hoặc chăm; Sale Page
// khách đã nhắn page. Tiền (tổng đã mua) chỉ hiện khi người xem được xem tiền khách đó
// (xemTienLead — người chốt, người được giao chăm, admin/QL); hạng thành viên luôn hiện.
import { NextRequest } from "next/server";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { leads, projects, users } from "@/db/schema";
import { alias } from "drizzle-orm/pg-core";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { formatCsvDateTime } from "@/lib/format";
import { STATUS_META } from "@/lib/status-meta";
import { hangThanhVien } from "@/lib/hang-thanh-vien";
import { ghiChuChamHien, laNguoiCham, xemTienLead } from "@/lib/pham-vi-don";
import { hideWholesaleCond } from "@/lib/wholesale";
import { phanHoiBang } from "@/lib/xuat-excel";

const TEN_HANG: Record<string, string> = {
  vip: "VIP",
  than_thiet: "Thân thiết",
  moi: "Mới mua",
  rui_ro: "Rủi ro",
  tiem_nang: "Tiềm năng",
};

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser();
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) return jsonError(403, "not_member_of_project");
    }

    const conds: SQL[] = [eq(leads.projectId, projectId)];
    const anSi = hideWholesaleCond(user);
    if (anSi) conds.push(anSi);
    if (user.role === "sale" || user.role === "resale") {
      conds.push(or(eq(leads.assignedTo, user.id), eq(leads.resaleUserId, user.id))!);
    }
    if (user.role === "cskh") {
      conds.push(
        sql`exists (select 1 from conversations c where c.lead_id = ${leads.id} and c.project_id = ${leads.projectId})`,
      );
    }
    const q = (sp.get("q") ?? "").trim();
    if (q.length >= 2) conds.push(or(ilike(leads.phone, `%${q}%`), ilike(leads.name, `%${q}%`))!);

    // CHỈ CÁC CỘT CẦN (29/09/2026): lấy nguyên dòng lead (có source_meta landing, ghi chú dài)
    // cho 23k khách làm app hết bộ nhớ và sập.
    const nguoiGoi = alias(users, "nguoi_goi");
    const nguoiCham = alias(users, "nguoi_cham");
    const rows = await db
      .select({
        id: leads.id,
        name: leads.name,
        phone: leads.phone,
        address: leads.address,
        tongMua: leads.tongMua,
        hangKhach: leads.hangKhach,
        status: leads.status,
        product: leads.product,
        assignedTo: leads.assignedTo,
        resaleUserId: leads.resaleUserId,
        createdAt: leads.createdAt,
        closedAt: leads.closedAt,
        deliveredAt: leads.deliveredAt,
        resaleNote: leads.resaleNote,
        tenGoi: nguoiGoi.displayName,
        tenCham: nguoiCham.displayName,
      })
      .from(leads)
      .leftJoin(nguoiGoi, eq(nguoiGoi.id, leads.assignedTo))
      .leftJoin(nguoiCham, eq(nguoiCham.id, leads.resaleUserId))
      .where(and(...conds))
      .orderBy(desc(leads.createdAt))
      .limit(30000);

    const header = [
      "ID",
      "Tên khách",
      "SĐT",
      "Địa chỉ",
      "Hạng thành viên",
      "Giảm (%)",
      "Tổng đã mua",
      "Hạng khách",
      "Trạng thái",
      "Sản phẩm quan tâm",
      "Người gọi",
      "Người chăm",
      "Ngày tạo",
      "Ngày chốt",
      "Ngày giao",
      "Ghi chú chăm",
    ];
    const lines = rows.map((l) => {
      const htv = hangThanhVien(l.tongMua);
      const xemTien = xemTienLead(user, l);
      return [
        l.id,
        l.name,
        l.phone,
        l.address,
        htv?.ten ?? "",
        htv?.giam ?? null,
        xemTien ? l.tongMua : null,
        TEN_HANG[l.hangKhach ?? "tiem_nang"] ?? "",
        STATUS_META[l.status].label,
        l.product,
        l.tenGoi,
        l.tenCham,
        formatCsvDateTime(l.createdAt),
        formatCsvDateTime(l.closedAt),
        formatCsvDateTime(l.deliveredAt),
        ghiChuChamHien(user, l.resaleNote, laNguoiCham(user, l)),
      ];
    });
    return phanHoiBang({
      req,
      tenFile: `khach-hang-${project.slug}-${new Date().toISOString().slice(0, 10)}`,
      tenSheet: "Khach hang",
      header,
      rows: lines,
    });
  } catch (e) {
    console.error("export khach-hang error:", e);
    return jsonError(500, "internal_error");
  }
}

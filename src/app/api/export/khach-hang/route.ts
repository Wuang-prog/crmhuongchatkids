// XUẤT THÔNG TIN KHÁCH HÀNG ra Excel (29/09/2026). Admin/QL: toàn bộ khách của job. Nhân
// viên: chỉ khách mình gọi (assigned_to) hoặc chăm (resale_user_id) — kể cả Sale Page.
// Tiền (tổng đã mua) chỉ hiện khi được xem tiền khách đó (xemTienLead); hạng luôn hiện.
import { NextRequest } from "next/server";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { leads, projects, users } from "@/db/schema";
import { alias } from "drizzle-orm/pg-core";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { formatCsvDateTime } from "@/lib/format";
import { STATUS_META } from "@/lib/status-meta";
import { hangHieuLuc, khoangHangTv, timHangTv } from "@/lib/hang-thanh-vien";
import { layDsHangTv, tongHieuLucSql } from "@/lib/hang-thanh-vien-db";
import { ghiChuChamHien, laNguoiCham, xemTienLead, xemToanBoDon } from "@/lib/pham-vi-don";
import { phanHoiBang } from "@/lib/xuat-excel";
import { locKhachLamViec } from "@/lib/khach-an";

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
    const anSi = locKhachLamViec(user, { gomKhoLoai: true });
    if (anSi) conds.push(anSi);
    // TẢI HÀNG LOẠT (chủ chốt 29/09/2026): chỉ admin/QL tải TOÀN BỘ khách. Mọi nhân viên
    // (kể cả Sale Page — trên màn hình vẫn xem khách đã nhắn page) chỉ tải khách MÌNH đang
    // gọi / đang chăm: tải được là mang ra ngoài được cả danh sách tên, SĐT, địa chỉ.
    if (!xemToanBoDon(user)) {
      conds.push(or(eq(leads.assignedTo, user.id), eq(leads.resaleUserId, user.id))!);
    }
    const q = (sp.get("q") ?? "").trim();
    if (q.length >= 2) conds.push(or(ilike(leads.phone, `%${q}%`), ilike(leads.name, `%${q}%`))!);
    // Lọc hạng thành viên — cùng bộ lọc trang Thông tin khách hàng (30/09/2026).
    const dsHangTv = await layDsHangTv();
    const tv = timHangTv(sp.get("tv"), dsHangTv);
    if (tv) {
      const { tu, den } = khoangHangTv(tv, dsHangTv);
      const t = tongHieuLucSql(dsHangTv);
      conds.push(sql`${t} >= ${tu}`);
      if (den != null) conds.push(sql`${t} < ${den}`);
    }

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
        hangTvGhiDe: leads.hangTvGhiDe,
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
      const htv = hangHieuLuc(l.tongMua, l.hangTvGhiDe, dsHangTv);
      const xemTien = xemTienLead(user, l);
      return [
        l.id,
        l.name,
        l.phone,
        l.address,
        htv ? `${htv.ten}${htv.nangTay ? " (admin nâng)" : ""}` : "",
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
      tenFile: `khach-hang-${project.slug}${tv ? `-${tv.khoa}` : ""}-${new Date().toISOString().slice(0, 10)}`,
      tenSheet: "Khach hang",
      header,
      rows: lines,
    });
  } catch (e) {
    console.error("export khach-hang error:", e);
    return jsonError(500, "internal_error");
  }
}

import { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leads, projects } from "@/db/schema";
import { jsonError, requireApiUser, getMemberProjectIds } from "@/lib/api";
import { cheLichSuMua, xemTienLead } from "@/lib/pham-vi-don";
import { andAll, buildLeadConditions, type LeadFilters } from "@/lib/lead-filters";
import { STATUS_META } from "@/lib/status-meta";
import { formatCsvDateTime } from "@/lib/format";

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Chống CSV formula injection: name/note đến từ webhook không kiểm soát
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Xuất CSV theo đúng bộ lọc của trang danh sách. ?project=<id> + filter params. */
export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser("admin", "ql");
    if (error) return error;

    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role === "ql") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    // status có thể lặp nhiều lần trên URL (chọn nhiều trạng thái); fromEntries chỉ giữ
    // giá trị CUỐI → CSV sẽ khác bảng đang xem. Lấy trọn bằng getAll.
    const f: LeadFilters = {
      ...Object.fromEntries(sp.entries()),
      status: sp.getAll("status"),
    };
    const rows = await db.query.leads.findMany({
      where: andAll(buildLeadConditions(projectId, f, user)),
      orderBy: desc(leads.createdAt),
      limit: 5000,
      with: {
        assignee: { columns: { displayName: true } },
        resaleUser: { columns: { displayName: true } },
      },
    });

    const header = [
      "ID",
      "Tên",
      "SĐT",
      "Địa chỉ",
      "Sản phẩm",
      "SL",
      "Giá trị",
      "Giá trị thật",
      "Trạng thái",
      "Người gán",
      "Resale",
      "Ngày tạo",
      "Ngày chốt",
      "Ngày giao",
      "Hẹn gọi lại",
      "Ghi chú",
    ];
    const lines = rows.map((l) =>
      [
        l.id,
        l.name,
        l.phone,
        l.address,
        l.product,
        l.qty,
        // Cùng luật với bảng /leads (28/09/2026, lib/pham-vi-don.ts): tiền chỉ người chốt /
        // admin; ghi chú của khách người khác che số tiền.
        xemTienLead(user, l) ? l.value : null,
        xemTienLead(user, l) ? l.realValue : null,
        STATUS_META[l.status].label,
        l.assignee?.displayName,
        l.resaleUser?.displayName,
        formatCsvDateTime(l.createdAt),
        formatCsvDateTime(l.closedAt),
        formatCsvDateTime(l.deliveredAt),
        formatCsvDateTime(l.henLaiAt),
        xemTienLead(user, l) ? l.note : cheLichSuMua(l.note),
      ]
        .map(csvCell)
        .join(","),
    );
    // BOM để Excel nhận UTF-8 tiếng Việt
    const csv = "﻿" + [header.join(","), ...lines].join("\r\n");

    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="leads-${project.slug}-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (e) {
    console.error("export error:", e);
    return jsonError(500, "internal_error");
  }
}

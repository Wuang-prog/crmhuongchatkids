import { NextRequest } from "next/server";
import { phanHoiBang } from "@/lib/xuat-excel";
import { and, desc, eq, gte, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { leads, projects, resaleOrders } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { formatCsvDateTime, resolvePeriod } from "@/lib/format";
import { hideWholesaleByLeadCond, hideWholesaleCond } from "@/lib/wholesale";


/** Xuất CSV toàn bộ đơn (đơn đầu + tái mua) trong kỳ — cho màn Bán hàng. */
export async function GET(req: NextRequest) {
  try {
    // Đơn / doanh thu TOÀN JOB → chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
    const { user, error } = await requireApiUser("admin", "ql", "ke_toan");
    if (error) return error;

    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");

    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    });
    if (!project) return jsonError(404, "project_not_found");
    // Mọi người trừ admin (QL, Kế toán — 01/10/2026) phải là thành viên job đó.
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) {
        return jsonError(403, "not_member_of_project");
      }
    }

    const { from, to } = resolvePeriod(
      sp.get("period") ?? undefined,
      sp.get("from") ?? undefined,
      sp.get("to") ?? undefined,
    );

    const [firstRows, resaleRows] = await Promise.all([
      db.query.leads.findMany({
        where: and(
          eq(leads.projectId, projectId),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
          hideWholesaleCond(user),
        ),
        orderBy: desc(leads.closedAt),
        limit: 5000,
        columns: {
          name: true,
          phone: true,
          product: true,
          value: true,
          realValue: true,
          closedAt: true,
        },
        with: { assignee: { columns: { displayName: true } } },
      }),
      db.query.resaleOrders.findMany({
        where: and(
          eq(resaleOrders.projectId, projectId),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
          hideWholesaleByLeadCond(user, resaleOrders.leadId),
        ),
        orderBy: desc(resaleOrders.closedAt),
        limit: 5000,
        with: {
          lead: { columns: { name: true, phone: true } },
          resaleUser: { columns: { displayName: true } },
        },
      }),
    ]);

    type Row = {
      date: Date;
      kind: string;
      name: string;
      phone: string;
      product: string | null;
      staff: string | null;
      value: number;
    };
    const rows: Row[] = [
      ...firstRows.map((l) => ({
        date: l.closedAt as Date,
        kind: "Đơn đầu",
        name: l.name,
        phone: l.phone,
        product: l.product,
        staff: l.assignee?.displayName ?? null,
        value: l.realValue ?? l.value ?? 0,
      })),
      ...resaleRows.map((o) => ({
        date: o.closedAt,
        kind: "Tái mua",
        name: o.lead?.name ?? "",
        phone: o.lead?.phone ?? "",
        product: o.product,
        staff: o.resaleUser?.displayName ?? null,
        value: o.value,
      })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime());

    const header = [
      "Ngày chốt",
      "Loại",
      "Khách",
      "SĐT",
      "Sản phẩm",
      "Nhân viên",
      "Giá trị",
    ];
    const lines = rows.map((r) =>
      [
        formatCsvDateTime(r.date),
        r.kind,
        r.name,
        r.phone,
        r.product,
        r.staff,
        r.value,
      ],
    );
    // Excel .xlsx (29/09/2026, lib/xuat-excel.ts) — `?csv=1` vẫn ra CSV.
    return phanHoiBang({
      req,
      tenFile: `ban-hang-${project.slug}-${new Date().toISOString().slice(0, 10)}`,
      tenSheet: "Ban hang",
      header,
      rows: lines,
    });
  } catch (e) {
    console.error("export sales error:", e);
    return jsonError(500, "internal_error");
  }
}

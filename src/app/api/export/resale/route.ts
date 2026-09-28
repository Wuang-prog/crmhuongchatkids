import { NextRequest } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { projects, resaleOrders } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { formatCsvDateTime } from "@/lib/format";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function dayStart(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function dayEnd(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** Xuất CSV chi tiết đơn tái mua theo kỳ — cho QL chia thưởng resale. */
export async function GET(req: NextRequest) {
  try {
    // Đơn / doanh thu TOÀN JOB → chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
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

    const from = dayStart(sp.get("from"));
    const to = dayEnd(sp.get("to"));
    const conds = [eq(resaleOrders.projectId, projectId)];
    if (from) conds.push(gte(resaleOrders.closedAt, from));
    if (to) conds.push(lte(resaleOrders.closedAt, to));
    // Khách sỉ không lọt xuống CSV của QL (chỉ admin thấy).
    const anKhachSi = hideWholesaleByLeadCond(user, resaleOrders.leadId);
    if (anKhachSi) conds.push(anKhachSi);

    const rows = await db.query.resaleOrders.findMany({
      where: and(...conds),
      orderBy: desc(resaleOrders.closedAt),
      limit: 5000,
      with: {
        lead: {
          // Kèm giá trị ĐƠN GỐC để tách bạch "doanh số nhận" với "doanh thu up"
          // ngay trong file — chị QL lên mục tiêu bằng bản CSV này.
          columns: { name: true, phone: true, value: true, realValue: true },
          with: { assignee: { columns: { displayName: true } } },
        },
        resaleUser: { columns: { displayName: true } },
        creator: { columns: { displayName: true } },
      },
    });

    const header = [
      "ID đơn",
      "Ngày chốt",
      "Khách",
      "SĐT",
      "Resale up đơn",
      "Sale chốt đơn gốc",
      "Giá trị đơn gốc",
      "Giá trị up",
      "CAPI",
      "Người ghi",
      "Ghi chú",
    ];
    const lines = rows.map((o) =>
      [
        o.id,
        formatCsvDateTime(o.closedAt),
        o.lead?.name,
        o.lead?.phone,
        o.resaleUser?.displayName,
        o.lead?.assignee?.displayName,
        o.lead?.realValue ?? o.lead?.value ?? "",
        o.value,
        o.capiSent ? "đã gửi" : "chưa",
        o.creator?.displayName,
        o.note,
      ]
        .map(csvCell)
        .join(","),
    );
    const csv = "﻿" + [header.join(","), ...lines].join("\r\n");

    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="thuong-resale-${project.slug}-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (e) {
    console.error("export resale error:", e);
    return jsonError(500, "internal_error");
  }
}

import "server-only";
import {
  and,
  eq,
  gte,
  ilike,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { leads } from "@/db/schema";
import { LEAD_STATUSES, type LeadStatusValue } from "@/lib/status-meta";

export type LeadFilters = {
  status?: string;
  assigned?: string;
  act?: string; // "none" = chưa có hoạt động (soi lead bị bỏ quên) | "touched" = đã xử lý
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
  q?: string;
  sort?: string;
  page?: string;
};

function dayStart(s: string): Date | null {
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function dayEnd(s: string): Date | null {
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** Dựng điều kiện WHERE từ filter của trang danh sách — dùng chung cho bảng + CSV export. */
export function buildLeadConditions(
  projectId: number,
  f: LeadFilters,
): SQL[] {
  const conds: SQL[] = [eq(leads.projectId, projectId)];

  if (f.status && (LEAD_STATUSES as readonly string[]).includes(f.status)) {
    conds.push(eq(leads.status, f.status as LeadStatusValue));
  }
  if (f.assigned === "none") {
    conds.push(isNull(leads.assignedTo));
  } else if (f.assigned && Number.isInteger(Number(f.assigned))) {
    conds.push(eq(leads.assignedTo, Number(f.assigned)));
  }
  // Lọc theo "đã có ai xử lý chưa" — EXISTS hoạt động làm việc (goi/note/đổi trạng
  // thái/chăm sóc/lên đơn/tái mua). Giúp QL soi lead bị bỏ quên.
  if (f.act === "none" || f.act === "touched") {
    const existsWork = sql`exists (select 1 from lead_activities la where la.lead_id = ${leads.id} and la.type in ('goi','note','doi_trang_thai','cham_soc','len_don','tai_mua'))`;
    conds.push(f.act === "none" ? sql`not ${existsWork}` : existsWork);
  }
  if (f.from) {
    const d = dayStart(f.from);
    if (d) conds.push(gte(leads.createdAt, d));
  }
  if (f.to) {
    const d = dayEnd(f.to);
    if (d) conds.push(lte(leads.createdAt, d));
  }
  if (f.dfrom) {
    const d = dayStart(f.dfrom);
    if (d) conds.push(gte(leads.deliveredAt, d));
  }
  if (f.dto) {
    const d = dayEnd(f.dto);
    if (d) conds.push(lte(leads.deliveredAt, d));
  }
  if (f.q && f.q.trim()) {
    const q = `%${f.q.trim()}%`;
    conds.push(or(ilike(leads.phone, q), ilike(leads.name, q))!);
  }
  return conds;
}

export function filtersToQueryString(f: LeadFilters): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v && k !== "page") params.set(k, v);
  }
  return params.toString();
}

export const andAll = (conds: SQL[]) => and(...conds);

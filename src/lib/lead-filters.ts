import "server-only";
import {
  and,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { leads, type User } from "@/db/schema";
import { hideWholesaleCond } from "@/lib/wholesale";
import { LEAD_STATUSES, type LeadStatusValue } from "@/lib/status-meta";

export type LeadFilters = {
  /** Chuỗi "moi,chot" HOẶC mảng khi form gửi nhiều checkbox cùng name. */
  status?: string | string[];
  assigned?: string;
  act?: string; // "none" = chưa có hoạt động (soi lead bị bỏ quên) | "touched" = đã xử lý
  quick?: string; // thẻ lọc nhanh — xem QUICK_FILTERS
  dtype?: string; // loại ngày áp cho from/to: tao | chot | giao | hen
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
  q?: string;
  sort?: string;
  page?: string;
};

/**
 * Thẻ lọc nhanh — 1 cú bấm ra đúng nhóm việc cần làm, thay cho việc dựng tay 3-4 điều
 * kiện. Đặt ở đây (không nhúng trong page) để trang danh sách, CSV export và chỗ đếm
 * dùng CHUNG một định nghĩa, không lệch nhau.
 */
export const QUICK_FILTERS = {
  uu_tien: {
    label: "★ Ưu tiên",
    hint: "Lead gắn sao — gọi trước",
    cond: () => [eq(leads.starred, true)],
  },
  cho_chia: {
    label: "Chờ chia",
    hint: "Lead trong hàng chờ, chưa giao cho ai",
    cond: () => [eq(leads.status, "cho_chia")],
  },
  chua_goi: {
    label: "Chưa ai gọi",
    hint: "Đã giao cho sale nhưng chưa có hoạt động nào",
    cond: () => [
      sql`${leads.assignedTo} is not null`,
      sql`not exists (select 1 from lead_activities la where la.lead_id = ${leads.id} and la.type in ('goi','note','doi_trang_thai','cham_soc','len_don','tai_mua'))`,
    ],
  },
  hen_hom_nay: {
    label: "Hẹn hôm nay",
    hint: "Đến hẹn gọi lại trong hôm nay (giờ VN)",
    cond: () => [
      sql`${leads.henLaiAt} >= (now() at time zone 'Asia/Ho_Chi_Minh')::date at time zone 'Asia/Ho_Chi_Minh'`,
      sql`${leads.henLaiAt} < ((now() at time zone 'Asia/Ho_Chi_Minh')::date + 1) at time zone 'Asia/Ho_Chi_Minh'`,
    ],
  },
  qua_hen: {
    label: "Quá hẹn",
    hint: "Đã hẹn gọi lại nhưng qua giờ vẫn chưa chốt",
    cond: () => [
      eq(leads.status, "hen_lai"),
      sql`${leads.henLaiAt} < now()`,
    ],
  },
  da_chot: {
    label: "Đã chốt",
    hint: "Lead chốt hoặc đã lên đơn",
    cond: () => [sql`${leads.status} in ('chot','len_don')`],
  },
  cho_resale: {
    label: "Chờ chia resale",
    hint: "Đã chốt nhưng chưa giao cho nhân sự chăm sau bán",
    cond: () => [
      sql`${leads.status} in ('chot','len_don')`,
      isNull(leads.resaleUserId),
    ],
  },
} as const;

/** Loại ngày mà cặp từ/đến áp vào. Khóa trùng giá trị tham số `dtype` trên URL. */
export const DATE_FIELDS: Record<string, AnyPgColumn | undefined> = {
  tao: leads.createdAt,
  chot: leads.closedAt,
  giao: leads.deliveredAt,
  hen: leads.henLaiAt,
};

export const DATE_FIELD_LABEL: Record<string, string> = {
  tao: "Ngày tạo",
  chot: "Ngày chốt",
  giao: "Ngày giao",
  hen: "Ngày hẹn gọi lại",
};

export type QuickFilterKey = keyof typeof QUICK_FILTERS;

export const QUICK_FILTER_KEYS = Object.keys(QUICK_FILTERS) as QuickFilterKey[];

export function isQuickFilter(v: unknown): v is QuickFilterKey {
  return typeof v === "string" && v in QUICK_FILTERS;
}

/**
 * Trạng thái về dạng mảng dù URL gửi kiểu nào: `status=chot,len_don` (chip dựng sẵn)
 * hay `status=chot&status=len_don` (nhiều checkbox cùng name trong form GET).
 */
export function statusList(v: string | string[] | undefined): string[] {
  if (!v) return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.flatMap((s) => s.split(",")).map((s) => s.trim()).filter(Boolean);
}

function dayStart(s: string): Date | null {
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function dayEnd(s: string): Date | null {
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Dựng điều kiện WHERE từ filter của trang danh sách — dùng chung cho bảng + CSV export.
 *
 * `viewer` BẮT BUỘC: khách sỉ chỉ admin được thấy, mà quên lọc ở CSV thôi là telesale tải
 * về gọi luôn. Bắt truyền để không có đường gọi nào bỏ sót.
 */
export function buildLeadConditions(
  projectId: number,
  f: LeadFilters,
  viewer: Pick<User, "role">,
): SQL[] {
  const conds: SQL[] = [eq(leads.projectId, projectId)];
  const anWholesale = hideWholesaleCond(viewer);
  if (anWholesale) conds.push(anWholesale);

  if (isQuickFilter(f.quick)) {
    conds.push(...QUICK_FILTERS[f.quick].cond());
  }
  // Nhiều trạng thái cùng lúc: "chot,len_don". Lọc bỏ giá trị lạ trước khi ghép vào SQL.
  const statusRaw = statusList(f.status);
  if (statusRaw.length > 0) {
    const chon = statusRaw
      .map((s) => s.trim())
      .filter((s): s is LeadStatusValue =>
        (LEAD_STATUSES as readonly string[]).includes(s),
      );
    if (chon.length === 1) conds.push(eq(leads.status, chon[0]));
    else if (chon.length > 1) conds.push(inArray(leads.status, chon));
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
  // from/to áp cho LOẠI NGÀY đang chọn — QL hay cần "chốt trong tháng" hoặc "đến hẹn
  // tuần này", không chỉ ngày tạo. Mặc định giữ nguyên hành vi cũ: ngày tạo.
  const cotNgay = DATE_FIELDS[f.dtype ?? ""] ?? leads.createdAt;
  if (f.from) {
    const d = dayStart(f.from);
    if (d) conds.push(gte(cotNgay, d));
  }
  if (f.to) {
    const d = dayEnd(f.to);
    if (d) conds.push(lte(cotNgay, d));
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
    if (!v || k === "page") continue;
    // status có thể là mảng (nhiều checkbox) → giữ nguyên nhiều giá trị cho CSV export.
    if (Array.isArray(v)) for (const x of v) params.append(k, x);
    else params.set(k, v);
  }
  return params.toString();
}

export const andAll = (conds: SQL[]) => and(...conds);

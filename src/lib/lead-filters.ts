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
import { importedOnlyCond, landingOnlyCond } from "@/lib/lead-source";
import { hideWholesaleCond } from "@/lib/wholesale";
import { isHangKhach } from "@/lib/hang-khach";
import { LEAD_STATUSES, type LeadStatusValue } from "@/lib/status-meta";

export type LeadFilters = {
  /** Chuỗi "moi,chot" HOẶC mảng khi form gửi nhiều checkbox cùng name. */
  status?: string | string[];
  assigned?: string;
  act?: string; // "none" = chưa có hoạt động (soi lead bị bỏ quên) | "touched" = đã xử lý
  src?: string; // "landing" = lead từ landing | "import" = lead nạp từ Nhanh/CSV
  quick?: string; // thẻ lọc nhanh — xem QUICK_FILTERS
  dtype?: string; // loại ngày áp cho from/to: tao | chot | giao | hen
  /** Thẻ khách — lead phải có đúng thẻ này (lib/nhan-khach). */
  nhan?: string;
  /** Hạng khách (lib/hang-khach) — đọc cột cache `hang_khach`. */
  hang?: string;
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
  q?: string;
  sort?: string;
  page?: string;
};

/**
 * "Đã có NGƯỜI làm gì đó với lead này chưa" — EXISTS trên lead_activities. Gói thành hàm
 * (trả SQL MỚI mỗi lần) để 3 chỗ dùng chung một định nghĩa: quick filter `chua_goi`,
 * `bo_quen` và bộ lọc `act`.
 *
 * `la.user_id is not null` LOẠI dấu vết HỆ THỐNG (import Nhanh ghi 'len_don', log CAPI
 * ghi 'note'…). Không có nó thì lead chưa ai gọi mà hệ thống lỡ ghi 1 dòng vẫn bị tính là
 * "đã xử lý" → trốn khỏi bộ lọc bỏ quên, và số này lệch với `/reports/speed` (trang đó đã
 * yêu cầu user thật ngay từ đầu). Đối chiếu prod 05/08/2026: cùng nhóm lead landing tháng
 * này, speed đếm 16 lead chưa ai đụng còn /leads chỉ ra 15 — chính là 1 lead loại này.
 */
function coHoatDongSql() {
  return sql`exists (select 1 from lead_activities la where la.lead_id = ${leads.id} and la.user_id is not null and la.type in ('goi','note','doi_trang_thai','cham_soc','len_don','tai_mua'))`;
}

/**
 * Lead LANDING vs ĐƠN KHÁCH CŨ NHẬP TỪ NHANH — dùng THẲNG định nghĩa gốc ở
 * `lead-source.ts` (file đó chỉ phụ thuộc drizzle + schema nên không có vòng phụ thuộc).
 * Trước đây chỗ này chép lại điều kiện SQL và chính bản chép đó lệch mất `import_source`
 * → bấm "Chỉ lead landing" ra thiếu 135 lead so với báo cáo. Một định nghĩa, một chỗ.
 */
function nguonLeadCond(src: string): SQL | null {
  if (src === "landing") return landingOnlyCond();
  if (src === "import") return importedOnlyCond();
  return null;
}

/**
 * Ngưỡng "lead bị bỏ quên" (giờ) — đã chia cho sale quá ngần này mà chưa ai chạm.
 * Trùng mốc 24h của `STALE_CALL_HOURS` (call-queue) để cảnh báo QL và hàng gọi của sale
 * nói cùng một ngôn ngữ.
 */
export const FORGOTTEN_HOURS = 24;

/** Lead còn trong luồng GỌI (chưa chốt, chưa bỏ) — nhóm duy nhất mà "chưa gọi" là lỗi. */
const trongLuongGoiSql = sql`${leads.status} in ('moi','dang_goi','hen_lai')`;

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
    cond: () => [sql`${leads.assignedTo} is not null`, sql`not ${coHoatDongSql()}`],
  },
  /**
   * TIỀN CHẾT — lead đã tốn tiền quảng cáo, đã chia cho sale, mà quá 24 giờ chưa ai
   * chạm. Audit 04/08/2026: 58 lead như vậy, 57 nằm trong tay MỘT sale. Không màn nào
   * làm nổi con số này lên nên chẳng ai biết. Card đỏ trên /dashboard bấm vào ra đây —
   * dùng CHUNG định nghĩa để số trên card khớp đúng danh sách mở ra.
   */
  bo_quen: {
    label: "Bỏ quên >24h",
    hint: `Đã chia cho sale quá ${FORGOTTEN_HOURS} giờ mà chưa ai gọi/ghi chú lần nào`,
    cond: () => [
      sql`${leads.assignedTo} is not null`,
      trongLuongGoiSql,
      sql`coalesce(${leads.assignedAt}, ${leads.createdAt}) < now() - ${sql.raw(`interval '${FORGOTTEN_HOURS} hours'`)}`,
      sql`not ${coHoatDongSql()}`,
    ],
  },
  /**
   * LEAD ĐỨNG YÊN — vẫn ở "mới"/"đang gọi" sau nhiều ngày: không chốt, không bỏ, không
   * hẹn lại. Khác `bo_quen` ở chỗ nhóm này ĐÃ CÓ người chạm, nên mọi bộ lọc cũ đều bỏ sót.
   *
   * Đo 05/08/2026 (lead landing 30 ngày): 195 lead ở trạng thái "mới", TẤT CẢ đều đã chia
   * cho sale, 131 lead đã quá 7 ngày; `bo_quen` chỉ bắt được 65 — 130 lead còn lại tàng
   * hình với mọi màn hình. Tổng giá trị gói khách đã chọn trong nhóm đứng yên:
   * 260.618.000đ, mà tiền quảng cáo mua chúng thì đã tiêu rồi.
   *
   * Vì sao đáng đuổi: tỉ lệ chốt tụt theo thời gian rất dốc — gọi trong 15 phút chốt 25%,
   * để quá 24 giờ chỉ còn 6,9%. Lead đứng yên nhiều ngày gần như chắc mất, nhưng gọi lại
   * vẫn rẻ hơn nhiều so với mua lead mới ở 234k/lead.
   */
  dung_yen: {
    label: "Đứng yên >3 ngày",
    hint: "Vẫn ở 'mới'/'đang gọi' sau 3 ngày — không chốt, không bỏ, không hẹn lại",
    cond: () => [
      sql`${leads.status} in ('moi','dang_goi')`,
      trongLuongGoiSql,
      sql`${leads.createdAt} < now() - interval '3 days'`,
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
  chia: leads.assignedAt,
  chot: leads.closedAt,
  giao: leads.deliveredAt,
  hen: leads.henLaiAt,
};

export const DATE_FIELD_LABEL: Record<string, string> = {
  tao: "Ngày tạo",
  chia: "Ngày chia",
  chot: "Ngày chốt",
  giao: "Ngày giao",
  hen: "Ngày hẹn gọi lại",
  // "ghichu" KHÔNG phải cột của lead — nó lọc theo NGÀY CÓ HOẠT ĐỘNG/GHI CHÚ (xem
  // buildLeadConditions xử lý riêng). Để trong LABEL để hiện ở ô chọn, KHÔNG cho vào
  // DATE_FIELDS (nếu không sẽ bị đưa cho Drizzle như một cột và gây lỗi).
  ghichu: "Ngày ghi chú / hoạt động",
  /**
   * GHI CHÚ GẦN NHẤT (14/09/2026 — chị QL: "lọc ghi chú gần nhất").
   *
   * Khác `ghichu` ở chỗ: `ghichu` = có BẤT KỲ hoạt động nào trong khoảng; còn đây là
   * lần ghi chú CUỐI CÙNG rơi vào khoảng. Dùng để tìm khách "lần cuối được ghi chú là
   * tuần trước, từ đó im" — `ghichu` không trả lời được câu đó vì khách vừa có thêm
   * ghi chú hôm nay vẫn khớp "tuần trước".
   */
  ghichu_cuoi: "Ghi chú gần nhất",
};

export type QuickFilterKey = keyof typeof QUICK_FILTERS;

export const QUICK_FILTER_KEYS = Object.keys(QUICK_FILTERS) as QuickFilterKey[];

export function isQuickFilter(v: unknown): v is QuickFilterKey {
  // `in` cũng đúng với KHÓA KẾ THỪA từ Object.prototype: `"toString" in QUICK_FILTERS`
  // trả true, rồi `QUICK_FILTERS.toString.cond()` nổ → /leads?quick=toString ra lỗi 500.
  // `Object.hasOwn` chỉ nhận khóa do chính object khai báo.
  return typeof v === "string" && Object.hasOwn(QUICK_FILTERS, v);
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
    const existsWork = coHoatDongSql();
    conds.push(f.act === "none" ? sql`not ${existsWork}` : existsWork);
  }
  // Nguồn lead — để mở đúng danh sách khi bấm số trên /reports/speed (trang đó chỉ tính
  // lead landing). Không có bộ lọc này thì bấm vào "23 lead bỏ trống" ra 45 dòng.
  // `landing` GỒM cả lead nạp từ CSV Sheet cũ (lead quảng cáo thật) — xem `lead-source.ts`.
  if (f.src) {
    const nguon = nguonLeadCond(f.src);
    if (nguon) conds.push(nguon);
  }
  // THẺ KHÁCH — mảng text[] chứa đúng thẻ (so khớp nguyên văn, cùng bộ nhãn chung).
  if (f.nhan && f.nhan.trim()) {
    conds.push(sql`${leads.nhan} @> array[${f.nhan.trim()}]::text[]`);
  }
  // HẠNG KHÁCH (18/09/2026) — cột cache do cron đêm + đơn kết thúc điền. Lead chưa tính
  // (null) là "tiềm năng" — không để lọt khỏi bộ lọc đó.
  // 28/09/2026: hạng tính trên MỌI đơn của khách → chỉ admin lọc được (lọc = đọc gián tiếp
  // lịch sử mua của người khác, xem lib/pham-vi-don.ts).
  if (isHangKhach(f.hang) && (viewer.role === "admin" || viewer.role === "ql")) {
    conds.push(
      f.hang === "tiem_nang"
        ? sql`coalesce(${leads.hangKhach}, 'tiem_nang') = 'tiem_nang'`
        : eq(leads.hangKhach, f.hang),
    );
  }
  if (f.dtype === "ghichu_cuoi") {
    // GHI CHÚ GẦN NHẤT trong khoảng: max(created_at) của ghi chú do NGƯỜI viết — ghi chú
    // tay HOẶC ghi chú chăm sóc (14/09/2026, khớp dòng "ghi chú gần nhất" trên card).
    // Khách chưa có ghi chú nào thì max = null → không khớp, tự rơi ra.
    const dFrom = f.from ? dayStart(f.from) : null;
    const dTo = f.to ? dayEnd(f.to) : null;
    if (dFrom || dTo) {
      const cuoi = sql`(select max(la.created_at) from lead_activities la where la.lead_id = ${leads.id} and la.user_id is not null and la.type in ('note','cham_soc'))`;
      if (dFrom) conds.push(sql`${cuoi} >= ${dFrom}`);
      if (dTo) conds.push(sql`${cuoi} <= ${dTo}`);
    }
  } else if (f.dtype === "ghichu") {
    // NGÀY GHI CHÚ / HOẠT ĐỘNG: lead có hoạt động THẬT (user_id not null) trong khoảng.
    // QL cần soi "ai được ghi chú/gọi trong tuần này" — không phải ngày của cột lead.
    const dFrom = f.from ? dayStart(f.from) : null;
    const dTo = f.to ? dayEnd(f.to) : null;
    if (dFrom || dTo) {
      const khoang: SQL[] = [];
      if (dFrom) khoang.push(sql`la.created_at >= ${dFrom}`);
      if (dTo) khoang.push(sql`la.created_at <= ${dTo}`);
      conds.push(
        sql`exists (select 1 from lead_activities la where la.lead_id = ${leads.id} and la.user_id is not null and la.type in ('goi','note','doi_trang_thai','cham_soc','len_don','tai_mua') and ${sql.join(khoang, sql` and `)})`,
      );
    }
  } else {
    // from/to áp cho LOẠI NGÀY đang chọn — QL hay cần "chốt trong tháng" hoặc "đến hẹn
    // tuần này", không chỉ ngày tạo. Mặc định giữ nguyên hành vi cũ: ngày tạo.
    // Cùng bẫy khóa kế thừa: `?dtype=toString` làm `DATE_FIELDS["toString"]` trả về HÀM
    // của Object.prototype (không phải undefined), rồi đưa hàm đó cho Drizzle làm cột → 500.
    const cotNgay =
      f.dtype && Object.hasOwn(DATE_FIELDS, f.dtype)
        ? (DATE_FIELDS[f.dtype] ?? leads.createdAt)
        : leads.createdAt;
    if (f.from) {
      const d = dayStart(f.from);
      if (d) conds.push(gte(cotNgay, d));
    }
    if (f.to) {
      const d = dayEnd(f.to);
      if (d) conds.push(lte(cotNgay, d));
    }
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

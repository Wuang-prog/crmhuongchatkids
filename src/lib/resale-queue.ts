/**
 * Hàng chờ chia resale — LOGIC THUẦN (không DB, không server-only) để test được bằng
 * vitest: chuẩn hoá tham số lọc/sắp xếp/phân trang, giới hạn lô chia, và 2 helper làm
 * sạch dữ liệu hiển thị (tách mã import khỏi tên khách, bỏ SĐT lặp trong địa chỉ).
 *
 * Vì sao cần: ROAS đơn đầu < 1 → lãi nằm ở khách MUA LẠI. 3.6k khách đã nhận hàng chưa
 * ai chăm, trung vị 49 ngày mới được chia. QL phải chia được HÀNG LOẠT theo tệp (đã giao
 * trong kỳ / đã mua ≥N đơn / giá trị tích luỹ) chứ không phải bấm từng số.
 */

/** Trần 1 lệnh chia — trùng với MAX_BATCH của /api/leads/assign-resale. */
export const MAX_ASSIGN_BATCH = 200;

/** Số thẻ mỗi trang hàng chờ. Trước đây render 300 thẻ/lần → 7.223 DOM node, 2,2s trên 4G. */
export const RESALE_PAGE_SIZE = 28;

export type ResaleSort = "recent" | "orders" | "stale";

export const RESALE_SORT_OPTIONS: { value: ResaleSort; label: string }[] = [
  { value: "recent", label: "Mua gần nhất trước" },
  { value: "orders", label: "Mua nhiều đơn nhất trước" },
  { value: "stale", label: "Lâu chưa chăm nhất trước" },
];

export function parseResaleSort(v: unknown): ResaleSort {
  return RESALE_SORT_OPTIONS.some((o) => o.value === v)
    ? (v as ResaleSort)
    : "recent";
}

/** Lọc theo số đơn đã mua. 0 = mọi khách (kể cả khách chưa có vận đơn nào trong CRM). */
export const MIN_ORDER_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Mọi số đơn" },
  { value: 2, label: "Đã mua ≥ 2 đơn" },
  { value: 3, label: "Đã mua ≥ 3 đơn" },
  { value: 5, label: "Đã mua ≥ 5 đơn" },
];

export function parseMinOrders(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const i = Math.trunc(n);
  // Kẹp trần 50: người dùng sửa URL tay không tạo được truy vấn vô nghĩa.
  return i < 0 ? 0 : i > 50 ? 50 : i;
}

/** Lọc theo giá trị tích luỹ (tổng COD mọi vận đơn của khách), VND. */
export const MIN_VALUE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Mọi giá trị" },
  { value: 1_000_000, label: "Tích luỹ ≥ 1 triệu" },
  { value: 3_000_000, label: "Tích luỹ ≥ 3 triệu" },
  { value: 5_000_000, label: "Tích luỹ ≥ 5 triệu" },
  { value: 10_000_000, label: "Tích luỹ ≥ 10 triệu" },
];

export function parseMinValue(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Trần 10 tỷ — cùng tinh thần MAX_MONEY_VND: gõ thừa số 0 không thành bộ lọc rỗng câm.
  return Math.min(Math.trunc(n), 10_000_000_000);
}

export function parsePage(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.trunc(n) : 1;
}

/** Phân trang: kẹp `page` vào [1, totalPages] và trả offset/limit cho SQL. */
export function paginate(
  total: number,
  page: number,
  pageSize = RESALE_PAGE_SIZE,
): { page: number; totalPages: number; offset: number; limit: number } {
  const totalPages = Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
  const p = Math.min(Math.max(1, Math.trunc(page) || 1), totalPages);
  return { page: p, totalPages, offset: (p - 1) * pageSize, limit: pageSize };
}

/**
 * Chuẩn hoá danh sách lead id nhận từ client cho lệnh chia hàng loạt.
 * Trả `null` khi dữ liệu không hợp lệ (không phải mảng / rỗng / có phần tử không phải
 * số nguyên dương) — route trả 400. Trùng id bị gộp TRƯỚC khi đếm trần, nếu không
 * client gửi 400 id trùng nhau vẫn lọt qua trần 200.
 */
export function normalizeLeadIds(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (!raw.every((id) => Number.isInteger(id) && (id as number) > 0)) return null;
  return [...new Set(raw as number[])];
}

/** Quá trần 1 lệnh chia chưa? (tách riêng để lỗi trả về phân biệt được với sai định dạng) */
export function exceedsAssignBatch(ids: number[]): boolean {
  return ids.length > MAX_ASSIGN_BATCH;
}

/* ------------------------------------------------------------------ */
/* Mốc thời gian giờ VN (cùng nguyên tắc múi giờ với src/lib/format.ts) */
/* ------------------------------------------------------------------ */

/** "YYYY-MM-DD" → 00:00 ngày đó giờ VN. Chuỗi rỗng/sai → null (không lọc). */
export function vnDayStartOf(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** "YYYY-MM-DD" → 23:59:59.999 ngày đó giờ VN. */
export function vnDayEndOf(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** "YYYY-MM" → [00:00 mùng 1, 23:59:59.999 ngày cuối tháng] giờ VN. Sai định dạng → null. */
export function vnMonthRange(mon?: string | null): { from: Date; to: Date } | null {
  if (!mon || !/^\d{4}-\d{2}$/.test(mon)) return null;
  const [y, m] = mon.split("-").map(Number);
  if (m < 1 || m > 12) return null;
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const from = new Date(`${mon}-01T00:00:00+07:00`);
  const next = new Date(
    `${nextY}-${String(nextM).padStart(2, "0")}-01T00:00:00+07:00`,
  );
  return { from, to: new Date(next.getTime() - 1) };
}

/** "2026-06" → "Tháng 6/2026". */
export function monthLabel(mon: string): string {
  const [y, m] = mon.split("-");
  return `Tháng ${Number(m)}/${y}`;
}

/* ------------------------------------------------------------------ */
/* Làm sạch dữ liệu hiển thị                                           */
/* ------------------------------------------------------------------ */

// Mã import từ Sheet cũ đứng ĐẦU tên: "KT07.231/6", "cs05.40.08.cskh", "CSM07.39/3".
// = 2-4 chữ cái + 2 số + ít nhất 1 nhóm ".nn" hoặc "/nn" (+ hậu tố chữ kiểu ".cskh").
const IMPORT_CODE_RE =
  /^([A-Za-z]{2,4}\d{1,2}(?:[./]\d{1,3})+(?:\.[A-Za-z]{2,6})?)\s*/;

// Nhãn kênh dính sau mã: "ads cũ", "ads mới", "CSKH", và tiền tố "KH:" / "Kh :".
// "KH" BẮT BUỘC có dấu hai chấm/chấm — nếu không, tên thật "Khổng Thu" sẽ bị ăn mất.
// ⚠️ KHÔNG dùng `\b` sau chữ có dấu: "cũ" kết thúc bằng `ũ` — JS coi là ký tự KHÔNG
// phải word nên `\b` không bao giờ khớp và nhãn "ads cũ" lọt vào tên khách. Dùng lookahead.
const CHANNEL_TAG_RES: RegExp[] = [
  /^ads\s+(?:c[ũu]|m[ớo]i)(?=\s|$)[\s:.\-]*/i,
  /^cskh(?=\s|$|[:.\-])[\s:.\-]*/i,
  /^kh\s*[:.]\s*/i,
  /^[-–—]\s*/,
];

/**
 * Tách MÃ IMPORT khỏi TÊN KHÁCH: "cs05.40.08.cskh KH:Quý Tống" → mã "cs05.40.08.cskh",
 * tên "Quý Tống". QL/resale cần đọc TÊN, mã chỉ để đối chiếu Sheet cũ.
 *
 * An toàn: nếu cắt xong KHÔNG còn tên (vd "KM08.29/01 CSKH") thì trả nguyên chuỗi làm
 * tên và code = null — thà hiện mã còn hơn hiện thẻ trống không biết là ai.
 */
export function splitImportCode(raw: string | null | undefined): {
  code: string | null;
  name: string;
} {
  const s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return { code: null, name: "" };
  const m = IMPORT_CODE_RE.exec(s);
  if (!m) return { code: null, name: s };

  let rest = s.slice(m[0].length);
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of CHANNEL_TAG_RES) {
      const t = rest.replace(re, "");
      if (t !== rest) {
        rest = t;
        changed = true;
      }
    }
  }
  rest = rest.trim();
  if (!rest) return { code: null, name: s };
  return { code: m[1], name: rest };
}

/** SĐT về dạng so sánh được: bỏ ký tự lạ, 84… → 0… (khớp cách normPhone của hệ). */
function normDigits(s: string): string {
  const d = s.replace(/\D/g, "");
  if (d.startsWith("84") && d.length >= 10) return "0" + d.slice(2);
  return d;
}

// Cụm số điện thoại trong địa chỉ: bắt đầu bằng số (hoặc +84), ≥9 chữ số, cho phép
// khoảng trắng/chấm/gạch/ngoặc xen giữa. Số nhà "1181/2/5" KHÔNG khớp (dấu "/" không nằm
// trong tập ký tự nối) nên địa chỉ thật không bị cắt nhầm.
const PHONE_IN_TEXT_RE = /\+?\d[\d\s.\-()]{7,}\d/g;

/**
 * Bỏ SĐT bị lặp lại trong trường địa chỉ ("… Nghệ An - 0971577268", "…Hải Phòng(0933162225)").
 * CHỈ xoá cụm số TRÙNG ĐÚNG SĐT của lead — không đụng số nhà, không đoán mò số lạ.
 */
export function stripPhoneFromAddress(
  address: string | null | undefined,
  phone: string | null | undefined,
): string {
  const addr = address ?? "";
  const target = normDigits(phone ?? "");
  if (!addr || target.length < 9) return addr.trim();

  const cleaned = addr.replace(PHONE_IN_TEXT_RE, (hit) =>
    normDigits(hit) === target ? " " : hit,
  );
  if (cleaned === addr) return addr.trim();

  return (
    cleaned
      // dọn ngoặc rỗng + dấu ngăn cách mồ côi do vừa cắt số ra
      .replace(/\(\s*\)/g, " ")
      .replace(/[ \t]+/g, " ")
      .split("\n")
      .map((line) => line.replace(/^\s*[-–—:,.]+\s*|\s*[-–—:,]+\s*$/g, "").trim())
      .filter((line) => line.length > 0)
      .join("\n")
      .trim()
  );
}

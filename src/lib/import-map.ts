// Helper thuần (client + server dùng chung) cho import CSV từ Google Sheet cũ.
// KHÔNG import server-only / react ở đây.
import { normalizePhone } from "./phone";

export const CRM_FIELDS = [
  "name",
  "phone",
  "address",
  "product",
  "qty",
  "value",
  "status",
  "realValue",
  "note",
  "timestamp",
] as const;
export type CrmField = (typeof CRM_FIELDS)[number];

export const FIELD_LABELS: Record<CrmField, string> = {
  name: "Tên khách",
  phone: "SĐT",
  address: "Địa chỉ",
  product: "Sản phẩm",
  qty: "Số lượng",
  value: "Giá trị",
  status: "Trạng thái",
  realValue: "Giá trị thật (đã chốt)",
  note: "Ghi chú",
  timestamp: "Ngày tạo (gốc)",
};

export const REQUIRED_FIELDS: CrmField[] = ["name", "phone"];

const ALIASES: Record<CrmField, string[]> = {
  name: ["name", "hoten", "hovaten", "ten", "tenkhach", "khachhang", "fullname", "customer"],
  phone: ["phone", "sdt", "sodienthoai", "dienthoai", "mobile", "tel", "phonenumber"],
  address: ["address", "diachi", "diachikhachhang"],
  product: ["product", "sanpham", "mathang", "goi"],
  qty: ["qty", "quantity", "soluong", "sl"],
  value: ["value", "giatri", "gia", "amount", "tongtien", "thanhtien"],
  status: ["status", "trangthai", "tinhtrang"],
  realValue: ["realvalue", "giatrithat", "doanhthu", "revenue", "giatrichot"],
  note: ["note", "notes", "ghichu", "ghichep"],
  timestamp: ["timestamp", "createdat", "created", "thoigian", "ngaytao", "date", "ngay"],
};

export function normalizeHeader(h: string): string {
  return (h || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯđ]/g, (m) => (m === "đ" ? "d" : ""))
    .replace(/[^a-z0-9]/g, "");
}

/** Tự nhận diện mapping CRM-field -> tên cột CSV theo header (khớp chính xác alias). */
export function autoDetectMapping(headers: string[]): Record<CrmField, string> {
  const norm = headers.map((h) => ({ raw: h, n: normalizeHeader(h) }));
  const out = {} as Record<CrmField, string>;
  for (const field of CRM_FIELDS) {
    const aliases = ALIASES[field];
    const hit = norm.find((h) => aliases.includes(h.n));
    out[field] = hit ? hit.raw : "";
  }
  return out;
}

export type ImportStatus =
  | "cho_chia"
  | "moi"
  | "dang_goi"
  | "hen_lai"
  | "chot"
  | "len_don"
  | "bo";

const STATUS_MAP: Record<string, ImportStatus> = {
  // giá trị hệ cũ
  new: "cho_chia",
  hen_lai: "hen_lai",
  henlai: "hen_lai",
  tu_choi: "bo",
  tuchoi: "bo",
  khong_nghe: "cho_chia",
  khongnghe: "cho_chia",
  chot: "chot",
  bo: "bo",
  // giá trị đã trùng hệ mới
  cho_chia: "cho_chia",
  chochia: "cho_chia",
  moi: "moi",
  dang_goi: "dang_goi",
  danggoi: "dang_goi",
  len_don: "len_don",
  lendon: "len_don",
};

/** Map trạng thái cũ -> mới. Không rõ / rỗng -> cho_chia (để QL chia lại). */
export function mapStatus(raw: string): ImportStatus {
  const key = normalizeHeader(raw);
  return STATUS_MAP[key] ?? STATUS_MAP[raw?.toLowerCase?.().trim()] ?? "cho_chia";
}

/** Raw status có nằm trong STATUS_MAP không (rỗng = cố ý cho_chia, coi là biết).
 *  Dùng cho dry-run cảnh báo status KHÔNG map (lead đã chốt có thể bị hạ hàng chờ). */
export function isStatusKnown(raw: string): boolean {
  const t = (raw || "").trim();
  if (!t) return true;
  return normalizeHeader(t) in STATUS_MAP || t.toLowerCase() in STATUS_MAP;
}

const INT4_MAX = 2_147_483_647;

/**
 * Parse ngày từ CSV Sheet theo NGUYÊN TẮC múi giờ:
 * - chuỗi có nhãn (Z hoặc ±HH:MM) → theo nhãn.
 * - chuỗi TRẦN (không nhãn, vd "2026-07-10 09:15:00") → coi là Asia/Ho_Chi_Minh (+07:00).
 * Trả về ISO (UTC) hoặc null nếu không parse được.
 */
export function parseSheetDate(raw: string): string | null {
  const s = (raw || "").trim();
  if (!s) return null;

  // Đã có nhãn tz (Z / ±HH:MM) → tin theo nhãn.
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  const mk = (
    y: string,
    mo: string,
    d: string,
    h = "0",
    mi = "0",
    se = "0",
  ): string | null => {
    const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}T${h.padStart(2, "0")}:${mi.padStart(2, "0")}:${se.padStart(2, "0")}+07:00`;
    const dt = new Date(iso);
    return isNaN(dt.getTime()) ? null : dt.toISOString();
  };

  // dd/mm/yyyy hoặc dd-mm-yyyy [ HH:mm[:ss]] — định dạng VN phổ biến (Google Form/Sheet).
  const dmy = s.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (dmy) return mk(dmy[3], dmy[2], dmy[1], dmy[4], dmy[5], dmy[6]);

  // yyyy-mm-dd [ HH:mm[:ss]] trần (kể cả ngày-only) → coi là +07:00.
  const ymd = s.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (ymd) return mk(ymd[1], ymd[2], ymd[3], ymd[4], ymd[5], ymd[6]);

  return null;
}

export function parseIntLoose(
  v: unknown,
  max = Number.MAX_SAFE_INTEGER,
): number | null {
  if (v === null || v === undefined) return null;
  const digits = String(v).replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n <= max ? n : null;
}

export type MappedLead = {
  name: string;
  phone: string;
  address: string | null;
  product: string | null;
  qty: number | null;
  value: number | null;
  status: ImportStatus;
  realValue: number | null;
  note: string | null;
  createdAt: string | null; // ISO hoặc null (dùng now)
  sourceMeta: Record<string, unknown>;
};

/**
 * Biến 1 dòng CSV (object header->value) + mapping thành lead.
 * Cột không map vào field CRM nào -> gộp nguyên vào source_meta.
 * Trả về { ok, lead } hoặc { ok:false, error } khi thiếu name/phone.
 */
export function transformRow(
  row: Record<string, string>,
  mapping: Record<CrmField, string>,
): { ok: true; lead: MappedLead } | { ok: false; error: string } {
  const get = (field: CrmField) => {
    const col = mapping[field];
    return col && row[col] !== undefined ? String(row[col]).trim() : "";
  };

  const name = get("name");
  const rawPhone = get("phone");
  if (!name) return { ok: false, error: "thiếu tên" };
  if (!rawPhone) return { ok: false, error: "thiếu SĐT" };
  const phone = normalizePhone(rawPhone);

  const mappedCols = new Set(Object.values(mapping).filter(Boolean));
  const sourceMeta: Record<string, unknown> = { imported: true, import_source: "sheet" };
  for (const [k, v] of Object.entries(row)) {
    if (!mappedCols.has(k) && v !== undefined && v !== "") sourceMeta[k] = v;
  }

  // Giờ Sheet trần → Asia/Ho_Chi_Minh (không để server UTC hiểu nhầm).
  const createdAt = parseSheetDate(get("timestamp"));

  return {
    ok: true,
    lead: {
      name,
      phone,
      address: get("address") || null,
      product: get("product") || null,
      qty: parseIntLoose(get("qty"), INT4_MAX),
      value: parseIntLoose(get("value")),
      status: mapStatus(get("status")),
      realValue: parseIntLoose(get("realValue")),
      note: get("note") || null,
      createdAt,
      sourceMeta,
    },
  };
}

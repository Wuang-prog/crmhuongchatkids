// VND không có đơn vị lẻ → LÀM TRÒN về đồng nguyên (mặc định Intl hiện tới 3 số
// thập phân, gây "347.787,338đ" với giá trị tính toán như CPL/CPA). vi-VN: chấm =
// nghìn, phẩy = thập phân — nhất quán toàn app qua formatMoney/formatMoneyCompact.
const moneyFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

export function formatMoney(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return `${moneyFmt.format(v)} ₫`;
}

/** "6.96" → "6,96"; "2.50" → "2,5"; "1.00" → "1". Dấu thập phân kiểu VN là PHẨY. */
function decVn(v: number, digits: number): string {
  return v
    .toFixed(digits)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

/**
 * Số tiền RÚT GỌN cho ô hẹp (thẻ KPI trên điện thoại, trục biểu đồ, card kanban).
 * Mốc tỷ giữ 2 chữ số thập phân: doanh số 12 tháng 6.956.284.426 ₫ phải đọc được là
 * "6,96 tỷ" — làm tròn 1 chữ số thành "7 tỷ" là mất 44 triệu, còn in đủ 13 chữ số thì
 * thẻ KPI cắt cụt thành "6.956.284.42".
 */
export function formatMoneyCompact(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  if (Math.abs(v) >= 1_000_000_000) return `${decVn(v / 1_000_000_000, 2)} tỷ`;
  if (Math.abs(v) >= 1_000_000) return `${decVn(v / 1_000_000, 1)} tr`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}k`;
  return moneyFmt.format(v);
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

// CSV: "YYYY-MM-DD HH:mm:ss" theo giờ VN (sv-SE cho định dạng ISO-like, dễ sort trong Excel)
const csvDateFmt = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatCsvDateTime(
  d: Date | string | null | undefined,
): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "";
  return csvDateFmt.format(date);
}

export function timeAgo(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "vừa xong";
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return formatDate(date);
}

const vnDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
});

/** "YYYY-MM-DD" theo giờ VN. */
export function vnDateString(d = new Date()): string {
  return vnDateFmt.format(d);
}

/** 00:00 hôm nay theo giờ VN. */
export function vnDayStart(): Date {
  return new Date(`${vnDateString()}T00:00:00+07:00`);
}

/** 23:59:59.999 hôm nay theo giờ VN (dùng cho "hôm nay cần chăm"). */
export function vnEndOfToday(): Date {
  return new Date(`${vnDateString()}T23:59:59.999+07:00`);
}

/** 00:00 mùng 1 tháng hiện tại theo giờ VN. */
export function vnMonthStart(): Date {
  return new Date(`${vnDateString().slice(0, 7)}-01T00:00:00+07:00`);
}

/** 00:00 mùng 1 của (tháng hiện tại - n) theo giờ VN. */
export function vnMonthStartAgo(n: number): Date {
  const [y, m] = vnDateString().split("-").map(Number);
  const total = y * 12 + (m - 1) - n;
  const yy = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return new Date(`${yy}-${String(mm).padStart(2, "0")}-01T00:00:00+07:00`);
}

/** 00:00 Thứ 2 của tuần hiện tại theo giờ VN (tuần bắt đầu Thứ 2). */
export function vnWeekStart(): Date {
  const str = vnDateString(); // YYYY-MM-DD theo VN
  const anchor = new Date(`${str}T00:00:00Z`); // mốc UTC để lấy thứ trong tuần của NGÀY LỊCH
  const dow = anchor.getUTCDay(); // 0=CN..6=T7
  const daysFromMon = (dow + 6) % 7; // T2→0, CN→6
  anchor.setUTCDate(anchor.getUTCDate() - daysFromMon);
  return new Date(`${anchor.toISOString().slice(0, 10)}T00:00:00+07:00`);
}

/** 00:00 ngày đầu quý hiện tại theo giờ VN (dương lịch). */
export function vnQuarterStart(): Date {
  const [y, m] = vnDateString().split("-").map(Number);
  const qMonth = Math.floor((m - 1) / 3) * 3 + 1;
  return new Date(`${y}-${String(qMonth).padStart(2, "0")}-01T00:00:00+07:00`);
}

/** 00:00 mùng 1 tháng 1 năm hiện tại theo giờ VN. */
export function vnYearStart(): Date {
  return new Date(`${vnDateString().slice(0, 4)}-01-01T00:00:00+07:00`);
}

export type PeriodKey =
  | "today"
  | "week"
  | "month"
  | "quarter"
  | "year"
  | "custom";

export const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: "today", label: "Hôm nay" },
  { value: "week", label: "Tuần này" },
  { value: "month", label: "Tháng này" },
  { value: "quarter", label: "Quý này" },
  { value: "year", label: "Năm nay" },
  { value: "custom", label: "Tùy chọn" },
];

/** Chuẩn hóa kỳ báo cáo (preset hoặc from/to tùy chọn) → khoảng [from, to] giờ VN. */
export function resolvePeriod(
  period?: string,
  from?: string,
  to?: string,
): { from: Date; to: Date; key: PeriodKey; label: string } {
  const end = vnEndOfToday();
  switch (period) {
    case "today":
      return { from: vnDayStart(), to: end, key: "today", label: "Hôm nay" };
    case "week":
      return { from: vnWeekStart(), to: end, key: "week", label: "Tuần này" };
    case "quarter":
      return {
        from: vnQuarterStart(),
        to: end,
        key: "quarter",
        label: "Quý này",
      };
    case "year":
      return { from: vnYearStart(), to: end, key: "year", label: "Năm nay" };
    case "custom": {
      const f = from ? new Date(`${from}T00:00:00+07:00`) : vnMonthStart();
      const t = to ? new Date(`${to}T23:59:59.999+07:00`) : end;
      return {
        from: isNaN(f.getTime()) ? vnMonthStart() : f,
        to: isNaN(t.getTime()) ? end : t,
        key: "custom",
        label: "Tùy chọn",
      };
    }
    default:
      return { from: vnMonthStart(), to: end, key: "month", label: "Tháng này" };
  }
}

export const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  ql: "Quản lý",
  sale: "Sale",
  resale: "Resale",
  cskh: "CSKH page",
  sale_page: "Sale page",
  ke_toan: "Kế toán",
  kho: "Kho tổng",
  marketing: "Marketing",
};

/**
 * Quy đổi preset kiểu Meta (today/last_7d/...) sang khoảng ngày VN "YYYY-MM-DD"
 * để lọc lead CRM theo cùng khung thời gian đang xem chi tiêu Meta. maximum ->
 * null (không giới hạn). Kế thừa nghiệp vụ presetToDateRange của dashboard cũ.
 */
export function presetToVnRange(
  preset: string,
): { from: string; to: string } | null {
  const today = vnDateString();
  const shift = (n: number) => {
    const [y, m, d] = today.split("-").map(Number);
    const base = new Date(`${today}T00:00:00+07:00`).getTime() + n * 86400_000;
    void y; void m; void d;
    return vnDateString(new Date(base));
  };
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = shift(-1);
      return { from: y, to: y };
    }
    case "last_7d":
      return { from: shift(-6), to: today };
    case "last_14d":
      return { from: shift(-13), to: today };
    case "last_30d":
      return { from: shift(-29), to: today };
    case "this_month":
      return { from: today.slice(0, 8) + "01", to: today };
    case "last_month": {
      const [y, m] = today.split("-").map(Number);
      const total = y * 12 + (m - 1) - 1;
      const ly = Math.floor(total / 12);
      const lm = (total % 12) + 1;
      const lastDay = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
      const mm = String(lm).padStart(2, "0");
      return {
        from: `${ly}-${mm}-01`,
        to: `${ly}-${mm}-${String(lastDay).padStart(2, "0")}`,
      };
    }
    default:
      return null; // maximum / không rõ
  }
}

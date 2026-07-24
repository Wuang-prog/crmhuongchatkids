/** Helper dùng chung giữa đồng bộ COD và import đơn thành công Nhanh. */

/** Chuẩn hoá SĐT VN về dạng 0xxxxxxxxx để khớp (84.. -> 0.., bỏ ký tự lạ). */
export function normPhone(raw: string | null | undefined): string {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("84")) d = "0" + d.slice(2);
  else if (!d.startsWith("0")) d = "0" + d;
  return d;
}

/** "YYYY-MM-DD" theo giờ VN cho 1 Date. */
export function vnDateStr(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** "YYYY-MM-DD [HH:mm:ss]" (giờ VN, naive) -> Date UTC (gắn offset +07:00). */
export function parseVn(s: string | null | undefined, endOfDay = false): Date | null {
  if (!s) return null;
  const t = s.trim();
  if (!t) return null;
  const iso = t.includes(":")
    ? t.replace(" ", "T")
    : `${t}T${endOfDay ? "23:59:59" : "00:00:00"}`;
  const d = new Date(`${iso}+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** Cộng n ngày cho chuỗi "YYYY-MM-DD" (tính ở UTC giữa ngày, an toàn tz). */
export function addDaysStr(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

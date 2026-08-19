/**
 * ── GIỜ HẸN: luôn quy chiếu GIỜ VN, không bao giờ dùng giờ máy ──────────────────────
 * CLAUDE.md: mốc hẹn tính bằng offset +7, KHÔNG dùng `setHours`/`getHours` của máy —
 * máy sale lệch múi giờ (hoặc laptop mang đi công tác) là hẹn sai vài tiếng, khách nhận
 * cuộc gọi lúc nửa đêm hoặc lead trồi lên hàng gọi sai giờ.
 *
 * Tách khỏi component để test được bằng vitest (component "use client" thì không).
 */

const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** Mốc UTC → chuỗi cho `<input datetime-local>`, đọc theo GIỜ VN (+7). */
export function toVnInput(d: string | Date | null): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "";
  return new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 16);
}

/** Chuỗi `<input datetime-local>` (người dùng gõ theo giờ VN) → ISO UTC. */
export function vnInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}+07:00`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Mốc UTC (ms) của `hourVn:00` GIỜ VN trong NGÀY VN hiện tại. */
function vnClockToday(hourVn: number, now: number): number {
  const vn = new Date(now + VN_OFFSET_MS);
  return (
    Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate(), hourVn) -
    VN_OFFSET_MS
  );
}

export type HenPreset = "1h" | "chieu" | "toi" | "mai";

/**
 * Chip hẹn nhanh cạnh ô chọn giờ — 1 chạm thay vì mở lịch native rồi xoay 4 bánh xe.
 * Nhãn CỐ ĐỊNH (không phụ thuộc đồng hồ) để render server/client luôn khớp; mốc thật
 * tính lúc BẤM. Mốc trong ngày đã trôi qua thì tự đẩy sang hôm sau — ô datetime hiện
 * rõ ngày/giờ đã chọn nên sale nhìn thấy ngay, và API chặn mốc quá khứ.
 */
export const HEN_PRESETS: { key: HenPreset; label: string }[] = [
  { key: "1h", label: "+1 giờ" },
  { key: "chieu", label: "Chiều nay 14h" },
  { key: "toi", label: "Tối nay 19h" },
  { key: "mai", label: "Mai 9h" },
];

/** Mốc hẹn của 1 preset, trả về chuỗi cho `<input datetime-local>` (giờ VN). */
export function henPresetInput(kind: HenPreset, now = Date.now()): string {
  if (kind === "1h") return toVnInput(new Date(now + 3_600_000));
  if (kind === "mai") return toVnInput(new Date(vnClockToday(9, now) + DAY_MS));
  let t = vnClockToday(kind === "chieu" ? 14 : 19, now);
  if (t <= now) t += DAY_MS; // đã qua giờ đó hôm nay → hẹn cùng giờ ngày mai
  return toVnInput(new Date(t));
}

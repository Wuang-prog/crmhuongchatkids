/**
 * MỤC 19 — phân loại lead theo TIẾN ĐỘ TƯ VẤN, để sale lọc nhanh còn gì phải làm.
 *
 * ⚠️ File này CỐ Ý thuần (không `server-only`, không import db): component CLIENT
 * (thẻ lọc) dùng chung hằng số + nhãn ở đây. Nếu để chung trong lead-interactions.ts
 * (server-only, có import `pg`) thì client import vào sẽ kéo driver Postgres vào bundle
 * trình duyệt → build lỗi "Can't resolve 'dns'/'fs'".
 *
 * Thứ tự ưu tiên (mỗi lead rơi vào ĐÚNG 1 nhóm):
 *   đã chốt    → chốt/lên đơn rồi, không phải gọi nữa
 *   đã tư vấn  → đã ghi chú nội dung tư vấn
 *   chưa tư vấn→ đã bấm gọi nhưng CHƯA ghi chú (gọi rồi mà chưa có thông tin)
 *   chưa gọi   → chưa bấm gọi lần nào
 */
export const LEAD_CATS = [
  "chua-goi",
  "chua-tv",
  "da-tu-van",
  "da-chot",
] as const;
export type LeadCat = (typeof LEAD_CATS)[number];

export const LEAD_CAT_LABEL: Record<LeadCat, string> = {
  "chua-goi": "Chưa gọi",
  "chua-tv": "Chưa tư vấn",
  "da-tu-van": "Đã tư vấn",
  "da-chot": "Đã chốt",
};

export function leadCategory(
  status: string,
  it?: { callCount?: number; lastNote?: string | null } | null,
): LeadCat {
  if (status === "chot" || status === "len_don") return "da-chot";
  if (it?.lastNote && it.lastNote.trim() !== "") return "da-tu-van";
  if ((it?.callCount ?? 0) > 0) return "chua-tv";
  return "chua-goi";
}

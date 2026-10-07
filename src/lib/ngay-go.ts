/**
 * GÕ NGÀY dd/mm/yyyy — phần THUẦN cho DateField (07/10/2026, test ở ngay-go.test.ts).
 *
 * Lỗi gốc: ô ngày cũ là <input type="date"> của trình duyệt, ẩn chữ đi rồi phủ lớp hiện
 * dd/mm/yyyy. Máy để ngôn ngữ tiếng Anh thì ô gốc nhận THÁNG/NGÀY: gõ "01/10/2026" ra
 * 10/01, gõ "25/09/2026" thì không hợp lệ → ô trống → bấm Lọc không lọc gì (chủ báo ở tab
 * Sale & CSKH). Nay gõ thẳng chữ dd/mm/yyyy, tự tách ở đây — không phụ thuộc ngôn ngữ máy.
 */

/** Chuỗi gõ → dạng dd/mm/yyyy đang gõ dở (tự chèn "/", tối đa 8 chữ số). */
export function dinhDangGo(raw: string): string {
  const so = raw.replace(/\D/g, "").slice(0, 8);
  if (so.length <= 2) return so;
  if (so.length <= 4) return `${so.slice(0, 2)}/${so.slice(2)}`;
  return `${so.slice(0, 2)}/${so.slice(2, 4)}/${so.slice(4)}`;
}

/** "dd/mm/yyyy" (cho phép 1 chữ số ngày/tháng, dấu / - .) → "yyyy-mm-dd"; null nếu chưa đủ / sai ngày. */
export function isoTuGo(go: string): string | null {
  const m = go.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1) return null;
  const soNgay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (d > soNgay) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "yyyy-mm-dd" → "dd/mm/yyyy"; chuỗi lạ → "". */
export function goTuIso(iso: string | undefined | null): string {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

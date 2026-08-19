/**
 * KHOẢNG THỜI GIAN CỦA MỘT THÁNG THEO GIỜ VIỆT NAM, từ chuỗi "YYYY-MM".
 *
 * Tách riêng + có test vì đã sai một lần và sai kiểu không ai nhìn ra:
 * `new Date("2026-08-01T00:00:00+07:00")` là 2026-07-31T17:00Z, nên `getUTCMonth()`
 * trả về THÁNG 7. Cộng 1 tưởng ra tháng 9 nhưng thực tế ra tháng 8, và mốc cuối rơi
 * vào 31/07 16:59Z — kết thúc TRƯỚC lúc bắt đầu. Truy vấn không bao giờ khớp dòng nào,
 * trong khi ô chọn tháng vẫn hiện "08/2026 (412)" nên trông như "tháng này không có
 * khách" chứ không như một lỗi.
 */
const GIO_VN = "+07:00";

/** Đầu tháng (00:00:00.000 giờ VN). */
export function dauThangVn(thang: string): Date | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(thang)) return null;
  return new Date(`${thang}-01T00:00:00.000${GIO_VN}`);
}

/** Cuối tháng (23:59:59.999 giờ VN) = đầu tháng kế tiếp − 1ms. */
export function cuoiThangVn(thang: string): Date | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(thang)) return null;
  const [y, m] = thang.split("-").map(Number);
  const yTiep = m === 12 ? y + 1 : y;
  const mTiep = m === 12 ? 1 : m + 1;
  const dauThangSau = new Date(
    `${yTiep}-${String(mTiep).padStart(2, "0")}-01T00:00:00.000${GIO_VN}`,
  );
  return new Date(dauThangSau.getTime() - 1);
}

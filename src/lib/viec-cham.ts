// LỊCH CHĂM SAU GIAO HÀNG — D3 · D7 · D15 · D30 · D45 · D60 (29/09/2026: chủ đổi từ 3/5/7/15
// sang 6 mốc; bỏ mốc 5 — việc mốc 5 đã sinh giữ trong CSDL nhưng không hiện; mốc 30 hiện lại).
//
// Vì sao phải có: 13/08/2026 đo trên dữ liệu thật — 4.412 khách đã nhận hàng, chỉ 13
// khách có hẹn chăm (và cả 13 hẹn đó đều đã quá hạn 7-30 ngày). Ô "hẹn chăm sóc" đặt
// tay chỉ giữ được MỘT mốc: chăm xong phải nhớ gõ hẹn kế tiếp, quên là mất dấu vĩnh
// viễn. Nên gần như không ai được chăm lại, tỉ lệ tái mua chỉ 7,0%.
//
// File này CỐ TÌNH không import db: toàn hàm thuần để test được từng mốc.
// Phần đọc/ghi CSDL nằm ở viec-cham-sinh.ts.

const GIO_VN = "+07:00";
const MOT_NGAY_MS = 86_400_000;

/** Mốc chăm tính từ NGÀY GIAO THÀNH CÔNG (không phải ngày lên đơn). */
export const MOC_CHAM = [3, 7, 15, 30, 45, 60] as const;
export type MocCham = (typeof MOC_CHAM)[number];

/** Việc cần làm ở từng mốc — hiện thẳng cho người gọi, khỏi phải tự nghĩ kịch bản. */
export const NHAN_MOC: Record<MocCham, string> = {
  3: "Hỏi đã nhận hàng chưa, hướng dẫn dùng đúng liều",
  7: "Bé có hợp không, chốt cảm nhận tuần đầu, dặn dùng đều",
  15: "Hỏi tiến triển, vướng mắc, nhắc sắp hết thì báo trước",
  30: "Đánh giá sau 1 tháng, sắp hết hàng — mời dùng tiếp liệu trình",
  45: "Hỏi đã dùng hết chưa, nhắc tái mua + ưu đãi hạng thành viên",
  60: "Tổng kết 2 tháng, mời liệu trình dài / sản phẩm đi kèm",
};

/**
 * Cửa sổ ân hạn (ngày): mốc quá hạn lâu hơn ngần này thì THÔI, không sinh việc nữa.
 *
 * Vì sao phải có: 3.875 khách đã giao trên 30 ngày. Không chặn thì lần chạy đầu đẻ ra
 * gần 20.000 việc quá hạn từ đời nào — đúng kiểu danh sách dài đến mức không ai đụng
 * vào, y như 195 lead treo trên bảng điều khiển. Khách cũ cần một đợt mời mua lại
 * riêng, không phải nhồi vào lịch chăm hằng ngày.
 *
 * Đổi lại, ân hạn 7 ngày còn là lưới an toàn: cron chết vài ngày rồi sống lại vẫn bù
 * đủ mốc, không mất khách nào.
 */
export const AN_HAN_NGAY = 7;

/** Ngày theo lịch Việt Nam (YYYY-MM-DD). VN không có giờ mùa hè nên cộng thẳng 7 tiếng. */
function ngayVn(d: Date): string {
  return new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** 08:00 giờ VN của đúng ngày chứa `d`. */
function luc8hVn(d: Date): Date {
  return new Date(`${ngayVn(d)}T08:00:00.000${GIO_VN}`);
}

/**
 * Hạn của một mốc = ngày giao + N ngày, chốt lúc 08:00 giờ VN.
 *
 * Vì sao ghim 08:00 mà không giữ nguyên giờ giao: đơn giao lúc 21h thì mốc 3 ngày rơi
 * vào 21h — việc chăm hiện ra lúc đã hết giờ làm, sang hôm sau thành "quá hạn" oan.
 */
export function hanMoc(deliveredAt: Date, moc: MocCham): Date {
  return luc8hVn(new Date(deliveredAt.getTime() + moc * MOT_NGAY_MS));
}

/**
 * Các mốc CẦN sinh việc cho một khách tại thời điểm `bayGio`.
 * Chỉ lấy mốc đã tới hạn VÀ còn trong cửa sổ ân hạn.
 *
 * @param daCo  các mốc đã có việc rồi (mọi trạng thái) — tránh sinh trùng.
 */
export function mocCanSinh(
  deliveredAt: Date,
  bayGio: Date,
  opts: { daCo?: ReadonlySet<number>; anHanNgay?: number } = {},
): MocCham[] {
  const daCo = opts.daCo ?? new Set<number>();
  const anHan = opts.anHanNgay ?? AN_HAN_NGAY;
  const t = bayGio.getTime();
  // Mép ân hạn cũng ghim 08:00 giống hạn của mốc. Nếu lấy thẳng `bayGio - N ngày` thì
  // ân hạn thật co giãn theo GIỜ cron chạy (chạy 10h thì mốc đến hạn đúng 7 ngày trước
  // lúc 08:00 bị rớt) — đổi giờ cron là đổi luôn hành vi, rất khó lần ra.
  const somNhat = luc8hVn(new Date(t - anHan * MOT_NGAY_MS)).getTime();
  return MOC_CHAM.filter((m) => {
    if (daCo.has(m)) return false;
    const han = hanMoc(deliveredAt, m).getTime();
    return han <= t && han >= somNhat;
  });
}

/**
 * Mốc xa nhất còn có thể sinh việc, tính ngược ra khoảng ngày giao cần quét.
 * Dùng để cron chỉ đọc phần lead liên quan thay vì cả 4.412 khách.
 */
export function ngayGiaoSomNhatCanQuet(bayGio: Date, anHanNgay = AN_HAN_NGAY): Date {
  const xa = MOC_CHAM[MOC_CHAM.length - 1] + anHanNgay + 1;
  return new Date(bayGio.getTime() - xa * MOT_NGAY_MS);
}

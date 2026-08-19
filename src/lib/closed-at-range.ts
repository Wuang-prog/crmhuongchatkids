/**
 * Khoảng ngày chốt hợp lệ cho ĐƠN TÁI MUA: [hôm nay − 60 ngày, HẾT hôm nay giờ VN].
 *
 * Tách riêng khỏi route để test được — vì đúng chỗ này từng chặn nhầm cả buổi sáng
 * mỗi ngày mà không ai phát hiện ra:
 *
 * Giao diện gửi ngày chốt kèm giờ 12:00 TRƯA giờ VN (`${date}T12:00:00+07:00`) để
 * tránh lệch múi giờ khi đổi sang ngày. Trần cũ lại là "thời điểm hiện tại", nên
 * chọn đúng NGÀY HÔM NAY mà bấm lúc 9h sáng thì mốc gửi lên (12h trưa) nằm ở tương
 * lai → bị chặn. Telesale chỉ thấy mã lỗi nên tưởng mình chọn sai ngày.
 *
 * Trần đúng là HẾT NGÀY HÔM NAY theo giờ Việt Nam, không phụ thuộc múi giờ máy chủ.
 */
export const SO_NGAY_LUI_TOI_DA = 60;

const GIO_VN_MS = 7 * 3_600_000;

/** Mốc 23:59:59.999 của "hôm nay" theo giờ VN, trả về epoch ms. */
export function cuoiNgayVnMs(nowMs: number): number {
  const vn = new Date(nowMs + GIO_VN_MS);
  return (
    Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate(), 23, 59, 59, 999) -
    GIO_VN_MS
  );
}

/** Ngày chốt có nằm trong khoảng cho phép không. */
export function ngayChotHopLe(closedAtMs: number, nowMs: number): boolean {
  const tran = cuoiNgayVnMs(nowMs);
  const san = nowMs - SO_NGAY_LUI_TOI_DA * 86_400_000;
  return closedAtMs <= tran && closedAtMs >= san;
}

/**
 * NHÃN KHÁCH HÀNG cho đơn giao (chốt với chị QL 03/08/2026):
 *   • Hà Nội           → "Khách nội"  (nội thành, đi ship nội)
 *   • Mọi tỉnh/TP khác → "Khách tỉnh" (đi hãng vận chuyển, vd J&T)
 *
 * Dùng chung server (đẩy sang Nhanh) + client (hiện trong dialog lên đơn) nên KHÔNG
 * import "server-only".
 */

export const TAG_NOI = "Khách nội";
export const TAG_TINH = "Khách tỉnh";

/** cityId của Hà Nội trên Nhanh (tra 03/08/2026 qua shipping/location type=CITY). */
export const HA_NOI_CITY_ID = 254;

/**
 * Nhãn theo tỉnh/thành. Ưu tiên cityId (chắc chắn); không có id thì đoán theo TÊN —
 * địa chỉ nhập tay/khách import không kèm id vẫn gắn được nhãn.
 * Trả null khi chưa biết tỉnh (chưa chọn) — không đoán bừa.
 */
/** Hãng "Tự vận chuyển" trên Nhanh (ship nội thành). */
export const TU_VAN_CHUYEN_ID = 12;

/**
 * 30/09/2026 — chủ: "chọn vận chuyển JT mà nhãn khách vẫn là KHÁCH NỘI". Nhãn đi theo HÃNG
 * đã chọn: Tự vận chuyển → Khách nội; hãng ngoài (J&T, GHN…) → Khách tỉnh — kể cả địa chỉ Hà
 * Nội (ngoại thành đi J&T). Chưa chọn hãng mới đoán theo tỉnh/thành như cũ.
 */
export function customerTag(
  cityId: number | null | undefined,
  cityName?: string | null,
  carrierId?: number | null,
): typeof TAG_NOI | typeof TAG_TINH | null {
  if (carrierId != null && carrierId > 0) return carrierId === TU_VAN_CHUYEN_ID ? TAG_NOI : TAG_TINH;
  if (cityId != null) return cityId === HA_NOI_CITY_ID ? TAG_NOI : TAG_TINH;
  const ten = (cityName ?? "").trim().toLowerCase();
  if (!ten) return null;
  // "Hà Nội", "TP Hà Nội", "Thành phố Hà Nội", không dấu "ha noi"
  return /h[àa]\s*n[ộo]i/.test(ten) ? TAG_NOI : TAG_TINH;
}

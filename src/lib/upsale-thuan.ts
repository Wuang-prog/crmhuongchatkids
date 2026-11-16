// ════════════════════════════════════════════════════════════════════════════
// UPSALE TRÊN ĐƠN WEB — phần THUẦN (16/11/2026, test ở upsale-thuan.test.ts). Chủ: đơn web sau khi chốt, resale gọi xác minh và
// upsale thêm sản phẩm — vẫn MỘT đơn Nhanh (một kiện, một lần ship, một lần COD) nhưng phải tách hai nguồn để tính lương.
// Cách tách (chủ chọn "đánh dấu từng dòng"): mỗi dòng sản phẩm lúc lên / sửa đơn là "Hàng web" hoặc "Upsale".
//   · tiền upsale = Σ (giá × SL − chiết khấu dòng) của các dòng Upsale; phần web = tiền hàng − tiền upsale;
//   · trên Nhanh: dòng upsale có ghi chú dòng "Upsale – <tên NV>" (products[].description) + nhãn đơn "Upsale" nếu đã tạo;
//   · nguồn đơn Nhanh vẫn là Web cho cả đơn (Nhanh không cho mỗi dòng một nguồn) — tách ở báo cáo CRM.
// ════════════════════════════════════════════════════════════════════════════

/** Tiền tố ghi chú dòng trên Nhanh — đọc lại khi sửa đơn để biết dòng nào là upsale. */
export const MO_TA_UPSALE = "Upsale";

export const moTaDongUpsale = (tenNv: string | null | undefined) => (tenNv ? `${MO_TA_UPSALE} – ${tenNv}` : MO_TA_UPSALE);

/** Ghi chú dòng có phải dòng upsale CRM ghi không. */
export const laMoTaUpsale = (v: unknown) => typeof v === "string" && /^\s*upsale\b/i.test(v);

/**
 * Tiền phần upsale của đơn. `ck[i]` = chiết khấu CẢ DÒNG đã tính ở máy chủ (tinhCkTungDong). Dòng sai số liệu tính 0.
 */
export function tinhTienUpsale(dong: { upsale?: boolean | null; price: number; quantity: number }[], ck: number[]): number {
  let t = 0;
  dong.forEach((d, i) => {
    if (!d.upsale) return;
    const v = Math.round((Number(d.price) || 0) * (Number(d.quantity) || 0) - (Number(ck[i]) || 0));
    if (v > 0) t += v;
  });
  return t;
}

/**
 * Cảnh báo trước khi gửi (chỉ nhắc, không chặn): phần hàng web cao hơn giá trị khách đặt trên web mà không dòng nào đánh dấu
 * upsale → có thể sale quên đánh dấu. Trả số tiền chênh, 0 = không cần nhắc. Cho lệch 1.000đ do làm tròn.
 */
export function chenhChuaDanhDau(v: { tienHangDon: number; tienUpsale: number; tienHangWeb: number | null }): number {
  if (v.tienHangWeb == null || v.tienUpsale > 0) return 0;
  const chenh = v.tienHangDon - v.tienHangWeb;
  return chenh > 1000 ? chenh : 0;
}

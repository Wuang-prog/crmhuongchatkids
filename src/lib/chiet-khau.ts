/**
 * TÍNH CHIẾT KHẤU TỪNG DÒNG SẢN PHẨM — hàm THUẦN, test được, dùng chung cho cả
 * COD xem trước ở màn hình lẫn số gửi Nhanh, để hai bên KHÔNG BAO GIỜ lệch.
 *
 * Chị QL 03/09/2026: "thêm chiết khấu cho từng sản phẩm" + "thêm 1 phần CK tiền nữa".
 * Trước đó chỉ có MỘT ô CK % áp cho cả đơn.
 *
 * ── LUẬT ÁP CK (thứ tự ưu tiên, cố ý đơn giản để sale đoán được kết quả) ──────────
 *  1. Dòng nào có CK RIÊNG thì dùng CK của dòng đó (ưu tiên tiền, rồi tới %).
 *  2. Dòng không có CK riêng thì ăn theo CK % CỦA CẢ ĐƠN (nếu có).
 *  3. CK TIỀN CỦA CẢ ĐƠN cộng thêm lên trên, chia đều theo tỉ lệ phần giá trị CÒN LẠI
 *     của từng dòng; dòng cuối nhận phần dư để TỔNG khớp tuyệt đối (không lệch làm tròn).
 *
 * ── VÌ SAO PHẢI TRẢ VỀ SỐ TIỀN TỪNG DÒNG ─────────────────────────────────────────
 * Nhanh nhận `discount` trên TỪNG dòng và tự tính `totalAmount = price×SL − discount`.
 * Muốn Nhanh hiện NGUYÊN GIÁ + dòng chiết khấu (yêu cầu của chị QL) thì phải gửi đúng
 * kiểu này, không được hạ giá sản phẩm. ⚠️ `discount` GỬI LÊN là tiền giảm CẢ DÒNG,
 * nhưng ĐỌC RA từ Nhanh lại là tiền giảm MỖI ĐƠN VỊ — xem chú thích ở ship-actions.ts.
 */

export type DongTinhCK = {
  /** Đơn giá NGUYÊN (chưa trừ gì). */
  gia: number;
  /** Số lượng. */
  sl: number;
  /** CK riêng của dòng, theo phần trăm (0–100). */
  ckPhanTram?: number | null;
  /** CK riêng của dòng, theo SỐ TIỀN cho CẢ DÒNG. Ưu tiên hơn `ckPhanTram`. */
  ckTien?: number | null;
};

/** Tiền CK của cả một dòng theo %. Làm tròn về số nguyên đồng. */
function theoPhanTram(giaTriDong: number, pct: number): number {
  return pct > 0 ? Math.round((giaTriDong * pct) / 100) : 0;
}

const kep = (v: number, tran: number) => Math.max(0, Math.min(Math.round(v), tran));

/**
 * Trả về SỐ TIỀN CHIẾT KHẤU CỦA TỪNG DÒNG (cùng thứ tự với `dong`).
 *
 * Bảo đảm: mỗi phần tử ≥ 0 và ≤ giá trị dòng đó; tổng ≤ tổng tiền hàng.
 */
export function tinhCkTungDong(
  dong: DongTinhCK[],
  ckPhanTramDon = 0,
  ckTienDon = 0,
): number[] {
  const giaTri = dong.map((d) => Math.max(0, d.gia) * Math.max(0, d.sl));

  // Bước 1 + 2 — CK riêng của dòng, không có thì ăn theo % của đơn.
  const ck = dong.map((d, i) => {
    if (d.ckTien != null && d.ckTien > 0) return kep(d.ckTien, giaTri[i]);
    if (d.ckPhanTram != null && d.ckPhanTram > 0) {
      return kep(theoPhanTram(giaTri[i], d.ckPhanTram), giaTri[i]);
    }
    return kep(theoPhanTram(giaTri[i], ckPhanTramDon), giaTri[i]);
  });

  // Bước 3 — CK TIỀN của cả đơn, rải theo phần giá trị CÒN LẠI của mỗi dòng.
  const conLai = giaTri.map((v, i) => v - ck[i]);
  const tongConLai = conLai.reduce((s, v) => s + v, 0);
  const themTong = kep(ckTienDon, tongConLai);
  if (themTong > 0 && tongConLai > 0) {
    let daRai = 0;
    // Dòng cuối CÙNG nhận phần dư → tổng khớp tuyệt đối, không lệch vài đồng do làm tròn.
    const cuoi = conLai.reduce((iMax, v, i) => (v > conLai[iMax] ? i : iMax), 0);
    for (let i = 0; i < ck.length; i++) {
      if (i === cuoi) continue;
      const phan = Math.min(
        Math.round((themTong * conLai[i]) / tongConLai),
        conLai[i],
      );
      ck[i] += phan;
      daRai += phan;
    }
    ck[cuoi] += Math.min(themTong - daRai, conLai[cuoi]);
  }

  return ck;
}

/** Tổng tiền chiết khấu của cả đơn. */
export function tongCk(
  dong: DongTinhCK[],
  ckPhanTramDon = 0,
  ckTienDon = 0,
): number {
  return tinhCkTungDong(dong, ckPhanTramDon, ckTienDon).reduce((s, v) => s + v, 0);
}

/** CK % hợp lệ: số nguyên 0–90 (trên 90% gần như chắc chắn là gõ nhầm). */
export function ckPhanTramHopLe(v: unknown): boolean {
  return v == null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 90);
}

/** CK tiền hợp lệ: số nguyên ≥ 0. */
export function ckTienHopLe(v: unknown): boolean {
  return v == null || (Number.isInteger(v) && (v as number) >= 0);
}

/**
 * DÒNG SẢN PHẨM của đơn tái mua.
 *
 * Khách mua canxi + D3 trong cùng một lần thì đơn tái mua phải ghi được cả hai. Trước
 * 11/08/2026 chỉ có một ô chữ nên telesale đành ghi một thứ, thứ còn lại mất khỏi báo
 * cáo sản phẩm.
 *
 * Mỗi dòng có GIÁ RIÊNG, không phải chỉ tên: báo cáo /reports/product cộng doanh thu
 * theo từng sản phẩm, nên nếu chỉ biết tên mà không biết giá thì hoặc phải gán trọn giá
 * trị đơn cho cả hai (nhân đôi doanh thu), hoặc chia đều (sai với đơn 2.480.000 +
 * 390.000). Có giá từng dòng mới chia đúng.
 */
export type DongSanPham = { ten: string; sl: number; gia: number };

/** Tổng tiền của các dòng = Σ(số lượng × đơn giá). */
export function tongTien(dong: DongSanPham[]): number {
  return dong.reduce((s, d) => s + Math.max(0, d.sl) * Math.max(0, d.gia), 0);
}

/** Tóm tắt dạng chữ để hiện gọn và để lưu vào cột `product` cũ. */
export function tomTat(dong: DongSanPham[]): string {
  return dong
    .filter((d) => d.ten.trim())
    .map((d) => (d.sl > 1 ? `${d.ten.trim()} ×${d.sl}` : d.ten.trim()))
    .join(" + ");
}

/**
 * Làm sạch dữ liệu client gửi lên. Trả `null` nếu không có dòng nào dùng được —
 * chỗ gọi sẽ quay về cách cũ (một ô chữ) thay vì lưu mảng rỗng.
 */
export function chuanHoaDong(raw: unknown): DongSanPham[] | null {
  if (!Array.isArray(raw)) return null;
  const ra: DongSanPham[] = [];
  for (const x of raw.slice(0, 20)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const ten = String(o.ten ?? "").trim().slice(0, 200);
    if (!ten) continue;
    const sl = Math.trunc(Number(o.sl));
    const gia = Math.trunc(Number(o.gia));
    if (!Number.isFinite(sl) || sl <= 0) continue;
    if (!Number.isFinite(gia) || gia < 0) continue;
    ra.push({ ten, sl, gia });
  }
  return ra.length ? ra : null;
}

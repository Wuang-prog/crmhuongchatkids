// ════════════════════════════════════════════════════════════════════════════
// AI XEM ĐƯỢC SỐ TÀI CHÍNH NỘI BỘ (30/10/2026 — chủ: "QL và marketing sẽ chỉ nhìn thấy được doanh thu và chi
// phí PR, không xem được giá vốn"). Giá vốn, giá trị tồn theo giá vốn, % giá vốn, chi phí vận hành, TỔNG chi
// phí và LỢI NHUẬN (suy ra được giá vốn) → chỉ admin + kế toán (kế toán giữ nguyên quyền xem như cũ).
// Ẩn bằng KHÔNG RENDER / không trả về ở máy chủ, không chỉ CSS. Dùng được cả ở trình duyệt.
// ════════════════════════════════════════════════════════════════════════════

/** Được xem giá vốn / lợi nhuận / chi phí vận hành. */
export function xemGiaVon(role: string): boolean {
  return role === "admin" || role === "ke_toan";
}

/** Được SỬA số tài chính nội bộ (chi phí vận hành, % giá vốn, giá vốn sản phẩm): chỉ admin. */
export function suaGiaVon(role: string): boolean {
  return role === "admin";
}

/** Chỉ số so sánh tháng lộ giá vốn (lib/so-sanh-thang.ts) — bỏ khỏi bản của người không xem được. */
export const CHI_SO_GIA_VON: ReadonlySet<string> = new Set(["tong_chi_phi", "loi_nhuan", "bien_loi_nhuan"]);

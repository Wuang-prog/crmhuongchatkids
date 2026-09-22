/**
 * Đọc số tiền gõ kiểu người Việt: "900.000.000", "900tr", "0,9 tỷ", "900000000", "1.2 tỷ".
 * Dấu chấm giữa các cụm 3 số là ngăn nghìn; còn lại dấu chấm/phẩy là thập phân.
 * Trả null khi không đọc được. Thuần — test ở doc-so-tien.test.ts.
 */
export function docSoTien(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, "").replace(/[₫đ]$/, "");
  if (!s) return null;
  const m = s.match(/^([\d.,]+)(tr|triệu|trieu|m|tỷ|ty|b|k)?$/);
  if (!m) return null;
  let phanSo = m[1];
  // "900.000.000" → ngăn nghìn; "1.2" → thập phân; "1,2" → thập phân.
  if (/^\d{1,3}(\.\d{3})+$/.test(phanSo)) phanSo = phanSo.replace(/\./g, "");
  phanSo = phanSo.replace(",", ".");
  if ((phanSo.match(/\./g) ?? []).length > 1) return null;
  const so = Number(phanSo);
  if (!Number.isFinite(so) || so < 0) return null;
  const donVi = m[2];
  const nhan =
    donVi === "k"
      ? 1_000
      : donVi === "tr" || donVi === "triệu" || donVi === "trieu" || donVi === "m"
        ? 1_000_000
        : donVi === "tỷ" || donVi === "ty" || donVi === "b"
          ? 1_000_000_000
          : 1;
  return Math.round(so * nhan);
}

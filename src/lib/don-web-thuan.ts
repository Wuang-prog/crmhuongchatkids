import type { DonWeb } from "@/lib/web-ket-noi";

/**
 * ĐƠN WEBSITE — phần THUẦN (15/10/2026, test ở don-web-thuan.test.ts).
 *
 * Đơn web về CRM trước 15/10/2026 không lưu `source_meta.web_don`, chỉ có dòng nhật ký do
 * `ghiChuDonWeb` (lib/web-ket-noi.ts) viết: "🌐 ĐƠN WEB HCK…: A × 1 (986.000đ); B × 2 · Tạm tính … ·
 * giảm … (hạng Silver) mã X · ship … · TỔNG … · thanh toán: cod · quà: … · giao: …". Đọc ngược dòng
 * đó ra DonWeb để admin sửa được đơn cũ (tab Đơn website).
 */

const soTien = (s: string | undefined) => (s ? Number(s.replace(/\./g, "")) || 0 : 0);

export function docGhiChuDonWeb(
  ghiChu: string,
  goc: Pick<DonWeb, "ma" | "ten" | "sdt" | "diaChi" | "loai" | "luc">,
): DonWeb {
  const d: DonWeb = {
    ...goc,
    sanPham: [],
    tamTinh: 0,
    giam: 0,
    phiShip: 0,
    tong: 0,
    thanhToan: "",
    maGiam: "",
    hang: "",
    qua: "",
  };
  const t = ghiChu.replace(/^🌐\s*/, "").trim();
  if (/^Khách để lại SĐT/.test(t)) {
    d.loai = "callback";
    const qt = t.match(/quan tâm: (.*?)\.?$/);
    if (qt) d.sanPham = qt[1].split(", ").filter(Boolean).map((ten) => ({ ten, sl: 1, gia: 0 }));
    return d;
  }
  const dau = t.indexOf(": ");
  const tamTinhAt = t.indexOf(" · Tạm tính ");
  const phanSp = dau >= 0 ? t.slice(dau + 2, tamTinhAt >= 0 ? tamTinhAt : undefined) : "";
  if (phanSp && phanSp !== "(không rõ sản phẩm)") {
    d.sanPham = phanSp.split("; ").map((x) => {
      const m = x.match(/^(.*) × (\d+)(?: \(([\d.]+)đ\))?$/);
      return m ? { ten: m[1].trim(), sl: Number(m[2]) || 1, gia: soTien(m[3]) } : { ten: x.trim(), sl: 1, gia: 0 };
    });
  }
  const sau = tamTinhAt >= 0 ? t.slice(tamTinhAt) : "";
  d.tamTinh = soTien(sau.match(/Tạm tính ([\d.]+)đ/)?.[1]);
  const giam = sau.match(/ · giảm ([\d.]+)đ(?: \(hạng ([^)]+)\))?(?: mã (\S+))?/);
  if (giam) {
    d.giam = soTien(giam[1]);
    d.hang = giam[2] ?? "";
    d.maGiam = giam[3] ?? "";
  }
  d.phiShip = soTien(sau.match(/ · ship ([\d.]+)đ/)?.[1]);
  d.tong = soTien(sau.match(/ · TỔNG ([\d.]+)đ/)?.[1]);
  d.thanhToan = sau.match(/ · thanh toán: ([^·]+?)(?: · |$)/)?.[1]?.trim() ?? "";
  d.qua = sau.match(/ · quà: (.+?)(?: · giao: |$)/)?.[1]?.trim() ?? "";
  const giao = sau.match(/ · giao: (.+)$/)?.[1]?.trim();
  if (giao && !d.diaChi) d.diaChi = giao;
  return d;
}

/** Tổng đơn = Σ (giá × SL) − giảm + ship, không âm. */
export function tinhTongDonWeb(d: Pick<DonWeb, "sanPham" | "giam" | "phiShip">): { tamTinh: number; tong: number } {
  const tamTinh = d.sanPham.reduce((t, x) => t + Math.max(0, x.gia) * Math.max(0, x.sl), 0);
  return { tamTinh, tong: Math.max(0, tamTinh - Math.max(0, d.giam) + Math.max(0, d.phiShip)) };
}

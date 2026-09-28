/**
 * KỊCH BẢN CHĂM SAU GIAO theo sản phẩm × mốc (28/09/2026) — hàm thuần, có test.
 * Dữ liệu: bảng `kich_ban_cham` (migration 0054). Chỉ kịch bản ĐÃ DUYỆT được dùng.
 */

export const MOC_KICH_BAN = [3, 5, 7, 15] as const;
export type MocKichBan = (typeof MOC_KICH_BAN)[number];

export type NoiDungMoc = { cauHoi: string[]; tinNhan: string };
export type KichBan = {
  id: number;
  ten: string;
  tuKhoa: string[];
  macDinh: boolean;
  thuTu: number;
  daDuyet: boolean;
  theoMoc: Partial<Record<string, NoiDungMoc>>;
};

/** Bỏ dấu + thường hoá để "Canxi" khớp "CANXI", "canxi hữu cơ", "Calci". */
export function boDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Chọn kịch bản cho một đơn: kịch bản ĐÃ DUYỆT đầu tiên (theo thứ tự) có từ khoá nằm
 * trong tên sản phẩm; không khớp thì kịch bản mặc định đã duyệt; không có thì null.
 */
export function chonKichBan(dsKichBan: KichBan[], tenSanPham: string[]): KichBan | null {
  const duyet = dsKichBan.filter((k) => k.daDuyet).sort((a, b) => a.thuTu - b.thuTu);
  const sp = tenSanPham.map(boDau).join(" | ");
  for (const k of duyet) {
    if (k.macDinh) continue;
    if (k.tuKhoa.some((t) => boDau(t) && sp.includes(boDau(t)))) return k;
  }
  return duyet.find((k) => k.macDinh) ?? null;
}

/** Nội dung của một mốc, thay {ten} bằng tên khách (bỏ số/ký hiệu mã import ở đầu tên). */
export function noiDungMoc(k: KichBan | null, moc: number, tenKhach: string): NoiDungMoc | null {
  const nd = k?.theoMoc?.[String(moc)];
  if (!nd) return null;
  const ten = tenKhach.trim() || "chị";
  return {
    cauHoi: (nd.cauHoi ?? []).filter((c) => c.trim()),
    tinNhan: (nd.tinNhan ?? "").replaceAll("{ten}", ten),
  };
}

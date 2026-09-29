/**
 * KỊCH BẢN CHĂM SAU GIAO theo sản phẩm × mốc (28/09/2026) — hàm thuần, có test.
 * Dữ liệu: bảng `kich_ban_cham` (migration 0054). Chỉ kịch bản ĐÃ DUYỆT được dùng.
 */

// Cùng danh sách mốc với lịch chăm (29/09/2026: D3 · D7 · D15 · D30 · D45 · D60).
export const MOC_KICH_BAN = [3, 7, 15, 30, 45, 60] as const;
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

/**
 * TÊN GỌI của khách để chèn vào tin: tên riêng (chữ cuối) sau khi bỏ mã import và phần
 * ghi chú. Tên trong CRM hay kèm mã và nhãn nội bộ — "CS07.047.15 CSKH (ưu tiên) Nguyễn Thị
 * Hồng" → "Hồng"; "Mẹ Cao Ngân" → "Ngân". Không rút được thì để trống.
 */
export function tenGoi(tenKhach: string): string {
  const sach = tenKhach
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(cskh|kh|ads|sale|mới|cũ|mẹ|chị|anh|em|bé|cs|km|kt)$/iu.test(w));
  return sach.at(-1) ?? "";
}

/** Nội dung của một mốc, thay {ten} bằng tên gọi của khách. */
export function noiDungMoc(k: KichBan | null, moc: number, tenKhach: string): NoiDungMoc | null {
  const nd = k?.theoMoc?.[String(moc)];
  if (!nd) return null;
  const ten = tenGoi(tenKhach) || "chị";
  return {
    cauHoi: (nd.cauHoi ?? []).filter((c) => c.trim()),
    tinNhan: (nd.tinNhan ?? "").replaceAll("{ten}", ten),
  };
}

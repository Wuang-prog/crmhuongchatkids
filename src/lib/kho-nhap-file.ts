/**
 * NHẬP KHO TỪ FILE EXCEL — phần THUẦN (19/10/2026 — chủ: "cho phép nhập kho tồn bằng file excel").
 * Test: kho-nhap-file.test.ts. Đọc file (exceljs / CSV) ở kho/nhap-file-actions.ts.
 *
 * Nhận bảng ô (mảng các dòng) của sheet đầu: tự tìm dòng tiêu đề có cột MÃ và cột SỐ LƯỢNG (tên cột
 * tiếng Việt có/không dấu đều được), khớp sản phẩm theo mã (không phân biệt hoa thường), không có
 * mã thì theo tên đúng y.
 */

export type SpDanhMuc = { nhanhId: number; ma: string | null; ten: string };

export type DongFile = {
  dong: number;
  ma: string;
  ten: string;
  sl: number | null;
  ghiChu: string;
  /** Cột Giá trị tồn (05/11/2026, chỉ dùng khi nhập tồn đầu); null = để trống. */
  giaTri: number | null;
  nhanhId: number | null;
  tenSp: string | null;
  loi: string | null;
};

const boDau = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

function laCot(tieuDe: string, loai: "ma" | "sl" | "ten" | "ghi" | "gt"): boolean {
  const t = boDau(tieuDe);
  if (loai === "gt") return /(gia tri|thanh tien)/.test(t);
  if (loai === "ma") return /^(ma|ma sp|ma san pham|ma hang|sku|code|ma vach|barcode)$/.test(t) || /^ma (sp|san pham|hang)/.test(t);
  if (loai === "sl") return /(so luong|^sl$|^sl |nhap|ton thuc|so dem|kiem|quantity|qty)/.test(t) && !/ton hien tai/.test(t);
  if (loai === "ten") return /^(ten|ten sp|ten san pham|san pham|ten hang|product|name)$/.test(t);
  return /(ghi chu|note)/.test(t);
}

/** Đọc số lượng: "1.200", "1,200", "12" → số nguyên; rỗng → null; sai → NaN. */
export function docSoLuong(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.trunc(v) : NaN;
  const s = String(v).trim().replace(/\s/g, "");
  if (!s) return null;
  if (!/^-?[\d.,]+$/.test(s)) return NaN;
  return Math.trunc(Number(s.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".")));
}

export function docBangNhapKho(
  bang: unknown[][],
  danhMuc: SpDanhMuc[],
): { dong: DongFile[]; loiChung: string | null } {
  const chu = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
  let iTieuDe = -1;
  let cMa = -1;
  let cSl = -1;
  let cTen = -1;
  let cGhi = -1;
  let cGt = -1;
  for (let i = 0; i < Math.min(bang.length, 15); i++) {
    const r = bang[i] ?? [];
    const ma = r.findIndex((x) => laCot(chu(x), "ma"));
    const sl = r.findIndex((x) => laCot(chu(x), "sl"));
    const ten = r.findIndex((x) => laCot(chu(x), "ten"));
    if (sl >= 0 && (ma >= 0 || ten >= 0)) {
      iTieuDe = i;
      cMa = ma;
      cSl = sl;
      cTen = ten;
      cGhi = r.findIndex((x) => laCot(chu(x), "ghi"));
      cGt = r.findIndex((x) => laCot(chu(x), "gt"));
      break;
    }
  }
  if (iTieuDe < 0) return { dong: [], loiChung: "Không thấy dòng tiêu đề có cột “Mã sản phẩm” và “Số lượng”. Tải file mẫu để điền cho đúng." };

  const theoMa = new Map(danhMuc.filter((s) => s.ma).map((s) => [s.ma!.trim().toLowerCase(), s]));
  const theoTen = new Map(danhMuc.map((s) => [s.ten.trim().toLowerCase(), s]));
  const dong: DongFile[] = [];
  for (let i = iTieuDe + 1; i < bang.length; i++) {
    const r = bang[i] ?? [];
    const ma = cMa >= 0 ? chu(r[cMa]) : "";
    const ten = cTen >= 0 ? chu(r[cTen]) : "";
    const slTho = r[cSl];
    // Bỏ trống số lượng = không nhập mã đó (file mẫu liệt kê đủ mã, người ta chỉ điền vài dòng).
    const sl = docSoLuong(slTho);
    if (sl === null) continue;
    const sp = (ma && theoMa.get(ma.toLowerCase())) || (ten && theoTen.get(ten.toLowerCase())) || null;
    let loi: string | null = null;
    if (!sp) loi = ma ? `Không có mã “${ma}” trong danh mục` : "Thiếu mã sản phẩm";
    else if (Number.isNaN(sl)) loi = "Số lượng không phải số";
    else if (Math.abs(sl) > 100_000) loi = "Số lượng quá lớn";
    const gt = cGt >= 0 ? docSoLuong(r[cGt]) : null;
    if (!loi && gt !== null && (Number.isNaN(gt) || gt < 0 || gt > 100_000_000_000)) loi = "Giá trị tồn không hợp lệ";
    dong.push({
      dong: i + 1,
      ma,
      ten,
      sl: sl === null || Number.isNaN(sl) ? null : sl,
      ghiChu: cGhi >= 0 ? chu(r[cGhi]).slice(0, 300) : "",
      giaTri: gt === null || Number.isNaN(gt) ? null : gt,
      nhanhId: sp?.nhanhId ?? null,
      tenSp: sp?.ten ?? null,
      loi,
    });
  }
  // Cùng một mã xuất hiện nhiều dòng → báo, tránh nhập trùng.
  const dem = new Map<number, number>();
  for (const d of dong) if (d.nhanhId && !d.loi) dem.set(d.nhanhId, (dem.get(d.nhanhId) ?? 0) + 1);
  for (const d of dong) if (d.nhanhId && !d.loi && (dem.get(d.nhanhId) ?? 0) > 1) d.loi = "Mã này có nhiều dòng trong file";
  return { dong, loiChung: dong.length ? null : "Chưa có dòng nào điền số lượng." };
}

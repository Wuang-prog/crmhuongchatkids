/**
 * THƯỞNG — phần THUẦN (test ở thuong.test.ts). 04/10/2026 — chủ: "thưởng cho từng sale nếu
 * làm tốt, quy ra điểm, 100k = 100 điểm, có lý do; admin đặt nhiệm vụ + điểm thưởng; người
 * khác xem điểm và nhiệm vụ để nhận thưởng".
 *
 * 1 điểm = 1.000₫. Nhiệm vụ có chỉ tiêu TỰ ĐO (doanh thu / số đơn / số khách làm việc trong
 * kỳ — cùng nguồn số với tab Sale & CSKH và Hồ sơ Sale) hoặc 'tay' (admin tự xác nhận).
 * Đạt chỉ tiêu KHÔNG tự cộng điểm: admin bấm "Trao" — thưởng là tiền thật, cần người duyệt.
 */

export const DONG_MOI_DIEM = 1000;
export const tienCuaDiem = (diem: number) => diem * DONG_MOI_DIEM;

export type ChiTieu = "doanh_thu" | "so_don" | "khach_lam" | "san_pham" | "tay";
export type KyNhiemVu = "ngay" | "tuan" | "thang" | "khoang";
export type ApDung = "tat_ca" | "sale" | "cham" | "chon";

export const NHAN_CHI_TIEU: Record<ChiTieu, string> = {
  doanh_thu: "Doanh thu",
  so_don: "Số đơn",
  khach_lam: "Số khách làm việc",
  san_pham: "Sản phẩm (số lượng)",
  tay: "Admin xác nhận",
};
export const NHAN_KY: Record<KyNhiemVu, string> = {
  ngay: "Mỗi ngày",
  tuan: "Mỗi tuần",
  thang: "Mỗi tháng",
  khoang: "Một đợt",
};
export const NHAN_AP_DUNG: Record<ApDung, string> = {
  tat_ca: "Cả đội bán",
  sale: "Telesale · Sale page",
  cham: "CSKH · Resale",
  chon: "Người được chọn",
};

/** Điểm nhập tay: số nguyên dương, cho phép dấu chấm/phẩy ngăn nghìn ("1.000"). */
export function docDiem(s: string): number | null {
  const t = String(s ?? "").trim().replace(/[.,\s]/g, "");
  if (!/^\d{1,9}$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= 100_000_000 ? n : null;
}

const VN = 7 * 3600_000;
const pad = (n: number) => String(n).padStart(2, "0");
const ngayStr = (d: Date) => d.toISOString().slice(0, 10);
/** Date lúc 12:00 UTC của một ngày lịch — cộng/trừ ngày không dính múi giờ. */
const giua = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const congNgay = (ymd: string, n: number) => ngayStr(new Date(giua(ymd).getTime() + n * 86_400_000));

export function homNayVn(now = Date.now()): string {
  return new Date(now + VN).toISOString().slice(0, 10);
}

/** Tuần ISO (thứ Hai → Chủ nhật) của một ngày: khoá "YYYY-Www" + ngày đầu/cuối. */
export function tuanIso(ymd: string): { key: string; tu: string; den: string } {
  const d = giua(ymd);
  const thu = (d.getUTCDay() + 6) % 7; // 0 = thứ Hai
  const tu = congNgay(ymd, -thu);
  const den = congNgay(tu, 6);
  // Năm ISO = năm của ngày thứ Năm trong tuần.
  const thuNam = giua(congNgay(tu, 3));
  const nam = thuNam.getUTCFullYear();
  const dauNam = giua(`${nam}-01-04`);
  const thuDauNam = (dauNam.getUTCDay() + 6) % 7;
  const tuan = Math.round((thuNam.getTime() - (dauNam.getTime() - thuDauNam * 86_400_000)) / (7 * 86_400_000)) + 1;
  return { key: `${nam}-W${pad(tuan)}`, tu, den };
}

export type KyCuThe = { key: string; tu: string; den: string; nhan: string };

const dmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/**
 * Kỳ của nhiệm vụ CHỨA ngày `ymd`. null = nhiệm vụ một đợt mà ngày nằm ngoài đợt.
 * Kỳ chỉ là ngày lịch VN "YYYY-MM-DD" — chỗ gọi tự đổi ra mốc giờ.
 */
export function kyChuaNgay(
  nv: { ky: KyNhiemVu; tuNgay: string | null; denNgay: string | null },
  ymd: string,
): KyCuThe | null {
  if (nv.ky === "ngay") return { key: ymd, tu: ymd, den: ymd, nhan: `ngày ${dmy(ymd)}` };
  if (nv.ky === "tuan") {
    const t = tuanIso(ymd);
    return { ...t, nhan: `tuần ${dmy(t.tu)}–${dmy(t.den)}` };
  }
  if (nv.ky === "thang") {
    const [y, m] = ymd.split("-").map(Number);
    const cuoi = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { key: ymd.slice(0, 7), tu: `${ymd.slice(0, 7)}-01`, den: `${ymd.slice(0, 7)}-${pad(cuoi)}`, nhan: `tháng ${pad(m)}/${y}` };
  }
  if (!nv.tuNgay || !nv.denNgay || ymd < nv.tuNgay || ymd > nv.denNgay) return null;
  return { key: "khoang", tu: nv.tuNgay, den: nv.denNgay, nhan: `${dmy(nv.tuNgay)}–${dmy(nv.denNgay)}` };
}

/** Mốc giờ đầu/cuối của kỳ (giờ VN). */
export function mocKy(k: Pick<KyCuThe, "tu" | "den">): { from: Date; to: Date } {
  return {
    from: new Date(`${k.tu}T00:00:00.000+07:00`),
    to: new Date(new Date(`${k.den}T00:00:00.000+07:00`).getTime() + 86_400_000 - 1),
  };
}

const NHOM_SALE = ["sale", "sale_page"];
const NHOM_CHAM = ["resale", "cskh"];

/** Nhiệm vụ có áp dụng cho người này không. */
export function apDungCho(
  nv: { apDung: ApDung; userIds: number[] },
  u: { id: number; role: string },
): boolean {
  if (nv.apDung === "chon") return nv.userIds.includes(u.id);
  if (nv.apDung === "sale") return NHOM_SALE.includes(u.role);
  if (nv.apDung === "cham") return NHOM_CHAM.includes(u.role);
  return NHOM_SALE.includes(u.role) || NHOM_CHAM.includes(u.role);
}

export type SoLieuNguoi = {
  doanhThu: number;
  soDon: number;
  khachLam: number;
  /** Số lượng BÁN (không tính dòng quà giá 0) theo mã SP Nhanh — chỉ các mã được hỏi. */
  slSp?: Record<string, number>;
};

type ChiTieuNv = { chiTieu: ChiTieu; mucTieu: number | null; sanPhamId?: number | null; sanPhamTen?: string | null };

export type TienDo = { giaTri: number; mucTieu: number; phanTram: number; dat: boolean };

/** Tiến độ nhiệm vụ tự đo. null = nhiệm vụ 'tay' (không đo). */
export function tienDo(nv: ChiTieuNv, so: SoLieuNguoi): TienDo | null {
  if (nv.chiTieu === "tay" || !nv.mucTieu || nv.mucTieu <= 0) return null;
  if (nv.chiTieu === "san_pham" && !nv.sanPhamId) return null;
  const giaTri =
    nv.chiTieu === "doanh_thu"
      ? so.doanhThu
      : nv.chiTieu === "so_don"
        ? so.soDon
        : nv.chiTieu === "san_pham"
          ? (so.slSp?.[String(nv.sanPhamId)] ?? 0)
          : so.khachLam;
  return {
    giaTri,
    mucTieu: nv.mucTieu,
    phanTram: Math.min(100, Math.round((giaTri / nv.mucTieu) * 100)),
    dat: giaTri >= nv.mucTieu,
  };
}

/** Câu chỉ tiêu đọc được: "Doanh thu ≥ 5.000.000₫ mỗi ngày". */
export function moTaChiTieu(nv: ChiTieuNv): string {
  if (nv.chiTieu === "tay" || !nv.mucTieu) return "Admin xác nhận khi hoàn thành";
  const so = nv.mucTieu.toLocaleString("vi-VN");
  if (nv.chiTieu === "san_pham") return `Bán từ ${so} ${nv.sanPhamTen ?? "sản phẩm"}`;
  if (nv.chiTieu === "doanh_thu") return `Doanh thu ≥ ${so}₫`;
  if (nv.chiTieu === "so_don") return `Từ ${so} đơn`;
  return `Làm việc với từ ${so} khách`;
}

/** Hiệu quả = đơn / data nhận (%). null khi chưa đủ mẫu (< `toiThieu` data) — không xếp hạng ảo. */
export function hieuQua(soDon: number, nhan: number, toiThieu = 3): number | null {
  if (nhan < toiThieu) return null;
  return Math.round((soDon / nhan) * 1000) / 10;
}

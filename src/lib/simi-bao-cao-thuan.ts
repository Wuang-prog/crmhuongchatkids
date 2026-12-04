/**
 * SIMI TỰ CHẠY THEO LỊCH (agent giai đoạn 3, 01/12/2026) — phần THUẦN, có test.
 *  · Báo cáo sáng cho chủ + QL (từ 7h): số hôm qua so trung bình 7 ngày trước, việc bất thường, dữ liệu cần rà.
 *  · Báo cáo tuần cho từng nhân viên (thứ Hai 9h): điểm tuần, làm tốt / cần cải thiện, khách bị bỏ quên.
 * MÁY phát hiện bất thường theo ngưỡng dưới đây; Claude chỉ viết lời nhận xét. AI lỗi → lời mẫu.
 */

import { dongMucTieuThongBao, type BamMucTieu } from "@/lib/simi-muc-tieu-thuan";

export type SoNgay = { soDon: number; doanhThu: number; huyHoan: number };

export type DuLieuSang = {
  /** Ngày báo cáo (hôm qua, VN) "YYYY-MM-DD". */
  ngay: string;
  homQua: SoNgay;
  /** Trung bình 7 ngày trước hôm qua. */
  tb7: SoNgay;
  leadMoi: number;
  hangCho: number;
  viecQuaHan: number;
  /** Nhân viên đội bán đang làm, hôm qua không có hoạt động nào đo được. */
  nvKhongHoatDong: string[];
  /** Mã bán chạy sắp hết (đủ bán < NGAY_SAP_HET ngày theo nhịp 30 ngày). */
  khoSapHet: { ten: string; coTheBan: number; ban30: number; duNgay: number }[];
  duLieuBan: {
    /** Nhóm SĐT có nhiều hồ sơ chưa gộp trong job. */
    khachTrung: number;
    /** Đơn CRM bị đổi nguồn trên Nhanh (7 ngày). */
    donLechNguon: number;
    tenNhanhChuaNoi: { ten: string; soDon: number }[];
    theChuaNoi: { ten: string; soHoiThoai: number }[];
  };
  /** Bám mục tiêu (04/12/2026) — báo cáo cũ không có. */
  mucTieu?: BamMucTieu | null;
};

export type MucBatThuong = { muc: "do" | "vang"; noiDung: string };

export const NGAY_SAP_HET = 7;
export const BAN30_TOI_THIEU = 10;

const tien = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * (a - b)) / b) : null);

/** Mã sắp hết: bán ≥ BAN30_TOI_THIEU/30 ngày và đủ bán < NGAY_SAP_HET ngày; nhiều nhất `n` mã, gấp nhất trước. */
export function chonSapHet(ds: { name: string; coTheBan: number; ban30: number }[], n = 8): DuLieuSang["khoSapHet"] {
  return ds
    .filter((r) => r.ban30 >= BAN30_TOI_THIEU)
    .map((r) => ({ ten: r.name, coTheBan: r.coTheBan, ban30: r.ban30, duNgay: Math.max(0, Math.floor(r.coTheBan / (r.ban30 / 30))) }))
    .filter((r) => r.duNgay < NGAY_SAP_HET)
    .sort((a, b) => a.duNgay - b.duNgay || b.ban30 - a.ban30)
    .slice(0, n);
}

/** Việc bất thường do MÁY phát hiện (Claude không tự thêm mục). */
export function batThuong(d: DuLieuSang): MucBatThuong[] {
  const ra: MucBatThuong[] = [];
  const dt = pct(d.homQua.doanhThu, d.tb7.doanhThu);
  if (dt != null && d.tb7.doanhThu > 0 && dt <= -30) {
    ra.push({ muc: dt <= -50 ? "do" : "vang", noiDung: `Doanh thu hôm qua ${tien(d.homQua.doanhThu)}, thấp hơn trung bình 7 ngày ${Math.abs(dt)}%.` });
  }
  if (d.homQua.huyHoan >= 3 && d.homQua.huyHoan >= 1.5 * d.tb7.huyHoan) {
    ra.push({ muc: "do", noiDung: `${d.homQua.huyHoan} đơn huỷ/hoàn lên hôm qua (trung bình ${d.tb7.huyHoan.toFixed(1)}/ngày).` });
  }
  if (d.nvKhongHoatDong.length > 0) {
    ra.push({ muc: "vang", noiDung: `${d.nvKhongHoatDong.length} nhân viên không có hoạt động nào hôm qua: ${d.nvKhongHoatDong.join(", ")}.` });
  }
  if (d.khoSapHet.length > 0) {
    ra.push({
      muc: d.khoSapHet.some((k) => k.duNgay <= 2) ? "do" : "vang",
      noiDung: `${d.khoSapHet.length} mã bán chạy sắp hết: ${d.khoSapHet
        .slice(0, 4)
        .map((k) => `${k.ten} (đủ ${k.duNgay} ngày)`)
        .join(", ")}.`,
    });
  }
  if (d.hangCho >= 30) ra.push({ muc: "vang", noiDung: `Hàng chờ còn ${d.hangCho} khách chưa chia.` });
  if (d.viecQuaHan >= 100) ra.push({ muc: "vang", noiDung: `${d.viecQuaHan.toLocaleString("vi-VN")} việc chăm D đã quá hạn chưa làm.` });
  return ra;
}

/** Dữ liệu cần rà (chỉ báo, không tự sửa). */
export function canRa(d: DuLieuSang): string[] {
  const ra: string[] = [];
  const b = d.duLieuBan;
  if (b.khachTrung > 0) ra.push(`${b.khachTrung.toLocaleString("vi-VN")} số điện thoại có nhiều hồ sơ khách chưa gộp.`);
  if (b.donLechNguon > 0) ra.push(`${b.donLechNguon} đơn CRM bị đổi nguồn trên Nhanh trong 7 ngày (xem Đối soát COD).`);
  if (b.tenNhanhChuaNoi.length > 0)
    ra.push(`Đơn Nhanh hôm qua mang tên NV chưa nối bảng nhân sự: ${b.tenNhanhChuaNoi.map((x) => `${x.ten} (${x.soDon})`).join(", ")}.`);
  if (b.theChuaNoi.length > 0)
    ra.push(
      `Thẻ Pancake chưa thuộc ai: ${b.theChuaNoi.map((x) => `${x.ten} (${x.soHoiThoai})`).join(", ")} — thẻ nào là tên nhân viên thì nối ở Sale & CSKH; thẻ trạng thái (đã lên đơn, đang tư vấn…) thì bỏ qua, nên nhắc đội gắn thêm thẻ tên.`,
    );
  return ra;
}

export function loiSangMau(d: DuLieuSang, bt: MucBatThuong[]): string {
  const dt = pct(d.homQua.doanhThu, d.tb7.doanhThu);
  const soSanh = dt == null ? "" : ` (${dt >= 0 ? "+" : ""}${dt}% so với trung bình 7 ngày)`;
  return `Hôm qua ${d.homQua.soDon} đơn, doanh thu ${tien(d.homQua.doanhThu)}${soSanh}. ${
    bt.length ? `Có ${bt.length} việc cần chú ý bên dưới.` : "Không có gì bất thường."
  }`;
}

/** Thân thông báo đẩy (không tiền theo luật thông báo — chỉ số đơn, số việc). */
export function thongBaoSangBaoCao(d: DuLieuSang, bt: MucBatThuong[], job?: string): { tieuDe: string; noiDung: string; url: string } {
  return {
    tieuDe: `SIMI báo cáo sáng${job ? ` · ${job}` : ""}`,
    noiDung: `Hôm qua ${d.homQua.soDon} đơn${d.homQua.huyHoan ? `, ${d.homQua.huyHoan} huỷ/hoàn` : ""}. ${
      bt.length ? `${bt.length} việc cần chú ý.` : "Không có gì bất thường."
    }${d.mucTieu ? ` ${dongMucTieuThongBao(d.mucTieu)}` : ""} Bấm để xem.`,
    url: "/bao-cao-simi",
  };
}

// ── Báo cáo tuần từng nhân viên ───────────────────────────────────────────────
export type DuLieuTuan = {
  tuan: string;
  ten: string;
  doi: "page" | "cham";
  diem: number;
  hang: number;
  tong: number;
  diemTuanTruoc: number | null;
  /** Chỉ số đã tính của bảng điểm (nhãn → giá trị hiển thị). */
  chiSo: Record<string, string>;
  khachBoQuen: { maKhach: number; ten: string; hang: string | null; soNgayMua: number | null; soNgayCham: number | null }[];
};

export function loiTuanMau(d: DuLieuTuan): string {
  const doi = d.diemTuanTruoc == null ? "" : d.diem > d.diemTuanTruoc ? `, tăng ${d.diem - d.diemTuanTruoc} điểm` : d.diem < d.diemTuanTruoc ? `, giảm ${d.diemTuanTruoc - d.diem} điểm` : ", giữ nguyên điểm";
  return `${d.ten} ơi, ${d.tuan} bạn được ${d.diem} điểm, xếp ${d.hang}/${d.tong}${doi}. ${
    d.khachBoQuen.length ? `Có ${d.khachBoQuen.length} khách lâu chưa chăm, bạn xem danh sách bên dưới nhé.` : "Giữ nhịp tuần này nhé!"
  }`;
}

export function thongBaoTuan(d: DuLieuTuan): { tieuDe: string; noiDung: string; url: string } {
  return {
    tieuDe: "SIMI tổng kết tuần của bạn",
    noiDung: `${d.tuan}: ${d.diem} điểm, hạng ${d.hang}/${d.tong}.${d.khachBoQuen.length ? ` ${d.khachBoQuen.length} khách cần chăm lại.` : ""}`,
    url: "/bao-cao-simi",
  };
}

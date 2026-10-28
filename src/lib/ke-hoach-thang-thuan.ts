/**
 * ĐẶT MỤC TIÊU THÁNG TỚI — phần THUẦN (28/10/2026 — chủ duyệt phương án: CRM gợi ý 3 mức từ số thật, tách
 * mục tiêu doanh thu thành đơn / khách / ngân sách QC, theo tuần, nguồn, nhân viên, sản phẩm + chỉ số chất
 * lượng; quản lý chỉnh rồi "Áp dụng"). Test: ke-hoach-thang-thuan.test.ts. Dùng được cả ở trình duyệt.
 */

export type Muc = "an_toan" | "phan_dau" | "dot_pha";
export const HE_SO: Record<Muc, number> = { an_toan: 1, phan_dau: 1.1, dot_pha: 1.2 };
export const NHAN_MUC: Record<Muc, string> = { an_toan: "An toàn", phan_dau: "Phấn đấu", dot_pha: "Đột phá" };

/** Làm tròn lên bậc `buoc` (mặc định 10 triệu). */
export function lamTron(v: number, buoc = 10_000_000): number {
  if (v <= 0) return 0;
  return Math.ceil(v / buoc) * buoc;
}

/** Số ngày của tháng "YYYY-MM". */
export function soNgayThang(thang: string): number {
  const [y, m] = thang.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function thangSau(thang: string): string {
  const [y, m] = thang.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Quy số đã chạy được trong `soNgay` ngày → nhịp cả tháng tới (`ngayToi` ngày). */
export function quyThangToi(daCo: number, soNgay: number, ngayToi: number): number {
  if (soNgay <= 0) return daCo;
  return (daCo / soNgay) * ngayToi;
}

export type DauVaoKeHoach = {
  /** Đã có từ đầu tháng này đến hôm nay (hoặc cả tháng khi tháng đã qua). */
  doanhThuCrm: number;
  doanhThuSan: number;
  soDonCrm: number;
  khachMoi: number;
  khachCu: number;
  /** Khách tiềm năng mới (landing + hộp thư). */
  khachTiemNang: number;
  chiPhiQc: number;
  tyLeHuy: number | null;
  tyLeChamSoc: number | null;
  soNgay: number;
  ngayToi: number;
};

export type KeHoachTong = {
  muc: Muc;
  doanhThuCrm: number;
  doanhThuSan: number;
  tong: number;
  giaTriTb: number | null;
  soDon: number | null;
  donKhachCu: number | null;
  donKhachMoi: number | null;
  khachTiemNangCan: number | null;
  nganSachQc: number | null;
  doanhThuNgay: number;
  donNgay: number | null;
  kpi: { tyLeHuyToiDa: number; tyLeChamToiThieu: number; tyLeQuayLaiToiThieu: number; giaTriTbToiThieu: number | null };
};

export function tinhKeHoach(v: DauVaoKeHoach, muc: Muc, ghiDe?: { doanhThuCrm?: number; doanhThuSan?: number }): KeHoachTong {
  const hs = HE_SO[muc];
  const doanhThuCrm = ghiDe?.doanhThuCrm ?? lamTron(quyThangToi(v.doanhThuCrm, v.soNgay, v.ngayToi) * hs);
  const doanhThuSan = ghiDe?.doanhThuSan ?? lamTron(quyThangToi(v.doanhThuSan, v.soNgay, v.ngayToi) * hs, 5_000_000);
  const tong = doanhThuCrm + doanhThuSan;
  const giaTriTb = v.soDonCrm > 0 ? Math.round(v.doanhThuCrm / v.soDonCrm) : null;
  const soDon = giaTriTb ? Math.ceil(doanhThuCrm / giaTriTb) : null;
  const khach = v.khachMoi + v.khachCu;
  const tyLeQuayLai = khach > 0 ? v.khachCu / khach : null;
  // Chỉ số chất lượng: quay lại ≥ max(hiện tại, 50%); đơn khách cũ theo tỷ lệ đó.
  const quayLaiMuc = Math.max(tyLeQuayLai ?? 0, 0.5);
  const donKhachCu = soDon != null ? Math.round(soDon * quayLaiMuc) : null;
  const donKhachMoi = soDon != null && donKhachCu != null ? soDon - donKhachCu : null;
  const chuyenDoi = v.khachTiemNang > 0 ? v.khachMoi / v.khachTiemNang : null;
  const khachTiemNangCan = donKhachMoi != null && chuyenDoi && chuyenDoi > 0 ? Math.ceil(donKhachMoi / chuyenDoi) : null;
  const doanhThuNayTong = v.doanhThuCrm + v.doanhThuSan;
  const roas = v.chiPhiQc > 0 ? doanhThuNayTong / v.chiPhiQc : null;
  const nganSachQc = roas ? lamTron(tong / roas, 1_000_000) : null;
  return {
    muc,
    doanhThuCrm,
    doanhThuSan,
    tong,
    giaTriTb,
    soDon,
    donKhachCu,
    donKhachMoi,
    khachTiemNangCan,
    nganSachQc,
    doanhThuNgay: Math.round(tong / v.ngayToi),
    donNgay: soDon != null ? Math.round((soDon / v.ngayToi) * 10) / 10 : null,
    kpi: {
      tyLeHuyToiDa: Math.min(3.5, v.tyLeHuy ?? 3.5),
      tyLeChamToiThieu: Math.max(80, Math.round(v.tyLeChamSoc ?? 0)),
      tyLeQuayLaiToiThieu: Math.round(quayLaiMuc * 100),
      giaTriTbToiThieu: giaTriTb,
    },
  };
}

/** Chia mục tiêu theo tuần (1–7, 8–14, 15–21, 22–28, 29–hết) theo số ngày. */
export function chiaTuan(tong: number, ngayToi: number): { nhan: string; tuNgay: number; denNgay: number; mucTieu: number }[] {
  const ra: { nhan: string; tuNgay: number; denNgay: number; mucTieu: number }[] = [];
  for (let d = 1, i = 1; d <= ngayToi; d += 7, i++) {
    const het = Math.min(ngayToi, d + 6);
    ra.push({ nhan: `Tuần ${i}`, tuNgay: d, denNgay: het, mucTieu: Math.round((tong * (het - d + 1)) / ngayToi) });
  }
  // Tuần cuối 1–3 ngày → gộp vào tuần trước cho dễ theo dõi.
  if (ra.length > 1 && ra[ra.length - 1].denNgay - ra[ra.length - 1].tuNgay < 3) {
    const cuoi = ra.pop()!;
    ra[ra.length - 1] = { ...ra[ra.length - 1], denNgay: cuoi.denNgay, mucTieu: ra[ra.length - 1].mucTieu + cuoi.mucTieu };
  }
  return ra;
}

/**
 * Mục tiêu một nhân viên (thang[0] = tháng này đã quy cả tháng, rồi 2 tháng trước): trung bình các tháng có số,
 * BỎ tháng < 30% tháng cao nhất (mới vào / làm dở vài ngày kéo tụt); không thấp hơn nhịp tháng này. × hệ số mức,
 * tròn 5 triệu. null = chưa có số liệu để gợi ý.
 */
export function mucTieuNguoi(thang: (number | null)[], muc: Muc): number | null {
  const co = thang.filter((x): x is number => x != null && x > 0);
  if (!co.length) return null;
  const max = Math.max(...co);
  const dung = co.filter((x) => x >= max * 0.3);
  const tb = dung.reduce((t, x) => t + x, 0) / dung.length;
  return lamTron(Math.max(tb, thang[0] ?? 0) * HE_SO[muc], 5_000_000);
}

/**
 * Mục tiêu một nguồn đơn: nhịp tháng này; nguồn đang hụt > 20% so cùng kỳ → kỳ vọng phục hồi một nửa
 * phần hụt. × hệ số mức, tròn 5 triệu.
 */
export function mucTieuNguon(nayQuy: number, cungKyQuy: number, muc: Muc): number {
  const goc = cungKyQuy > 0 && nayQuy < cungKyQuy * 0.8 ? (nayQuy + cungKyQuy) / 2 : nayQuy;
  return lamTron(goc * HE_SO[muc], 5_000_000);
}

/** Số cần nhập cho sản phẩm: sản lượng mục tiêu − có thể bán (không âm). */
export function canNhap(slMucTieu: number, coTheBan: number | null): number {
  return Math.max(0, Math.ceil(slMucTieu - Math.max(0, coTheBan ?? 0)));
}

export type TienDo = { tyLe: number; kyVong: number; cham: boolean };

/** Tiến độ kế hoạch: đạt bao nhiêu % mục tiêu, kỳ vọng theo số ngày đã qua; chậm khi thua kỳ vọng > 10 điểm. */
export function tienDo(daCo: number, mucTieu: number, soNgay: number, ngayThang: number): TienDo | null {
  if (mucTieu <= 0) return null;
  const tyLe = Math.round((daCo / mucTieu) * 1000) / 10;
  const kyVong = Math.round((soNgay / ngayThang) * 1000) / 10;
  return { tyLe, kyVong, cham: tyLe < kyVong - 10 };
}

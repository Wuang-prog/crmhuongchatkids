/**
 * SIMI BÁM MỤC TIÊU (04/12/2026 — chủ: "Simi bám giúp anh chuẩn mục tiêu tháng, đề xuất các bộ phận kế hoạch
 * để tăng được doanh thu để đạt được mục tiêu theo ngày, tháng, năm"). Phần THUẦN, có test.
 *
 * MÁY tính hết số; Claude chỉ viết kế hoạch bằng lời dựa trên số này.
 *  · THÁNG: mục tiêu tháng (dashboard, bảng muc_tieu_thang) vs đã đạt TỚI HẾT HÔM QUA; nhịp thực tế,
 *    dự kiến cuối tháng nếu giữ nhịp, cần mỗi ngày từ hôm nay (tính cả hôm nay).
 *  · NGÀY: chỉ tiêu HÔM NAY = phần còn thiếu ÷ ngày còn lại; hôm qua đạt bao nhiêu % chỉ tiêu bình quân ngày.
 *  · NĂM: mục tiêu năm = cộng các tháng ĐÃ ĐẶT; so với mức lẽ ra phải đạt tới hôm qua.
 *  · BỘ PHẬN: chia mục tiêu tháng theo tỉ trọng doanh thu 3 tháng trước của từng nhóm nguồn (Website,
 *    Resale, CSKH, Sale Page, Shopee, Khác) — chỉ tiêu ĐỀ XUẤT, không phải số chủ giao.
 */

export type NhomBoPhan = "web" | "resale" | "cskh" | "sale_page" | "shopee" | "khac";

export type BoPhanMucTieu = {
  nhom: NhomBoPhan;
  ten: string;
  /** Đã đạt tháng này tới hết hôm qua. */
  daDat: number;
  /** Tỉ trọng 3 tháng trước (0–1). */
  tiTrong: number;
  chiTieu: number;
  /** % chỉ tiêu đã đạt. */
  phanTram: number;
  /** % lẽ ra phải đạt tới hôm qua (theo số ngày). */
  phanTramLeRa: number;
  /** Cần mỗi ngày từ hôm nay để đủ chỉ tiêu. */
  canMoiNgay: number;
};

export type TrangThaiMucTieu = "dat" | "kip" | "cham" | "nguy" | "chua_dat_muc_tieu";

export type BamMucTieu = {
  thang: string;
  /** Ngày báo (hôm nay, VN) "YYYY-MM-DD". */
  homNay: string;
  soNgayThang: number;
  /** Số ngày đã trọn (tới hết hôm qua). */
  ngayDaQua: number;
  /** Số ngày còn lại tính cả hôm nay. */
  ngayConLai: number;
  mucTieu: number | null;
  daDat: number;
  phanTram: number | null;
  /** % lẽ ra phải đạt tới hôm qua = ngày đã qua / số ngày tháng. */
  phanTramLeRa: number;
  nhipThucTe: number;
  /** Đã đạt + nhịp thực tế × ngày còn lại. */
  duKienCuoiThang: number;
  /** Mục tiêu − dự kiến (> 0 = thiếu nếu giữ nhịp). */
  thieuDuKien: number;
  /** Chỉ tiêu HÔM NAY (và mỗi ngày còn lại). */
  canHomNay: number | null;
  /** Mục tiêu ÷ số ngày tháng. */
  binhQuanNgay: number | null;
  homQua: number;
  /** % hôm qua so với bình quân ngày. */
  phanTramHomQua: number | null;
  trangThai: TrangThaiMucTieu;
  nam: {
    nam: string;
    mucTieu: number;
    soThangDat: number;
    /** Doanh thu năm tính từ tháng này ("YYYY-MM"). */
    tuThang: string;
    daDat: number;
    /** Mục tiêu lẽ ra phải đạt tới hôm qua (tháng cũ trọn, tháng này theo ngày). */
    leRa: number;
    phanTram: number | null;
    phanTramLeRa: number | null;
  };
  boPhan: BoPhanMucTieu[];
  /** Số việc đang chờ = đòn bẩy để kéo doanh thu, theo bộ phận. */
  donBay: DonBay;
};

export type DonBay = {
  /** Khách chốt trong chat chưa lên đơn (Sale Page). */
  choLenDon: number;
  /** Khách nhắn page chờ trả lời (5 phút – 24 giờ). */
  khachDangCho: number;
  /** Hội thoại SIMI chấm khả năng ra đơn cao, chưa ai chăm. */
  inboxTiemNang: number;
  /** Đơn web chưa lên Nhanh. */
  donWebCho: number;
  /** Khách chưa chia (Telesale). */
  hangCho: number;
  /** Việc chăm D đến hạn hôm nay / quá hạn (CSKH, Resale). */
  viecChamHomNay: number;
  viecQuaHan: number;
  /** Khách có hạng cần chăm: lâu chưa mua / sắp lên hạng (Resale, CSKH). */
  khachLauChuaMua: number;
  khachSapLenHang: number;
  /** Mã bán chạy sắp hết (Kho). */
  khoSapHet: number;
};

const r1 = (x: number) => Math.round(x * 10) / 10;

export function trangThaiMucTieu(mucTieu: number | null, daDat: number, duKien: number): TrangThaiMucTieu {
  if (!mucTieu) return "chua_dat_muc_tieu";
  if (daDat >= mucTieu) return "dat";
  if (duKien >= mucTieu) return "kip";
  if (duKien >= 0.9 * mucTieu) return "cham";
  return "nguy";
}

export const NHAN_TRANG_THAI: Record<TrangThaiMucTieu, string> = {
  dat: "Đã đạt mục tiêu",
  kip: "Giữ nhịp này là kịp",
  cham: "Hơi chậm — cần tăng nhịp",
  nguy: "Nguy cơ không đạt",
  chua_dat_muc_tieu: "Chưa đặt mục tiêu tháng",
};

export function tinhBamMucTieu(v: {
  homNay: string;
  mucTieuThang: number | null;
  /** Doanh thu tháng này tới hết hôm qua, theo nhóm (đã gồm Shopee). */
  nhomThang: { nhom: NhomBoPhan; ten: string; daDat: number }[];
  /** Doanh thu 3 tháng trước theo nhóm — để chia tỉ trọng. */
  nhom3Thang: { nhom: NhomBoPhan; doanhThu: number }[];
  homQua: number;
  /** Mục tiêu các tháng trong năm: "YYYY-MM" → số. */
  mucTieuNam: Record<string, number>;
  /** Doanh thu năm tới hết hôm qua, TỪ tháng `tuThangNam` (tháng đầu có mục tiêu). */
  daDatNam: number;
  tuThangNam?: string;
  donBay: DonBay;
}): BamMucTieu {
  const thang = v.homNay.slice(0, 7);
  const [y, m] = thang.split("-").map(Number);
  const soNgayThang = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ngayDaQua = Number(v.homNay.slice(8, 10)) - 1;
  const ngayConLai = soNgayThang - ngayDaQua;
  const mucTieu = v.mucTieuThang && v.mucTieuThang > 0 ? v.mucTieuThang : null;
  const daDat = v.nhomThang.reduce((t, x) => t + x.daDat, 0);
  const nhipThucTe = ngayDaQua > 0 ? Math.round(daDat / ngayDaQua) : 0;
  const duKienCuoiThang = daDat + nhipThucTe * ngayConLai;
  const binhQuanNgay = mucTieu ? Math.round(mucTieu / soNgayThang) : null;
  const leRa = ngayDaQua / soNgayThang;

  // Tỉ trọng 3 tháng trước; nhóm chưa có lịch sử nhưng tháng này có bán → lấy tỉ trọng tháng này.
  const tong3 = v.nhom3Thang.reduce((t, x) => t + Math.max(0, x.doanhThu), 0);
  const nhomTen = new Map(v.nhomThang.map((x) => [x.nhom, x]));
  const cacNhom = [...new Set([...v.nhom3Thang.map((x) => x.nhom), ...v.nhomThang.map((x) => x.nhom)])];
  const tiTrong = new Map<NhomBoPhan, number>();
  for (const n of cacNhom) {
    const t3 = v.nhom3Thang.find((x) => x.nhom === n)?.doanhThu ?? 0;
    tiTrong.set(n, tong3 > 0 ? Math.max(0, t3) / tong3 : daDat > 0 ? (nhomTen.get(n)?.daDat ?? 0) / daDat : 0);
  }
  const boPhan: BoPhanMucTieu[] = mucTieu
    ? cacNhom
        .map((n) => {
          const dd = nhomTen.get(n)?.daDat ?? 0;
          const tt = tiTrong.get(n) ?? 0;
          const chiTieu = Math.round(mucTieu * tt);
          return {
            nhom: n,
            ten: nhomTen.get(n)?.ten ?? TEN_BO_PHAN[n],
            daDat: dd,
            tiTrong: r1(tt * 100) / 100,
            chiTieu,
            phanTram: chiTieu > 0 ? r1((100 * dd) / chiTieu) : 0,
            phanTramLeRa: r1(100 * leRa),
            canMoiNgay: ngayConLai > 0 ? Math.max(0, Math.round((chiTieu - dd) / ngayConLai)) : 0,
          };
        })
        .filter((b) => b.chiTieu > 0 || b.daDat > 0)
        .sort((a, b) => b.chiTieu - a.chiTieu)
    : [];

  // NĂM
  const nam = v.homNay.slice(0, 4);
  let mtNam = 0;
  let soThangDat = 0;
  let leRaNam = 0;
  for (const [t, mt] of Object.entries(v.mucTieuNam)) {
    if (!t.startsWith(`${nam}-`) || !(mt > 0)) continue;
    mtNam += mt;
    soThangDat += 1;
    if (t < thang) leRaNam += mt;
    else if (t === thang) leRaNam += mt * leRa;
  }

  return {
    thang,
    homNay: v.homNay,
    soNgayThang,
    ngayDaQua,
    ngayConLai,
    mucTieu,
    daDat,
    phanTram: mucTieu ? r1((100 * daDat) / mucTieu) : null,
    phanTramLeRa: r1(100 * leRa),
    nhipThucTe,
    duKienCuoiThang,
    thieuDuKien: mucTieu ? Math.max(0, mucTieu - duKienCuoiThang) : 0,
    canHomNay: mucTieu ? Math.max(0, Math.round((mucTieu - daDat) / ngayConLai)) : null,
    binhQuanNgay,
    homQua: v.homQua,
    phanTramHomQua: binhQuanNgay ? r1((100 * v.homQua) / binhQuanNgay) : null,
    trangThai: trangThaiMucTieu(mucTieu, daDat, duKienCuoiThang),
    nam: {
      nam,
      mucTieu: mtNam,
      soThangDat,
      tuThang: v.tuThangNam ?? `${nam}-01`,
      daDat: v.daDatNam,
      leRa: Math.round(leRaNam),
      phanTram: mtNam > 0 ? r1((100 * v.daDatNam) / mtNam) : null,
      phanTramLeRa: mtNam > 0 ? r1((100 * leRaNam) / mtNam) : null,
    },
    boPhan,
    donBay: v.donBay,
  };
}

export const TEN_BO_PHAN: Record<NhomBoPhan, string> = {
  web: "Website",
  resale: "Resale",
  cskh: "CSKH",
  sale_page: "Sale Page",
  shopee: "Shopee",
  khac: "Khác",
};

const tien = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;

/** Kế hoạch MẪU khi AI tắt / lỗi — máy ghép từ số, mỗi bộ phận đang thiếu một dòng. */
export function keHoachMau(b: BamMucTieu): { boPhan: string; viec: string[] }[] {
  if (!b.mucTieu) return [];
  const d = b.donBay;
  const viecCua: Record<NhomBoPhan, string[]> = {
    sale_page: [
      d.choLenDon ? `Lên đơn ngay ${d.choLenDon} khách đã chốt trong chat (trang Chốt chưa lên đơn).` : "",
      d.inboxTiemNang ? `Nhắn lại ${d.inboxTiemNang} khách inbox có khả năng ra đơn (Tăng doanh thu cùng SIMI).` : "",
      d.khachDangCho ? `Trả lời ${d.khachDangCho} khách đang chờ trên page.` : "",
    ],
    resale: [
      d.hangCho ? `Chia và gọi khách trong hàng chờ (${d.hangCho} khách) — chia phần mới nhất trước.` : "",
      d.khachLauChuaMua ? `Gọi ${d.khachLauChuaMua} khách có hạng lâu chưa mua lại.` : "",
    ],
    cskh: [
      d.viecChamHomNay || d.viecQuaHan ? `Làm ${d.viecChamHomNay} việc chăm đến hạn hôm nay, xử lý dần ${d.viecQuaHan} việc quá hạn.` : "",
      d.khachSapLenHang ? `Mời ${d.khachSapLenHang} khách sắp lên hạng mua thêm để lên hạng.` : "",
    ],
    web: [d.donWebCho ? `Lên ngay ${d.donWebCho} đơn website chưa lên Nhanh.` : ""],
    shopee: [],
    khac: [],
  };
  return b.boPhan
    // Chỉ bộ phận đang CHẬM hơn mức lẽ ra phải đạt tới hôm qua — đầu tháng ai cũng "chưa đủ chỉ tiêu".
    .filter((p) => p.daDat < p.chiTieu && p.phanTram < p.phanTramLeRa)
    .map((p) => ({
      boPhan: p.ten,
      viec: [
        `Cần ${tien(p.canMoiNgay)}/ngày từ hôm nay để đủ chỉ tiêu ${tien(p.chiTieu)} (đang ${p.phanTram}%, lẽ ra ${p.phanTramLeRa}%).`,
        ...viecCua[p.nhom].filter(Boolean),
      ],
    }));
}

/** Một dòng tóm tắt cho lời nhắn / thông báo (KHÔNG tiền — luật thông báo). */
export function dongMucTieuThongBao(b: BamMucTieu): string {
  if (!b.mucTieu || b.phanTram == null) return "";
  return `Tháng đạt ${b.phanTram}% mục tiêu (lẽ ra ${b.phanTramLeRa}%) — ${NHAN_TRANG_THAI[b.trangThai].toLowerCase()}.`;
}

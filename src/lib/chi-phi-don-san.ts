/**
 * CHI PHÍ TỪNG ĐƠN SHOPEE — phần THUẦN (22/10/2026 — chủ: "phần doanh thu shopee đang thiếu phần chi
 * phí ads của shopee (hiện tất cả các chi phí cho 1 đơn hàng)"). Test: chi-phi-don-san.test.ts.
 *
 * Nhanh cho mỗi đơn Shopee: tiền hàng, `carrier.ecomFee` (phí sàn — MỘT con số tổng, không tách hoa
 * hồng / phí dịch vụ / thanh toán), `payment.businessPayment` (shop thực nhận). Nhanh KHÔNG có tiền
 * quảng cáo Shopee → lấy từ sổ chi phí (loại "Quảng cáo Shopee", nhập tay) rồi PHÂN BỔ cho đơn trong kỳ
 * theo tỷ lệ tiền hàng. Giá vốn = SL × giá vốn bình quân Nhanh (prices.avgCost).
 *   lợi nhuận = thực nhận − ads phân bổ − giá vốn
 */

export type DonSanChiPhi = {
  tienHang: number;
  phiSan: number;
  /** Shop thực nhận (Nhanh). 0/thiếu → tiền hàng − phí sàn. */
  thucNhan: number;
  giaVon: number;
  /** Có SP chưa có giá vốn trên Nhanh → lợi nhuận đơn này cao ảo. */
  thieuGiaVon: boolean;
};

export type DongChiPhi<T> = T & {
  thucNhanTinh: number;
  /** Phần chênh còn lại Nhanh trừ ngoài phí sàn (thường 0). */
  phiKhac: number;
  adsPhanBo: number;
  loiNhuan: number;
  /** % lợi nhuận trên tiền hàng (null khi tiền hàng 0). */
  tyLeLoiNhuan: number | null;
};

/** Phân bổ `adsKy` cho các đơn theo tỷ lệ tiền hàng; làm tròn đồng, phần lẻ dồn đơn cuối. */
export function phanBoChiPhiDonSan<T extends DonSanChiPhi>(ds: T[], adsKy: number): DongChiPhi<T>[] {
  const tong = ds.reduce((t, d) => t + Math.max(0, d.tienHang), 0);
  let daChia = 0;
  return ds.map((d, i) => {
    const thucNhanTinh = d.thucNhan > 0 ? d.thucNhan : Math.max(0, d.tienHang - d.phiSan);
    const phiKhac = Math.max(0, d.tienHang - d.phiSan - thucNhanTinh);
    let ads = 0;
    if (adsKy > 0 && tong > 0) {
      ads = i === ds.length - 1 ? adsKy - daChia : Math.round((adsKy * Math.max(0, d.tienHang)) / tong);
      daChia += ads;
    }
    const loiNhuan = thucNhanTinh - ads - d.giaVon;
    return {
      ...d,
      thucNhanTinh,
      phiKhac,
      adsPhanBo: ads,
      loiNhuan,
      tyLeLoiNhuan: d.tienHang > 0 ? Math.round((loiNhuan / d.tienHang) * 1000) / 10 : null,
    };
  });
}

/**
 * CHI TIẾT ĐƠN NHƯ TRÊN NHANH — phần THUẦN (10/10/2026, test ở chi-tiet-don.test.ts).
 * Chủ: "cho tôi hiện chi tiết từng đơn trong phần tình trạng đơn như trên nhanh".
 *
 * Nguồn: `shipping_orders.raw_response` (dòng đơn v3 Nhanh — cron/webhook ghi lại khi Nhanh đổi)
 * và `raw_request` (bản CRM gửi lúc lên đơn: có ghi chú, nguồn). Đơn webhook cũ bọc trong
 * `data`. Trường nào bản Nhanh thiếu thì lấy bản CRM gửi.
 */

type R = Record<string, unknown>;
const obj = (v: unknown): R => (v && typeof v === "object" && !Array.isArray(v) ? (v as R) : {});
const so = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const chu = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).trim();
  return s && s !== "0" ? s : null;
};
const tien = (v: unknown): number => so(obj(v).amount ?? v);
const lucUnix = (v: unknown): string | null => {
  const n = so(v);
  return n > 1_000_000_000 ? new Date(n * 1000).toISOString() : null;
};

export const KENH_BAN: Record<number, string> = {
  1: "Admin", 2: "Website", 10: "API", 20: "Facebook", 21: "Instagram", 41: "Lazada", 42: "Shopee",
  43: "Sendo", 45: "Tiki", 48: "TikTok Shop", 49: "Zalo OA", 50: "Shopee chat", 51: "Lazada chat", 52: "Zalo cá nhân",
};

export const LOAI_DON: Record<number, string> = {
  1: "Giao hàng tận nhà", 2: "Mua tại quầy", 3: "Đặt trước", 5: "Đổi quà", 10: "Xin báo giá", 12: "Đổi sản phẩm",
  14: "Khách trả lại hàng", 15: "Hàng chuyển kho", 16: "Đơn hoàn một phần", 17: "Đền bù mất hàng",
};

export type DongChiTiet = {
  ma: string | null;
  ten: string;
  donVi: string | null;
  sl: number;
  donGia: number;
  chietKhau: number;
  thanhTien: number;
};

export type ChiTietDon = {
  loaiDon: string | null;
  kenh: string | null;
  nguon: string | null;
  maApp: string | null;
  nhanVien: string | null;
  nguoiTao: string | null;
  nguoiDongGoi: string | null;
  khoId: number | null;
  khach: { ten: string | null; sdt: string | null; diaChi: string | null; khuVuc: string | null; cityId: number | null; districtId: number | null; wardId: number | null };
  sanPham: DongChiTiet[];
  quaTang: { ten: string; sl: number }[];
  thanhToan: {
    tienHang: number;
    chietKhauDon: number;
    phiShipKhach: number;
    datCoc: number;
    chuyenKhoan: number;
    quetThe: number;
    diem: number;
    vat: number;
    cod: number;
    shopNhan: number | null;
  };
  vanChuyen: {
    hang: string | null;
    dichVu: string | null;
    maVanDon: string | null;
    maPhanLoai: string | null;
    khoiLuong: number | null;
    phiVc: number | null;
    phiCod: number | null;
    phiHoan: number | null;
    phiSan: number | null;
    choXemHang: boolean | null;
    theoDoi: string | null;
  };
  moc: { tao: string | null; xacNhan: string | null; dongGoi: string | null; guiHang: string | null; giao: string | null; capNhat: string | null };
  ghiChu: string | null;
  ghiChuNoiBo: string | null;
};

/** Đọc chi tiết đơn từ bản Nhanh + bản CRM gửi. */
export function docChiTietDon(rawResponse: unknown, rawRequest: unknown): ChiTietDon {
  let n = obj(rawResponse);
  if (!n.info && obj(n.data).info) n = obj(n.data);
  const q = obj(rawRequest);
  const info = obj(n.info);
  const qInfo = obj(q.info);
  const ch = Object.keys(obj(n.channel)).length ? obj(n.channel) : obj(q.channel);
  const addr = Object.keys(obj(n.shippingAddress)).length ? obj(n.shippingAddress) : obj(q.shippingAddress);
  const car = Object.keys(obj(n.carrier)).length ? obj(n.carrier) : obj(q.carrier);
  const pay = Object.keys(obj(n.payment)).length ? obj(n.payment) : obj(q.payment);
  const dsSp = (Array.isArray(n.products) && n.products.length ? n.products : Array.isArray(q.products) ? q.products : []) as R[];

  const sanPham: DongChiTiet[] = dsSp.map((p) => {
    const sl = so(p.quantity);
    const donGia = so(p.price ?? p.productPrice);
    // v3: discount = CK mỗi đơn vị, discountAmount = CK cả dòng; bản CRM gửi: discount = CK cả dòng.
    const ckDong = p.discountAmount != null ? so(p.discountAmount) : so(p.discount);
    const thanhTien = p.totalAmount != null ? so(p.totalAmount) : p.productMoney != null ? so(p.productMoney) : donGia * sl - ckDong;
    return {
      ma: chu(p.code ?? p.productCode),
      ten: String(p.name ?? p.productName ?? "(không tên)").trim(),
      donVi: chu(obj(p.unit).name),
      sl,
      donGia,
      chietKhau: ckDong,
      thanhTien,
    };
  });
  const quaTang = ((Array.isArray(n.gifts) ? n.gifts : []) as R[]).map((g) => ({ ten: String(g.name ?? "Quà"), sl: so(g.quantity) || 1 }));
  const tienHang = sanPham.reduce((t, x) => t + x.thanhTien, 0);
  const tenKenh = KENH_BAN[so(ch.saleChannel)];
  const ts = ch.trafficSource;
  const svc = obj(car.service);

  return {
    loaiDon: LOAI_DON[so(info.type ?? qInfo.type)] ?? null,
    kenh: tenKenh ?? null,
    nguon: chu(typeof ts === "string" ? ts : obj(ts).name) ?? chu(ch.sourceName),
    maApp: chu(ch.appOrderId),
    nhanVien: chu(info.saleName),
    nguoiTao: chu(info.createdByName),
    nguoiDongGoi: chu(info.packName),
    khoId: so(info.depotId ?? qInfo.depotId) || null,
    khach: {
      ten: chu(addr.name),
      sdt: chu(addr.mobile),
      diaChi: chu(addr.address),
      khuVuc: typeof addr.location === "string" ? chu(addr.location) : null,
      cityId: so(addr.cityId) || null,
      districtId: so(addr.districtId) || null,
      wardId: so(addr.wardId) || null,
    },
    sanPham,
    quaTang,
    thanhToan: {
      tienHang,
      chietKhauDon: tien(pay.discount),
      phiShipKhach: so(car.customerShipFee ?? q.customerShipFee),
      datCoc: tien(pay.deposit),
      chuyenKhoan: tien(pay.transfer),
      quetThe: tien(pay.credit),
      diem: tien(pay.usedPoints),
      vat: tien(pay.vat),
      cod: so(pay.codAmount),
      shopNhan: pay.businessPayment != null ? so(pay.businessPayment) : null,
    },
    vanChuyen: {
      hang: chu(car.name),
      dichVu: chu(svc.code ?? svc.name),
      maVanDon: chu(car.carrierCode),
      maPhanLoai: chu(car.carrierSortCode),
      khoiLuong: car.weight != null ? so(car.weight) : null,
      phiVc: car.shipFee != null ? so(car.shipFee) : null,
      phiCod: car.codFee != null ? so(car.codFee) : null,
      phiHoan: car.returnFee != null ? so(car.returnFee) : null,
      phiSan: so(car.ecomFee) || null,
      choXemHang: car.checkGoods == null ? null : so(car.checkGoods) === 1,
      theoDoi: chu(info.trackingUrl),
    },
    moc: {
      tao: lucUnix(info.createdAt),
      xacNhan: lucUnix(info.confirmedAt),
      dongGoi: lucUnix(info.packedAt),
      guiHang: lucUnix(car.sendCarrierAt),
      giao: lucUnix(car.deliveryAt ?? info.deliveryAt),
      capNhat: lucUnix(info.updatedAt),
    },
    ghiChu: chu(info.description ?? qInfo.description),
    ghiChuNoiBo: chu(info.privateDescription ?? qInfo.privateDescription),
  };
}

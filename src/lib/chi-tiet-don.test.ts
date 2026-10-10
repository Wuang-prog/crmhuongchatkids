import { describe, expect, it } from "vitest";
import { docChiTietDon } from "@/lib/chi-tiet-don";

const v3 = {
  info: { id: 861858640, type: 1, status: 59, saleName: "CHI QUYNH", createdByName: "CHI QUYNH", packName: "Chị Hiền", depotId: 164228, createdAt: 1791528002, packedAt: 1791528195, confirmedAt: 0, updatedAt: 1791529787, trackingUrl: "https://nhanh.vn/tracking?x" },
  channel: { saleChannel: 1, trafficSource: "CSKH" },
  carrier: { name: "JT Express", service: { code: "Standard" }, carrierCode: "802839628850", carrierSortCode: "176 - D225J01", weight: 500, shipFee: 16000, codFee: 0, returnFee: 0, customerShipFee: 30000, checkGoods: 1, sendCarrierAt: 1791528185, deliveryAt: 1791528000 },
  payment: { discount: { amount: 0 }, deposit: { amount: 0 }, transfer: { amount: 0 }, credit: { amount: 0 }, codAmount: 993000, businessPayment: 977000, vat: { amount: 0 } },
  products: [{ code: "C000652", name: "Sữa rửa mặt meso 2in1", unit: { name: "Hộp" }, price: 963000, quantity: 1, discount: 0, discountAmount: 0, totalAmount: 963000 }],
  shippingAddress: { name: "A", mobile: "0900000000", address: "12 ngõ 3", cityId: 254, districtId: 318, wardId: 1053, location: "Phường X, Quận Y, Hà Nội" },
};

describe("docChiTietDon", () => {
  it("đọc đủ dòng v3", () => {
    const d = docChiTietDon(v3, null);
    expect(d.kenh).toBe("Admin");
    expect(d.loaiDon).toBe("Giao hàng tận nhà");
    expect(d.nguon).toBe("CSKH");
    expect(d.nhanVien).toBe("CHI QUYNH");
    expect(d.nguoiDongGoi).toBe("Chị Hiền");
    expect(d.sanPham[0]).toMatchObject({ ma: "C000652", donVi: "Hộp", sl: 1, thanhTien: 963000 });
    expect(d.thanhToan).toMatchObject({ tienHang: 963000, phiShipKhach: 30000, cod: 993000, shopNhan: 977000 });
    expect(d.vanChuyen).toMatchObject({ hang: "JT Express", maVanDon: "802839628850", maPhanLoai: "176 - D225J01", choXemHang: true });
    expect(d.moc.xacNhan).toBeNull();
    expect(d.moc.dongGoi).toBe(new Date(1791528195000).toISOString());
    expect(d.khach.khuVuc).toContain("Hà Nội");
  });

  it("đơn webhook bọc data + bản CRM gửi bổ sung ghi chú", () => {
    const d = docChiTietDon(
      { event: "orderAdd", data: { info: { id: 1, status: 54 }, products: [] } },
      { info: { privateDescription: "Gọi trước khi giao", type: 1 }, products: [{ name: "Canxi", price: 100000, quantity: 2, discount: 20000 }], channel: { saleChannel: 10 } },
    );
    expect(d.ghiChuNoiBo).toBe("Gọi trước khi giao");
    expect(d.kenh).toBe("API");
    expect(d.sanPham[0]).toMatchObject({ ten: "Canxi", sl: 2, chietKhau: 20000, thanhTien: 180000 });
  });

  it("rỗng không nổ", () => {
    const d = docChiTietDon(null, undefined);
    expect(d.sanPham).toEqual([]);
    expect(d.thanhToan.tienHang).toBe(0);
  });
});

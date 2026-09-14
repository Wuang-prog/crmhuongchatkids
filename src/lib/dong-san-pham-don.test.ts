import { describe, it, expect } from "vitest";
import { dongSanPhamCuaDon, tongTienDong } from "./dong-san-pham-don";

// Hình dạng THẬT lấy từ CSDL 23/08/2026 (rút gọn các trường không dùng).
const DON_NHAP_NHANH = {
  rawResponse: {
    products: [
      {
        id: 186,
        code: "TPCN00025",
        name: "Canxi Hàn",
        price: 2480000,
        quantity: 1,
        weight: 1500,
        avgCost: 1890000,
      },
    ],
  },
};

const DON_CRM = {
  rawRequest: {
    productList: [
      { id: "4828", name: "dk3 | 1 lọ 30ml × 2", price: 780000, quantity: 1 },
    ],
  },
};

describe("dongSanPhamCuaDon", () => {
  it("đọc được đơn NHẬP từ Nhanh (7.010 đơn đang ở dạng này)", () => {
    expect(dongSanPhamCuaDon(DON_NHAP_NHANH)).toEqual([
      { ma: "TPCN00025", ten: "Canxi Hàn", soLuong: 1, donGia: 2480000, thanhTien: 2480000 },
    ]);
  });

  it("đọc được đơn CRM tự lên", () => {
    const d = dongSanPhamCuaDon(DON_CRM);
    expect(d).toHaveLength(1);
    expect(d[0].ten).toBe("dk3 | 1 lọ 30ml × 2");
    expect(d[0].thanhTien).toBe(780000);
  });

  it("nhân đúng số lượng ra thành tiền", () => {
    const d = dongSanPhamCuaDon({
      rawResponse: { products: [{ name: "D3K2", price: 390000, quantity: 3 }] },
    });
    expect(d[0].thanhTien).toBe(1170000);
  });

  it("thiếu số lượng thì coi là 1, không ra thành tiền 0", () => {
    // Ra 0 sẽ khiến người đọc tưởng đơn miễn phí.
    const d = dongSanPhamCuaDon({
      rawResponse: { products: [{ name: "Canxi", price: 500000 }] },
    });
    expect(d[0].soLuong).toBe(1);
    expect(d[0].thanhTien).toBe(500000);
  });

  it("KHÔNG nhân đôi khi đơn có cả request lẫn response", () => {
    const d = dongSanPhamCuaDon({ ...DON_NHAP_NHANH, ...DON_CRM });
    expect(d).toHaveLength(1);
    expect(d[0].ma).toBe("TPCN00025"); // ưu tiên response (dữ liệu Nhanh xác nhận)
  });

  it("đơn không có chi tiết → mảng rỗng, không ném lỗi", () => {
    expect(dongSanPhamCuaDon({})).toEqual([]);
    expect(dongSanPhamCuaDon({ rawResponse: null })).toEqual([]);
    expect(dongSanPhamCuaDon({ rawResponse: { products: [] } })).toEqual([]);
    expect(dongSanPhamCuaDon({ rawResponse: "hỏng" })).toEqual([]);
  });

  it("bỏ dòng không có tên thay vì hiện dòng trống", () => {
    const d = dongSanPhamCuaDon({
      rawResponse: { products: [{ price: 1000 }, { name: "OK", price: 2000 }] },
    });
    expect(d).toHaveLength(1);
    expect(d[0].ten).toBe("OK");
  });

  it("giá dạng chuỗi vẫn cộng đúng (Nhanh trả lẫn kiểu)", () => {
    const d = dongSanPhamCuaDon({
      rawResponse: { products: [{ name: "A", price: "250000", quantity: "2" }] },
    });
    expect(d[0].thanhTien).toBe(500000);
  });

  it("tongTienDong cộng đúng nhiều dòng", () => {
    const d = dongSanPhamCuaDon({
      rawResponse: {
        products: [
          { name: "Canxi Hàn", price: 2480000, quantity: 1 },
          { name: "D3K2", price: 390000, quantity: 2 },
        ],
      },
    });
    expect(tongTienDong(d)).toBe(3260000);
  });
});

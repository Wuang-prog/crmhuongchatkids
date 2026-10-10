import { describe, it, expect } from "vitest";
import { mapNhanhStatus } from "./nhanh";

// Webhook Nhanh phụ thuộc map này để set shipping_orders.status + leads.delivered_at.
// Sai 1 mã = báo cáo COD/giao hàng lệch → test đóng đinh mã trạng thái THẬT.
describe("mapNhanhStatus — mã số Nhanh.vn", () => {
  it.each([
    [60, "da_giao"],
    [61, "tra_hang"],
    [63, "huy"],
    [64, "huy"],
    [59, "dang_giao"],
    [57, "cho_xac_nhan"], // "Chờ khách xác nhận" — bảng chính thức (10/10/2026)
    [58, "huy"], // "Hãng vận chuyển hủy đơn"
    [56, "da_xac_nhan"],
    [40, "da_xac_nhan"],
    [54, "cho_xac_nhan"],
  ])("mã %s → %s", (code, expected) => {
    expect(mapNhanhStatus(code)).toBe(expected);
    expect(mapNhanhStatus(String(code))).toBe(expected);
  });
});

describe("mapNhanhStatus — chuỗi statusName/statusCode", () => {
  it.each([
    ["Success", "da_giao"],
    ["Thành công", "da_giao"],
    ["Đang chuyển", "dang_giao"],
    ["Shipping", "dang_giao"],
    ["HVC hủy", "huy"],
    ["CarrierCanceled", "huy"],
    ["Đang hoàn", "tra_hang"],
    ["Xác nhận", "da_xac_nhan"],
    ["New", "cho_xac_nhan"],
    ["Mới", "cho_xac_nhan"],
  ])("'%s' → %s", (name, expected) => {
    expect(mapNhanhStatus(name)).toBe(expected);
  });

  it("giá trị lạ/rỗng → cho_xac_nhan (an toàn, không tự tính COD nhầm)", () => {
    expect(mapNhanhStatus(null)).toBe("cho_xac_nhan");
    expect(mapNhanhStatus("")).toBe("cho_xac_nhan");
    expect(mapNhanhStatus("xyz-không-rõ")).toBe("cho_xac_nhan");
  });

  it("thứ tự ưu tiên: hủy thắng các từ khóa khác", () => {
    // "hủy giao" chứa cả 'hủy' lẫn 'giao' → phải là huy (kiểm hủy trước)
    expect(mapNhanhStatus("Đơn đã hủy")).toBe("huy");
  });
});

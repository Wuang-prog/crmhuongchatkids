import { describe, expect, it } from "vitest";
import { chonDonCanNhap, type DonNhanhMoi } from "./don-nhanh-moi-loc";

const now = new Date("2026-10-02T08:00:00Z"); // 15:00 giờ VN
const don = (o: Partial<DonNhanhMoi>): DonNhanhMoi => ({
  id: "1",
  saleName: "Thủy Tiên cskh",
  customerMobile: "0933227586",
  createdDateTime: "2026-10-02 13:30:00",
  trangThai: "cho_xac_nhan",
  ...o,
});
const ten = new Set(["thủy tiên cskh"]);

describe("chonDonCanNhap", () => {
  it("nhận đơn tên đã nối, chưa có trong CRM", () => {
    expect(chonDonCanNhap([don({})], ten, new Set(), now)).toHaveLength(1);
  });
  it("tên khớp không phân biệt hoa thường / khoảng trắng", () => {
    expect(chonDonCanNhap([don({ saleName: "  THỦY   Tiên cskh " })], ten, new Set(), now)).toHaveLength(1);
  });
  it("bỏ đơn đã có, tên lạ, hủy/hoàn, thiếu SĐT", () => {
    const ds = [
      don({ id: "a" }),
      don({ id: "b", saleName: "Telesale" }),
      don({ id: "c", trangThai: "huy" }),
      don({ id: "d", trangThai: "tra_hang" }),
      don({ id: "e", customerMobile: "123" }),
    ];
    expect(chonDonCanNhap(ds, ten, new Set(["a"]), now)).toEqual([]);
  });
  it("đơn vừa tạo dưới 10 phút để lượt sau (có thể là đơn CRM đang ghi)", () => {
    expect(chonDonCanNhap([don({ createdDateTime: "2026-10-02 14:55:00" })], ten, new Set(), now)).toEqual([]);
    expect(chonDonCanNhap([don({ createdDateTime: "2026-10-02 14:49:00" })], ten, new Set(), now)).toHaveLength(1);
  });
  it("đơn gõ tay trên Nhanh (appOrderId rỗng/0) → nhận NGAY; đơn do app/CRM tạo → bỏ", () => {
    const vuaTao = "2026-10-02 14:59:00";
    expect(chonDonCanNhap([don({ createdDateTime: vuaTao, appOrderId: "" })], ten, new Set(), now)).toHaveLength(1);
    expect(chonDonCanNhap([don({ createdDateTime: vuaTao, appOrderId: "0" })], ten, new Set(), now)).toHaveLength(1);
    expect(chonDonCanNhap([don({ appOrderId: "5409-r2" })], ten, new Set(), now)).toEqual([]);
  });

  it("đơn đã giao vẫn nhận (giao trong ngày, chưa tới lượt import 2h sáng)", () => {
    expect(chonDonCanNhap([don({ trangThai: "da_giao" })], ten, new Set(), now)).toHaveLength(1);
  });

  it("cửa hàng riêng (tenDaNoi null): nhận mọi tên NV, vẫn bỏ huỷ/hoàn", () => {
    expect(chonDonCanNhap([don({ saleName: "Ai đó lạ" })], null, new Set(), now)).toHaveLength(1);
    expect(chonDonCanNhap([don({ saleName: "Ai đó lạ", trangThai: "tra_hang" })], null, new Set(), now)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { doDiaGioiV2, type TinhV2 } from "@/lib/do-dia-gioi-v2";

const cay: TinhV2[] = [
  {
    cityId: 254,
    city: "Hà Nội",
    wards: [
      { wardId: 1057, ward: "Phường Ngọc Hà" },
      { wardId: 1062, ward: "Phường Giảng Võ" },
      { wardId: 2001, ward: "Xã Phúc Thịnh" },
    ],
  },
  { cityId: 255, city: "Hồ Chí Minh", wards: [{ wardId: 3001, ward: "Phường Sài Gòn" }, { wardId: 3002, ward: "Phường Bến Thành" }] },
  { cityId: 300, city: "Bắc Ninh", wards: [{ wardId: 4001, ward: "Phường Kinh Bắc" }] },
];

describe("doDiaGioiV2", () => {
  it("nhận tỉnh + phường từ địa chỉ mới", () => {
    expect(doDiaGioiV2("Số 5 ngõ 10 Đội Cấn, Phường Ngọc Hà, Hà Nội", cay)).toEqual({ cityId: 254, wardId: 1057 });
    expect(doDiaGioiV2("thôn Đông, xã phúc thịnh, tp hà nội", cay)).toEqual({ cityId: 254, wardId: 2001 });
  });
  it("tên trần không tiền tố, viết tắt HCM", () => {
    expect(doDiaGioiV2("12 Lê Lợi, Bến Thành, HCM", cay)).toEqual({ cityId: 255, wardId: 3002 });
  });
  it("chỉ nhận ra tỉnh → phường để trống, không đoán", () => {
    expect(doDiaGioiV2("khu 3, Bắc Ninh", cay)).toEqual({ cityId: 300, wardId: null });
  });
  it("không có tỉnh → trống hết", () => {
    expect(doDiaGioiV2("số 5 đường ABC", cay)).toEqual({ cityId: null, wardId: null });
    expect(doDiaGioiV2("", cay)).toEqual({ cityId: null, wardId: null });
  });
  it("ưu tiên tỉnh ở CUỐI địa chỉ (tên đường trùng tên tỉnh)", () => {
    expect(doDiaGioiV2("88 phố Bắc Ninh, Phường Giảng Võ, Hà Nội", cay)).toEqual({ cityId: 254, wardId: 1062 });
  });
});

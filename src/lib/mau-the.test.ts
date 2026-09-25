import { describe, expect, it } from "vitest";
import { chuTrenNen, khoaThe, kieuThe } from "./mau-the";

describe("mau-the", () => {
  it("khoá thẻ gộp khoảng trắng cuối + hoa thường (Pancake trả 'Thu Huyền ', 'CLy ')", () => {
    expect(khoaThe("Thu Huyền ")).toBe(khoaThe("thu huyền"));
    expect(khoaThe("CLy ")).toBe("cly");
  });
  it("chữ đọc được trên nền: vàng → chữ tối, đen/hồng đậm → chữ trắng (màu thật Pancake)", () => {
    expect(chuTrenNen("#ffc53d")).toBe("#1c1917"); // Thắm
    expect(chuTrenNen("#100507")).toBe("#ffffff"); // Linhh
    expect(chuTrenNen("#d21190")).toBe("#ffffff"); // Thu Huyền
    expect(chuTrenNen("rác")).toBe("#ffffff");
  });
  it("không có màu → không style (dùng màu mặc định của giao diện)", () => {
    expect(kieuThe(undefined, true)).toBeUndefined();
    expect(kieuThe("#1890ff", true)).toMatchObject({ backgroundColor: "#1890ff" });
  });
});

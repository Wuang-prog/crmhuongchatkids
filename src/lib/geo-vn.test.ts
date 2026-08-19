import { describe, expect, it } from "vitest";
import { normalizeGeoToken, resolveVnProvince } from "@/lib/geo-vn";

describe("normalizeGeoToken", () => {
  it("bỏ dấu + lowercase + bỏ khoảng trắng", () => {
    expect(normalizeGeoToken("Hà Nội")).toBe("hanoi");
  });

  it("cắt tiền tố 'TP.' và dấu câu", () => {
    expect(normalizeGeoToken("TP. Hồ Chí Minh")).toBe("hochiminh");
    expect(normalizeGeoToken("Thành phố Hồ Chí Minh")).toBe("hochiminh");
    expect(normalizeGeoToken("Tỉnh Thanh Hoá")).toBe("thanhhoa");
  });

  it("'Thanh Hoá' và 'Thanh Hóa' ra cùng một chuỗi (dấu đặt khác nhau)", () => {
    expect(normalizeGeoToken("Thanh Hoá")).toBe("thanhhoa");
    expect(normalizeGeoToken("Thanh Hóa")).toBe("thanhhoa");
  });

  it("chuỗi rác (số + dấu câu) → rỗng", () => {
    expect(normalizeGeoToken("123 !!! ???")).toBe("");
    expect(normalizeGeoToken("")).toBe("");
    expect(normalizeGeoToken(null)).toBe("");
  });

  it("KHÔNG cắt tiền tố khi nó chỉ là chuỗi con của tên tỉnh", () => {
    // "Quảng Ninh" bắt đầu bằng "quan" — cắt kiểu chuỗi con sẽ ra "gninh"
    expect(normalizeGeoToken("Quảng Ninh")).toBe("quangninh");
    // "Thanh Hoá" bắt đầu bằng "thanh" — không được ăn nhầm tiền tố "thanh pho"
    expect(normalizeGeoToken("Thanh Hoá")).toBe("thanhhoa");
  });

  it("chữ đ được đổi thành d (NFD không tách được)", () => {
    expect(normalizeGeoToken("Đắk Lắk")).toBe("daklak");
    expect(normalizeGeoToken("Nam Định")).toBe("namdinh");
  });
});

describe("resolveVnProvince", () => {
  it("nhận tên tỉnh viết đủ kiểu", () => {
    expect(resolveVnProvince("Hà Nội")).toBe("hanoi");
    expect(resolveVnProvince("TP. Hồ Chí Minh")).toBe("hochiminh");
    expect(resolveVnProvince("Thanh Hoá")).toBe("thanhhoa");
    expect(resolveVnProvince("tphcm")).toBe("hochiminh");
    expect(resolveVnProvince("Thừa Thiên Huế")).toBe("hue");
  });

  it("rút tỉnh ra từ địa chỉ tự do (tỉnh nằm cuối)", () => {
    expect(resolveVnProvince("Số 5, ngõ 3, Cầu Giấy, Hà Nội")).toBe("hanoi");
    expect(resolveVnProvince("123 Lê Lợi, Q1, TP.HCM")).toBe("hochiminh");
    // "hanoi" lọt vào giữa chuỗi do chữ dính nhau — phải lấy tỉnh Ở CUỐI
    expect(resolveVnProvince("Thôn Hà, Nội Duệ, Tiên Du, Bắc Ninh")).toBe(
      "bacninh",
    );
  });

  it("chuỗi rác / không xác định được → null (KHÔNG gửi rác lên Meta)", () => {
    expect(resolveVnProvince("123 !!!")).toBeNull();
    expect(resolveVnProvince("abc xyz")).toBeNull();
    expect(resolveVnProvince("")).toBeNull();
    expect(resolveVnProvince(null)).toBeNull();
    expect(resolveVnProvince("Bangkok, Thailand")).toBeNull();
  });
});

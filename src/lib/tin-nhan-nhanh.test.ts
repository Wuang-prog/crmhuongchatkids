import { describe, expect, it } from "vitest";
import { locTinNhanNhanh, thayBienTinNhan } from "./tin-nhan-nhanh";

describe("thayBienTinNhan", () => {
  it("thay tên khách và tên nhân viên", () => {
    expect(
      thayBienTinNhan("Chào {ten}, {sale} bên Hương Chất Kids ạ", {
        ten: "Hằng Phạm",
        sale: "Nhu Quỳnh",
      }),
    ).toBe("Chào Hằng Phạm, Nhu Quỳnh bên Hương Chất Kids ạ");
  });

  it("thiếu tên khách → lùi về 'mẹ' chứ không để câu cụt", () => {
    expect(thayBienTinNhan("Chào {ten} ạ", {})).toBe("Chào mẹ ạ");
    expect(thayBienTinNhan("Chào {ten} ạ", { ten: "   " })).toBe("Chào mẹ ạ");
    expect(thayBienTinNhan("Chào {ten} ạ", { ten: null })).toBe("Chào mẹ ạ");
  });

  it("thiếu tên nhân viên → 'shop'", () => {
    expect(thayBienTinNhan("{sale} gửi mẹ", {})).toBe("shop gửi mẹ");
  });

  it("biến LẠ giữ nguyên — người viết mẫu tự thấy mình gõ sai", () => {
    expect(thayBienTinNhan("Giá {gia} nhé {ten}", { ten: "Lan" })).toBe(
      "Giá {gia} nhé Lan",
    );
  });

  it("nhiều lần cùng một biến đều được thay", () => {
    expect(thayBienTinNhan("{ten} ơi, {ten} xem giúp", { ten: "Mai" })).toBe(
      "Mai ơi, Mai xem giúp",
    );
  });

  it("không có biến thì giữ nguyên; mẫu rỗng → chuỗi rỗng", () => {
    expect(thayBienTinNhan("Bảng giá tháng 9", {})).toBe("Bảng giá tháng 9");
    expect(thayBienTinNhan("", { ten: "A" })).toBe("");
  });

  it("dấu ngoặc nhọn lạc lõng không làm vỡ", () => {
    expect(thayBienTinNhan("Giảm 5% { chỉ hôm nay", {})).toBe(
      "Giảm 5% { chỉ hôm nay",
    );
  });
});

describe("locTinNhanNhanh", () => {
  const ds = [
    { tieuDe: "Bảng giá canxi", noiDung: "Canxi 2.480k, D3K2 390k" },
    { tieuDe: "Chính sách đổi trả", noiDung: "Đổi trả trong 7 ngày" },
  ];
  it("khớp tiêu đề", () => {
    expect(locTinNhanNhanh(ds, "giá")).toHaveLength(1);
  });
  it("khớp cả NỘI DUNG (nhớ câu chứ không nhớ tiêu đề)", () => {
    expect(locTinNhanNhanh(ds, "d3k2")[0].tieuDe).toBe("Bảng giá canxi");
  });
  it("không phân biệt hoa thường; rỗng thì trả hết", () => {
    expect(locTinNhanNhanh(ds, "ĐỔI TRẢ")).toHaveLength(1);
    expect(locTinNhanNhanh(ds, "  ")).toHaveLength(2);
  });
});

describe("gõ /ký tự tắt (28/09/2026)", () => {
  it("bắt đầu bằng trước, chứa sau, bỏ dấu", async () => {
    const { goiYKyTuTat, laAnhHopLe } = await import("@/lib/tin-nhan-nhanh");
    const ds = [{ tieuDe: "fb.canxi" }, { tieuDe: "Canxi.váng.sữa" }, { tieuDe: "Giá.canxi" }, { tieuDe: "Lottexanh" }];
    expect(goiYKyTuTat(ds, "canxi").map((x) => x.tieuDe)).toEqual(["Canxi.váng.sữa", "fb.canxi", "Giá.canxi"]);
    expect(goiYKyTuTat(ds, "gia").map((x) => x.tieuDe)).toEqual(["Giá.canxi"]);
    expect(laAnhHopLe("https://content.pancake.vn/2-24/a.jpg")).toBe(true);
    expect(laAnhHopLe("https://evil.com/a.jpg")).toBe(false);
  });
});

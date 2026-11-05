import { describe, expect, it } from "vitest";
import { docBangNhapKho, docSoLuong } from "@/lib/kho-nhap-file";

const dm = [
  { nhanhId: 185, ma: "TPCN00025.G", ten: "Canxi hàn gói lẻ" },
  { nhanhId: 172, ma: "TP00024.G", ten: "Gạc hươu non gói lẻ" },
  { nhanhId: 9, ma: null, ten: "Quà tặng túi" },
];

describe("đọc file nhập kho", () => {
  it("cột Giá trị tồn: đọc số có dấu chấm, để trống là null, sai thì báo lỗi; không nhầm với cột số lượng", () => {
    const kq = docBangNhapKho(
      [
        ["Mã sản phẩm", "Tên sản phẩm", "Tồn hiện tại", "Giá trị tồn", "Số lượng", "Ghi chú"],
        ["TPCN00025.G", "", 0, "1.200.000", 10, ""],
        ["TP00024.G", "", 0, "", 5, ""],
      ],
      dm,
    );
    expect(kq.dong.map((d) => [d.sl, d.giaTri, d.loi])).toEqual([
      [10, 1200000, null],
      [5, null, null],
    ]);
    const sai = docBangNhapKho([["Mã sản phẩm", "Số lượng", "Giá trị tồn"], ["TP00024.G", 5, "abc"]], dm);
    expect(sai.dong[0].loi).toBe("Giá trị tồn không hợp lệ");
    const am = docBangNhapKho([["Mã sản phẩm", "Số lượng", "Giá trị tồn"], ["TP00024.G", 5, -1]], dm);
    expect(am.dong[0].loi).toBe("Giá trị tồn không hợp lệ");
  });
  it("file mẫu CRM: tiêu đề có dấu, bỏ cột Tồn hiện tại", () => {
    const kq = docBangNhapKho(
      [
        ["Mã sản phẩm", "Tên sản phẩm", "Tồn hiện tại", "Số lượng", "Ghi chú"],
        ["tpcn00025.g", "Canxi hàn gói lẻ", 0, 120, "lô 10"],
        ["TP00024.G", "Gạc hươu non gói lẻ", 0, "1.200", ""],
        ["", "", "", "", ""],
      ],
      dm,
    );
    expect(kq.loiChung).toBeNull();
    expect(kq.dong.map((d) => [d.nhanhId, d.sl, d.loi])).toEqual([
      [185, 120, null],
      [172, 1200, null],
    ]);
    expect(kq.dong[0].ghiChu).toBe("lô 10");
  });

  it("tiêu đề không dấu, dòng tiêu đề không ở dòng đầu, khớp theo tên khi không có mã", () => {
    const kq = docBangNhapKho(
      [["PHIEU KIEM KHO"], [], ["Ten san pham", "SL"], ["Quà tặng túi", 5]],
      dm,
    );
    expect(kq.dong[0]).toMatchObject({ nhanhId: 9, sl: 5, loi: null, dong: 4 });
  });

  it("báo lỗi từng dòng; dòng trống số lượng bỏ qua", () => {
    const kq = docBangNhapKho(
      [["Mã", "Số lượng"], ["XXX", 3], ["TP00024.G", ""], ["TPCN00025.G", "abc"], ["TP00024.G", 2]],
      dm,
    );
    expect(kq.dong.map((d) => d.loi)).toEqual(["Không có mã “XXX” trong danh mục", "Số lượng không phải số", null]);
  });

  it("trùng mã nhiều dòng", () => {
    const kq = docBangNhapKho([["Mã", "Số lượng"], ["TP00024.G", 1], ["TP00024.G", 2]], dm);
    expect(kq.dong.every((d) => d.loi === "Mã này có nhiều dòng trong file")).toBe(true);
  });

  it("không có tiêu đề", () => {
    expect(docBangNhapKho([["a", "b"], [1, 2]], dm).loiChung).toMatch(/Không thấy dòng tiêu đề/);
  });

  it("đọc số lượng", () => {
    expect(docSoLuong("1,200")).toBe(1200);
    expect(docSoLuong(" 15 ")).toBe(15);
    expect(docSoLuong(-3)).toBe(-3);
    expect(docSoLuong("")).toBeNull();
    expect(Number.isNaN(docSoLuong("12a") as number)).toBe(true);
  });
});

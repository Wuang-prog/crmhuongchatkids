import { describe, expect, it } from "vitest";
import {
  chuDon,
  chuHoiThoai,
  chuanHoaTen,
  dungTraCuu,
  phanTram,
  soNgayCuaKy,
  tachDanhSach,
  type DongNhanSu,
} from "./nhan-su-ban-hang";

const dong = (p: Partial<DongNhanSu> & { id: number; ten: string }): DongNhanSu => ({
  nhom: "sale",
  userId: null,
  thePancake: [],
  tenNhanh: [],
  dangLam: true,
  ...p,
});

describe("chuanHoaTen", () => {
  it("không phân biệt hoa thường, bỏ khoảng trắng thừa — đúng dữ liệu thẻ Pancake thật", () => {
    expect(chuanHoaTen("Thu Huyền")).toBe(chuanHoaTen("Thu huyền"));
    expect(chuanHoaTen("CLy ")).toBe(chuanHoaTen("CLy"));
    expect(chuanHoaTen("  Nguyễn   Thắm ")).toBe("nguyễn thắm");
  });
  it("gộp dấu gõ TỔ HỢP với dấu DỰNG SẴN (hai chuỗi trông y hệt mà khác byte)", () => {
    const toHop = "Thu Hằng"; // ă + dấu huyền rời
    expect(chuanHoaTen(toHop)).toBe(chuanHoaTen("Thu Hằng"));
  });
});

describe("tachDanhSach", () => {
  it("tách theo phẩy/chấm phẩy/xuống dòng, bỏ rỗng và bỏ trùng (không phân biệt hoa)", () => {
    expect(tachDanhSach("Thắm, Nguyễn Thắm;\nthắm , ,")).toEqual(["Thắm", "Nguyễn Thắm"]);
  });
});

describe("dungTraCuu + chuDon + chuHoiThoai", () => {
  const ds = [
    dong({ id: 1, ten: "Quỳnh Như", thePancake: ["Nhu quynh"], tenNhanh: ["Quỳnh Như"] }),
    dong({ id: 2, ten: "Phạm Thu Huyền", thePancake: ["Thu huyền"], tenNhanh: ["Phạm Thu Huyền"] }),
    dong({ id: 3, ten: "Thuỷ Tiên", nhom: "cskh", userId: 52, tenNhanh: ["Thủy Tiên cskh"] }),
    dong({ id: 4, ten: "Hồng Chúc", nhom: "cskh", userId: 25 }),
  ];
  const tra = dungTraCuu(ds);

  it("đơn CRM tạo → theo người bấm; đơn lên trên Nhanh → theo tên NV Nhanh", () => {
    expect(chuDon(tra, { createdBy: 25, tenNhanh: "Telesale" })).toBe(4);
    expect(chuDon(tra, { createdBy: null, tenNhanh: "Quỳnh Như" })).toBe(1);
    expect(chuDon(tra, { createdBy: null, tenNhanh: "Thủy Tiên cskh" })).toBe(3);
  });

  it("đơn CRM tạo KHÔNG ghép theo tên Nhanh (mọi đơn đó mang chung tên 'Telesale')", () => {
    const traCoTelesale = dungTraCuu([...ds, dong({ id: 9, ten: "X", tenNhanh: ["Telesale"] })]);
    // người bấm không có trong danh sách → chưa nối, chứ KHÔNG dồn cho dòng "Telesale"
    expect(chuDon(traCoTelesale, { createdBy: 999, tenNhanh: "Telesale" })).toBeNull();
  });

  it("tên lạ → null (hiện ở mục 'Chưa nối', không gán bừa)", () => {
    expect(chuDon(tra, { createdBy: null, tenNhanh: "Phạm Thị Hiền" })).toBeNull();
    expect(chuDon(tra, { createdBy: null, tenNhanh: null })).toBeNull();
  });

  it("hội thoại: khớp thẻ không phân biệt hoa, 2 sale cùng gắn thì tính cho cả hai", () => {
    expect(chuHoiThoai(tra, ["Thu Huyền", "đã lên đơn"])).toEqual([2]);
    expect(chuHoiThoai(tra, ["Nhu quynh", "Thu huyền"]).sort()).toEqual([1, 2]);
    expect(chuHoiThoai(tra, null)).toEqual([]);
  });

  it("khai TRÙNG một thẻ cho 2 người → báo ra, dòng khai trước giữ quyền", () => {
    const t = dungTraCuu([
      dong({ id: 1, ten: "A", thePancake: ["Ly"] }),
      dong({ id: 2, ten: "B", thePancake: ["ly "] }),
    ]);
    expect(t.theoThe.get("ly")).toBe(1);
    expect(t.trung).toEqual([{ loai: "the", giaTri: "ly ", ten: ["A", "B"] }]);
  });
});

describe("soNgayCuaKy", () => {
  const vn = (s: string) => new Date(`${s}+07:00`);
  it("kỳ chưa hết thì chỉ đếm tới hôm nay (tháng 9 mới qua 25 ngày → 25)", () => {
    expect(
      soNgayCuaKy(vn("2026-09-01T00:00:00"), vn("2026-09-30T23:59:59"), vn("2026-09-25T14:00:00")),
    ).toBe(25);
  });
  it("kỳ đã qua thì đếm đủ; tối thiểu 1 ngày", () => {
    expect(
      soNgayCuaKy(vn("2026-08-01T00:00:00"), vn("2026-08-31T23:59:59"), vn("2026-09-25T14:00:00")),
    ).toBe(31);
    expect(
      soNgayCuaKy(vn("2026-09-25T00:00:00"), vn("2026-09-25T23:59:59"), vn("2026-09-25T00:30:00")),
    ).toBe(1);
  });
  it("biên ngày theo giờ VN: 23:30 VN vẫn là cùng ngày", () => {
    expect(
      soNgayCuaKy(vn("2026-09-24T00:00:00"), vn("2026-09-24T23:59:59"), vn("2026-09-24T23:30:00")),
    ).toBe(1);
  });
});

describe("phanTram", () => {
  it("mẫu 0 → null (hiện '—', không bịa 0%)", () => {
    expect(phanTram(3, 0)).toBeNull();
    expect(phanTram(1, 3)).toBe(33.3);
  });
});

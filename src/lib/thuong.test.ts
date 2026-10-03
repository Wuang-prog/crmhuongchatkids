import { describe, expect, it } from "vitest";
import { apDungCho, docDiem, hieuQua, kyChuaNgay, mocKy, tienCuaDiem, tienDo, tuanIso } from "./thuong";

describe("điểm thưởng", () => {
  it("100 điểm = 100.000₫", () => expect(tienCuaDiem(100)).toBe(100_000));
  it("đọc điểm nhập tay", () => {
    expect(docDiem("100")).toBe(100);
    expect(docDiem("1.000")).toBe(1000);
    expect(docDiem("0")).toBeNull();
    expect(docDiem("-5")).toBeNull();
    expect(docDiem("abc")).toBeNull();
  });
});

describe("kỳ nhiệm vụ", () => {
  const nv = (ky: "ngay" | "tuan" | "thang" | "khoang", tuNgay: string | null = null, denNgay: string | null = null) => ({ ky, tuNgay, denNgay });
  it("ngày / tháng", () => {
    expect(kyChuaNgay(nv("ngay"), "2026-10-04")?.key).toBe("2026-10-04");
    expect(kyChuaNgay(nv("thang"), "2026-02-10")).toMatchObject({ key: "2026-02", tu: "2026-02-01", den: "2026-02-28" });
  });
  it("tuần ISO thứ Hai → Chủ nhật", () => {
    // 04/10/2026 là Chủ nhật → tuần 28/09–04/10.
    expect(tuanIso("2026-10-04")).toEqual({ key: "2026-W40", tu: "2026-09-28", den: "2026-10-04" });
    expect(tuanIso("2026-10-05").tu).toBe("2026-10-05");
    // 01/01/2027 (thứ Sáu) thuộc tuần 53 của 2026.
    expect(tuanIso("2027-01-01").key).toBe("2026-W53");
  });
  it("một đợt: ngoài đợt → null", () => {
    expect(kyChuaNgay(nv("khoang", "2026-10-01", "2026-10-10"), "2026-10-04")?.key).toBe("khoang");
    expect(kyChuaNgay(nv("khoang", "2026-10-01", "2026-10-10"), "2026-10-11")).toBeNull();
  });
  it("mốc giờ VN", () => {
    const m = mocKy({ tu: "2026-10-04", den: "2026-10-04" });
    expect(m.from.toISOString()).toBe("2026-10-03T17:00:00.000Z");
    expect(m.to.toISOString()).toBe("2026-10-04T16:59:59.999Z");
  });
});

describe("áp dụng + tiến độ", () => {
  it("nhóm", () => {
    expect(apDungCho({ apDung: "tat_ca", userIds: [] }, { id: 1, role: "resale" })).toBe(true);
    expect(apDungCho({ apDung: "tat_ca", userIds: [] }, { id: 1, role: "admin" })).toBe(false);
    expect(apDungCho({ apDung: "sale", userIds: [] }, { id: 1, role: "sale_page" })).toBe(true);
    expect(apDungCho({ apDung: "sale", userIds: [] }, { id: 1, role: "cskh" })).toBe(false);
    expect(apDungCho({ apDung: "chon", userIds: [7] }, { id: 7, role: "ql" })).toBe(true);
  });
  it("tiến độ tự đo", () => {
    expect(tienDo({ chiTieu: "doanh_thu", mucTieu: 5_000_000 }, { doanhThu: 6_000_000, soDon: 2, khachLam: 10 })).toEqual({
      giaTri: 6_000_000, mucTieu: 5_000_000, phanTram: 100, dat: true,
    });
    expect(tienDo({ chiTieu: "so_don", mucTieu: 4 }, { doanhThu: 0, soDon: 1, khachLam: 0 })?.phanTram).toBe(25);
    expect(tienDo({ chiTieu: "tay", mucTieu: null }, { doanhThu: 0, soDon: 0, khachLam: 0 })).toBeNull();
    // Sản phẩm: đếm đúng mã đã chọn.
    const nvSp = { chiTieu: "san_pham" as const, mucTieu: 10, sanPhamId: 186, sanPhamTen: "Canxi Hàn" };
    expect(tienDo(nvSp, { doanhThu: 0, soDon: 0, khachLam: 0, slSp: { "186": 12, "25": 3 } })).toMatchObject({ giaTri: 12, dat: true });
    expect(tienDo(nvSp, { doanhThu: 0, soDon: 0, khachLam: 0 })).toMatchObject({ giaTri: 0, dat: false });
    expect(tienDo({ ...nvSp, sanPhamId: null }, { doanhThu: 0, soDon: 0, khachLam: 0 })).toBeNull();
  });
  it("hiệu quả cần đủ mẫu", () => {
    expect(hieuQua(1, 2)).toBeNull();
    expect(hieuQua(3, 12)).toBe(25);
  });
});

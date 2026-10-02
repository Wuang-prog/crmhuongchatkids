import { describe, expect, it } from "vitest";
import { docKy } from "@/lib/ky-loc";
import { kyTruocCua, nhanXetBaoCao, thayDoi, tiLe, type DauVaoNhanXet } from "@/lib/bao-cao-nhan-xet";

describe("kyTruocCua", () => {
  it("ngày → hôm trước, qua đầu tháng / đầu năm", () => {
    expect(kyTruocCua(docKy("ngay", "2026-10-02")).giaTri).toBe("2026-10-01");
    expect(kyTruocCua(docKy("ngay", "2026-03-01")).giaTri).toBe("2026-02-28");
    expect(kyTruocCua(docKy("ngay", "2026-01-01")).giaTri).toBe("2025-12-31");
  });
  it("tháng → tháng trước, năm → năm trước", () => {
    expect(kyTruocCua(docKy("thang", "2026-01")).giaTri).toBe("2025-12");
    expect(kyTruocCua(docKy("thang", "2026-10")).giaTri).toBe("2026-09");
    expect(kyTruocCua(docKy("nam", "2026")).giaTri).toBe("2025");
  });
});

describe("thayDoi / tiLe", () => {
  it("không chia cho 0", () => {
    expect(thayDoi(100, 0)).toBeNull();
    expect(tiLe(1, 0)).toBeNull();
  });
  it("làm tròn 1 số lẻ", () => {
    expect(thayDoi(150, 100)).toBe(50);
    expect(thayDoi(80, 120)).toBe(-33.3);
    expect(tiLe(1, 3)).toBe(33.3);
  });
});

const goc: DauVaoNhanXet = {
  nhanKy: "tháng 09/2026",
  nhanKyTruoc: "tháng 08/2026",
  doanhThu: 120_000_000,
  doanhThuTruoc: 100_000_000,
  soDon: 100,
  soDonTruoc: 90,
  loiNhuan: 20_000_000,
  bienLoiNhuan: 16.7,
  tiLePr: 20,
  soDonHuyHoan: 20,
  tongDonLen: 120,
  khachMoi: 60,
  khachCu: 30,
  sanPham: [
    { ten: "Sữa A", doanhThu: 60_000_000, doanhThuKyTruoc: 40_000_000 },
    { ten: "Sữa B", doanhThu: 30_000_000, doanhThuKyTruoc: 50_000_000 },
    { ten: "Bánh C", doanhThu: 30_000_000, doanhThuKyTruoc: 10_000_000 },
  ],
  tongDoanhThuSp: 120_000_000,
  banCham: [{ ten: "Hộp D", ton: 50, giaTriTon: 10_000_000 }],
  nhanVien: [
    { ten: "Lan", nhom: "sale", doanhThu: 70_000_000, soDon: 60, tinNhan: 200, hieuSuat: 30, dat: 110 },
    { ten: "Mai", nhom: "sale", doanhThu: 50_000_000, soDon: 40, tinNhan: 400, hieuSuat: 10, dat: 50 },
    { ten: "Ít tin", nhom: "sale", doanhThu: 0, soDon: 1, tinNhan: 1, hieuSuat: 100, dat: null },
  ],
  ngayTotNhat: { nhan: "ngày 15/09/2026", doanhThu: 9_000_000 },
};

describe("nhanXetBaoCao", () => {
  const ds = nhanXetBaoCao(goc).map((n) => n.noiDung);
  const co = (s: string) => ds.some((d) => d.includes(s));

  it("nêu tăng trưởng doanh thu so kỳ trước", () => {
    expect(co("tăng 20%")).toBe(true);
  });
  it("cảnh báo huỷ/hoàn cao (≥15%)", () => {
    const n = nhanXetBaoCao(goc).find((x) => x.noiDung.includes("huỷ/hoàn"));
    expect(n?.muc).toBe("xau");
  });
  it("SP bán chạy nhất, tăng mạnh, giảm mạnh, hàng tồn", () => {
    expect(co("Bán chạy nhất: Sữa A")).toBe(true);
    expect(co("Tăng mạnh: Bánh C")).toBe(true);
    expect(co("Giảm mạnh: Sữa B")).toBe(true);
    expect(co("Hộp D")).toBe(true);
  });
  it("nhân viên: dẫn đầu, hiệu suất bỏ người quá ít tin, dưới 70% mục tiêu", () => {
    expect(co("Doanh số cao nhất: Lan")).toBe(true);
    expect(co("thấp nhất: Mai")).toBe(true);
    expect(ds.some((d) => d.includes("Ít tin") && d.includes("hiệu quả"))).toBe(false);
    expect(co("Mai (50%)")).toBe(true);
  });
  it("lỗ thì nói lỗ; chưa khai giá vốn thì không nói lãi/lỗ", () => {
    expect(nhanXetBaoCao({ ...goc, loiNhuan: -5_000_000 }).some((n) => n.noiDung.includes("LỖ"))).toBe(true);
    expect(nhanXetBaoCao({ ...goc, loiNhuan: null }).some((n) => /Lợi nhuận|LỖ/.test(n.noiDung))).toBe(false);
  });
  it("kỳ trống không vỡ", () => {
    const r = nhanXetBaoCao({ ...goc, doanhThu: 0, soDon: 0, sanPham: [], nhanVien: [], banCham: [], khachMoi: 0, khachCu: 0, soDonHuyHoan: 0, tongDonLen: 0, ngayTotNhat: null, loiNhuan: null });
    expect(r[0].noiDung).toContain("Chưa có đơn");
  });
});

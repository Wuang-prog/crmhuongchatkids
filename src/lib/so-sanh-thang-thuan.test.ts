import { describe, expect, it } from "vitest";
import { cham, chenhLech, danhGiaThang, duBaoCaThang, khoangSoSanh, type ChiSo } from "@/lib/so-sanh-thang-thuan";

const iso = (d: Date) => d.toISOString();

describe("khoảng so sánh tháng", () => {
  it("tháng đang chạy: 1–28/10 so với 1–28/9 (cùng kỳ), cả tháng 9 để tham chiếu", () => {
    const k = khoangSoSanh("2026-10", new Date("2026-10-28T10:00:00+07:00"));
    expect(k).toMatchObject({ thangTruoc: "2026-09", soNgay: 28, soNgayThang: 31, dangChay: true });
    expect(iso(k.nay.from)).toBe("2026-09-30T17:00:00.000Z");
    expect(iso(k.cungKy.from)).toBe("2026-08-31T17:00:00.000Z");
    expect(iso(k.cungKy.to)).toBe("2026-09-28T03:00:00.000Z");
    expect(iso(k.caThangTruoc.to)).toBe("2026-09-30T16:59:59.999Z");
  });
  it("tháng đã qua: so cả tháng; tháng 1 so với tháng 12 năm trước", () => {
    const k = khoangSoSanh("2026-01", new Date("2026-10-28T10:00:00+07:00"));
    expect(k).toMatchObject({ thangTruoc: "2025-12", soNgay: 31, dangChay: false });
    expect(iso(k.cungKy.to)).toBe("2025-12-31T16:59:59.999Z");
  });
  it("31/3 so với tháng 2: cùng kỳ không vượt hết tháng 2", () => {
    const k = khoangSoSanh("2026-03", new Date("2026-03-31T20:00:00+07:00"));
    expect(iso(k.cungKy.to)).toBe("2026-02-28T16:59:59.999Z");
  });
  it("dự báo cả tháng", () => {
    expect(duBaoCaThang(280, 28, 31)).toBe(310);
  });
});

describe("chấm chỉ số + đánh giá", () => {
  const c = (o: Partial<ChiSo>): ChiSo => ({ khoa: "doanh_thu", nhom: "", ten: "Doanh thu", nay: 110, truoc: 100, donVi: "tien", huong: "cao", ...o });
  it("tăng 10% doanh thu = tốt; tỷ lệ huỷ +3 điểm = xấu; thay đổi nhỏ = ngang", () => {
    expect(chenhLech(c({}))).toBe(10);
    expect(cham(c({}))).toBe("tot");
    expect(cham(c({ khoa: "ty_le_huy", ten: "Tỷ lệ huỷ/hoàn", nay: 12, truoc: 9, donVi: "pt", huong: "thap" }))).toBe("xau");
    expect(cham(c({ nay: 103 }))).toBe("ngang");
    expect(cham(c({ truoc: 0 }))).toBe("khong_ro");
    expect(cham(c({ huong: "trung" }))).toBe("khong_ro");
  });
  it("đánh giá: liệt kê tốt / chưa tốt + gợi ý cải thiện không trùng", () => {
    const kq = danhGiaThang(
      [
        c({}),
        c({ khoa: "ty_le_huy", ten: "Tỷ lệ huỷ/hoàn", nay: 12, truoc: 9, donVi: "pt", huong: "thap" }),
        c({ khoa: "so_don", ten: "Số đơn", nay: 80, truoc: 100, donVi: "so" }),
      ],
      { caiThien: ["Nhập thêm hàng sắp hết."] },
    );
    expect(kq.tot).toEqual(["Doanh thu +10% so với cùng kỳ tháng trước."]);
    expect(kq.chuaTot).toEqual(["Tỷ lệ huỷ/hoàn +3 điểm % so với cùng kỳ tháng trước.", "Số đơn -20% so với cùng kỳ tháng trước."]);
    expect(kq.caiThien).toHaveLength(3);
    expect(kq.caiThien.at(-1)).toBe("Nhập thêm hàng sắp hết.");
  });
});

import { describe, expect, it } from "vitest";
import { baiNhatKyTheoNguoi, kyChoCongCu, sdtChe, vaiTroCongCu } from "@/lib/ai/cong-cu-crm-thuan";

describe("quyền công cụ CRM của SIMI", () => {
  it("admin / QL có mọi công cụ, số cả job", () => {
    for (const r of ["admin", "ql"]) {
      const v = vaiTroCongCu(r);
      expect(v.traKhach && v.traDon && v.doanhThu && v.bangNhanVien && v.donTuVc && v.xemCaJob).toBe(true);
    }
  });

  it("đội bán: tra khách + doanh số của mình, KHÔNG bảng nhân viên / số cả job", () => {
    for (const r of ["sale", "resale", "cskh", "sale_page"]) {
      const v = vaiTroCongCu(r);
      expect(v.traKhach).toBe(true);
      expect(v.doanhThu).toBe(true);
      expect(v.xemCaJob).toBe(false);
      expect(v.bangNhanVien).toBe(false);
      expect(v.donTuVc).toBe(false);
    }
  });

  it("kho: chỉ đơn + đơn tự VC, không khách, không doanh thu", () => {
    const v = vaiTroCongCu("kho");
    expect(v.traDon && v.donTuVc && v.kho).toBe(true);
    expect(v.traKhach || v.doanhThu || v.bangNhanVien).toBe(false);
  });

  it("kế toán / marketing: doanh thu cả job, không tra khách", () => {
    expect(vaiTroCongCu("ke_toan")).toMatchObject({ doanhThu: true, xemCaJob: true, bangNhanVien: true, traKhach: false });
    expect(vaiTroCongCu("marketing")).toMatchObject({ doanhThu: true, xemCaJob: true, bangNhanVien: false, traKhach: false });
  });

  it("vai trò lạ: không công cụ nào", () => {
    const v = vaiTroCongCu("la");
    expect(v.traKhach || v.traDon || v.doanhThu || v.bangNhanVien || v.donTuVc).toBe(false);
  });
});

describe("tiện ích", () => {
  it("che SĐT còn 3 số cuối", () => {
    expect(sdtChe("0974.585.855")).toBe("***855");
    expect(sdtChe("")).toBe("");
  });

  it("kỳ: trống = kỳ hiện tại, sai = mặc định", () => {
    const nay = Date.parse("2026-12-01T03:00:00Z");
    expect(kyChoCongCu("thang", "", nay).giaTri).toBe("2026-12");
    expect(kyChoCongCu("ngay", "2026-11-30", nay).giaTri).toBe("2026-11-30");
    expect(kyChoCongCu("xyz", "abc", nay).kieu).toBe("thang");
  });

  it("nhật ký: cắt nội dung dài, giới hạn số dòng", () => {
    const d = { luc: "2026-11-30T03:00:00Z", nhanVien: "A", ten: "K", loai: "note", noiDung: "x".repeat(300) };
    const r = baiNhatKyTheoNguoi([d, d, d], 2);
    expect(r).toHaveLength(2);
    expect(r[0].noiDung.length).toBe(201);
  });
});

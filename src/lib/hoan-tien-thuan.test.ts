import { describe, expect, it } from "vitest";
import { buocDuyet, duocDuyet, duocHuy, trangThaiDau } from "@/lib/hoan-tien-thuan";

describe("hoàn tiền — quy trình", () => {
  it("có hàng hoàn → bắt đầu ở kho; chỉ hoàn tiền → bỏ kho", () => {
    expect(trangThaiDau(true)).toBe("cho_kho");
    expect(trangThaiDau(false)).toBe("cho_ke_toan");
  });

  it("thứ tự bước: kho → kế toán → admin chi trả", () => {
    expect(buocDuyet("cho_kho")?.sau).toBe("cho_ke_toan");
    expect(buocDuyet("cho_ke_toan")?.sau).toBe("cho_chi_tra");
    expect(buocDuyet("cho_chi_tra")?.sau).toBe("da_chi_tra");
    expect(buocDuyet("da_chi_tra")).toBeNull();
    expect(buocDuyet("tu_choi")).toBeNull();
  });

  it("đúng người đúng bước; admin làm thay được", () => {
    expect(duocDuyet("kho", "cho_kho")).toBe(true);
    expect(duocDuyet("ke_toan", "cho_kho")).toBe(false);
    expect(duocDuyet("ke_toan", "cho_ke_toan")).toBe(true);
    expect(duocDuyet("kho", "cho_ke_toan")).toBe(false);
    expect(duocDuyet("ke_toan", "cho_chi_tra")).toBe(false);
    expect(duocDuyet("admin", "cho_chi_tra")).toBe(true);
    expect(duocDuyet("admin", "cho_kho")).toBe(true);
    expect(duocDuyet("sale", "cho_kho")).toBe(false);
    expect(duocDuyet("ql", "cho_ke_toan")).toBe(false);
  });

  it("người gửi chỉ huỷ được khi chưa ai duyệt", () => {
    const y = { trangThai: "cho_kho" as const, taoBoi: 5, khoLuc: null, keToanLuc: null };
    expect(duocHuy(y, 5)).toBe(true);
    expect(duocHuy(y, 6)).toBe(false);
    expect(duocHuy({ ...y, trangThai: "cho_ke_toan", khoLuc: "2026-10-10" }, 5)).toBe(false);
    expect(duocHuy({ ...y, trangThai: "cho_chi_tra" }, 5)).toBe(false);
  });
});

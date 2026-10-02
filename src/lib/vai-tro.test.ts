import { describe, expect, it } from "vitest";
import { duocVaoDuongDan, laDoiPage, laVanPhong, TRANG_CHU_VAN_PHONG } from "@/lib/vai-tro";

describe("vai trò văn phòng — mặc định cấm, chỉ trang trong danh sách (01/10/2026)", () => {
  it("vai trò làm việc với khách không bị giới hạn ở tầng này", () => {
    for (const r of ["admin", "ql", "sale", "resale", "cskh", "sale_page"]) {
      expect(duocVaoDuongDan(r, "/leads")).toBe(true);
      expect(duocVaoDuongDan(r, null)).toBe(true);
    }
  });
  it("Kế toán: tiền & đơn; không vào khách / hộp thư / quảng cáo", () => {
    for (const p of ["/dashboard", "/reports/monthly", "/sales", "/reconcile", "/chi-phi", "/api/export/don-hang"]) {
      expect(duocVaoDuongDan("ke_toan", p)).toBe(true);
    }
    for (const p of ["/leads", "/lead/5", "/khach-hang", "/hop-thu", "/search", "/ads", "/api/leads/1", "/api/hop-thu/moi", "/users", "/api/export/khach-hang"]) {
      expect(duocVaoDuongDan("ke_toan", p)).toBe(false);
    }
  });
  it("Kho: chỉ /kho", () => {
    expect(duocVaoDuongDan("kho", "/kho")).toBe(true);
    expect(duocVaoDuongDan("kho", "/dashboard")).toBe(false);
    expect(duocVaoDuongDan("kho", "/sales")).toBe(false);
  });
  it("Marketing: quảng cáo & phễu + HỘP THƯ như CSKH page (02/10/2026); không doanh thu từng người", () => {
    for (const p of ["/ads", "/api/ads", "/reports/funnel", "/reports/tin-nhan", "/reports/product", "/chi-phi", "/hop-thu", "/api/hop-thu/moi", "/api/fb/reply", "/khach-hang/1", "/lead/5"]) {
      expect(duocVaoDuongDan("marketing", p)).toBe(true);
    }
    for (const p of ["/leads", "/sales", "/dashboard", "/reports/nhan-su", "/api/export/leads", "/queue"]) {
      expect(duocVaoDuongDan("marketing", p)).toBe(false);
    }
  });
  it("khớp theo đoạn đường dẫn, không theo tiền tố chữ", () => {
    expect(duocVaoDuongDan("ke_toan", "/salesX")).toBe(false);
    expect(duocVaoDuongDan("kho", "/khoa")).toBe(false);
    expect(duocVaoDuongDan("ke_toan", "/sales/abc")).toBe(true);
  });
  it("không qua proxy (thiếu đường dẫn) → chặn; trang chung + thông báo → vào được", () => {
    expect(duocVaoDuongDan("kho", null)).toBe(false);
    expect(duocVaoDuongDan("kho", "/")).toBe(true);
    expect(duocVaoDuongDan("marketing", "/api/thong-bao/dem")).toBe(true);
  });
  it("trang chủ của mỗi vai trò văn phòng nằm trong danh sách được vào", () => {
    for (const [r, p] of Object.entries(TRANG_CHU_VAN_PHONG)) expect(duocVaoDuongDan(r, p)).toBe(true);
  });
  it("nhóm vai trò", () => {
    expect(laDoiPage("cskh") && laDoiPage("sale_page")).toBe(true);
    expect(laDoiPage("resale")).toBe(false);
    expect(laVanPhong("kho") && !laVanPhong("ql")).toBe(true);
  });
});

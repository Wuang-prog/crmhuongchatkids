import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as mod from "@/lib/pham-vi-don";
import { join } from "node:path";
import { duocVaoDuongDan, VAI_TRO_VAN_PHONG } from "@/lib/vai-tro";
import {
  cheTien,
  ghiChuChamHien,
  maDonTrongChu,
  xemTienLead,
  xemToanBoDon,
} from "@/lib/pham-vi-don";

/**
 * PHÂN QUYỀN ĐƠN & DOANH THU (28/09/2026) — khoá các quyết định để lần sửa sau không vô
 * tình mở lại: chỉ admin xem toàn bộ; mọi trang/API tổng hợp doanh thu chặn ở máy chủ.
 */
describe("xemToanBoDon", () => {
  it("admin hệ thống + quản lý (QL xem full giống admin, 28/09/2026)", () => {
    expect(xemToanBoDon({ role: "admin" })).toBe(true);
    expect(xemToanBoDon({ role: "ql" })).toBe(true);
    for (const role of ["sale", "resale", "cskh"] as const) {
      expect(xemToanBoDon({ role })).toBe(false);
    }
  });
});

describe("xemTienLead", () => {
  const lead = { assignedTo: 5, resaleUserId: 9 };
  it("người chốt, người ĐƯỢC GIAO CHĂM (29/09/2026), admin, QL thấy; người khác không", () => {
    expect(xemTienLead({ id: 5, role: "sale" }, lead)).toBe(true);
    expect(xemTienLead({ id: 9, role: "resale" }, lead)).toBe(true);
    expect(xemTienLead({ id: 10, role: "resale" }, lead)).toBe(false);
    expect(xemTienLead({ id: 16, role: "ql" }, lead)).toBe(true);
    expect(xemTienLead({ id: 1, role: "admin" }, lead)).toBe(true);
  });
});

describe("cheTien", () => {
  it("che số tiền, giữ số điện thoại", () => {
    expect(cheTien("1 hộp canxi váng sữa 2.480.000")).toBe("1 hộp canxi váng sữa •••");
    expect(cheTien("2 hộp d3k2 x 780k")).toBe("2 hộp d3k2 x •••");
    expect(cheTien("COD 986.000₫ → 986.000₫")).toBe("COD ••• → •••");
    expect(cheTien("gọi lại 0987936187 chiều nay")).toBe("gọi lại 0987936187 chiều nay");
    expect(cheTien(null)).toBeNull();
  });
});

const goc = join(__dirname, "..");
const doc = (p: string) => readFileSync(join(goc, p), "utf8");

describe("trang tổng hợp đơn/doanh thu chỉ admin + QL (+ đúng vai trò văn phòng được chủ cho)", () => {
  const TRANG = [
    "app/(app)/dashboard/page.tsx",
    "app/(app)/board/page.tsx",
    "app/(app)/sales/page.tsx",
    "app/(app)/sale/page.tsx",
    "app/(app)/reconcile/page.tsx",
    "app/(app)/ads/page.tsx",
    "app/(app)/reports/overview/page.tsx",
    "app/(app)/reports/funnel/page.tsx",
    "app/(app)/reports/leaderboard/page.tsx",
    "app/(app)/reports/monthly/page.tsx",
    "app/(app)/reports/nhan-su/page.tsx",
    "app/(app)/reports/data-thang/page.tsx",
    "app/(app)/reports/product/page.tsx",
    "app/(app)/reports/resale/page.tsx",
    "app/(app)/reports/tin-nhan/page.tsx",
    "app/(app)/ai-tro-ly/page.tsx",
    "app/(app)/bao-cao-tong-the/page.tsx",
    "app/(app)/ho-so-sale/page.tsx",
    "app/(app)/ho-so-sale/[id]/page.tsx",
  ];
  // 01/10/2026 — vai trò VĂN PHÒNG (kế toán/marketing) được thêm vào ĐÚNG những trang có
  // trong TRANG_VAN_PHONG (lib/vai-tro.ts). Đội bán (sale/resale/cskh/sale_page) KHÔNG BAO
  // GIỜ vào trang tổng hợp doanh thu.
  it.each(TRANG)("%s", (p) => {
    const m = doc(p).match(/requireRolePage\(user, \[([^\]]*)\]\)/);
    expect(m).not.toBeNull();
    const vaiTro = [...m![1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
    expect(vaiTro.slice(0, 2)).toEqual(["admin", "ql"]);
    const duong = "/" + p.replace(/^app\/\(app\)\//, "").replace(/\/page\.tsx$/, "");
    const mongDoi = VAI_TRO_VAN_PHONG.filter((v) => duocVaoDuongDan(v, duong));
    expect(vaiTro.slice(2).sort()).toEqual([...mongDoi].sort());
  });
});

describe("API xuất file / doanh thu toàn job chỉ admin + QL", () => {
  it.each([
    "app/api/export/nhan-su/route.ts",
    "app/api/export/resale/route.ts",
    "app/api/export/sales/route.ts",
    "app/api/export/bao-cao-tong-the/route.ts",
    "app/api/ads/route.ts",
  ])("%s", (p) => {
    expect(doc(p)).toMatch(/requireApiUser\("admin", "ql"(, "(ke_toan|marketing)")?\)/);
  });

  it("xuất danh sách khách: tiền theo xemTienLead", () => {
    expect(doc("app/api/export/leads/route.ts")).toMatch(/xemTienLead\(user, l\) \? l\.realValue/);
  });
});

describe("thống kê mua hàng luôn biết người xem", () => {
  it("thongKeMuaTheoLead bắt buộc tham số người xem", () => {
    expect(doc("lib/ho-so-khach.ts")).toMatch(/nguoiXem: Pick<User, "id" \| "role"> \| null,/);
  });
});

describe("maDonTrongChu", () => {
  it("bắt mã đơn Nhanh, không bắt SĐT", () => {

    expect(maDonTrongChu("Nhanh cập nhật đơn 817332273: Đã giao")).toEqual(["817332273"]);
    expect(maDonTrongChu("[Nhanh #854626891] · NV Vũ Phương Ly")).toEqual(["854626891"]);
    expect(maDonTrongChu("Sửa đơn Nhanh 855522133 · COD 986.000₫")).toEqual(["855522133"]);
    expect(maDonTrongChu("Bấm gọi 0987936187")).toEqual([]);
  });
});

describe("ghiChuChamHien", () => {
  const note =
    "Đã mua 2 đơn thành công (Nhanh) · lần đầu 24/08/2025 · gần nhất 24/02/2026 · tổng 3.613.200₫ · Import Nhanh — cần chia resale · SP: Canxi Hàn";
  it("admin và QL thấy nguyên", () => {
    expect(ghiChuChamHien({ role: "admin" }, note)).toBe(note);
    expect(ghiChuChamHien({ role: "ql" }, note)).toBe(note);
  });
  it("người khác: bỏ tóm tắt lịch sử mua, giữ phần việc", () => {
    expect(ghiChuChamHien({ role: "cskh" }, note)).toBe("Import Nhanh — cần chia resale");
    expect(ghiChuChamHien({ role: "resale" }, "Khách hẹn gọi lại, báo giá 780k")).toBe(
      "Khách hẹn gọi lại, báo giá •••",
    );
  });
});

describe("cheLichSuMua", () => {
  it("bỏ tóm tắt mua có tiền tố note:, giữ mốc giờ", () => {
    const { cheLichSuMua } = mod;
    expect(
      cheLichSuMua(
        "ngày giao: 2026-07-15T05:00:00.000Z · hẹn chăm sóc: xóa · note: Đã mua 2 đơn thành công (Nhanh) · lần đầu 02/09/2025 · tổng 3.613.200₫ · Import Nhanh — cần chia resale",
      ),
    ).toBe("ngày giao: 2026-07-15T05:00:00.000Z · hẹn chăm sóc: xóa · Import Nhanh — cần chia resale");
  });
});

/**
 * TÁCH NGUỒN TELESALE / PAGE (28/09/2026): Telesale thấy đơn tài khoản chung "Telesale",
 * không vào hộp thư page; khách từ page thì Telesale chỉ lấy SĐT.
 */
describe("tách nguồn Telesale / Page", () => {
  it("Telesale bị chặn hộp thư page; admin / QL / Sale Page vào được", async () => {
    expect(await mod.xemHopThu({ id: 1, role: "sale" })).toBe(false);
    expect(await mod.laDoiTelesale({ id: 1, role: "sale" })).toBe(true);
    for (const role of ["admin", "ql", "cskh"] as const) {
      expect(await mod.xemHopThu({ id: 1, role })).toBe(true);
      expect(await mod.laDoiTelesale({ id: 1, role })).toBe(false);
    }
  });
  it("resale thuộc đội TLsale trừ khi khai nguồn riêng CSKH (tra CSDL)", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/pham-vi-don.ts"), "utf8");
    expect(src).toContain('if (user.role === "resale") return !(await coNguonCskh(user.id));');
  });
  it("khách từ page nhận theo cờ tu_hop_thu", () => {
    expect(mod.laKhachTuPageMeta({ tu_hop_thu: true })).toBe(true);
    expect(mod.laKhachTuPageMeta({ tu_hop_thu: "true" })).toBe(true);
    expect(mod.laKhachTuPageMeta({})).toBe(false);
    expect(mod.laKhachTuPageMeta(null)).toBe(false);
  });
  it("tên tài khoản chung Telesale khớp chuẩn hoá", () => {
    expect(mod.TEN_NHANH_TELESALE).toBe("telesale");
  });
  it("Telesale vào API hộp thư CHỈ qua quyền Zalo OA (02/12/2026)", () => {
    const goc = join(process.cwd(), "src/app/api");
    for (const p of [
      "hop-thu/anh-gan-day", "hop-thu/cap-nhat", "hop-thu/gan-lead", "hop-thu/ghi-chu",
      "hop-thu/ghim", "hop-thu/goi-y", "hop-thu/gui-anh", "hop-thu/moi", "fb/reply",
    ]) {
      const src = readFileSync(join(goc, p, "route.ts"), "utf8");
      // Role sale qua được requireApiUser (cho người admin bật Zalo OA), cổng thật là vaoHopThuNaoDo (page: xemHopThu
      // chặn Telesale) + vaoHoiThoai theo kênh của hội thoại (lib/quyen-zalo-oa.ts).
      expect(src, p).toContain("vaoHopThuNaoDo(user)");
      expect(src, p).not.toContain("xemHopThu(user)");
      if (p !== "hop-thu/moi") expect(src, p).toContain("vaoHoiThoai(user, conversationId)");
    }
  });
  it("doanh số của tôi luôn là luật cá nhân (không cộng đơn chung Telesale)", () => {
    const src = readFileSync(
      join(process.cwd(), "src/app/(app)/doanh-so-cua-toi/page.tsx"),
      "utf8",
    );
    expect(src).toContain(`dieuKienDonCuaToi({ id: user.id, role: "resale" }`);
  });
});

/** CSKH chăm khách thấy lịch sử mua (29/09/2026 — QL Thanh Mai). */
describe("người được giao chăm xem lịch sử mua", () => {
  it("laNguoiCham chỉ đúng khi resale_user_id = mình", () => {
    expect(mod.laNguoiCham({ id: 9, role: "resale" }, { resaleUserId: 9 })).toBe(true);
    expect(mod.laNguoiCham({ id: 9, role: "resale" }, { resaleUserId: 10 })).toBe(false);
    expect(mod.laNguoiCham({ id: 9, role: "resale" }, { resaleUserId: null })).toBe(false);
  });
  it("ghi chú chăm: người chăm thấy nguyên tóm tắt mua, người khác bị che", () => {
    const note = "Đã mua 2 đơn thành công (Nhanh) · tổng 3.613.200₫ · SP: Canxi Hàn";
    expect(mod.ghiChuChamHien({ role: "resale" }, note, true)).toBe(note);
    expect(mod.ghiChuChamHien({ role: "resale" }, note, false)).toBeNull();
  });
  it("Doanh số của tôi vẫn dùng luật CÁ NHÂN (không cộng đơn khách mình chăm)", () => {
    const src = readFileSync(join(process.cwd(), "src/app/(app)/doanh-so-cua-toi/page.tsx"), "utf8");
    expect(src).toContain("dieuKienDonCuaToi(");
    expect(src).not.toContain("dieuKienDonXemDuoc");
  });
});

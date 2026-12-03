import { describe, expect, it } from "vitest";
import { docKetQuaAi, gioConNhanPage, laTiemNang, NGUONG_TIEM_NANG, thongBaoTiemNang } from "@/lib/inbox-tiem-nang-thuan";

describe("khách inbox tiềm năng", () => {
  it("đọc kết quả AI: bỏ mã lạ / trùng, kẹp điểm", () => {
    const kq = docKetQuaAi(
      {
        khach: [
          { ma: 1, diem: 130, tinhTrang: "cho_chot", sanPham: " Canxi ", lyDo: "**Hỏi giá**", tinGoiY: "Dạ chị ơi", coSdt: true },
          { ma: 1, diem: 50, tinhTrang: "cho_chot" },
          { ma: 99, diem: 90, tinhTrang: "cho_chot" },
          { ma: 2, diem: "x", tinhTrang: "la" },
        ],
      },
      new Set([1, 2]),
    );
    expect(kq).toHaveLength(2);
    expect(kq[0]).toMatchObject({ ma: 1, diem: 100, sanPham: "Canxi", lyDo: "Hỏi giá", coSdt: true });
    expect(kq[1]).toMatchObject({ ma: 2, diem: 0, tinhTrang: "khong_lien_quan", coSdt: false });
  });
  it("đã mua / từ chối không bao giờ vào danh sách", () => {
    const [k] = docKetQuaAi({ khach: [{ ma: 5, diem: 95, tinhTrang: "da_mua" }] }, new Set([5]));
    expect(k.diem).toBeLessThan(NGUONG_TIEM_NANG);
    expect(laTiemNang(k)).toBe(false);
    expect(laTiemNang({ diem: 60, tinhTrang: "dang_can_tu_van" })).toBe(true);
    expect(laTiemNang({ diem: 59, tinhTrang: "cho_chot" })).toBe(false);
  });
  it("cửa sổ 24 giờ nhắn page", () => {
    const bay = Date.UTC(2026, 11, 3, 10);
    expect(gioConNhanPage(new Date(bay - 3 * 3600_000), bay)).toBe(21);
    expect(gioConNhanPage(new Date(bay - 25 * 3600_000), bay)).toBeNull();
  });
  it("thông báo không có tên khách / SĐT / tiền", () => {
    const t = thongBaoTiemNang(12, 4, false, "HCMAB");
    expect(t.tieuDe).toContain("12 khách");
    expect(t.noiDung).not.toMatch(/\d{8,}|₫|đ\b/);
    expect(thongBaoTiemNang(3, 0, true).noiDung).toContain("CHƯA AI NHẬN");
  });
});

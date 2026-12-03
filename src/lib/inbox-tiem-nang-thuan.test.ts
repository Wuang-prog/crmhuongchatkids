import { describe, expect, it } from "vitest";
import { chuConLai, cuaSoNhan, docKetQuaAi, laTiemNang, NGUONG_TIEM_NANG, thongBaoTiemNang } from "@/lib/inbox-tiem-nang-thuan";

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
  it("khung nhắn lại: 24 giờ tự do → 7 ngày nhân viên trả lời → hết", () => {
    const bay = Date.UTC(2026, 11, 3, 10);
    expect(cuaSoNhan(new Date(bay - 3 * 3600_000), bay)).toEqual({ loai: "tu_do", gioCon: 21 });
    expect(cuaSoNhan(new Date(bay - 25 * 3600_000), bay)).toEqual({ loai: "nhan_vien", gioCon: 143 });
    expect(cuaSoNhan(new Date(bay - 8 * 86_400_000), bay)).toEqual({ loai: "het", gioCon: null });
    expect(chuConLai(5)).toBe("còn 5 giờ");
    expect(chuConLai(143)).toBe("còn 5 ngày");
  });
  it("thông báo không có tên khách / SĐT / tiền", () => {
    const t = thongBaoTiemNang(12, 4, false, "HCMAB");
    expect(t.tieuDe).toContain("12 khách");
    expect(t.noiDung).not.toMatch(/\d{8,}|₫|đ\b/);
    expect(thongBaoTiemNang(3, 0, true).noiDung).toContain("CHƯA AI NHẬN");
  });
});

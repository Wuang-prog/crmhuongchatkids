import { describe, expect, it } from "vitest";
import { chiaKhach, dienMauTin, MAU_TIN_MAC_DINH, tenGoi } from "@/lib/chien-dich-resale-thuan";

describe("chiến dịch resale — thuần", () => {
  it("tên gọi lấy chữ cuối", () => {
    expect(tenGoi("Nguyễn Thị  Hoa ")).toBe("Hoa");
    expect(tenGoi("")).toBe("");
  });

  it("điền mẫu tin", () => {
    const t = dienMauTin(MAU_TIN_MAC_DINH, { ten: "Trần Mai", sanPham: "Canxi Hàn", soNgay: 25, nguoiGui: "Thắm" });
    expect(t).toContain("Chị Mai ơi");
    expect(t).toContain("em là Thắm");
    expect(t).toContain("Canxi Hàn được 25 ngày");
    expect(t).not.toMatch(/\{(ten|san_pham|so_ngay)\}/);
  });

  it("chưa có người gửi → giữ {nguoi_gui} để điền lúc hiện", () => {
    expect(dienMauTin("{nguoi_gui} chào {ten}", { ten: "A B" })).toBe("{nguoi_gui} chào B");
  });

  it("chia khách: giữ người đang chăm, còn lại chia đều", () => {
    const m = chiaKhach(
      [
        { leadId: 1, dangCham: 7 },
        { leadId: 2, dangCham: 99 },
        { leadId: 3, dangCham: null },
        { leadId: 4, dangCham: null },
      ],
      [7, 8],
    );
    expect(m.get(1)).toBe(7);
    const khac = [m.get(2), m.get(3), m.get(4)];
    expect(khac.filter((x) => x === 8).length).toBe(2);
    expect(khac.filter((x) => x === 7).length).toBe(1);
  });

  it("không chọn ai → chưa phân công", () => {
    expect(chiaKhach([{ leadId: 1, dangCham: 5 }], []).get(1)).toBeNull();
  });
});

import { describe, it, expect } from "vitest";
import { dichNoiDungNhatKy } from "@/lib/nhat-ky-doc";

describe("dichNoiDungNhatKy — nhật ký máy ghi → câu người đọc", () => {
  it("đổi trạng thái: mã → nhãn tiếng Việt", () => {
    expect(dichNoiDungNhatKy("doi_trang_thai", "moi → chot")).toBe(
      "Mới → Chốt",
    );
    expect(dichNoiDungNhatKy("doi_trang_thai", "hen_lai → len_don")).toBe(
      "Hẹn lại → Lên đơn",
    );
  });

  it("câu hệ thống có mã trong ngoặc kép vẫn dịch, chữ thường khác giữ nguyên", () => {
    expect(
      dichNoiDungNhatKy(
        "doi_trang_thai",
        'Nhanh báo giao thành công — nâng "chot" → "len_don".',
      ),
    ).toBe('Nhanh báo giao thành công — nâng "Chốt" → "Lên đơn".');
  });

  it("mã lạ không đoán, giữ nguyên", () => {
    expect(dichNoiDungNhatKy("doi_trang_thai", "abc → chot")).toBe(
      "abc → Chốt",
    );
  });

  it("chăm sóc bản cũ: bỏ 'note:', ISO UTC → giờ VN, viết hoa nhãn", () => {
    const r = dichNoiDungNhatKy(
      "cham_soc",
      "ngày giao: 2026-09-14T00:00:00.000Z · hẹn chăm sóc: 2026-09-28T03:00:00.000Z · note: dùng tốt",
    );
    expect(r).not.toContain("note:");
    expect(r).not.toContain("T00:00");
    expect(r).toContain("Ngày giao: ");
    expect(r).toContain("Hẹn chăm sóc: ");
    // 03:00 UTC = 10:00 giờ VN
    expect(r).toContain("10:00");
    expect(r?.endsWith("dùng tốt")).toBe(true);
  });

  it("loại khác và null: trả nguyên", () => {
    expect(dichNoiDungNhatKy("note", "note: giữ nguyên")).toBe(
      "note: giữ nguyên",
    );
    expect(dichNoiDungNhatKy("cham_soc", null)).toBeNull();
  });
});

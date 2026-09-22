import { describe, expect, it } from "vitest";
import { docThoiGianPancake } from "./pancake";

/**
 * PANCAKE TRẢ MỐC THỜI GIAN LÀ UTC NHƯNG KHÔNG CÓ HẬU TỐ Z.
 *
 * Chuyện thật 21/09/2026: `new Date("2026-09-21T03:27:00")` trên máy chủ đặt múi giờ
 * Asia/Ho_Chi_Minh bị hiểu thành 03:27 GIỜ VN, tức lưu SỚM HƠN SỰ THẬT 7 TIẾNG. Trên
 * hộp thư, tin khách gửi lúc 10:27 hiện "03:27", trong khi tin do CRM tự gửi lại đúng
 * giờ — hai loại tin trong cùng khung chat lệch nhau 7 tiếng, chủ phát hiện bằng mắt.
 *
 * Test chạy với TZ của máy chạy test nên KHÔNG so chuỗi giờ địa phương; so mốc tuyệt
 * đối (epoch) — thứ duy nhất không phụ thuộc máy.
 */
describe("docThoiGianPancake", () => {
  it("chuỗi KHÔNG nhãn múi giờ → hiểu là UTC", () => {
    expect(docThoiGianPancake("2026-09-21T03:27:00")?.toISOString()).toBe(
      "2026-09-21T03:27:00.000Z",
    );
  });

  it("dạng có khoảng trắng thay chữ T cũng hiểu là UTC", () => {
    expect(docThoiGianPancake("2026-09-21 03:27:00")?.toISOString()).toBe(
      "2026-09-21T03:27:00.000Z",
    );
  });

  it("chuỗi CÓ nhãn thì tin theo nhãn, không cộng thêm gì", () => {
    expect(docThoiGianPancake("2026-09-21T03:27:00Z")?.toISOString()).toBe(
      "2026-09-21T03:27:00.000Z",
    );
    expect(docThoiGianPancake("2026-09-21T10:27:00+07:00")?.toISOString()).toBe(
      "2026-09-21T03:27:00.000Z",
    );
  });

  it("epoch giây và mili-giây", () => {
    expect(docThoiGianPancake(1758425220)?.toISOString()).toBe(
      "2025-09-21T03:27:00.000Z",
    );
    expect(docThoiGianPancake(1758425220000)?.toISOString()).toBe(
      "2025-09-21T03:27:00.000Z",
    );
    expect(docThoiGianPancake("1758425220")?.toISOString()).toBe(
      "2025-09-21T03:27:00.000Z",
    );
  });

  it("rỗng / hỏng → null (chỗ gọi tự quyết định thay bằng gì)", () => {
    expect(docThoiGianPancake(null)).toBeNull();
    expect(docThoiGianPancake("")).toBeNull();
    expect(docThoiGianPancake("không phải ngày")).toBeNull();
  });

  it("Date truyền thẳng thì giữ nguyên", () => {
    const d = new Date("2026-01-02T03:04:05Z");
    expect(docThoiGianPancake(d)?.toISOString()).toBe(d.toISOString());
  });
});

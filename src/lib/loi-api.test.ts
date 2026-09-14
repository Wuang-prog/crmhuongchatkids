import { describe, it, expect } from "vitest";
import { loiTiengViet } from "@/lib/loi-api";

describe("loiTiengViet — mã lỗi API thành câu người bán hàng đọc được", () => {
  it("mã quen → câu chỉ việc làm tiếp, không lộ mã", () => {
    const c = loiTiengViet("not_your_lead", 403);
    expect(c).toContain("nhờ quản lý");
    expect(c).not.toContain("not_your_lead");
  });

  it("API đã trả câu tiếng Việt thì giữ nguyên", () => {
    expect(loiTiengViet("Số điện thoại không hợp lệ.", 400)).toBe(
      "Số điện thoại không hợp lệ.",
    );
  });

  it("mã lạ → câu mặc định + mã trong ngoặc để báo người sửa", () => {
    expect(loiTiengViet("xyz_abc", 400, "Chưa lưu được")).toBe(
      "Chưa lưu được — thử lại. (xyz_abc)",
    );
  });

  it("không có mã: đoán theo HTTP status", () => {
    expect(loiTiengViet(undefined, 401)).toContain("đăng nhập lại");
    expect(loiTiengViet(undefined, 403)).toContain("không có quyền");
    expect(loiTiengViet(undefined, 500)).toContain("Hệ thống gặp lỗi");
    expect(loiTiengViet(undefined, 409)).toContain("tải lại trang");
  });

  it("không mã, không status (rớt mạng) → bảo kiểm tra mạng", () => {
    expect(loiTiengViet(undefined, undefined, "Chưa lưu được")).toBe(
      "Chưa lưu được — kiểm tra mạng rồi thử lại.",
    );
  });
});

import { describe, it, expect, beforeEach, afterEach } from "vitest";

/**
 * URL ĐĂNG NHẬP FACEBOOK — khoá lại hai kiểu, vì trộn lẫn hai kiểu là ngõ cụt.
 *
 * Ứng dụng loại "Kinh doanh" chạy Facebook Login for Business: quyền khai trong Cấu hình
 * bên Meta rồi truyền `config_id`. Gửi kèm `scope` thì Meta lặng lẽ bỏ qua `scope` —
 * người dùng cấp quyền xong mà CRM vẫn không đọc được tin nhắn, không có lỗi nào để lần.
 */

const CU = { ...process.env };
beforeEach(() => {
  process.env.FB_APP_ID = "1562927034802985";
  process.env.APP_URL = "https://crm.huongchatkids.com";
  delete process.env.FB_CONFIG_ID;
});
afterEach(() => {
  process.env = { ...CU };
});

async function url() {
  const m = await import("./fb-oauth");
  return new URL(m.urlDangNhap(m.taoState(1, 1)));
}

describe("URL đăng nhập Facebook", () => {
  it("chưa khai cấu hình thì dùng scope (kiểu cổ điển)", async () => {
    const u = await url();
    expect(u.searchParams.get("scope")).toContain("pages_messaging");
    expect(u.searchParams.get("config_id")).toBeNull();
  });

  it("có FB_CONFIG_ID thì truyền config_id và BỎ scope", async () => {
    process.env.FB_CONFIG_ID = "1234567890";
    const u = await url();
    expect(u.searchParams.get("config_id")).toBe("1234567890");
    // Gửi kèm scope = Meta bỏ qua nó, quyền cấp thiếu mà không báo lỗi.
    expect(u.searchParams.get("scope")).toBeNull();
  });

  it("địa chỉ quay về dựng từ APP_URL, không kèm dấu / thừa", async () => {
    const u = await url();
    expect(u.searchParams.get("redirect_uri")).toBe(
      "https://crm.huongchatkids.com/api/fb/callback",
    );
  });
});

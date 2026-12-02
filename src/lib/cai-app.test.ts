import { describe, expect, it } from "vitest";
import { kieuCai } from "@/lib/cai-app";

const co = { daCai: false, platform: "", soChamToiDa: 0, coSuKien: false };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
const ZALO = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 Zalo android/12100";
const FB_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";

describe("cài app — chọn cách hướng dẫn", () => {
  it("đã mở như app thì thôi", () => {
    expect(kieuCai({ ...co, ua: ANDROID, daCai: true, coSuKien: true })).toBe("da-cai");
  });
  it("trong Zalo / Facebook: nhắc mở bằng trình duyệt", () => {
    expect(kieuCai({ ...co, ua: ZALO, coSuKien: true })).toBe("trong-app");
    expect(kieuCai({ ...co, ua: FB_IOS })).toBe("trong-app");
  });
  it("iPhone và iPad (báo là Mac có cảm ứng) đi hướng dẫn Chia sẻ", () => {
    expect(kieuCai({ ...co, ua: IPHONE })).toBe("ios");
    expect(kieuCai({ ...co, ua: IPAD, platform: "MacIntel", soChamToiDa: 5 })).toBe("ios");
    expect(kieuCai({ ...co, ua: IPAD, platform: "MacIntel", soChamToiDa: 0 })).toBe("tu-cai");
  });
  it("Android có sự kiện cài → 1 nút; chưa có → hướng dẫn menu", () => {
    expect(kieuCai({ ...co, ua: ANDROID, coSuKien: true })).toBe("co-the");
    expect(kieuCai({ ...co, ua: ANDROID })).toBe("tu-cai");
  });
});

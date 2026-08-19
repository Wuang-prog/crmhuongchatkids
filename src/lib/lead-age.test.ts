import { describe, expect, it } from "vitest";
import {
  ageLabel,
  ageMinutes,
  ageTone,
  FORGOTTEN_MINUTES,
  isSlaStatus,
} from "./lead-age";

describe("ageTone — ngưỡng SLA hiện trên thẻ lead", () => {
  it("dưới 5 phút = xanh (còn kịp gọi nóng)", () => {
    expect(ageTone(0)).toBe("fresh");
    expect(ageTone(4)).toBe("fresh");
  });

  it("5–30 phút = vàng", () => {
    expect(ageTone(5)).toBe("warm");
    expect(ageTone(30)).toBe("warm");
  });

  it("quá 30 phút = đỏ", () => {
    expect(ageTone(31)).toBe("late");
    expect(ageTone(FORGOTTEN_MINUTES - 1)).toBe("late");
  });

  it("quá 24 giờ = đỏ đậm 'bỏ quên' — khớp mốc bo_quen của bộ lọc nhanh", () => {
    expect(FORGOTTEN_MINUTES).toBe(24 * 60);
    expect(ageTone(FORGOTTEN_MINUTES)).toBe("forgotten");
    expect(ageTone(FORGOTTEN_MINUTES * 3)).toBe("forgotten");
  });
});

describe("ageLabel", () => {
  it("đổi đơn vị lớn dần, không bao giờ ra '0 phút'", () => {
    expect(ageLabel(0)).toBe("vừa xong");
    expect(ageLabel(1)).toBe("1 phút");
    expect(ageLabel(59)).toBe("59 phút");
    expect(ageLabel(60)).toBe("1 giờ");
    expect(ageLabel(1439)).toBe("23 giờ");
    expect(ageLabel(1440)).toBe("1 ngày");
    expect(ageLabel(4320)).toBe("3 ngày");
  });
});

describe("ageMinutes", () => {
  const now = Date.parse("2026-08-05T03:00:00Z");

  it("đếm phút từ mốc tới hiện tại", () => {
    expect(ageMinutes("2026-08-05T02:30:00Z", now)).toBe(30);
  });

  it("mốc tương lai / ngày hỏng không đẻ ra số âm hay NaN", () => {
    expect(ageMinutes("2026-08-05T04:00:00Z", now)).toBe(0);
    expect(ageMinutes("khong-phai-ngay", now)).toBe(0);
  });
});

describe("isSlaStatus", () => {
  it("chỉ bấm giờ với lead còn trong luồng gọi", () => {
    expect(isSlaStatus("cho_chia")).toBe(true);
    expect(isSlaStatus("moi")).toBe(true);
    expect(isSlaStatus("dang_goi")).toBe(true);
    expect(isSlaStatus("hen_lai")).toBe(true);
  });

  it("lead đã đóng thì KHÔNG báo động (khách mua 6 tháng trước không phải 'bỏ quên')", () => {
    expect(isSlaStatus("chot")).toBe(false);
    expect(isSlaStatus("len_don")).toBe(false);
    expect(isSlaStatus("bo")).toBe(false);
  });
});

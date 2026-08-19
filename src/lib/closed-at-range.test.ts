import { describe, expect, it } from "vitest";
import { cuoiNgayVnMs, ngayChotHopLe } from "./closed-at-range";

/** Giao diện gửi ngày chốt đúng khuôn này — giữ nguyên trong test cho sát thực tế. */
const guiLen = (ngay: string) => new Date(`${ngay}T12:00:00+07:00`).getTime();

describe("ngayChotHopLe — ca thật đã chặn nhầm telesale", () => {
  it("9h34 sáng VN, ghi đơn NGÀY HÔM NAY → phải cho qua", () => {
    // Đúng ca chị telesale gặp 11/08/2026: bấm lúc 09:34 VN, chọn ngày hôm nay,
    // giao diện gửi 12:00 trưa. Trần cũ (= "bây giờ") coi 12h trưa là tương lai → chặn.
    const now = new Date("2026-08-11T02:34:00Z").getTime(); // 09:34 giờ VN
    expect(ngayChotHopLe(guiLen("2026-08-11"), now)).toBe(true);
  });

  it("00:05 sáng VN, ghi đơn hôm nay → vẫn phải cho qua", () => {
    const now = new Date("2026-08-10T17:05:00Z").getTime(); // 00:05 VN ngày 11
    expect(ngayChotHopLe(guiLen("2026-08-11"), now)).toBe(true);
  });

  it("23:50 tối VN, ghi đơn hôm nay → cho qua", () => {
    const now = new Date("2026-08-11T16:50:00Z").getTime(); // 23:50 VN
    expect(ngayChotHopLe(guiLen("2026-08-11"), now)).toBe(true);
  });

  it("ngày MAI thì vẫn chặn", () => {
    const now = new Date("2026-08-11T02:34:00Z").getTime();
    expect(ngayChotHopLe(guiLen("2026-08-12"), now)).toBe(false);
  });

  it("hôm qua, tuần trước, 59 ngày trước → cho qua", () => {
    const now = new Date("2026-08-11T02:34:00Z").getTime();
    expect(ngayChotHopLe(guiLen("2026-08-10"), now)).toBe(true);
    expect(ngayChotHopLe(guiLen("2026-08-04"), now)).toBe(true);
    expect(ngayChotHopLe(guiLen("2026-06-14"), now)).toBe(true);
  });

  it("quá 60 ngày → chặn (đơn cũ phải nhờ admin)", () => {
    const now = new Date("2026-08-11T02:34:00Z").getTime();
    expect(ngayChotHopLe(guiLen("2026-05-01"), now)).toBe(false);
  });
});

describe("cuoiNgayVnMs", () => {
  it("luôn ra 23:59:59.999 giờ VN của đúng ngày hôm đó", () => {
    // 09:34 VN ngày 11 → cuối ngày là 11/08 23:59:59.999 VN = 16:59:59.999Z
    const now = new Date("2026-08-11T02:34:00Z").getTime();
    expect(new Date(cuoiNgayVnMs(now)).toISOString()).toBe("2026-08-11T16:59:59.999Z");
  });

  it("sát nửa đêm giờ UTC vẫn bám đúng NGÀY VN, không lùi 1 ngày", () => {
    // 23:30Z ngày 10 = 06:30 VN ngày 11 → cuối ngày phải là ngày 11 VN.
    const now = new Date("2026-08-10T23:30:00Z").getTime();
    expect(new Date(cuoiNgayVnMs(now)).toISOString()).toBe("2026-08-11T16:59:59.999Z");
  });
});

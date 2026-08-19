import { describe, expect, it } from "vitest";
import {
  HEN_PRESETS,
  henPresetInput,
  toVnInput,
  vnInputToIso,
} from "./hen-presets";

// 2026-08-05T03:00:00Z = 10:00 sáng GIỜ VN ngày 05/08 (VN = UTC+7, không có DST).
const SANG = Date.parse("2026-08-05T03:00:00Z");
// 2026-08-05T13:00:00Z = 20:00 tối GIỜ VN ngày 05/08 — đã qua cả 14h lẫn 19h.
const TOI = Date.parse("2026-08-05T13:00:00Z");
// 2026-08-05T18:00:00Z = 01:00 sáng GIỜ VN ngày 06/08 — ngày VN đã sang hôm sau
// trong khi ngày UTC vẫn là 05/08 (bẫy kinh điển khi dùng getDate() của máy).
const QUA_NUA_DEM_VN = Date.parse("2026-08-05T18:00:00Z");

describe("toVnInput / vnInputToIso", () => {
  it("đọc mốc UTC ra giờ VN cho input datetime-local", () => {
    expect(toVnInput("2026-08-05T03:00:00Z")).toBe("2026-08-05T10:00");
  });

  it("gõ theo giờ VN thì lưu đúng mốc UTC", () => {
    expect(vnInputToIso("2026-08-05T10:00")).toBe("2026-08-05T03:00:00.000Z");
  });

  it("khứ hồi không lệch phút nào", () => {
    const iso = "2026-12-31T17:30:00.000Z"; // 00:30 ngày 01/01 giờ VN
    expect(vnInputToIso(toVnInput(iso))).toBe(iso);
  });

  it("giá trị rỗng/hỏng trả về rỗng thay vì NaN", () => {
    expect(toVnInput(null)).toBe("");
    expect(toVnInput("khong-phai-ngay")).toBe("");
    expect(vnInputToIso("")).toBeNull();
  });
});

describe("henPresetInput", () => {
  it("có đúng 4 chip theo yêu cầu", () => {
    expect(HEN_PRESETS.map((p) => p.key)).toEqual(["1h", "chieu", "toi", "mai"]);
  });

  it("+1 giờ tính tương đối, không dính giờ máy", () => {
    expect(henPresetInput("1h", SANG)).toBe("2026-08-05T11:00");
  });

  it("chiều nay 14h / tối nay 19h theo GIỜ VN khi còn kịp", () => {
    expect(henPresetInput("chieu", SANG)).toBe("2026-08-05T14:00");
    expect(henPresetInput("toi", SANG)).toBe("2026-08-05T19:00");
  });

  it("mốc đã trôi qua thì đẩy sang hôm sau (API chặn mốc quá khứ)", () => {
    expect(henPresetInput("chieu", TOI)).toBe("2026-08-06T14:00");
    expect(henPresetInput("toi", TOI)).toBe("2026-08-06T19:00");
  });

  it("mai 9h luôn là 9h sáng VN của NGÀY VN kế tiếp", () => {
    expect(henPresetInput("mai", SANG)).toBe("2026-08-06T09:00");
    expect(henPresetInput("mai", TOI)).toBe("2026-08-06T09:00");
  });

  it("sau nửa đêm VN vẫn bám NGÀY VN, không bám ngày UTC", () => {
    // 01:00 VN ngày 06/08 → "chiều nay" là chiều 06/08, "mai 9h" là 07/08.
    expect(henPresetInput("chieu", QUA_NUA_DEM_VN)).toBe("2026-08-06T14:00");
    expect(henPresetInput("mai", QUA_NUA_DEM_VN)).toBe("2026-08-07T09:00");
  });

  it("mọi preset luôn ra mốc TƯƠNG LAI so với lúc bấm", () => {
    for (const now of [SANG, TOI, QUA_NUA_DEM_VN]) {
      for (const p of HEN_PRESETS) {
        const iso = vnInputToIso(henPresetInput(p.key, now));
        expect(iso).not.toBeNull();
        expect(new Date(iso!).getTime()).toBeGreaterThan(now);
      }
    }
  });
});

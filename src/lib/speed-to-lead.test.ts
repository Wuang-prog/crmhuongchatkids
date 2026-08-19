import { describe, expect, it } from "vitest";
import {
  bucketBySpeed,
  bucketOf,
  formatResponseTime,
  isSmallSample,
  median,
  MIN_SAMPLE,
  speedLift,
  summarizeSpeed,
  type SpeedSample,
} from "@/lib/speed-to-lead";

const s = (minutes: number | null, closed = false): SpeedSample => ({
  minutes,
  closed,
});

describe("median", () => {
  it("lẻ phần tử → giá trị giữa; chẵn → trung bình 2 giá trị giữa", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 3, 5, 7])).toBe(4);
  });

  it("rỗng → null", () => {
    expect(median([])).toBeNull();
  });

  it("KHÔNG bị lead bỏ quên kéo lệch (khác hẳn trung bình)", () => {
    const v = [2, 3, 4, 5, 10000]; // 1 lead quên 7 ngày
    expect(median(v)).toBe(4);
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    expect(Math.round(mean)).toBe(2003); // trung bình vô nghĩa
  });
});

describe("summarizeSpeed", () => {
  it("đếm đúng ngưỡng 5/30 phút và lead chưa đụng tới", () => {
    const st = summarizeSpeed([
      s(1, true),
      s(4.9),
      s(5), // đúng mốc 5 → KHÔNG tính là dưới 5
      s(29.9),
      s(120),
      s(null),
      s(null, true), // chốt mà không có tương tác tay (vd hệ thống import đơn)
    ]);
    expect(st.leads).toBe(7);
    expect(st.touched).toBe(5);
    expect(st.untouched).toBe(2);
    expect(st.under5).toBe(2);
    expect(st.under30).toBe(4);
    expect(st.medianMinutes).toBe(5);
    expect(st.closed).toBe(2);
  });

  it("% lấy mẫu số là TỔNG lead (lead chưa gọi vẫn là chậm)", () => {
    const st = summarizeSpeed([s(1), s(null), s(null), s(null)]);
    expect(st.pctUnder5).toBe(25); // 1/4 chứ không phải 1/1
    expect(st.pctUntouched).toBe(75);
  });

  it("kỳ rỗng → không chia cho 0", () => {
    const st = summarizeSpeed([]);
    expect(st.leads).toBe(0);
    expect(st.medianMinutes).toBeNull();
    expect(st.pctUnder5).toBeNull();
    expect(st.closeRate).toBeNull();
  });

  it("thời gian âm (lệch đồng hồ) bị kẹp về 0, không thành số lạ", () => {
    const st = summarizeSpeed([s(-3)]);
    expect(st.medianMinutes).toBe(0);
    expect(st.under5).toBe(1);
  });
});

describe("bucketBySpeed", () => {
  it("chia 4 nhóm + tỉ lệ chốt từng nhóm", () => {
    const rows = bucketBySpeed([
      s(1, true),
      s(2, true),
      s(10, true),
      s(20),
      s(60),
      s(null),
    ]);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.under5.leads).toBe(2);
    expect(by.under5.closeRate).toBe(100);
    expect(by.under30.leads).toBe(2);
    expect(by.under30.closeRate).toBe(50);
    expect(by.over30.leads).toBe(1);
    expect(by.over30.closeRate).toBe(0);
    expect(by.untouched.leads).toBe(1);
    expect(by.untouched.closeRate).toBe(0);
  });

  it("bucketOf phân loại đúng mốc", () => {
    expect(bucketOf(null)).toBe("untouched");
    expect(bucketOf(4.99)).toBe("under5");
    expect(bucketOf(5)).toBe("under30");
    expect(bucketOf(30)).toBe("over30");
  });
});

describe("mẫu nhỏ", () => {
  it(`dưới ${MIN_SAMPLE} lead là mẫu nhỏ, từ ${MIN_SAMPLE} trở lên thì không`, () => {
    expect(isSmallSample(0)).toBe(true);
    expect(isSmallSample(1)).toBe(true);
    expect(isSmallSample(MIN_SAMPLE - 1)).toBe(true);
    expect(isSmallSample(MIN_SAMPLE)).toBe(false);
    expect(isSmallSample(45)).toBe(false);
  });
});

describe("speedLift", () => {
  /** Dựng n lead cùng mốc phút, trong đó `closed` cái đầu là chốt. */
  const many = (minutes: number | null, n: number, closed: number): SpeedSample[] =>
    Array.from({ length: n }, (_, i) => s(minutes, i < closed));

  it("đủ mẫu cả 2 nhóm → ra bội số thật", () => {
    // <5': 20 lead / 10 chốt = 50%. >30': 20 lead / 5 chốt = 25%. → gấp 2 lần.
    const b = bucketBySpeed([...many(1, 20, 10), ...many(60, 20, 5)]);
    expect(speedLift(b)).toBe(2);
  });

  it("nhóm nhanh chỉ 1 lead → null (KHÔNG bịa tỉ lệ từ n=1)", () => {
    const b = bucketBySpeed([...many(1, 1, 0), ...many(60, 20, 5)]);
    expect(speedLift(b)).toBeNull();
  });

  it("nhóm chậm mẫu nhỏ → null", () => {
    const b = bucketBySpeed([...many(1, 20, 10), ...many(60, 5, 1)]);
    expect(speedLift(b)).toBeNull();
  });

  it("nhóm chậm chốt 0% → null (không chia cho 0 ra 'gấp vô hạn lần')", () => {
    const b = bucketBySpeed([...many(1, 20, 10), ...many(60, 20, 0)]);
    expect(speedLift(b)).toBeNull();
  });

  it("kỳ rỗng → null", () => {
    expect(speedLift(bucketBySpeed([]))).toBeNull();
  });

  it("số prod 05/08/2026 sau khi lọc lead import → null, phải nói 'chưa đủ dữ liệu'", () => {
    // <5': 1 lead/0 chốt · 5–30': 5/2 · >30': 20/5 · chưa đụng: 23/0
    const b = bucketBySpeed([
      ...many(1, 1, 0),
      ...many(10, 5, 2),
      ...many(60, 20, 5),
      ...many(null, 23, 0),
    ]);
    expect(speedLift(b)).toBeNull();
    const by = Object.fromEntries(b.map((r) => [r.key, r]));
    // Sau khi lọc, nhóm "chưa ai đụng tới" chốt 0% — KHÔNG còn cao hơn nhóm gọi nhanh.
    expect(by.untouched.closeRate).toBe(0);
    expect(by.over30.closeRate).toBe(25);
  });
});

describe("formatResponseTime", () => {
  it("đổi đơn vị theo độ lớn", () => {
    expect(formatResponseTime(null)).toBe("—");
    expect(formatResponseTime(0.4)).toBe("dưới 1 phút");
    expect(formatResponseTime(7)).toBe("7 phút");
    expect(formatResponseTime(150)).toBe("2,5 giờ");
    expect(formatResponseTime(2880)).toBe("2 ngày");
  });
});

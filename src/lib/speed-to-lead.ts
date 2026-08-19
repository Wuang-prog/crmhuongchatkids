/**
 * TỐC ĐỘ GỌI LEAD (speed-to-lead) — logic THUẦN cho `/reports/speed`.
 *
 * Vì sao đo cái này: số liệu ngành (Lead Response Management / InsideSales, HBR) cho thấy
 * gọi trong 5 PHÚT ĐẦU thì khả năng qualify được cao gấp ~21 lần so với gọi sau 30 phút,
 * và chất lượng lead rớt ~80% sau mốc 5 phút. Lead đã trả tiền để có; để nguội = đốt tiền.
 * Đo được thì mới sửa được — đây là đòn hạ chi phí/đơn KHÔNG tốn thêm đồng nào.
 *
 * Dùng TRUNG VỊ (median) chứ không phải trung bình: vài lead bị bỏ quên vài ngày sẽ kéo
 * lệch trung bình lên hàng nghìn phút và che mất thực tế của số đông.
 */

/** 1 lead trong kỳ. minutes = null → CHƯA AI đụng tới (không có tương tác tay nào). */
export type SpeedSample = {
  minutes: number | null;
  closed: boolean;
};

export type SpeedStats = {
  leads: number;
  touched: number; // đã có người xử lý
  untouched: number; // chưa ai đụng tới
  closed: number;
  /** Trung vị thời gian phản hồi (phút), tính trên lead ĐÃ được xử lý. */
  medianMinutes: number | null;
  under5: number;
  under30: number;
  /** % trên TỔNG lead (xem chú thích ở summarizeSpeed). null khi kỳ không có lead. */
  pctUnder5: number | null;
  pctUnder30: number | null;
  pctUntouched: number | null;
  closeRate: number | null;
};

/** Trung vị. Mảng rỗng → null. Số chẵn phần tử → trung bình 2 giá trị giữa. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Gộp số liệu 1 nhóm (1 job hoặc 1 sale).
 *
 * MẪU SỐ của %<5' và %<30' là TỔNG lead, KHÔNG phải số lead đã xử lý — lead chưa ai gọi
 * hiển nhiên không được gọi trong 5 phút. Tính trên số đã xử lý sẽ ra con số đẹp giả tạo
 * (bỏ quên 90% lead vẫn báo "95% gọi trong 5 phút").
 */
export function summarizeSpeed(samples: SpeedSample[]): SpeedStats {
  const leads = samples.length;
  const touchedMinutes: number[] = [];
  let under5 = 0;
  let under30 = 0;
  let closed = 0;
  for (const s of samples) {
    if (s.closed) closed++;
    if (s.minutes === null) continue;
    const m = Math.max(0, s.minutes);
    touchedMinutes.push(m);
    if (m < 5) under5++;
    if (m < 30) under30++;
  }
  const touched = touchedMinutes.length;
  const pct = (n: number) => (leads > 0 ? Math.round((n / leads) * 100) : null);
  return {
    leads,
    touched,
    untouched: leads - touched,
    closed,
    medianMinutes: median(touchedMinutes),
    under5,
    under30,
    pctUnder5: pct(under5),
    pctUnder30: pct(under30),
    pctUntouched: pct(leads - touched),
    closeRate: pct(closed),
  };
}

/**
 * CỠ MẪU TỐI THIỂU để một con số % được phép hiện ra dưới dạng %.
 *
 * Vì sao cần: bảng từng hiện "Gọi <5 phút: 0%" với ĐÚNG 1 lead, cùng cỡ chữ và cùng
 * hàng với nhóm 45 lead. Đọc lướt ra ngay kết luận ngược ("gọi nhanh chốt kém hơn")
 * trong khi 1 lead không nói lên gì cả. Dưới ngưỡng này chỉ hiện "mẫu nhỏ (n=X)" và
 * KHÔNG được dùng để tính câu kết luận.
 */
export const MIN_SAMPLE = 10;

/** Cỡ mẫu quá nhỏ để hiện % → hiện "mẫu nhỏ (n=X)". */
export function isSmallSample(leads: number): boolean {
  return leads < MIN_SAMPLE;
}

/** Nhóm tốc độ để soi tương quan tốc độ ↔ tỉ lệ chốt. */
export type SpeedBucketKey = "under5" | "under30" | "over30" | "untouched";

export const SPEED_BUCKETS: { key: SpeedBucketKey; label: string }[] = [
  { key: "under5", label: "Gọi < 5 phút" },
  { key: "under30", label: "5 – 30 phút" },
  { key: "over30", label: "Sau 30 phút" },
  { key: "untouched", label: "Chưa ai đụng tới" },
];

export function bucketOf(minutes: number | null): SpeedBucketKey {
  if (minutes === null) return "untouched";
  if (minutes < 5) return "under5";
  if (minutes < 30) return "under30";
  return "over30";
}

/**
 * Chia lead theo nhóm tốc độ + tỉ lệ chốt của từng nhóm. Đây là bảng nói thẳng: gọi
 * nhanh thì chốt cao hơn bao nhiêu — bằng dữ liệu của CHÍNH công ty, không phải số ngành.
 */
export type SpeedBucket = {
  key: SpeedBucketKey;
  label: string;
  leads: number;
  closed: number;
  closeRate: number | null;
};

export function bucketBySpeed(samples: SpeedSample[]): SpeedBucket[] {
  return SPEED_BUCKETS.map(({ key, label }) => {
    const rows = samples.filter((s) => bucketOf(s.minutes) === key);
    const closed = rows.filter((s) => s.closed).length;
    return {
      key,
      label,
      leads: rows.length,
      closed,
      closeRate: rows.length > 0 ? Math.round((closed / rows.length) * 100) : null,
    };
  });
}

/**
 * "Gọi <5 phút chốt cao gấp mấy lần gọi sau 30 phút" — bằng dữ liệu của CHÍNH công ty.
 *
 * Trả `null` (⇒ UI phải nói "chưa đủ dữ liệu để so sánh", KHÔNG bịa tỉ lệ) khi:
 *   • một trong hai nhóm có cỡ mẫu < MIN_SAMPLE — 1 lead không so được với 20 lead;
 *   • nhóm chậm chốt 0% — chia cho 0 thì "gấp vô hạn lần", vô nghĩa;
 *   • nhóm nhanh chốt 0% — tỉ lệ 0 lần chẳng nói lên điều gì ngoài mẫu quá mỏng.
 */
export function speedLift(buckets: SpeedBucket[]): number | null {
  const fast = buckets.find((b) => b.key === "under5");
  const slow = buckets.find((b) => b.key === "over30");
  if (!fast || !slow) return null;
  if (isSmallSample(fast.leads) || isSmallSample(slow.leads)) return null;
  if (!fast.closeRate || !slow.closeRate) return null;
  return fast.closeRate / slow.closeRate;
}

/** Thời gian phản hồi cho người đọc: "4 phút" · "2,5 giờ" · "3,2 ngày". */
export function formatResponseTime(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 1) return "dưới 1 phút";
  if (minutes < 60) return `${Math.round(minutes)} phút`;
  const dec = (v: number) => v.toFixed(1).replace(".", ",").replace(",0", "");
  if (minutes < 1440) return `${dec(minutes / 60)} giờ`;
  return `${dec(minutes / 1440)} ngày`;
}

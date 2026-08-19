import type { LeadStatusValue } from "@/lib/status-meta";

/**
 * ĐỒNG HỒ SLA trên thẻ lead — biến chỉ số "tốc độ gọi lead" từ báo cáo hồi cứu
 * (`/reports/speed`, xem sau khi tiền đã mất) thành ÁP LỰC THỜI GIAN THỰC ngay trên
 * thẻ sale đang nhìn. Ngưỡng khớp đúng ngưỡng báo cáo đang dùng.
 */
export type AgeTone = "fresh" | "warm" | "late" | "forgotten";

/** Lead quá số giờ này mà chưa xử lý = "bỏ quên" (khớp FORGOTTEN_HOURS ở lead-filters). */
export const FORGOTTEN_MINUTES = 24 * 60;

/** Trạng thái CÒN TRONG LUỒNG GỌI — chỉ những lead này mới bị bấm giờ SLA. */
const SLA_STATUSES: LeadStatusValue[] = [
  "cho_chia",
  "moi",
  "dang_goi",
  "hen_lai",
];

/**
 * Lead đã `chot`/`len_don`/`bo` thì tuổi lead không còn là việc phải làm — hiện đồng hồ
 * đỏ "bỏ quên" trên một khách đã mua 6 tháng trước là báo động giả.
 */
export function isSlaStatus(status: LeadStatusValue | undefined): boolean {
  return status === undefined || SLA_STATUSES.includes(status);
}

export function ageTone(minutes: number): AgeTone {
  if (minutes >= FORGOTTEN_MINUTES) return "forgotten";
  if (minutes > 30) return "late";
  if (minutes >= 5) return "warm";
  return "fresh";
}

/** "4 phút" · "2 giờ" · "3 ngày" — đơn vị lớn dần, không bao giờ ra "0 phút". */
export function ageLabel(minutes: number): string {
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  return `${Math.floor(hours / 24)} ngày`;
}

/** Số phút kể từ mốc `at` (âm → 0, mốc tương lai không tính là tuổi). */
export function ageMinutes(at: string | Date, now = Date.now()): number {
  const t = typeof at === "string" ? new Date(at).getTime() : at.getTime();
  if (isNaN(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 60_000));
}

/**
 * THẺ "KHÔNG PHẢN HỒI" (02/12/2026 — chủ: "nhiều khách không phản hồi, không tương tác lại với đội chăm sóc. Tạo 1 thẻ
 * để CSKH, Resale khi chăm sóc không thành công quá nhiều lần thì gắn thẻ đó để lọc khách tốt hơn").
 * Thẻ nằm trong bộ nhãn chung `leads.nhan` (lib/nhan-khach.ts). Nhân viên TỰ gắn; máy chỉ đếm số lần chăm không thành
 * công (nhật ký do NGƯỜI ghi khớp MAU_THAT_BAI trong 180 ngày) và nhắc khi tới NGUONG. Thuần — dùng được ở client.
 */
export const NHAN_KHONG_PHAN_HOI = "Không phản hồi";

/**
 * Một dòng nhật ký là "chăm không thành công" khi khớp mẫu này (không phân biệt hoa thường) — dùng CHUNG cho Postgres
 * (`content ~* MAU_THAT_BAI`) và JS. Đo 02/12/2026: nhân viên ít bấm câu mẫu, hay gõ tắt "knm", "Knmx2", "Mẹ KNM.",
 * "thuê bao", cập nhật việc D "— Đã liên hệ, chờ phản hồi"; đếm đúng câu mẫu thì 0 khách tới 3 lần, theo mẫu này
 * 256 khách ≥ 3 lần / 180 ngày (60 khách ≥ 5).
 */
export const MAU_THAT_BAI =
  "(^|[^a-z])knm|không nghe|(^|[^a-z])(ko|k|kh) nghe|không bắt máy|thuê bao|không liên lạc|chặn tin|chờ phản hồi";
const RE_THAT_BAI = new RegExp(MAU_THAT_BAI, "i");

/** Từ lần thứ mấy thì nhắc gắn thẻ. */
export const NGUONG_KHONG_PHAN_HOI = 3;
export const NGAY_DEM_THAT_BAI = 180;

export const laCauThatBai = (s: string) => RE_THAT_BAI.test(s);

export const coTheKhongPhanHoi = (nhan: readonly string[] | null | undefined) =>
  (nhan ?? []).some((x) => x.toLowerCase() === NHAN_KHONG_PHAN_HOI.toLowerCase());

/** Bật / tắt thẻ, giữ nguyên các thẻ khác. */
export function doiTheKhongPhanHoi(nhan: readonly string[] | null | undefined, bat: boolean): string[] {
  const khac = (nhan ?? []).filter((x) => x.toLowerCase() !== NHAN_KHONG_PHAN_HOI.toLowerCase());
  return bat ? [...khac, NHAN_KHONG_PHAN_HOI] : khac;
}

/** Lọc ở màn Việc cần làm hôm nay: tất cả / ẩn khách gắn thẻ / chỉ khách gắn thẻ. */
export type LocKhongPhanHoi = "" | "an" | "chi";
export const docLocKhongPhanHoi = (v: unknown): LocKhongPhanHoi => (v === "an" || v === "chi" ? v : "");

/**
 * BỘ NHÃN KHÁCH DÙNG CHUNG — cho cả hội thoại (hộp thư) lẫn lead (danh sách / chi tiết).
 *
 * 14/09/2026 — chị QL: "thêm gắn thẻ". Hộp thư đã có nhãn từ 27/08 (kiểu Pancake), nhưng
 * lead thì chưa. Hai nơi phải dùng MỘT danh sách: sale dán "Khách quen" ở hộp thư rồi
 * sang danh sách lead không tìm thấy thẻ đó là hai hệ thống nói hai ngôn ngữ.
 *
 * Thuần, không phụ thuộc server — test được, import được từ client component.
 */
export const NHAN_SAN = [
  "Quan tâm",
  "Đã chốt đơn",
  "Cần gọi lại",
  "Đang cân nhắc",
  "Khách sỉ",
  "Boom hàng",
  "Khách quen",
  "Không quan tâm",
  // 02/12/2026 — CSKH / Resale chăm nhiều lần không được (lib/khong-phan-hoi.ts).
  "Không phản hồi",
] as const;

/** Nhãn dài nhất cho phép — chặn dán cả đoạn văn vào ô thẻ. */
export const NHAN_TOI_DA_KY_TU = 40;
/** Số nhãn tối đa trên một khách — nhiều hơn là hết ý nghĩa phân loại. */
export const NHAN_TOI_DA = 10;

/**
 * Làm sạch danh sách nhãn từ đầu vào bất kỳ: bỏ rỗng, cắt dài, bỏ trùng (không phân biệt
 * hoa/thường nhưng giữ cách viết đầu tiên), tối đa `NHAN_TOI_DA`.
 */
export function lamSachNhan(vao: unknown): string[] {
  if (!Array.isArray(vao)) return [];
  const thay = new Set<string>();
  const ra: string[] = [];
  for (const x of vao) {
    if (typeof x !== "string") continue;
    const s = x.trim().slice(0, NHAN_TOI_DA_KY_TU);
    if (!s) continue;
    const khoa = s.toLowerCase();
    if (thay.has(khoa)) continue;
    thay.add(khoa);
    ra.push(s);
    if (ra.length >= NHAN_TOI_DA) break;
  }
  return ra;
}

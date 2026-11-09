// HẾT CREDIT API (09/11/2026) — phần thuần, test ở credit-thuan.test.ts.

/** Khoảng cách giữa các lần thử lại khi đang hết credit. Yêu cầu bị từ chối vì hết credit không tính tiền. */
export const PHUT_THU_LAI = 30;

/** Nhận lỗi hết tiền của Anthropic qua nội dung: API trả 400 như mọi lỗi yêu cầu khác nên không dựa được vào mã. */
export function laChuHetCredit(s: string): boolean {
  return /credit balance is too low|purchase credits|reached your specified api usage limits/i.test(s);
}

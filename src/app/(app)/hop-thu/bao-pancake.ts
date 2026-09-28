import { toast } from "sonner";

/**
 * Sau khi lưu thẻ: CRM đã lưu, nhưng nếu đẩy sang Pancake hỏng thì phải nói — không thì
 * người dùng tưởng Pancake cũng đã đổi (28/09/2026, xem dayThePancake).
 */
export function baoPancake(d: unknown) {
  const p = (d as { pancake?: { loi?: string } } | null)?.pancake;
  if (p?.loi) toast.warning(`Đã lưu trong CRM, nhưng chưa cập nhật được sang Pancake: ${p.loi}`);
}

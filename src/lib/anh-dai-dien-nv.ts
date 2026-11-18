/**
 * ẢNH ĐẠI DIỆN NHÂN VIÊN (18/11/2026, migration 0118). Đường dẫn có phiên bản = mốc đổi ảnh → trình duyệt nhớ lâu,
 * đổi ảnh là đổi link. null = chưa có ảnh (UserAvatar hiện chữ cái đầu).
 */
export function linkAnhNv(userId: number, luc: Date | string | null | undefined): string | null {
  if (!luc) return null;
  const t = new Date(luc).getTime();
  return Number.isFinite(t) ? `/api/anh-nv/${userId}?v=${t}` : null;
}

/** Ảnh sau khi thu nhỏ trên máy (vuông 256px JPEG) phải dưới mức này — còn xa giới hạn 256KB của Caddy. */
export const ANH_NV_BYTE_TOI_DA = 150_000;
export const CANH_ANH_NV = 256;

/**
 * NHẬN DIỆN LOẠI TOKEN PANCAKE (28/09/2026 — chủ dán KHOÁ PAGE vào ô cần TOKEN CÁ NHÂN,
 * Pancake chỉ báo "Invalid access_token", không ai hiểu vì sao). Cả hai đều là JWT; phần
 * giữa (payload) đọc được không cần khoá: khoá page mang `id` = mã page (15+ chữ số) và/hoặc
 * `page_id`. Chỉ ĐỌC để báo lỗi dễ hiểu — không tin, không dùng để xác thực.
 */
export type LoaiTokenPancake =
  | { loai: "page"; pageId: string }
  | { loai: "ca_nhan" }
  | { loai: "khong_ro" };

export function loaiTokenPancake(token: string): LoaiTokenPancake {
  const phan = token.trim().split(".");
  if (phan.length !== 3) return { loai: "khong_ro" };
  try {
    const b64 = phan[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(
      typeof atob === "function"
        ? decodeURIComponent(
            Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)))
              .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
              .join(""),
          )
        : Buffer.from(b64, "base64").toString("utf8"),
    ) as Record<string, unknown>;
    const pageId = json.page_id ?? (typeof json.id === "string" && /^\d{10,}$/.test(json.id) ? json.id : null);
    if (pageId) return { loai: "page", pageId: String(pageId) };
    if (json.uid || json.user_id || json.fb_id || json.name) return { loai: "ca_nhan" };
    return { loai: "khong_ro" };
  } catch {
    return { loai: "khong_ro" };
  }
}

/** Câu báo lỗi khi ô cần TOKEN CÁ NHÂN mà Pancake từ chối. */
export function loiTokenCaNhan(token: string, tenPage?: (pageId: string) => string | null): string {
  const l = loaiTokenPancake(token);
  if (l.loai === "page") {
    const ten = tenPage?.(l.pageId);
    return `Đây là KHOÁ PAGE${ten ? ` (${ten})` : ""}, không phải token cá nhân. Token cá nhân lấy ở Pancake → bấm ảnh đại diện góc dưới trái → Account → Personal Settings → mục Access token (bấm Tạo/Sao chép).`;
  }
  return "Pancake không nhận token này (sai hoặc đã hết hạn — token cá nhân sống 90 ngày). Lấy lại ở Pancake → ảnh đại diện → Account → Personal Settings → Access token.";
}

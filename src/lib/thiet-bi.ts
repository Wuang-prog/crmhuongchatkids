import { headers } from "next/headers";

/**
 * Đoán thiết bị từ User-Agent — dùng cho các bảng dài phải vẽ HAI phiên bản (thẻ dọc
 * cho điện thoại + bảng cho máy tính) rồi giấu một bên bằng CSS.
 *
 * 16/09/2026 — /sales trả 871KB HTML cho 189 đơn vì vẽ mỗi đơn hai lần. Vẽ đúng một
 * phiên bản theo UA thì bớt nửa HTML và thời gian render. Đoán sai (máy tính bảng ngang,
 * cửa sổ máy tính thu nhỏ) chỉ ra bố cục kém hợp hơn, KHÔNG mất dữ liệu — vì thế bên
 * gọi phải BỎ các lớp `md:hidden` / `hidden md:block` khi đã chọn theo UA.
 */
export async function laDienThoai(): Promise<boolean> {
  const ua = (await headers()).get("user-agent") ?? "";
  return (
    /Mobi|Android|iPhone|iPod|Windows Phone/i.test(ua) &&
    !/iPad|Tablet/i.test(ua)
  );
}

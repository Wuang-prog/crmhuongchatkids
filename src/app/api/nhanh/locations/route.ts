import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { getNhanhLocationTree } from "@/lib/nhanh-catalog";

/**
 * CÂY ĐỊA GIỚI Tỉnh→Quận→Phường cho hộp thoại lên đơn.
 *
 * Vì sao tách thành API: trước đây trang chi tiết khách nhúng THẲNG cả cây vào HTML —
 * đo ngày 03/09/2026: trang nặng **707 KB, tải 1.204 ms**, trong đó `wardId` xuất hiện
 * đúng 10.554 lần. So với /my 79 KB / 110 ms. Mà CSKH mở trang khách hàng trăm lần mỗi
 * ngày bằng 4G, còn cây địa giới chỉ dùng khi MỞ hộp thoại lên đơn — phần lớn lượt mở
 * trang không đụng tới. Chuyển sang tải lúc mở hộp thoại: trang nhẹ đi ~600 KB.
 *
 * Dữ liệu tra cứu dùng chung, không chứa thông tin khách → chỉ cần đăng nhập.
 * `getNhanhLocationTree()` đã có cache TTL cấp module nên gọi nhiều lần không đụng DB.
 */
export async function GET() {
  const { error } = await requireApiUser();
  if (error) return error;

  const locations = await getNhanhLocationTree();
  return NextResponse.json(
    { ok: true, locations },
    {
      // Bảng địa giới hành chính gần như không đổi → cho trình duyệt giữ 1 giờ, mở hộp
      // thoại lần thứ hai trở đi là tức thì, không gọi lại server.
      headers: { "Cache-Control": "private, max-age=3600" },
    },
  );
}

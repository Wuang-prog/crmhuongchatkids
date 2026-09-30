import { and, isNull, type SQL } from "drizzle-orm";
import { leads, type User } from "@/db/schema";
import { hideWholesaleCond } from "@/lib/wholesale";

/**
 * LỌC KHÁCH CHO DANH SÁCH LÀM VIỆC (01/10/2026): như `hideWholesaleCond` (khách sỉ) + bỏ
 * khách ADMIN ĐÃ ẨN (`leads.an_luc`). Dùng ở Thông tin khách hàng, Khách hàng, tìm kiếm,
 * hàng gọi / chăm / chờ chia, huy hiệu, Excel khách.
 *
 * ⚠️ KHÔNG dùng cho BÁO CÁO / DOANH THU: khách ẩn vẫn là doanh thu thật (chủ chọn "ẩn, giữ
 * đơn & doanh thu") — báo cáo tiếp tục dùng `hideWholesaleCond`.
 */
export function locKhachLamViec(user: Pick<User, "role">): SQL {
  const si = hideWholesaleCond(user);
  return si ? and(si, isNull(leads.anLuc))! : isNull(leads.anLuc);
}

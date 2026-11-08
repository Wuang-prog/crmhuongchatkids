import { and, isNull, type SQL } from "drizzle-orm";
import { leads, type User } from "@/db/schema";
import { hideWholesaleCond } from "@/lib/wholesale";

/**
 * LỌC KHÁCH CHO DANH SÁCH LÀM VIỆC (01/10/2026): như `hideWholesaleCond` (khách sỉ) + bỏ
 * khách ADMIN ĐÃ ẨN (`leads.an_luc`). Dùng ở Thông tin khách hàng, Khách hàng, tìm kiếm,
 * hàng gọi / chăm / chờ chia, huy hiệu, Excel khách.
 *
 * 08/11/2026: bỏ luôn HỒ SƠ PHỤ (`gop_vao` — một SĐT một hồ sơ, lib/mot-sdt.ts) và khách trong
 * KHO LOẠI (`kho_loai_luc`). Tra cứu / Khách hàng / Excel truyền `gomKhoLoai` để vẫn tìm ra
 * khách kho loại (có huy hiệu) — chủ: "ẩn, vẫn tra được".
 *
 * ⚠️ KHÔNG dùng cho BÁO CÁO / DOANH THU: khách ẩn vẫn là doanh thu thật (chủ chọn "ẩn, giữ
 * đơn & doanh thu") — báo cáo tiếp tục dùng `hideWholesaleCond`.
 */
export function locKhachLamViec(user: Pick<User, "role">, opts: { gomKhoLoai?: boolean } = {}): SQL {
  const dk: SQL[] = [isNull(leads.anLuc), isNull(leads.gopVao)];
  if (!opts.gomKhoLoai) dk.push(isNull(leads.khoLoaiLuc));
  const si = hideWholesaleCond(user);
  if (si) dk.unshift(si);
  return and(...dk)!;
}

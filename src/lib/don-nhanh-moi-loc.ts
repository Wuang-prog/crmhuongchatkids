/**
 * ĐƠN LÊN THẲNG TRÊN NHANH — phần THUẦN (không đụng CSDL), test ở don-nhanh-moi-loc.test.ts.
 *
 * 02/10/2026 — chủ: "bạn Thuỷ Tiên không thấy doanh số đổ về". Người lên đơn bằng tài khoản
 * Nhanh riêng (Thuỷ Tiên, đội Sale page) trước đây chỉ có đơn trong CRM khi đơn GIAO THÀNH
 * CÔNG (import 2h sáng) — trong khi đơn bấm từ CRM tính doanh số ngay lúc lên. Cùng một
 * bảng Sale & CSKH mà hai người hai luật. Giờ nhập đơn của họ ngay khi tạo (lib/don-nhanh-moi.ts).
 *
 * Chỉ nhập đơn có TÊN NV Nhanh đã khai ở bảng nhân sự (`nhan_su_ban_hang.ten_nhanh`): đó là
 * đơn có chủ, cần cho doanh số từng người. Đơn tên lạ / tên chung "Telesale" giữ luật cũ.
 */
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { normPhone, parseVn } from "@/lib/nhanh-sync-utils";

export type DonNhanhMoi = {
  id: string;
  saleName: string;
  customerMobile: string;
  createdDateTime: string;
  /** Trạng thái CRM đã quy đổi (mapNhanhStatus). */
  trangThai: string;
  /** `channel.appOrderId` — CRM (và app web) luôn gửi mã đơn của mình; đơn gõ tay trên
   *  Nhanh để trống / "0". undefined = không đọc được → dùng mốc chờ CHO_PHUT. */
  appOrderId?: string;
};

/** Đơn do một APP tạo (CRM, web) — CRM tự ghi dòng của mình, nhập lại là thành 2 dòng. */
export const doAppTao = (appOrderId: string | undefined) =>
  appOrderId != null && appOrderId.trim() !== "" && appOrderId.trim() !== "0";

/**
 * Đơn mới tạo vài phút có thể là đơn CRM VỪA bấm (Nhanh đã có, CRM chưa kịp ghi dòng):
 * nhập lúc đó là thành 2 dòng cho 1 đơn. Chờ qua mốc này rồi mới xét.
 */
export const CHO_PHUT = 10;

export function chonDonCanNhap(
  ds: DonNhanhMoi[],
  tenDaNoi: Set<string>,
  daCo: Set<string>,
  now: Date = new Date(),
): DonNhanhMoi[] {
  const moc = now.getTime() - CHO_PHUT * 60_000;
  return ds.filter((o) => {
    if (!o.id || daCo.has(o.id)) return false;
    if (!tenDaNoi.has(chuanHoaTen(o.saleName))) return false;
    // Đơn hủy / hoàn không phải doanh số — không cần mang về.
    if (o.trangThai === "huy" || o.trangThai === "tra_hang") return false;
    if (doAppTao(o.appOrderId)) return false;
    const sdt = normPhone(o.customerMobile);
    if (!sdt || sdt.length < 10) return false;
    const tao = parseVn(o.createdDateTime);
    if (tao == null) return false;
    // Biết chắc là đơn gõ tay trên Nhanh (appOrderId rỗng) → nhập NGAY (webhook, 02/10/2026).
    return o.appOrderId !== undefined || tao.getTime() <= moc;
  });
}

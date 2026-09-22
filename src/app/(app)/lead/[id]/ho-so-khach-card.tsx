import Link from "next/link";
import { IdCard, MapPin, ShoppingBag } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { formatDate, formatMoney } from "@/lib/format";
import type { ThongKeMua } from "@/lib/ho-so-khach";

/**
 * KHỐI "HỒ SƠ KHÁCH" trên trang lead (18/09/2026).
 *
 * Chủ: "match SĐT, số đơn, số tiền, Facebook… lại với nhau để đánh giá chất lượng
 * khách". Trước đây CSKH phải cuộn xuống đếm từng đơn trong khối Giao hàng rồi tự cộng.
 * Nay 4 con số + hạng + sản phẩm hay mua + danh tính khác nằm ngay dưới tên khách.
 * Chưa mua gì thì chỉ hiện một dòng, không chiếm chỗ.
 */
export function HoSoKhachCard({
  leadId,
  thongKe,
  danhTinh,
}: {
  leadId: number;
  thongKe: ThongKeMua | null;
  danhTinh: { ten: string[]; diaChi: string[] };
}) {
  if (!thongKe) return null;
  const h = thongKe.hang;
  const chuaMua = thongKe.soDonGiao === 0 && thongKe.soDonHong === 0;
  const coDanhTinh = danhTinh.ten.length > 0 || danhTinh.diaChi.length > 0;
  if (chuaMua && !coDanhTinh && thongKe.soDonDangDi === 0) return null;

  return (
    <Card className="hc-panel">
      <CardHeader className="pb-2">
        <CardTitle className="font-heading flex flex-wrap items-center gap-2 text-sm">
          <ShoppingBag className="size-4" aria-hidden />
          Hồ sơ mua hàng
          <HangKhachBadge
            hang={h.hang}
            nguDong={h.nguDong}
            coDonHong={h.coDonHong}
            hienTiemNang
          />
          <Link
            href={`/khach-hang/${leadId}`}
            className="text-primary ml-auto text-xs font-normal hover:underline"
          >
            Hồ sơ 360 →
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        {chuaMua ? (
          <p className="text-muted-foreground text-sm">
            Chưa có đơn giao thành công
            {thongKe.soDonDangDi > 0 &&
              ` · ${thongKe.soDonDangDi} đơn đang đi`}
            .
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm sm:grid-cols-4">
            <div>
              <p className="text-muted-foreground text-[11px]">Đơn giao</p>
              <p className="font-semibold tabular-nums">
                {thongKe.soDonGiao}
                {thongKe.soDonDangDi > 0 && (
                  <span className="text-muted-foreground text-xs font-normal">
                    {" "}
                    · {thongKe.soDonDangDi} đang đi
                  </span>
                )}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-[11px]">Tổng đã mua</p>
              <p className="text-status-chot font-semibold tabular-nums [overflow-wrap:anywhere]">
                {formatMoney(thongKe.tongTien)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-[11px]">Đơn gần nhất</p>
              <p className="tabular-nums">
                {thongKe.donCuoiAt ? formatDate(thongKe.donCuoiAt) : "—"}
                {h.ngayTuDonCuoi !== null && (
                  <span className="text-muted-foreground text-xs">
                    {" "}
                    · {h.ngayTuDonCuoi} ngày
                  </span>
                )}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-[11px]">Trả / hủy</p>
              <p
                className={
                  thongKe.soDonHong > 0
                    ? "text-status-bo font-semibold tabular-nums"
                    : "tabular-nums"
                }
              >
                {thongKe.soDonHong}
              </p>
            </div>
          </div>
        )}
        {thongKe.sanPham.length > 0 && (
          <p className="text-muted-foreground text-xs">
            <span className="font-medium">Hay mua:</span>{" "}
            {thongKe.sanPham
              .map((s) => (s.soLan > 1 ? `${s.ten} ×${s.soLan}` : s.ten))
              .join(" · ")}
          </p>
        )}
        {thongKe.taiMua.soDon > 0 && (
          <p className="text-muted-foreground text-xs">
            Đơn tái mua ghi tay: {thongKe.taiMua.soDon} ·{" "}
            {formatMoney(thongKe.taiMua.tongTien)}
          </p>
        )}
        {/* Tên/địa chỉ khác đã dùng trên đơn — để nhận ra "Dung Nguyen" trên FB là
            "Nguyễn Thị Dung" trên đơn Nhanh, và biết khách còn địa chỉ giao nào khác. */}
        {danhTinh.ten.length > 0 && (
          <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
            <IdCard className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <span className="font-medium">Tên khác trên đơn:</span>{" "}
              {danhTinh.ten.join(" · ")}
            </span>
          </p>
        )}
        {danhTinh.diaChi.length > 0 && (
          <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <span className="font-medium">Địa chỉ giao khác:</span>{" "}
              {danhTinh.diaChi.join(" · ")}
            </span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

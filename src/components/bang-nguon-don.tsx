import type { User } from "@/db/schema";
import { CHUA_CHON_NGUON, doanhThuTheoNguon, type DongNguon } from "@/lib/doanh-thu-nguon";
import type { TongSan } from "@/lib/doanh-thu-san";
import { thayDoi, tiLe } from "@/lib/bao-cao-nhan-xet";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * BẢNG DOANH THU THEO NGUỒN ĐƠN NHANH (14/10/2026) — Dashboard + Báo cáo tổng thể. Xem
 * lib/doanh-thu-nguon.ts. Server component.
 */
export async function BangNguonDon({
  projectId,
  ky,
  kyTruoc,
  nhanKy,
  nhanKyTruoc,
  user,
  duLieu,
  san,
}: {
  projectId: number;
  ky: { from: Date; to: Date };
  kyTruoc: { from: Date; to: Date };
  nhanKy: string;
  nhanKyTruoc: string;
  user: Pick<User, "role">;
  /** Đã đọc sẵn ở chỗ gọi thì truyền vào, khỏi truy vấn lần hai. */
  duLieu?: DongNguon[];
  /** Đơn sàn Shopee (04/11/2026): không nằm trong nguồn Nhanh → thêm một dòng để tổng khớp Tổng doanh số. */
  san?: { nay: TongSan; truoc: TongSan } | null;
}) {
  const dsNhanh = duLieu ?? (await doanhThuTheoNguon(projectId, ky, kyTruoc, user));
  const coSan = san != null && (san.nay.soDon > 0 || san.nay.huyHoan > 0 || san.truoc.soDon > 0);
  const ds: DongNguon[] = coSan
    ? [
        ...dsNhanh,
        {
          nguon: "Shopee (đơn sàn)",
          soDon: san.nay.soDon,
          doanhThu: san.nay.doanhThu,
          soDonTruoc: san.truoc.soDon,
          doanhThuTruoc: san.truoc.doanhThu,
          huyHoan: san.nay.huyHoan,
        },
      ].sort((a, b) => (a.nguon === CHUA_CHON_NGUON ? 1 : 0) - (b.nguon === CHUA_CHON_NGUON ? 1 : 0) || b.doanhThu - a.doanhThu)
    : dsNhanh;
  if (ds.length === 0) return null;
  const tong = ds.reduce((t, x) => t + x.doanhThu, 0);
  const tongDon = ds.reduce((t, x) => t + x.soDon, 0);
  const tongTruoc = ds.reduce((t, x) => t + x.doanhThuTruoc, 0);
  const tongHuy = ds.reduce((t, x) => t + x.huyHoan, 0);
  const max = Math.max(...ds.map((x) => x.doanhThu), 1);
  return (
    <section className="hc-panel p-3">
      <h2 className="font-heading mb-2 text-sm font-semibold">Chi tiết từng nguồn · {nhanKy}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-xs">
            <tr className="border-b text-left">
              <th className="py-1.5 font-medium">Nguồn</th>
              <th className="py-1.5 text-right font-medium">Số đơn</th>
              <th className="py-1.5 text-right font-medium">Doanh thu</th>
              <th className="py-1.5 pl-3 font-medium">Tỷ trọng</th>
              <th className="py-1.5 text-right font-medium max-sm:hidden">{nhanKyTruoc}</th>
              <th className="py-1.5 text-right font-medium max-sm:hidden">±</th>
              <th className="py-1.5 text-right font-medium max-sm:hidden">Huỷ/hoàn</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {ds.map((x) => {
              const td = thayDoi(x.doanhThu, x.doanhThuTruoc);
              return (
                <tr key={x.nguon} className="border-b last:border-0">
                  <td className={cn("py-1.5", x.nguon === CHUA_CHON_NGUON && "text-amber-700 dark:text-amber-300")}>
                    {x.nguon}
                    {x.nguon === CHUA_CHON_NGUON && <span className="text-muted-foreground block text-[11px]">đơn gõ tay trên Nhanh không chọn nguồn</span>}
                  </td>
                  <td className="py-1.5 text-right">{x.soDon.toLocaleString("vi-VN")}</td>
                  <td className="py-1.5 text-right font-medium">{formatMoney(x.doanhThu)}</td>
                  <td className="py-1.5 pl-3">
                    <span className="flex items-center gap-1.5">
                      <span className="bg-muted h-2 w-20 overflow-hidden rounded-full max-sm:hidden">
                        <span className="bg-primary block h-full rounded-full" style={{ width: `${Math.round((x.doanhThu / max) * 100)}%` }} />
                      </span>
                      <span className="text-xs">{tiLe(x.doanhThu, tong) ?? 0}%</span>
                    </span>
                  </td>
                  <td className="text-muted-foreground py-1.5 text-right max-sm:hidden">{formatMoney(x.doanhThuTruoc)}</td>
                  <td className={cn("py-1.5 text-right text-xs max-sm:hidden", td == null ? "text-muted-foreground" : td >= 0 ? "text-emerald-600" : "text-rose-600")}>
                    {td == null ? "—" : `${td > 0 ? "+" : ""}${td}%`}
                  </td>
                  <td className="text-muted-foreground py-1.5 text-right max-sm:hidden">{x.huyHoan || "—"}</td>
                </tr>
              );
            })}
            <tr className="font-semibold">
              <td className="py-1.5">{coSan ? "Tổng doanh số" : "Tổng"}</td>
              <td className="py-1.5 text-right">{tongDon.toLocaleString("vi-VN")}</td>
              <td className="py-1.5 text-right">{formatMoney(tong)}</td>
              <td className="py-1.5 pl-3 text-xs">100%</td>
              <td className="text-muted-foreground py-1.5 text-right max-sm:hidden">{formatMoney(tongTruoc)}</td>
              <td className="py-1.5 text-right text-xs max-sm:hidden">{(() => {
                const td = thayDoi(tong, tongTruoc);
                return td == null ? "—" : `${td > 0 ? "+" : ""}${td}%`;
              })()}</td>
              <td className="py-1.5 text-right max-sm:hidden">{tongHuy || "—"}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground mt-2 text-xs">
        Doanh thu = tiền hàng đơn lên trong kỳ, trừ huỷ / hoàn / thất bại. Nguồn lấy đúng theo ô “Nguồn đơn hàng” trên Nhanh{coSan ? "; Shopee lấy từ đơn sàn" : ""}.
      </p>
    </section>
  );
}

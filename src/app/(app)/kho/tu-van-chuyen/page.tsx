import Link from "next/link";
import { CircleAlert, PackageCheck, Timer, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsDonTuVcTon, SO_NGAY_TU_VC } from "@/lib/don-tu-van-chuyen";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const metadata = { title: "Đơn tự vận chuyển chưa bấm · Hương Chất Kids - CRM" };

/**
 * ĐƠN TỰ VẬN CHUYỂN CHƯA BẤM "THÀNH CÔNG" (25/11/2026, lib/don-tu-van-chuyen.ts). Kho mở danh sách,
 * vào Nhanh bấm Thành công từng đơn khách đã nhận; cron 30 phút kéo trạng thái về CRM.
 * Chủ yêu cầu kèm TÊN KHÁCH + SỐ TIỀN để kho đối chiếu (ngoại lệ có chủ ý so với tab Kho — vẫn KHÔNG SĐT).
 */
export default async function DonTuVanChuyenPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "kho"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const nSo = Number(sp.n);
  const soNgay = Number.isInteger(nSo) && nSo >= 0 && nSo <= 90 ? nSo : SO_NGAY_TU_VC;
  const ds = await dsDonTuVcTon(project.id, soNgay, user.role !== "admin");
  const tongTien = ds.reduce((a, r) => a + Number(r.tien ?? 0), 0);
  const cuNhat = ds[0]?.so_ngay ?? 0;
  const xemChiTiet = user.role === "admin" || user.role === "ql";

  return (
    <div className="space-y-3">
      <PageHeader
        icon={PackageCheck}
        title="Đơn tự vận chuyển chưa bấm Thành công"
        description={`${project.name} · hãng "Tự Vận Chuyển" đang ở Đã đóng gói / Đang chuyển trên Nhanh quá ${soNgay} ngày`}
      />
      <p className="hc-panel text-muted-foreground flex gap-2 p-3 text-sm">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
        <span>
          Hãng Tự Vận Chuyển không tự báo về Nhanh — đơn khách đã nhận vẫn đứng ở trạng thái cũ cho tới khi bấm tay. Vào Nhanh,
          tìm mã đơn, chuyển sang <b className="text-foreground">Thành công</b> (đơn khách đã nhận) — CRM tự cập nhật trong 30 phút,
          tổng chi tiêu và hạng khách trên web tính lại theo. Đơn khách chưa nhận / trả lại thì cập nhật đúng trạng thái thật.
        </span>
      </p>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <StatTile icon={PackageCheck} tone="amber" label="Đơn chờ bấm" value={ds.length.toLocaleString("vi-VN")} sub={`quá ${soNgay} ngày`} />
        <StatTile icon={Wallet} label="Tổng tiền (COD)" value={formatMoney(tongTien)} />
        <StatTile icon={Timer} tone="red" label="Lâu nhất" value={`${cuNhat} ngày`} sub={ds[0] ? `đơn #${ds[0].ma}` : "—"} />
      </div>

      <form method="GET" className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="n">Quá</label>
        <Input id="n" name="n" type="number" min={0} max={90} defaultValue={soNgay} className="h-9 w-20 pointer-coarse:h-11" />
        <span>ngày</span>
        <Button type="submit" size="sm" variant="outline" className="pointer-coarse:h-11">
          Lọc
        </Button>
      </form>

      {ds.length === 0 ? (
        <EmptyState icon={PackageCheck} title="Không còn đơn tồn" description={`Không có đơn tự vận chuyển nào đứng quá ${soNgay} ngày.`} />
      ) : (
        <>
          <details className="hc-panel p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Danh sách mã đơn để dán vào Nhanh ({ds.length})</summary>
            <textarea
              readOnly
              aria-label="Danh sách mã đơn"
              className="border-input bg-card mt-2 h-24 w-full rounded-lg border p-2 font-mono text-xs"
              defaultValue={ds.map((r) => r.ma).join("\n")}
            />
          </details>
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="p-2 font-medium">Mã đơn</th>
                  <th className="p-2 font-medium">Trạng thái Nhanh</th>
                  <th className="p-2 font-medium">Ngày lên đơn</th>
                  <th className="p-2 font-medium">Đóng gói / đổi cuối</th>
                  <th className="p-2 text-right font-medium">Số ngày</th>
                  <th className="p-2 text-right font-medium">Số tiền</th>
                  <th className="p-2 font-medium">Khách</th>
                  <th className="p-2 font-medium">NV</th>
                  <th className="p-2 font-medium">Biên bản bàn giao</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {ds.map((r) => (
                  <tr key={r.id} className="border-border/60 border-t">
                    <td className="p-2 font-mono text-xs">
                      {xemChiTiet ? (
                        <Link href={`/tinh-trang-don/${r.id}`} className="text-primary hover:underline">
                          {r.ma}
                        </Link>
                      ) : (
                        <span className="select-all">{r.ma}</span>
                      )}
                    </td>
                    <td className="p-2 text-xs">{tenTrangThaiNhanh(r.ma_nhanh) ?? r.ma_nhanh}</td>
                    <td className="p-2 text-xs">{formatDate(r.luc)}</td>
                    <td className="p-2 text-xs">{formatDate(r.moc)}</td>
                    <td className={cn("p-2 text-right font-semibold", r.so_ngay >= 7 && "text-rose-600 dark:text-rose-300")}>{r.so_ngay}</td>
                    <td className="p-2 text-right">{formatMoney(Number(r.tien ?? 0))}</td>
                    <td className="p-2">{r.ten}</td>
                    <td className="text-muted-foreground p-2 text-xs">{r.nv ?? "—"}</td>
                    <td className="text-muted-foreground p-2 text-xs">{r.ban_giao ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

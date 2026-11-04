import { UsersRound, FileDown } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { ROLE_LABEL, formatMoney, resolvePeriod } from "@/lib/format";
import { doanhSoNhanSu } from "@/lib/doanh-so-nhan-su";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Doanh số nhân sự · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string };

/**
 * DOANH SỐ TỪNG NHÂN SỰ — cho QL nhìn cả đội cạnh nhau (mục 15 đội vận hành).
 *
 * Chủ hỏi 24/08/2026: "1 nhân viên đang cầm 500 số / Tháng 8: 100 data → DS nhận /
 * Tháng 7: 200 data → DS nhận bao nhiêu". Mỗi người 1 dòng: ĐANG CẦM + NHẬN trong kỳ +
 * ĐƠN CHỐT + DOANH THU (đơn đầu + tái mua) + ĐƠN TRUNG BÌNH. Đổi tháng bằng bộ lọc kỳ.
 * Liệt kê ĐỦ mọi nhân sự (kể cả 0 đơn) — khác Bảng xếp hạng (chỉ top 10).
 */
export default async function StaffSalesPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const rows = await doanhSoNhanSu(project.id, from, to, user);

  const tong = rows.reduce(
    (t, r) => ({
      dangCam: t.dangCam + r.dangCam,
      nhan: t.nhan + r.nhan,
      chot: t.chot + r.chot,
      revenue: t.revenue + r.revenue,
    }),
    { dangCam: 0, nhan: 0, chot: 0, revenue: 0 },
  );

  const qs = new URLSearchParams({
    project: String(project.id),
    ...(sp.period ? { period: sp.period } : {}),
    ...(sp.from ? { from: sp.from } : {}),
    ...(sp.to ? { to: sp.to } : {}),
  }).toString();

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={UsersRound}
        title="Doanh số nhân sự"
        description={`${project.name} · ${label} · ${rows.length} người`}
        actions={
          <div className="flex items-center gap-2">
            <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
            <Button asChild variant="outline" size="sm">
              <a href={`/api/export/nhan-su?${qs}`}>
                <FileDown />
                Tải Excel
              </a>
            </Button>
          </div>
        }
      />

      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[620px]">
          <TableHeader>
            <TableRow>
              <TableHead>Nhân sự</TableHead>
              <TableHead className="text-right">Đang cầm</TableHead>
              <TableHead className="text-right">Nhận (kỳ)</TableHead>
              <TableHead className="text-right">Đơn chốt</TableHead>
              <TableHead className="text-right">Doanh thu</TableHead>
              <TableHead className="text-right">Đơn TB</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground h-20 text-center">
                  Job này chưa có nhân sự.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  {r.name}
                  {ROLE_LABEL[r.role] && (
                    <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                      {ROLE_LABEL[r.role]}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.dangCam}</TableCell>
                <TableCell className="text-right tabular-nums">{r.nhan}</TableCell>
                <TableCell className="text-right tabular-nums">{r.chot}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(r.revenue)}
                </TableCell>
                <TableCell className="text-muted-foreground text-right tabular-nums">
                  {r.aov > 0 ? formatMoney(r.aov) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          {rows.length > 0 && (
            <tfoot>
              <TableRow className="border-border border-t font-semibold">
                <TableCell>Tổng {rows.length} người</TableCell>
                <TableCell className="text-right tabular-nums">{tong.dangCam}</TableCell>
                <TableCell className="text-right tabular-nums">{tong.nhan}</TableCell>
                <TableCell className="text-right tabular-nums">{tong.chot}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(tong.revenue)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {tong.chot > 0 ? formatMoney(Math.round(tong.revenue / tong.chot)) : "—"}
                </TableCell>
              </TableRow>
            </tfoot>
          )}
        </Table>
      </div>

      <p className="text-muted-foreground text-xs leading-relaxed">
        <b>Đang cầm</b>: số lead đang giữ ngay bây giờ (không theo kỳ). <b>Nhận (kỳ)</b>:
        lead được chia trong kỳ (theo ngày chia). <b>Đơn chốt</b> &amp; <b>Doanh thu</b>:
        gồm cả đơn đầu (theo ngày chốt) và tái mua (theo ngày chốt đơn tái mua).{" "}
        <b>Đơn TB</b> = doanh thu ÷ đơn chốt. Đổi tháng bằng bộ lọc kỳ ở góc phải.
      </p>
    </div>
  );
}

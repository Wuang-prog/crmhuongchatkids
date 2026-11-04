import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hideWholesaleByLeadCond, hideWholesaleCond } from "@/lib/wholesale";
import {
  formatMoney,
  vnMonthStartAgo,
} from "@/lib/format";
import {
  importedOnlyFilter,
  landingOnlyFilter,
  sumImported,
  sumLanding,
} from "@/lib/lead-source";
import {
  getProjectStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import {
  BadgeCheck,
  CalendarRange,
  Inbox,
  Package,
  Percent,
  Wallet,
} from "lucide-react";
import { MonthlyLeadsChart, MonthlyOrdersChart, MonthlyRevenueChart } from "@/components/charts-lazy";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Báo cáo tháng · Hương Chất Kids - CRM" };

const MONTHS = 12;

export default async function MonthlyReportPage({
  searchParams,
}: {
  searchParams: Promise<{ ts?: string }>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Kế toán (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const { ts } = await searchParams;
  const telesaleId = Number.isInteger(Number(ts)) && ts ? Number(ts) : null;
  const since = vnMonthStartAgo(MONTHS - 1);

  const tsFilter = telesaleId ? [eq(leads.assignedTo, telesaleId)] : [];
  // Tái mua thuộc RESALE (không thuộc sale) → chỉ hiện khi xem toàn job (không lọc sale).
  const showResale = !telesaleId;

  // Giá trị 1 đơn đầu: chốt bỏ trống "giá trị thật" → lấy `value` gốc (khớp CAPI).
  const orderValue = sql`coalesce(${leads.realValue}, ${leads.value})`;

  const [receivedRows, closedRows, resaleRows, telesales] = await Promise.all([
    // Lead NHẬN — theo tháng TẠO lead (created_at).
    // ⚠️ CHỈ lead LANDING. `created_at` của đơn nhập từ Nhanh là NGÀY CHẠY IMPORT chứ
    // không phải ngày khách mua: 4.055 lead rơi đúng 1 ngày 24/07/2026 → cột "Lead nhận"
    // dồn hết vào 07/2026 (biểu đồ 1 cột 4.4k, 11 tháng còn lại đè phẳng ở đáy) trong khi
    // cột "Chốt" dùng `closed_at` (ngày mua thật, rải đều) ⇒ hai cột hai mốc khác nhau,
    // các tháng cũ hiện "0 lead nhận nhưng 434 chốt" và tỉ lệ chốt thành phép chia vô
    // nghĩa. Đơn nhập từ Nhanh tách riêng ở khối "Đơn khách cũ" bên dưới.
    // Lead nạp từ CSV Sheet cũ VẪN nằm ở đây — đó là lead quảng cáo thật và `created_at`
    // của chúng là ngày lead về thật (parseSheetDate), không phải ngày chạy import.
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        receivedLanding: landingOnlyFilter(),
        receivedImported: importedOnlyFilter(),
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          gte(leads.createdAt, since),
          // KHÁCH SỈ nằm ngoài mọi con số của QL (đúng như /sales và /dashboard đang
          // làm). Thiếu dòng này thì cùng một tháng, Báo cáo tháng ra số KHÁC hẳn
          // dashboard — và tiền khách sỉ sếp giữ riêng cũng lộ ra đây.
          hideWholesaleCond(user),
          ...tsFilter,
        ),
      )
      .groupBy(sql`1`),
    // CHỐT + DOANH THU — theo tháng CHỐT (closed_at = ngày chốt, doanh thu ghi nhận).
    // Tách landing / khách cũ (import) ở CẢ số đơn lẫn tiền. TIỀN không mất đi đâu:
    // tổng = landing + khách cũ + tái mua, đúng bằng số cũ.
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        closedLanding: landingOnlyFilter(),
        closedImported: importedOnlyFilter(),
        revenueLanding: sumLanding(orderValue),
        revenueImported: sumImported(orderValue),
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, since),
          hideWholesaleCond(user),
          ...tsFilter,
        ),
      )
      .groupBy(sql`1`),
    // DOANH THU TÁI MUA — theo tháng CHỐT của đơn tái mua (resale_orders.closed_at)
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${resaleOrders.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
        n: sql<number>`count(*)::int`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, since),
          hideWholesaleByLeadCond(user, resaleOrders.leadId),
        ),
      )
      .groupBy(sql`1`),
    getProjectStaff(project.id),
  ]);

  // Lấp đủ 12 tháng kể cả tháng trống
  const months: {
    key: string;
    label: string;
    /** Lead từ landing (quảng cáo) — mốc `created_at` mới có nghĩa với nhóm này. */
    received: number;
    /** Lead import được NẠP trong tháng (chỉ để chú thích, không vẽ lên biểu đồ). */
    receivedImported: number;
    closed: number; // đơn chốt của lead landing
    closedImported: number; // đơn khách cũ (nhập từ Nhanh/CSV), theo ngày mua thật
    revenue: number; // tiền đơn đầu landing
    importedRevenue: number; // tiền đơn khách cũ
    resaleRevenue: number; // tái mua
    total: number; // landing + khách cũ + tái mua = doanh số thật của tháng
    donTong: number; // tổng số đơn tháng (landing + khách cũ + tái mua)
    aov: number; // giá trị đơn trung bình = total / donTong
  }[] = [];
  for (let i = MONTHS - 1; i >= 0; i--) {
    const shifted = new Date(vnMonthStartAgo(i).getTime() + 7 * 3600_000);
    const key = `${shifted.getUTCFullYear()}-${String(
      shifted.getUTCMonth() + 1,
    ).padStart(2, "0")}`;
    const rec = receivedRows.find((r) => r.month === key);
    const cl = closedRows.find((r) => r.month === key);
    const rr = resaleRows.find((r) => r.month === key);
    const revenue = Number(cl?.revenueLanding ?? 0);
    const importedRevenue = Number(cl?.revenueImported ?? 0);
    const resaleRevenue = showResale ? Number(rr?.revenue ?? 0) : 0;
    const total = revenue + importedRevenue + resaleRevenue;
    const closed = Number(cl?.closedLanding ?? 0);
    const closedImported = Number(cl?.closedImported ?? 0);
    const resaleCount = showResale ? Number(rr?.n ?? 0) : 0;
    const donTong = closed + closedImported + resaleCount;
    months.push({
      key,
      label: `${key.slice(5, 7)}/${key.slice(2, 4)}`,
      received: Number(rec?.receivedLanding ?? 0),
      receivedImported: Number(rec?.receivedImported ?? 0),
      closed,
      closedImported,
      revenue,
      importedRevenue,
      resaleRevenue,
      total,
      donTong,
      aov: donTong > 0 ? Math.round(total / donTong) : 0,
    });
  }

  // Tháng ĐẦU TIÊN có lead quảng cáo — mọi tháng trước đó là "không có dữ liệu lead",
  // khác hẳn "có dữ liệu và bằng 0". Tính từ chính dữ liệu, không ghi cứng ngày.
  const thangDauCoLead = months.find((m) => m.received > 0)?.label ?? null;

  const totals = months.reduce(
    (a, m) => ({
      received: a.received + m.received,
      receivedImported: a.receivedImported + m.receivedImported,
      closed: a.closed + m.closed,
      closedImported: a.closedImported + m.closedImported,
      revenue: a.revenue + m.revenue,
      importedRevenue: a.importedRevenue + m.importedRevenue,
      resaleRevenue: a.resaleRevenue + m.resaleRevenue,
      total: a.total + m.total,
      donTong: a.donTong + m.donTong,
    }),
    {
      received: 0,
      receivedImported: 0,
      closed: 0,
      closedImported: 0,
      revenue: 0,
      importedRevenue: 0,
      resaleRevenue: 0,
      total: 0,
      donTong: 0,
    },
  );

  /**
   * TỈ LỆ CHỐT — chỗ trước đây báo 76% trong khi thực tế ~24%.
   *
   * Hai lỗi cộng lại:
   *  1. Tổng lấy `mọi đơn chốt / mọi lead nhận`. Tháng 09/25–06/26 có 0 lead nhận mà
   *     vẫn 166–558 đơn chốt (đơn lịch sử import từ Nhanh, closed_at trải theo tháng
   *     mua thật) → tử số cộng 11 tháng, mẫu số chỉ có 1 tháng ⇒ 3.412/4.488 = 76%.
   *     Dòng từng tháng đã hiện "—" đúng, chỉ ô TỔNG là chưa.
   *  2. Cả tử lẫn mẫu trộn lead import — khách tự mua, không qua telesale.
   *
   * Sửa: cả `received` lẫn `closed` giờ ĐÃ là lead landing (query lọc sẵn), và chỉ cộng
   * những tháng CÓ lead landing nhận về. Không có tháng nào đủ điều kiện thì hiện "—"
   * chứ không bịa số. DOANH THU vẫn cộng đủ cả đơn khách cũ — tiền là tiền thật.
   */
  const rateMonths = months.filter((m) => m.received > 0);
  const rateReceived = rateMonths.reduce((s, m) => s + m.received, 0);
  const rateClosed = rateMonths.reduce((s, m) => s + m.closed, 0);
  const closeRate =
    rateReceived > 0 ? Math.round((rateClosed / rateReceived) * 100) : null;
  const hasImported = totals.closedImported > 0 || totals.importedRevenue > 0;
  const selectedTs = telesales.find((t) => t.id === telesaleId);

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={CalendarRange}
        title="Báo cáo hồi quy theo tháng"
        description={
          <>
            {project.name} · 12 tháng gần nhất
            {selectedTs && ` · ${selectedTs.displayName}`} · chốt &amp; doanh thu
            theo tháng CHỐT · lead nhận theo tháng tạo
            {showResale
              ? " · doanh số = đơn đầu + khách cũ + tái mua"
              : " · lọc theo sale: chỉ đơn đầu (tái mua ở Thưởng resale)"}
            <span className="mt-1 block">
              <b>Lead nhận</b> và <b>tỉ lệ chốt</b> chỉ tính lead từ landing (quảng
              cáo); đơn nhập từ Nhanh là khách cũ tự mua nên tách riêng, tiền vẫn cộng
              đủ vào doanh số.
            </span>
          </>
        }
        actions={
          <form method="GET" className="flex items-center gap-2">
            <select
              name="ts"
              defaultValue={ts ?? ""}
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 pointer-coarse:h-11"
              aria-label="Lọc theo sale"
            >
              <option value="">Mọi sale</option>
              {telesales.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
              Lọc
            </Button>
          </form>
        }
      />

      <div className="space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
      {/* KPI tổng 12 tháng — 3 ô đầu là LEAD LANDING (việc của telesale), ô tiền là
          doanh số THẬT của cả job (landing + khách cũ + tái mua). */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          icon={Inbox}
          label="Lead nhận · 12 tháng"
          value={String(totals.received)}
          sub="lead từ landing (quảng cáo)"
        />
        <StatTile
          icon={BadgeCheck}
          tone="green"
          label="Đơn chốt · landing"
          value={String(totals.closed)}
          sub={
            hasImported
              ? `+ ${totals.closedImported} đơn khách cũ (nhập từ Nhanh)`
              : undefined
          }
        />
        <StatTile
          icon={Percent}
          label="Tỉ lệ chốt"
          value={closeRate !== null ? `${closeRate}%` : "—"}
          sub={
            closeRate !== null
              ? `${rateClosed}/${rateReceived} lead landing · ${rateMonths.length} tháng có lead về`
              : "chưa tháng nào có lead landing về"
          }
        />
        {/* Số tiền dùng đơn vị rút gọn ở dòng chính (6,96 tỷ) — chuỗi đầy đủ 13 chữ số
            từng bị cắt cụt "6.956.284.42" trên điện thoại; số chính xác nằm ở dòng phụ. */}
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh số · 12 tháng"
          count={totals.total}
          countFormat="moneyCompact"
          sub={
            <>
              {formatMoney(totals.total)} · landing {formatMoney(totals.revenue)}
              {hasImported && <> · khách cũ {formatMoney(totals.importedRevenue)}</>}
              {showResale && totals.resaleRevenue > 0 && (
                <> · tái mua {formatMoney(totals.resaleRevenue)}</>
              )}
            </>
          }
        />
      </div>

      {/* KHỐI RIÊNG cho đơn khách cũ: không bị trộn vào lead nhận/tỉ lệ chốt nữa,
          nhưng KHÔNG biến mất — chủ vẫn thấy đủ số đơn và tiền thật. */}
      {hasImported && (
        <div className="hc-panel bg-muted/30 flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
          <span className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
            <Package className="text-accent-warm size-4" aria-hidden />
            Đơn khách cũ (nhập từ Nhanh)
          </span>
          <span className="text-sm">
            <b className="tabular-nums">{totals.closedImported}</b> đơn ·{" "}
            <b className="text-accent-warm tabular-nums">
              {formatMoney(totals.importedRevenue)}
            </b>
          </span>
          <span className="text-muted-foreground text-xs">
            Khách tự mua trên Nhanh, nạp vào CRM theo mẻ — bảng dưới ghi theo NGÀY MUA
            THẬT. Không qua telesale nên không tính vào lead nhận / tỉ lệ chốt; tiền vẫn
            cộng đủ vào doanh số. (Lead nạp từ CSV Sheet cũ KHÔNG nằm ở đây — đó là lead
            quảng cáo thật, đã tính vào cột landing.)
            {totals.receivedImported > 0 && (
              <>
                {" "}
                ({totals.receivedImported} lead loại này được nạp vào CRM trong kỳ —
                ngày nạp, không phải ngày khách mua.)
              </>
            )}
          </span>
        </div>
      )}

      {totals.received === 0 && !hasImported && (
        <EmptyState
          icon={Inbox}
          title="Chưa có lead trong 12 tháng gần nhất"
          description="Biểu đồ và bảng sẽ có số khi lead bắt đầu về."
        />
      )}

      <section className="space-y-2">
        <SectionLabel>Biểu đồ</SectionLabel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="hc-panel">
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Lead nhận vs chốt theo tháng
            </CardTitle>
            {/* Chỉ lead landing: trộn lead import vào thì cột 07/2026 dựng đứng 4.4k
                (ngày chạy import) làm 11 tháng còn lại đè phẳng ở đáy — biểu đồ vô dụng. */}
            <p className="text-muted-foreground text-xs">
              Chỉ lead từ landing (quảng cáo) — đơn khách cũ nhập từ Nhanh tách riêng
            </p>
            {/* 11/08/2026 — NÓI RÕ VÌ SAO CÁC THÁNG CŨ TRỐNG. CRM nhận lead đầu tiên
                14/07/2026; trước đó lead ghi ngoài hệ thống nên KHÔNG có dữ liệu, chứ
                không phải bằng 0. Sếp nhìn biểu đồ trống tưởng số liệu sai. */}
            {thangDauCoLead && (
              <p className="text-accent-warm text-xs">
                Tháng trước {thangDauCoLead} trống vì CRM chưa nhận lead, không phải bằng
                0 — đơn của các tháng đó xem ở biểu đồ và bảng bên dưới.
              </p>
            )}
          </CardHeader>
          <CardContent>
            <MonthlyLeadsChart
              data={months.map((m) => ({
                label: m.label,
                received: m.received,
                closed: m.closed,
              }))}
            />
          </CardContent>
        </Card>
        {/* ĐƠN CHỐT — TẤT CẢ NGUỒN. Biểu đồ bên trên chỉ vẽ lead quảng cáo nên 10 tháng
            trước 07/2026 trống; biểu đồ này có đủ mọi tháng để lên mục tiêu. */}
        <Card className="hc-panel">
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Đơn chốt theo tháng — tất cả nguồn
            </CardTitle>
            <p className="text-muted-foreground text-xs">
              Gồm cả đơn khách cũ nhập từ Nhanh, tính theo ngày mua thật
            </p>
          </CardHeader>
          <CardContent>
            <MonthlyOrdersChart
              data={months.map((m) => ({
                label: m.label,
                ads: m.closed,
                cu: m.closedImported,
              }))}
            />
          </CardContent>
        </Card>
        <Card className="hc-panel">
          <CardHeader>
            <CardTitle className="font-heading text-sm">
              Doanh số chốt theo tháng (₫)
            </CardTitle>
            <p className="text-muted-foreground text-xs">
              Tiền THẬT: landing + khách cũ (Nhanh)
              {showResale && " + tái mua"}
            </p>
          </CardHeader>
          <CardContent>
            <MonthlyRevenueChart
              data={months.map((m) => ({
                label: m.label,
                // Tiền KHÔNG lọc theo nguồn: `total` đã gồm landing + khách cũ (+ tái
                // mua khi xem toàn job) — chủ vẫn nhìn thấy đúng doanh số thật.
                revenue: m.total,
              }))}
            />
          </CardContent>
        </Card>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>Chi tiết theo tháng</SectionLabel>
        <div>
        <Table className={showResale ? "min-w-[1000px]" : "min-w-[880px]"}>
          <TableHeader>
            <TableRow>
              <TableHead>Tháng</TableHead>
              <TableHead className="text-right">Lead nhận (landing)</TableHead>
              <TableHead className="text-right">Chốt (landing)</TableHead>
              <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              <TableHead className="text-right">Đơn đầu · landing</TableHead>
              {/* Đơn khách cũ KHÔNG bị bỏ đi — chỉ tách ra khỏi cột lead/tỉ lệ chốt. */}
              <TableHead className="text-right">
                Khách cũ (nhập từ Nhanh)
              </TableHead>
              {showResale && <TableHead className="text-right">Tái mua</TableHead>}
              <TableHead className="text-right">Đơn TB</TableHead>
              <TableHead className="text-right">Tổng</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {months.map((m) => (
              <TableRow key={m.key}>
                <TableCell className="font-mono">{m.label}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.received}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.closed}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.received > 0
                    ? `${Math.round((m.closed / m.received) * 100)}%`
                    : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.revenue > 0 ? formatMoney(m.revenue) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.closedImported > 0 ? (
                    <>
                      {formatMoney(m.importedRevenue)}
                      <span className="text-muted-foreground ml-1 text-xs">
                        ({m.closedImported} đơn)
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </TableCell>
                {showResale && (
                  <TableCell className="text-right tabular-nums">
                    {m.resaleRevenue > 0 ? formatMoney(m.resaleRevenue) : "—"}
                  </TableCell>
                )}
                <TableCell className="text-muted-foreground text-right tabular-nums">
                  {m.aov > 0 ? formatMoney(m.aov) : "—"}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(m.total)}
                </TableCell>
              </TableRow>
            ))}
            <TableRow className="bg-muted/50 font-semibold">
              <TableCell>Tổng</TableCell>
              <TableCell className="text-right tabular-nums">
                {totals.received}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {totals.closed}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {closeRate !== null ? `${closeRate}%` : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(totals.revenue)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(totals.importedRevenue)}
                <span className="text-muted-foreground ml-1 text-xs">
                  ({totals.closedImported} đơn)
                </span>
              </TableCell>
              {showResale && (
                <TableCell className="text-right tabular-nums">
                  {formatMoney(totals.resaleRevenue)}
                </TableCell>
              )}
              <TableCell className="text-right tabular-nums">
                {totals.donTong > 0
                  ? formatMoney(Math.round(totals.total / totals.donTong))
                  : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(totals.total)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">
          <b>Đọc bảng thế nào:</b> cột <b>Lead nhận</b>, <b>Chốt</b>, <b>Tỉ lệ chốt</b> và
          biểu đồ chỉ tính <b>lead từ landing</b> (khách bấm quảng cáo, telesale gọi —{" "}
          <b>gồm cả lead nạp từ CSV Sheet cũ</b>, đó cũng là lead quảng cáo thật). Chỉ{" "}
          <b>đơn nhập từ Nhanh</b> bị loại khỏi 3 cột này vì ngày tạo của chúng là{" "}
          <b>ngày chạy import</b> chứ không phải ngày khách mua — để lẫn vào thì cả
          nghìn lead dồn hết vào một tháng, tháng cũ hiện &quot;0 lead nhận nhưng vài
          trăm đơn chốt&quot; và tỉ lệ chốt thành phép chia vô nghĩa (từng hiện 76%). Tỉ
          lệ chốt cũng <b>chỉ cộng những tháng thật sự có lead landing về</b>, tháng
          không có thì để &quot;—&quot;.{" "}
          {closeRate !== null ? (
            <>
              Hiện tại: <b>{rateClosed}</b> đơn / <b>{rateReceived}</b> lead landing của{" "}
              <b>{rateMonths.length}</b> tháng có lead về = <b>{closeRate}%</b>.
            </>
          ) : (
            <>Hiện chưa tháng nào có lead landing về nên tỉ lệ để trống.</>
          )}{" "}
          <b>Tiền thì không lọc gì cả:</b> cột <b>Khách cũ (nhập từ Nhanh)</b> giữ nguyên
          số đơn và doanh thu của khách tự mua (ghi theo ngày mua thật), cột <b>Tổng</b>{" "}
          = đơn đầu landing + khách cũ{showResale && " + tái mua"} nên doanh số vẫn đủ
          như trước.
        </p>
      </section>
      </div>
    </div>
  );
}

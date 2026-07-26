import Link from "next/link";
import { and, count, eq, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  PhoneCall,
  Truck,
  type LucideIcon,
  Wallet,
} from "lucide-react";
import { db } from "@/db";
import { leadActivities, leads, resaleOrders, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import {
  formatMoney,
  vnDateString,
  vnDayStart,
  vnEndOfToday,
  vnMonthStart,
} from "@/lib/format";
import {
  getProjectTeam,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { hideWholesaleCond } from "@/lib/wholesale";
import { cn } from "@/lib/utils";
import { Daily30Chart } from "@/components/charts";
import { StatTile } from "@/components/stat-tile";
import { CountUp } from "@/components/count-up";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { AutoRefresh } from "@/components/auto-refresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TeamPanel, type TeamRow } from "./team-panel";

export const metadata = { title: "Dashboard · HC CRM" };

function ActionCard({
  href,
  icon: Icon,
  value,
  label,
  tone,
}: {
  href: string;
  icon: LucideIcon;
  value: number;
  label: string;
  tone: "amber" | "primary" | "slate";
}) {
  const toneCls =
    tone === "amber"
      ? "bg-accent-warm/12 text-accent-warm"
      : tone === "slate"
        ? "bg-status-cho-chia/12 text-status-cho-chia"
        : "bg-primary/10 text-primary";
  return (
    <Link
      href={href}
      className="group from-card to-muted/40 ring-foreground/10 focus-visible:ring-ring/50 hc-lift flex items-center gap-3 rounded-xl bg-gradient-to-b p-4 shadow-tactile ring-1 hover:shadow-tactile-lifted focus-visible:ring-2 focus-visible:outline-none"
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ring-current/20",
          toneCls,
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <CountUp
          value={value}
          className="text-2xl leading-none font-semibold tabular-nums"
        />
        <p className="text-muted-foreground mt-1 truncate text-sm">{label}</p>
      </div>
      <ArrowRight
        className="text-muted-foreground/50 size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const dayStart = vnDayStart();
  const monthStart = vnMonthStart();
  const endToday = vnEndOfToday();
  const nowTs = new Date(); // thời điểm hiện tại — cho "cần gọi" (hẹn đã tới giờ)
  const d30 = new Date(dayStart.getTime() - 29 * 86400_000);
  // KPI bám ĐÚNG job đang chọn ở switcher — trước đây gộp mọi job nên sidebar hiện
  // "Hàng chờ 70" (job đang chọn) còn dashboard hiện "71" (cả 2 job) cạnh nhau, và
  // "Doanh số tháng" là tổng HCMAB+HC3DO trong khi switcher ghi HCMAB. Riêng biểu đồ
  // 30 ngày vẫn vẽ nhiều job (có chú giải tên job, không gây hiểu nhầm).
  // Khách sỉ nằm ngoài mọi con số của QL — nếu không, sidebar báo 10 lead cần gọi mà
  // danh sách chỉ hiện 8, QL đi tìm 2 lead "mất tích".
  const inProj = and(eq(leads.projectId, project.id), hideWholesaleCond(user))!;

  const [
    todayR,
    monthR,
    monthClosedR,
    dailyRows,
    queueR,
    henLaiR,
    resaleR,
    myNeedCallR,
    resaleRevR,
    team,
    shippedR,
  ] = await Promise.all([
    db.select({ n: count() }).from(leads).where(and(inProj, gte(leads.createdAt, dayStart))),
    db.select({ n: count() }).from(leads).where(and(inProj, gte(leads.createdAt, monthStart))),
    db
      .select({
        n: count(),
        // coalesce(real_value, value): chốt bỏ trống giá trị thật → lấy value gốc
        // (khớp đúng số CAPI đã bắn = real_value ?? value).
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(and(inProj, isNotNull(leads.closedAt), gte(leads.closedAt, monthStart))),
    db
      .select({
        pid: leads.projectId,
        day: sql<string>`to_char(date_trunc('day', ${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`,
        n: count(),
      })
      .from(leads)
      .where(and(inProj, gte(leads.createdAt, d30)))
      .groupBy(leads.projectId, sql`2`),
    db.select({ n: count() }).from(leads).where(and(inProj, eq(leads.status, "cho_chia"))),
    db
      .select({ n: count() })
      .from(leads)
      .where(
        and(
          inProj,
          eq(leads.status, "hen_lai"),
          isNotNull(leads.henLaiAt),
          lte(leads.henLaiAt, endToday),
        ),
      ),
    db
      .select({ n: count() })
      .from(leads)
      .where(and(inProj, isNotNull(leads.resaleNextAt), lte(leads.resaleNextAt, endToday))),
    // Việc của tôi: lead gán cho chính mình đang cần gọi (mới HOẶC hẹn ĐÃ TỚI GIỜ).
    // Dùng `nowTs` (khớp orderNeedCall ở tab "Cần gọi" của /my) — KHÔNG dùng endToday,
    // nếu không badge đếm cả hẹn chiều chưa tới giờ → lệch với danh sách khi bấm vào.
    db
      .select({ n: count() })
      .from(leads)
      .where(
        and(
          inProj,
          eq(leads.assignedTo, user.id),
          or(
            eq(leads.status, "moi"),
            and(
              eq(leads.status, "hen_lai"),
              isNotNull(leads.henLaiAt),
              lte(leads.henLaiAt, nowTs),
            ),
          ),
        ),
      ),
    // Doanh thu ĐƠN TÁI MUA tháng này (theo resale_orders.closed_at). Join leads để loại
    // khách sỉ khỏi số của QL (đồng bộ inProj) — admin vẫn thấy hết (hideWholesaleCond=∅).
    db
      .select({
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .innerJoin(leads, eq(leads.id, resaleOrders.leadId))
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, monthStart),
          hideWholesaleCond(user),
        ),
      ),
    // Đội ngũ job đang chọn — không phụ thuộc các query trên nên gộp vào cùng Promise.all
    // (bớt 1 round-trip DB so với await tuần tự sau đó).
    getProjectTeam(project.id),
    // Đơn giao thành công trong tháng (từ shipping_orders) — loại đơn khách sỉ.
    db
      .select({ n: count() })
      .from(shippingOrders)
      .innerJoin(leads, eq(leads.id, shippingOrders.leadId))
      .where(
        and(
          eq(shippingOrders.projectId, project.id),
          eq(shippingOrders.status, "da_giao"),
          gte(shippingOrders.createdAt, monthStart),
          hideWholesaleCond(user),
        ),
      ),
  ]);
  const myNeedCall = Number(myNeedCallR[0]?.n ?? 0);
  const resaleRevenue = Number(resaleRevR[0]?.revenue ?? 0);

  // Đội ngũ job đang chọn: mỗi nhân viên đang giữ bao nhiêu data (gọi/hẹn/chăm/tổng)
  const teamIds = team.map((t) => t.id);
  let teamRows: TeamRow[] = [];
  if (teamIds.length > 0) {
    const [assignedRows, careRows, callsTodayRows, closedTodayRows] =
      await Promise.all([
        db
          .select({ uid: leads.assignedTo, status: leads.status, n: count() })
          .from(leads)
          .where(
            and(
              inProj,
              inArray(leads.assignedTo, teamIds),
              inArray(leads.status, ["moi", "dang_goi", "hen_lai"]),
            ),
          )
          .groupBy(leads.assignedTo, leads.status),
        db
          .select({ uid: leads.resaleUserId, n: count() })
          .from(leads)
          .where(
            and(
              inProj,
              inArray(leads.resaleUserId, teamIds),
              inArray(leads.status, ["chot", "len_don"]),
            ),
          )
          .groupBy(leads.resaleUserId),
        // HÔM NAY gọi bao nhiêu cuộc (lead_activities type goi) — join leads để đúng project.
        db
          .select({ uid: leadActivities.userId, n: count() })
          .from(leadActivities)
          .innerJoin(leads, eq(leads.id, leadActivities.leadId))
          .where(
            and(
              eq(leads.projectId, project.id),
              eq(leadActivities.type, "goi"),
              gte(leadActivities.createdAt, dayStart),
              inArray(leadActivities.userId, teamIds),
            ),
          )
          .groupBy(leadActivities.userId),
        // HÔM NAY chốt bao nhiêu đơn (theo ngày chốt).
        db
          .select({ uid: leads.assignedTo, n: count() })
          .from(leads)
          .where(
            and(
              inProj,
              inArray(leads.assignedTo, teamIds),
              inArray(leads.status, ["chot", "len_don"]),
              isNotNull(leads.closedAt),
              gte(leads.closedAt, dayStart),
            ),
          )
          .groupBy(leads.assignedTo),
      ]);
    const careByUid = new Map(careRows.map((r) => [r.uid, Number(r.n)]));
    const callsByUid = new Map(callsTodayRows.map((r) => [r.uid, Number(r.n)]));
    const closedByUid = new Map(closedTodayRows.map((r) => [r.uid, Number(r.n)]));
    teamRows = team
      .map((t) => {
        const mine = assignedRows.filter((r) => r.uid === t.id);
        const dangGoi = mine
          .filter((r) => r.status === "moi" || r.status === "dang_goi")
          .reduce((s, r) => s + Number(r.n), 0);
        const henLai = mine
          .filter((r) => r.status === "hen_lai")
          .reduce((s, r) => s + Number(r.n), 0);
        const dangCham = careByUid.get(t.id) ?? 0;
        return {
          id: t.id,
          name: t.displayName,
          role: t.role,
          dangGoi,
          henLai,
          dangCham,
          tong: dangGoi + henLai + dangCham,
          goiHomNay: callsByUid.get(t.id) ?? 0,
          chotHomNay: closedByUid.get(t.id) ?? 0,
        };
      })
      .sort((a, b) => b.tong - a.tong);
  }

  const todayN = Number(todayR[0]?.n ?? 0);
  const monthN = Number(monthR[0]?.n ?? 0);
  const monthClosed = Number(monthClosedR[0]?.n ?? 0);
  const monthRevenue = Number(monthClosedR[0]?.revenue ?? 0);
  const totalRevenue = monthRevenue + resaleRevenue; // đơn đầu + tái mua (C1)
  const closeRate = monthN > 0 ? Math.round((monthClosed / monthN) * 100) : 0;
  const shippedN = Number(shippedR[0]?.n ?? 0);

  const chartProjects = projects.slice(0, 5);
  const days: Record<string, number | string>[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(dayStart.getTime() - i * 86400_000);
    const key = vnDateString(d);
    const row: Record<string, number | string> = {
      label: `${key.slice(8, 10)}/${key.slice(5, 7)}`,
    };
    for (const p of chartProjects) {
      row[`p${p.id}`] =
        dailyRows.find((r) => r.pid === p.id && r.day === key)?.n ?? 0;
    }
    days.push(row);
  }

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={LayoutDashboard}
        title="Dashboard"
        description={`${project.name} · tổng quan tháng này`}
      />

      {/* Hàng KPI */}
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile icon={CalendarDays} label="Lead hôm nay" count={todayN} />
        <StatTile icon={Inbox} label="Lead tháng này" count={monthN} />
        <StatTile
          icon={BadgeCheck}
          tone="green"
          label="Đơn chốt tháng"
          count={monthClosed}
          sub={monthN > 0 ? `tỉ lệ chốt ${closeRate}%` : undefined}
        />
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh số tháng"
          count={totalRevenue}
          countFormat="money"
          sub={
            resaleRevenue > 0
              ? `đơn đầu ${formatMoney(monthRevenue)} · tái mua ${formatMoney(resaleRevenue)}`
              : undefined
          }
        />
        <StatTile
          icon={Truck}
          tone="green"
          label="Đơn thành công"
          count={shippedN}
          sub="giao thành công trong tháng"
        />
      </div>

      {/* Hàng hành động — gộp "việc của tôi" + "cần chú ý" thành 1 dải 4 card */}
      <div>
        <SectionLabel className="mb-2">Cần xử lý hôm nay</SectionLabel>
        <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ActionCard
            href="/my"
            icon={PhoneCall}
            value={myNeedCall}
            label="Lead của tôi cần gọi"
            tone="primary"
          />
          <ActionCard
            href="/queue"
            icon={Inbox}
            value={Number(queueR[0]?.n ?? 0)}
            label="Hàng chờ cần chia"
            tone="slate"
          />
          <ActionCard
            href="/leads?status=hen_lai"
            icon={CalendarClock}
            value={Number(henLaiR[0]?.n ?? 0)}
            label="Hẹn gọi tới hạn"
            tone="amber"
          />
          <ActionCard
            href="/resale"
            icon={HeartHandshake}
            value={Number(resaleR[0]?.n ?? 0)}
            label="Chăm sóc tới hạn"
            tone="primary"
          />
        </div>
      </div>

      {/* Biểu đồ + Đội ngũ cạnh nhau (gọn 1 màn) */}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="font-heading text-sm">
              Lead về theo ngày · 30 ngày
            </CardTitle>
            <Link
              href="/reports/overview"
              className="text-primary text-xs underline-offset-2 hover:underline"
            >
              Chi tiết →
            </Link>
          </CardHeader>
          <CardContent>
            <Daily30Chart
              data={days}
              series={chartProjects.map((p) => ({
                key: `p${p.id}`,
                name: p.name,
              }))}
            />
          </CardContent>
        </Card>
        <div className="lg:col-span-2">
          <TeamPanel projectName={project.name} rows={teamRows} />
        </div>
      </div>

      <AutoRefresh seconds={60} />
    </div>
  );
}

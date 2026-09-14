import Link from "next/link";
import { and, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  PhoneCall,
  Timer,
  TriangleAlert,
  Truck,
  type LucideIcon,
  Wallet,
} from "lucide-react";
import { db } from "@/db";
import { leadActivities, leads, resaleOrders, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { donKetLau } from "@/lib/nhanh-order-status";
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
import { importedOnlyFilter, landingOnlyFilter } from "@/lib/lead-source";
import { hideWholesaleCond } from "@/lib/wholesale";
import { needCallCond } from "@/lib/call-queue";
import { andAll, FORGOTTEN_HOURS, QUICK_FILTERS } from "@/lib/lead-filters";
import { cn } from "@/lib/utils";
import { Daily30Chart } from "@/components/charts";
import { StatTile } from "@/components/stat-tile";
import { CountUp } from "@/components/count-up";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { AutoRefresh } from "@/components/auto-refresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TeamPanel, type TeamRow } from "./team-panel";
import { SystemHealth } from "./system-health";
import { NoProject } from "@/components/no-project";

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
        {/* Không `truncate`: lưới 2 cột trên điện thoại cắt "Lead của tôi cần gọi"
            thành "Lead c…" / "Hàng c…" — nhãn cụt thì card mất nghĩa. */}
        <p className="text-muted-foreground mt-1 text-sm leading-tight">{label}</p>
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
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const dayStart = vnDayStart();
  const monthStart = vnMonthStart();
  const endToday = vnEndOfToday();
  const nowTs = new Date(); // thời điểm hiện tại — cho "cần gọi" (hẹn đã tới giờ)
  const d30 = new Date(dayStart.getTime() - 29 * 86400_000);
  // KPI bám ĐÚNG job đang chọn ở switcher — trước đây gộp mọi job nên sidebar hiện
  // "Hàng chờ 70" (job đang chọn) còn dashboard hiện "71" (cả 2 job) cạnh nhau, và
  // "Doanh số tháng" là tổng HCMAB+HC3DO trong khi switcher ghi HCMAB. Biểu đồ 30 ngày
  // cũng chỉ vẽ job đang chọn (xem chartProjects) — dữ liệu đã bó theo job này rồi.
  // Khách sỉ nằm ngoài mọi con số của QL — nếu không, sidebar báo 10 lead cần gọi mà
  // danh sách chỉ hiện 8, QL đi tìm 2 lead "mất tích".
  const inProj = and(eq(leads.projectId, project.id), hideWholesaleCond(user))!;
  // "Đã chia cho sale mà quá 24h chưa ai chạm" — định nghĩa DÙNG CHUNG với quick filter
  // `bo_quen` để số trên card đỏ khớp đúng danh sách mở ra khi bấm vào.
  const boQuenCond = and(inProj, andAll(QUICK_FILTERS.bo_quen.cond()))!;
  // Lead ĐỨNG YÊN (vẫn "mới"/"đang gọi" sau 3 ngày). Khác `bo_quen`: nhóm này đã có
  // người chạm nên không bộ lọc nào cũ bắt được. Xem giải thích ở lead-filters.ts.
  const dungYenCond = and(inProj, andAll(QUICK_FILTERS.dung_yen.cond()))!;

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
    boQuenR,
    dungYenR,
  ] = await Promise.all([
    // "Lead hôm nay"/"Lead tháng này" đếm theo `created_at`. Với ĐƠN NHẬP TỪ NHANH, mốc
    // này là NGÀY CHẠY IMPORT (cron kéo đơn Nhanh mỗi 2h sáng) chứ không phải ngày khách
    // mua → trộn vào là con số lead nhảy vọt dù không ai chạy thêm quảng cáo nào. Số
    // chính = lead LANDING, đơn nhập từ Nhanh ghi riêng ở dòng phụ.
    db
      .select({ landing: landingOnlyFilter(), imported: importedOnlyFilter() })
      .from(leads)
      .where(and(inProj, gte(leads.createdAt, dayStart))),
    db
      .select({ landing: landingOnlyFilter(), imported: importedOnlyFilter() })
      .from(leads)
      .where(and(inProj, gte(leads.createdAt, monthStart))),
    db
      .select({
        n: count(),
        // Lead LANDING — mẫu số/tử số DUY NHẤT được dùng cho tỉ lệ chốt. Đơn nhập từ
        // Nhanh vào CRM đã ở trạng thái chốt sẵn: trộn vào là tỉ lệ vọt lên vô lý.
        // (Lead nạp từ CSV Sheet cũ VẪN là landing — xem `lead-source.ts`.)
        landing: landingOnlyFilter(),
        // coalesce(real_value, value): chốt bỏ trống giá trị thật → lấy value gốc
        // (khớp đúng số CAPI đã bắn = real_value ?? value).
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(and(inProj, isNotNull(leads.closedAt), gte(leads.closedAt, monthStart))),
    // Biểu đồ 30 ngày: CHỈ lead landing. Đơn nhập từ Nhanh vào CRM theo mẻ (4.055 lead rơi
    // đúng ngày 24/07/2026) → 1 cột dựng đứng làm mọi ngày còn lại đè phẳng ở đáy, trục
    // Y vô dụng, không đọc được ngày nào quảng cáo chạy tốt.
    db
      .select({
        pid: leads.projectId,
        day: sql<string>`to_char(date_trunc('day', ${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`,
        n: landingOnlyFilter(),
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
    // Việc của tôi: lead gán cho chính mình đang cần gọi. Dùng CHUNG `needCallCond` với
    // badge sidebar + tab "Cần gọi" của /my (mới / hẹn ĐÃ TỚI GIỜ / đang gọi bỏ quên
    // >24h) — mỗi nơi tự dựng điều kiện là 3 con số lệch nhau cạnh nhau.
    db
      .select({ n: count() })
      .from(leads)
      .where(and(inProj, eq(leads.assignedTo, user.id), needCallCond(nowTs))),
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
    // TIỀN CHẾT: lead đã chia mà quá 24h chưa ai gọi/ghi chú lần nào.
    db.select({ n: count() }).from(leads).where(boQuenCond),
    // Đếm CẢ số lead lẫn TỔNG GIÁ TRỊ gói khách đã chọn. Con số tiền mới làm người ta
    // hành động — "130 lead đứng yên" nghe như việc hành chính, "260 triệu nằm im"
    // thì không.
    db
      .select({
        n: count(),
        tien: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(dungYenCond),
  ]);
  const myNeedCall = Number(myNeedCallR[0]?.n ?? 0);
  const resaleRevenue = Number(resaleRevR[0]?.revenue ?? 0);
  const boQuen = Number(boQuenR[0]?.n ?? 0);
  const dungYen = Number(dungYenR[0]?.n ?? 0);
  const dungYenTien = Number(dungYenR[0]?.tien ?? 0);
  // ĐƠN KẸT "chờ xác nhận" quá 24h = đã đẩy sang Nhanh nhưng kho chưa xác nhận, hàng
  // chưa đi. Trước đây không ai thấy: CRM coi là xong việc, còn Nhanh thì nằm im.
  // 05/08/2026 hỏi Nhanh phát hiện 9 đơn thật đang kẹt, 8 đơn đã 2 TUẦN — khách đã
  // đặt và đang chờ. Đưa lên đúng màn QL mở mỗi sáng, cạnh cảnh báo lead bỏ quên.
  const donKet = await donKetLau(user, 24);
  // Tính SỐ NGÀY kẹt ngay ở đây, không gọi Date.now() lúc render: React Compiler bắt
  // lỗi purity, và quan trọng hơn là mốc thời gian phải cố định trong một lần dựng
  // trang (gọi Date.now() nhiều lần trong render có thể ra hai con số khác nhau).
  const donKetProj = donKet
    .filter((d) => d.projectId === project.id)
    .map((d) => ({
      ...d,
      soNgay: Math.floor((nowTs.getTime() - d.createdAt.getTime()) / 86400_000),
    }));

  // Đội ngũ job đang chọn: mỗi nhân viên đang giữ bao nhiêu data (gọi/hẹn/chăm/tổng)
  const teamIds = team.map((t) => t.id);
  let teamRows: TeamRow[] = [];
  if (teamIds.length > 0) {
    const [assignedRows, careRows, callsTodayRows, closedTodayRows, boQuenRows] =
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
        // Mỗi người đang ôm bao nhiêu lead BỎ QUÊN >24h — audit 04/08/2026 cho thấy
        // gần như toàn bộ nằm trong tay 1 người, mà tổng số trên card không chỉ ra ai.
        db
          .select({ uid: leads.assignedTo, n: count() })
          .from(leads)
          .where(and(boQuenCond, inArray(leads.assignedTo, teamIds)))
          .groupBy(leads.assignedTo),
      ]);
    const careByUid = new Map(careRows.map((r) => [r.uid, Number(r.n)]));
    const callsByUid = new Map(callsTodayRows.map((r) => [r.uid, Number(r.n)]));
    const closedByUid = new Map(closedTodayRows.map((r) => [r.uid, Number(r.n)]));
    const boQuenByUid = new Map(boQuenRows.map((r) => [r.uid, Number(r.n)]));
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
          boQuen: boQuenByUid.get(t.id) ?? 0,
        };
      })
      .sort((a, b) => b.tong - a.tong);
  }

  const todayN = Number(todayR[0]?.landing ?? 0);
  const todayImported = Number(todayR[0]?.imported ?? 0);
  const monthN = Number(monthR[0]?.landing ?? 0);
  const monthImported = Number(monthR[0]?.imported ?? 0);
  const monthClosed = Number(monthClosedR[0]?.n ?? 0);
  const monthRevenue = Number(monthClosedR[0]?.revenue ?? 0);
  const totalRevenue = monthRevenue + resaleRevenue; // đơn đầu + tái mua (C1)
  // Tỉ lệ chốt chỉ trên lead LANDING ở CẢ tử lẫn mẫu — nếu không, tháng chạy import
  // Nhanh sẽ thấy tỉ lệ nhảy vọt mà chẳng ai gọi thêm cuộc nào.
  const monthClosedLanding = Number(monthClosedR[0]?.landing ?? 0);
  const closeRate =
    monthN > 0 ? Math.round((monthClosedLanding / monthN) * 100) : null;
  const shippedN = Number(shippedR[0]?.n ?? 0);

  // CHỈ vẽ job ĐANG CHỌN. `dailyRows` đã bị giới hạn theo `inProj` (một job), nên nếu
  // vẫn liệt kê mọi job thì các job khác được vẽ thành ĐƯỜNG 0 SUỐT 30 NGÀY — khẳng
  // định sai rằng job đó không có lead nào, trong khi thật ra chỉ là không được truy vấn.
  // (Chú thích cũ ở đầu hàm nói biểu đồ "vẫn vẽ nhiều job" — không còn đúng từ khi
  // KPI được bó theo job đang chọn.)
  const chartProjects = projects.filter((p) => p.id === project.id);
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
    // MOBILE: đảo thứ tự bằng `order-*` — VIỆC PHẢI LÀM ("Cần xử lý hôm nay" + cảnh
    // báo lead bỏ quên) lên trước, 5 thẻ KPI (số để đọc, không bấm được) xuống dưới.
    // `lg:order-none` trả về đúng thứ tự DOM trên desktop. Dùng flex+gap thay `space-y-4`
    // vì `space-y-*` tính theo thứ tự DOM, đảo `order` là lề nhảy lung tung.
    <div className="flex flex-col gap-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={LayoutDashboard}
        title="Dashboard"
        description={`${project.name} · tổng quan tháng này`}
        actions={
          // Lối tắt tới báo cáo TỐC ĐỘ GỌI LEAD — chỉ số hạ chi phí/đơn mà không tốn thêm
          // tiền quảng cáo, nên phải nằm ngay trên màn đầu tiên QL mở mỗi sáng.
          <Link
            href="/reports/speed"
            className="border-border hover:bg-sidebar-accent inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11"
          >
            <Timer className="text-primary size-3.5" aria-hidden />
            Tốc độ gọi lead
            <ArrowRight className="text-muted-foreground size-3.5" aria-hidden />
          </Link>
        }
      />

      {/* Sức khỏe hệ thống — chỉ admin. Thu gọn khi bình thường (chỉ 1 thanh mảnh),
          tự bung + đỏ khi có cron trễ hoặc backup cũ. Mobile đẩy xuống cuối. */}
      {user.role === "admin" && (
        <div className="order-last lg:order-none">
          <SystemHealth />
        </div>
      )}

      {/* Hàng KPI — mobile xuống SAU khối việc cần làm (order-4). */}
      <div className="hc-stagger order-4 grid grid-cols-2 gap-3 lg:order-none lg:grid-cols-5">
        <StatTile
          icon={CalendarDays}
          label="Lead hôm nay"
          count={todayN}
          sub={
            todayImported > 0
              ? `+ ${todayImported} khách cũ nhập từ Nhanh`
              : "lead từ landing"
          }
        />
        <StatTile
          icon={Inbox}
          label="Lead tháng này"
          count={monthN}
          sub={
            monthImported > 0
              ? `+ ${monthImported} khách cũ nhập từ Nhanh`
              : "lead từ landing"
          }
        />
        <StatTile
          icon={BadgeCheck}
          tone="green"
          label="Đơn chốt tháng"
          count={monthClosed}
          sub={
            closeRate !== null
              ? `tỉ lệ chốt ${closeRate}% (${monthClosedLanding}/${monthN} lead landing)`
              : undefined
          }
        />
        {/* Tiền: dòng chính rút gọn (6,96 tỷ) để không bị cắt cụt trên điện thoại, số
            đầy đủ nằm ở dòng phụ. */}
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh số tháng"
          count={totalRevenue}
          countFormat="moneyCompact"
          sub={
            resaleRevenue > 0
              ? `${formatMoney(totalRevenue)} · đơn đầu ${formatMoney(monthRevenue)} · tái mua ${formatMoney(resaleRevenue)}`
              : formatMoney(totalRevenue)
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

      {/* CẢNH BÁO TIỀN CHẾT — lead đã tốn tiền quảng cáo, đã chia cho sale, mà quá 24h
          chưa ai chạm. Chỉ hiện khi CÓ (0 thì im lặng, không làm loãng màn hình). Bấm
          vào mở đúng danh sách bằng CHÍNH bộ lọc đã đếm ra con số này. */}
      {boQuen > 0 && (
        <Link
          href="/leads?quick=bo_quen"
          className="border-status-bo/40 bg-status-bo/10 hover:bg-status-bo/15 focus-visible:ring-ring/50 group order-2 flex items-center gap-3 rounded-xl border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none lg:order-none"
        >
          <span className="bg-status-bo/15 text-status-bo flex size-10 shrink-0 items-center justify-center rounded-xl">
            <TriangleAlert className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-status-bo text-sm font-semibold">
              Lead đã chia nhưng chưa ai gọi &gt;{FORGOTTEN_HOURS}h (
              <span className="tabular-nums">{boQuen}</span>)
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Tiền quảng cáo đã tiêu, khách vẫn đang chờ — bấm để xem danh sách và giục
              sale.
            </p>
          </div>
          <ArrowRight
            className="text-status-bo/70 size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        </Link>
      )}

      {dungYen > 0 && (
        <Link
          href="/leads?quick=dung_yen"
          className="border-accent-warm/40 bg-accent-warm/10 hover:bg-accent-warm/15 focus-visible:ring-ring/50 group order-2 flex items-center gap-3 rounded-xl border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none lg:order-none"
        >
          <span className="bg-accent-warm/15 text-accent-warm flex size-10 shrink-0 items-center justify-center rounded-xl">
            <CalendarClock className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-accent-warm text-sm font-semibold">
              Lead đứng yên &gt;3 ngày (<span className="tabular-nums">{dungYen}</span>) —{" "}
              {formatMoney(dungYenTien)} nằm im
            </p>
            {/* Một dòng. Bản đầu viết 3 dòng giải thích tỉ lệ chốt theo tốc độ gọi —
                đọc lần đầu thì hay, nhưng QL mở màn này mỗi sáng và 3 thẻ cảnh báo dài
                dòng đẩy khối "Cần xử lý hôm nay" xuống dưới màn hình điện thoại. */}
            <p className="text-muted-foreground mt-0.5 text-xs">
              Không chốt, không bỏ, không hẹn lại — gọi lại vẫn rẻ hơn mua lead mới.
            </p>
          </div>
          <ArrowRight
            className="text-accent-warm/70 size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        </Link>
      )}

      {donKetProj.length > 0 && (
        <div className="border-status-bo/40 bg-status-bo/10 order-2 flex items-start gap-3 rounded-xl border p-3 lg:order-none">
          <span className="bg-status-bo/15 text-status-bo flex size-10 shrink-0 items-center justify-center rounded-xl">
            <Truck className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-status-bo text-sm font-semibold">
              Đơn đã đẩy sang Nhanh nhưng kho chưa xác nhận &gt;24h (
              <span className="tabular-nums">{donKetProj.length}</span>)
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Khách đã đặt, hàng chưa đi. Báo kho xác nhận đơn trên Nhanh.
            </p>
            {/* Chỉ liệt kê 3 đơn: thẻ này nằm trên khối việc-cần-làm, liệt kê dài là
                đẩy việc thật xuống dưới màn. Số tổng đã có ở tiêu đề. */}
            <ul className="text-muted-foreground mt-1.5 space-y-0.5 text-xs">
              {donKetProj.slice(0, 3).map((d) => (
                <li key={d.id} className="truncate">
                  <Link href={`/lead/${d.leadId}`} className="hover:text-foreground underline">
                    {d.customerName}
                  </Link>
                  {" · đơn "}
                  <span className="tabular-nums">{d.nhanhOrderId}</span>
                  {" · "}
                  {d.soNgay} ngày
                </li>
              ))}
              {donKetProj.length > 3 && <li>… và {donKetProj.length - 3} đơn nữa</li>}
            </ul>
          </div>
        </div>
      )}

      {/* Hàng hành động — gộp "việc của tôi" + "cần chú ý" thành 1 dải 4 card.
          order-3 trên mobile: nằm NGAY dưới cảnh báo, TRÊN 5 thẻ KPI. */}
      <div className="order-3 lg:order-none">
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
      <div className="order-5 grid gap-4 lg:order-none lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="font-heading text-sm">
              Lead landing về theo ngày · 30 ngày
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

import Link from "next/link";
import { khongTuHopThuCond } from "@/lib/nguon-inbox";
import { and, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  Inbox,
  PhoneCall,
  Sparkles,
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
  formatMoneyCompact,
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
import {
  importedOnlyFilter,
  landingOnlyCond,
  landingOnlyFilter,
} from "@/lib/lead-source";
import { hideWholesaleCond } from "@/lib/wholesale";
import { needCallCond } from "@/lib/call-queue";
import { andAll, FORGOTTEN_HOURS, QUICK_FILTERS } from "@/lib/lead-filters";
import { cn } from "@/lib/utils";
import { MonthlyRevenueChart } from "@/components/charts";
import { StatTile } from "@/components/stat-tile";
import { CountUp } from "@/components/count-up";
import { AutoRefresh } from "@/components/auto-refresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TeamPanel, type TeamRow } from "./team-panel";
import { SystemHealth } from "./system-health";
import { NoProject } from "@/components/no-project";
import { MucTieuPanel } from "./muc-tieu-panel";
import { TaiChinhPanel, TaiChinhPanelCho } from "./tai-chinh-panel";
import { Suspense } from "react";
import { danhSachThang, laThangHopLe } from "@/lib/muc-tieu";
import { tongKetThang } from "@/lib/muc-tieu-thang";
import { donLechNguon } from "@/lib/nhanh-nguon-nhan-su";
import { getProjectRole } from "@/lib/scope";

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
      className="hc-panel-neo group focus-visible:ring-ring/40 hc-lift flex items-center gap-3 p-4 hover:shadow-tactile-lifted focus-visible:ring-2 focus-visible:outline-none"
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ring-current/20",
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
        <p className="text-muted-foreground mt-1 text-sm leading-tight">
          {label}
        </p>
      </div>
      <ArrowRight
        className="text-muted-foreground/50 size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}

function RiskCard({
  href,
  icon: Icon,
  title,
  value,
  meta,
  tone,
  children,
}: {
  href?: string;
  icon: LucideIcon;
  title: string;
  value: React.ReactNode;
  meta: string;
  tone: "red" | "amber";
  children?: React.ReactNode;
}) {
  const cls =
    tone === "red"
      ? {
          border: "border-status-bo/35",
          bg: "bg-status-bo/8 hover:bg-status-bo/12",
          icon: "bg-status-bo/12 text-status-bo",
          text: "text-status-bo",
        }
      : {
          border: "border-accent-warm/35",
          bg: "bg-accent-warm/8 hover:bg-accent-warm/12",
          icon: "bg-accent-warm/12 text-accent-warm",
          text: "text-accent-warm",
        };
  const content = (
    <>
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          cls.icon,
        )}
      >
        <Icon className="size-4.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm font-semibold", cls.text)}>
          {title}
        </span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-2xl leading-none font-semibold tabular-nums">
            {value}
          </span>
          <span className="text-muted-foreground text-xs">{meta}</span>
        </span>
        {children}
      </span>
      {href && (
        <ArrowRight
          className={cn(
            "mt-1 size-4 shrink-0 transition-transform group-hover:translate-x-0.5",
            cls.text,
          )}
          aria-hidden
        />
      )}
    </>
  );
  const className = cn(
    "group flex min-w-0 items-start gap-3 rounded-lg border p-3 shadow-tactile transition-colors",
    cls.border,
    cls.bg,
  );

  if (!href) return <div className={className}>{content}</div>;
  return (
    <Link href={href} className={className}>
      {content}
    </Link>
  );
}

function DashboardHero({
  userName,
  projectName,
  now,
  myNeedCall,
  queue,
}: {
  userName: string;
  projectName: string;
  now: Date;
  myNeedCall: number;
  queue: number;
}) {
  const thu = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(now);
  const ngay = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(now);
  // Không hiện GIỜ: trang render phía server, số đứng im — dashboard thường để mở cả buổi,
  // đồng hồ chết ở "13:17" lúc 15h trông như hệ thống treo. Ngày thì ổn định trong ngày.

  return (
    <section className="relative min-h-[6rem] overflow-hidden rounded-[1.15rem] border border-white/70 bg-[linear-gradient(135deg,rgba(255,255,255,.93),rgba(232,244,255,.82))] px-4 py-2 shadow-[0_18px_52px_-42px_rgba(15,37,75,.42),inset_0_1px_0_rgba(255,255,255,.9)] md:px-5">
      <div className="pointer-events-none absolute inset-y-0 right-0 w-[42%] bg-[radial-gradient(circle_at_58%_44%,rgba(40,132,255,.2),transparent_30%),linear-gradient(90deg,transparent,rgba(183,222,255,.62))]" />
      <div className="relative z-10 grid gap-4 lg:grid-cols-[1fr_auto_17rem] lg:items-center">
        <div className="min-w-0">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary/12 bg-primary/7 px-3 py-1 text-xs font-bold text-primary">
            <Sparkles className="size-3.5" aria-hidden />
            Trung tâm vận hành · {projectName}
          </div>
          <h1 className="font-heading text-xl font-black tracking-tight text-[#071a44]">
            Xin chào, {userName}
          </h1>
          <p className="mt-1 max-w-2xl text-xs font-semibold leading-5 text-slate-600">
            Theo dõi lead, cuộc gọi, đơn hàng và chăm sóc khách trong một màn.
          </p>
        </div>

        <div className="grid min-w-[16rem] grid-cols-2 overflow-hidden rounded-2xl border border-white/80 bg-white/76 shadow-[inset_0_1px_0_rgba(255,255,255,.9)]">
          <div className="border-r border-slate-200/70 p-3">
            <p className="text-xs font-bold text-slate-500 capitalize">{thu}</p>
            <p className="font-heading mt-1 text-lg font-black text-[#071a44]">
              {ngay}
            </p>
          </div>
          {/* Hai con số việc — trước nằm trong khối chỉ hiện ≥lg, điện thoại không thấy. */}
          <div className="flex flex-col justify-center gap-1.5 p-3">
            <Link
              href="/my"
              className="rounded-full bg-primary/10 px-2.5 py-1 text-center text-xs font-bold text-primary hover:bg-primary/15"
            >
              {myNeedCall} cần gọi
            </Link>
            <Link
              href="/queue"
              className="rounded-full bg-cyan-500/10 px-2.5 py-1 text-center text-xs font-bold text-cyan-700 hover:bg-cyan-500/15"
            >
              {queue} chờ chia
            </Link>
          </div>
        </div>

        <div className="hidden items-center justify-end gap-3 lg:flex">
          <div className="text-right">
            <p className="font-heading text-lg font-black leading-tight text-primary">
              Gọi đúng người
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-500">
              Tạo đúng giá trị
            </p>
          </div>
          <div className="hc-orbit flex size-20 items-center justify-center">
            <img
              src="/brand/hc-crm-ai-telesale.webp"
              alt=""
              className="size-16 rounded-[1.25rem] object-cover object-[58%_18%] shadow-[0_18px_38px_-24px_rgba(8,123,255,.75)]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function ConversionPanel({
  closeRate,
  monthClosedLanding,
  monthN,
  phanBo,
  totalRevenue,
  shippedN,
}: {
  closeRate: number | null;
  monthClosedLanding: number;
  monthN: number;
  /** Phân bố trạng thái THẬT của lead landing tạo trong tháng (không gõ tay). */
  phanBo: { daMua: number; dangTuVan: number; tuChoi: number; choChia: number };
  totalRevenue: number;
  shippedN: number;
}) {
  const hasLanding = monthN > 0;
  const pc = (n: number) => (hasLanding ? Math.round((n / monthN) * 100) : 0);
  const bought = pc(phanBo.daMua);
  const consulting = pc(phanBo.dangTuVan);
  const rejected = pc(phanBo.tuChoi);
  // Mốc vòng tròn tính từ số thật (trước đây gõ cứng 73%/92% nên vòng không khớp chú giải).
  const moc1 = Math.min(100, bought);
  const moc2 = Math.min(100, moc1 + consulting);
  const moc3 = Math.min(100, moc2 + rejected);
  return (
    <Card className="min-h-[10.25rem]">
      <CardHeader className="flex-row items-center gap-2 space-y-0 pb-2">
        <span className="flex size-9 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <BadgeCheck className="size-4.5" aria-hidden />
        </span>
        <CardTitle className="font-heading text-base">
          Tỷ lệ chuyển đổi
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-[7.5rem_1fr] items-center gap-3">
        <div
          className={cn(
            "relative grid aspect-square place-items-center rounded-full p-3.5",
            hasLanding
              ? "bg-[conic-gradient(var(--chart-2)_0_var(--moc1),var(--primary)_var(--moc1)_var(--moc2),var(--chart-3)_var(--moc2)_var(--moc3),var(--muted)_var(--moc3)_100%)]"
              : "bg-muted",
          )}
          style={
            {
              "--moc1": `${moc1}%`,
              "--moc2": `${moc2}%`,
              "--moc3": `${moc3}%`,
            } as React.CSSProperties
          }
        >
          <div className="grid size-full place-items-center rounded-full bg-card text-center shadow-[inset_0_0_0_1px_rgba(15,37,75,.06)]">
            <p className="font-heading text-2xl font-black text-foreground">
              {hasLanding ? `${closeRate ?? 0}%` : "N/A"}
            </p>
            <p className="text-xs font-semibold text-muted-foreground">
              {hasLanding ? "Chuyển đổi" : "không áp dụng"}
            </p>
          </div>
        </div>
        <div className="space-y-2 text-sm">
          {hasLanding ? (
            [
              ["Đã mua", bought, "var(--chart-2)", phanBo.daMua],
              ["Đang tư vấn", consulting, "var(--primary)", phanBo.dangTuVan],
              ["Từ chối", rejected, "var(--chart-3)", phanBo.tuChoi],
              [
                "Chờ chia",
                pc(phanBo.choChia),
                "var(--muted-foreground)",
                phanBo.choChia,
              ],
            ].map(([label, value, color, soLead]) => (
              <div key={String(label)} className="flex items-center gap-3">
                <span
                  className="size-3 rounded-full"
                  style={{ background: String(color) }}
                />
                <span className="min-w-0 flex-1 font-medium text-muted-foreground">
                  {label}
                </span>
                <span className="font-heading font-black tabular-nums text-foreground">
                  {value}%
                  <span className="ml-1 text-xs font-medium text-muted-foreground">
                    ({soLead})
                  </span>
                </span>
              </div>
            ))
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-muted-foreground">
                  Doanh thu
                </span>
                <span className="font-heading font-black tabular-nums text-foreground">
                  {formatMoneyCompact(totalRevenue)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-muted-foreground">
                  Đơn giao
                </span>
                <span className="font-heading font-black tabular-nums text-foreground">
                  {shippedN}
                </span>
              </div>
            </>
          )}
          <p className="rounded-xl bg-primary/7 px-2.5 py-1.5 text-xs font-semibold text-primary">
            {monthN > 0
              ? `${monthClosedLanding}/${monthN} lead landing đã chốt`
              : "CRM đang đo theo doanh thu và đơn hàng"}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function ActivityPanel({
  boQuen,
  dungYen,
  donKet,
  queue,
  lechNguon,
}: {
  boQuen: number;
  dungYen: number;
  donKet: {
    id: number;
    leadId: number;
    customerName: string;
    soNgay: number;
  }[];
  queue: number;
  /** Đơn CRM bị đổi nguồn bên Nhanh (21/09/2026) — 0 thì không chiếm dòng. */
  lechNguon: number;
}) {
  const rows = [
    // Chỉ hiện KHI CÓ: cảnh báo này hiếm, để dòng "0 đơn" thường trực là làm loãng
    // ba cảnh báo còn lại (chúng luôn có số).
    ...(lechNguon > 0
      ? [
          {
            icon: TriangleAlert,
            title: "Đơn bị đổi nguồn",
            desc: `${lechNguon} đơn Nhanh ghi khác nguồn CRM gửi`,
            tag: "Nguồn",
            tone: "text-amber-600 bg-amber-500/10",
            href: "/reconcile",
          },
        ]
      : []),
    {
      icon: TriangleAlert,
      title: "Chưa ai gọi",
      desc: `${boQuen} lead quá ${FORGOTTEN_HOURS}h`,
      tag: "Xử lý",
      tone: "text-rose-600 bg-rose-500/10",
      href: "/leads?quick=bo_quen",
    },
    {
      icon: CalendarClock,
      title: "Đứng yên",
      desc: `${dungYen} lead cần kéo lại`,
      tag: "Lead",
      tone: "text-amber-600 bg-amber-500/10",
      href: "/leads?quick=dung_yen",
    },
    {
      icon: Inbox,
      title: "Hàng chờ",
      desc: `${queue} khách chưa chia`,
      tag: "Chia",
      tone: "text-primary bg-primary/10",
      href: "/queue",
    },
    {
      icon: Truck,
      title: "Kho chưa xác nhận",
      desc: donKet[0]
        ? `${donKet[0].customerName} · ${donKet[0].soNgay} ngày`
        : "Không có đơn kẹt",
      tag: donKet.length ? "Đơn" : "OK",
      tone: "text-emerald-600 bg-emerald-500/10",
      href: donKet[0] ? `/lead/${donKet[0].leadId}` : "/sales",
    },
  ];
  return (
    <Card className="min-h-[12rem]">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="font-heading text-base">
          Hoạt động gần đây
        </CardTitle>
        <Link href="/leads" className="text-xs font-bold text-primary">
          Xem tất cả
        </Link>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {rows.map(({ icon: Icon, title, desc, tag, tone, href }) => (
          <Link
            key={title}
            href={href}
            className="flex items-center gap-2.5 rounded-2xl px-2 py-1.5 transition-colors hover:bg-muted/45"
          >
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl",
                tone,
              )}
            >
              <Icon className="size-4.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-foreground">
                {title}
              </span>
              <span className="block truncate text-xs font-medium text-muted-foreground">
                {desc}
              </span>
            </span>
            <span className="rounded-full bg-muted px-2 py-1 text-[11px] font-bold text-muted-foreground">
              {tag}
            </span>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

function SourcePanel({
  rows,
}: {
  rows: { name: string; value: number; color: string }[];
}) {
  const bars =
    rows.length > 0
      ? rows
      : [{ name: "Chưa có nguồn", value: 0, color: "bg-slate-300" }];
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <Card className="min-h-[8.75rem]">
      <CardHeader className="pb-2">
        <CardTitle className="font-heading text-base">
          Khách hàng theo nguồn
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-[1fr_11rem] items-end gap-4">
        <div className="flex h-12 items-end gap-3">
          {bars.map(({ name, value, color }) => (
            <Link
              key={name}
              href={`/leads?q=${encodeURIComponent(name)}`}
              className="flex flex-1 flex-col items-center gap-2"
            >
              <span className="text-xs font-bold tabular-nums text-primary">
                {value}
              </span>
              <span
                className={cn("w-full rounded-t-xl", color)}
                style={{ height: `${Math.max(8, (value / max) * 38)}px` }}
              />
            </Link>
          ))}
        </div>
        <div className="space-y-2">
          {bars.map(({ name, value, color }) => (
            <Link
              key={name}
              href={`/leads?q=${encodeURIComponent(name)}`}
              className="flex items-center gap-2 text-xs"
            >
              <span className={cn("size-3 rounded-md", color)} />
              <span className="min-w-0 flex-1 truncate text-muted-foreground hover:text-foreground">
                {name}
              </span>
              <span className="font-bold tabular-nums">{value}</span>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function AssistantPanel() {
  return (
    <Card className="relative min-h-[8.75rem] overflow-hidden bg-[linear-gradient(135deg,#dff1ff,#f8fbff)]">
      <CardContent className="grid h-full grid-cols-[6rem_1fr] items-center gap-3 p-3">
        <img
          src="/brand/hc-crm-ai-telesale.webp"
          alt=""
          className="size-20 rounded-[1.25rem] object-cover object-[58%_18%] shadow-[0_24px_48px_-30px_rgba(8,123,255,.75)]"
        />
        <div className="min-w-0">
          <p className="font-heading text-xl font-black text-primary">
            Cần hỗ trợ?
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-600">
            Mở hộp thư hoặc gọi khách ngay.
          </p>
          <Link
            href="/hop-thu"
            className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-primary px-4 py-2 text-sm font-bold text-white shadow-[0_18px_34px_-24px_color-mix(in_oklab,var(--primary)_92%,black)]"
          >
            <PhoneCall className="size-4" aria-hidden />
            Mở hộp thư
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ thang?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }
  // Khối "Mục tiêu tháng" tra cứu được tháng cũ qua ?thang=YYYY-MM (18/09/2026). Các số
  // còn lại của dashboard vẫn là THÁNG HIỆN TẠI — khối đó tự ghi rõ tháng đang xem.
  const { thang: thangRaw } = await searchParams;
  const dsThang = danhSachThang(12);
  const thangChon = laThangHopLe(thangRaw) && dsThang.includes(thangRaw) ? thangRaw : dsThang[0];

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
    dailyLeadRevenueRows,
    dailyResaleRevenueRows,
    queueR,
    myNeedCallR,
    resaleRevR,
    team,
    shippedR,
    boQuenR,
    dungYenR,
    sourceRows,
    sourceRowsAll,
    todayClosedR,
    todayResaleRevR,
    trangThaiThangR,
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
      .where(
        and(inProj, isNotNull(leads.closedAt), gte(leads.closedAt, monthStart)),
      ),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${leads.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`,
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(and(inProj, isNotNull(leads.closedAt), gte(leads.closedAt, d30)))
      .groupBy(sql`1`),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${resaleOrders.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`,
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .innerJoin(leads, eq(leads.id, resaleOrders.leadId))
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, d30),
          hideWholesaleCond(user),
        ),
      )
      .groupBy(sql`1`),
    // Số từ page chat nằm tab riêng ở /queue — không đếm ở đây (15/09, xem lib/nguon-inbox).
    db
      .select({ n: count() })
      .from(leads)
      .where(and(inProj, eq(leads.status, "cho_chia"), khongTuHopThuCond())),
    // 21/09/2026 — ĐÃ BỎ hai truy vấn "hẹn lại hôm nay" và "tới hạn chăm sóc": kết quả
    // không chỗ nào trên trang đọc tới (giao diện đổi từ lâu, truy vấn ở lại). Mỗi lần
    // mở dashboard là hai lần đếm thừa trên bảng leads 23k dòng.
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
    db
      .select({
        source: sql<string>`coalesce(nullif(${leads.sourceMeta}->>'utm_source', ''), nullif(${leads.sourceMeta}->>'nhanh_source', ''), case when ${leads.sourceMeta}->>'imported' = 'true' then 'Import/Nhanh' else 'Website' end)`,
        n: count(),
      })
      .from(leads)
      .where(and(inProj, gte(leads.createdAt, monthStart)))
      .groupBy(sql`1`)
      .orderBy(sql`count(*) desc`)
      .limit(5),
    db
      .select({
        source: sql<string>`coalesce(nullif(${leads.sourceMeta}->>'utm_source', ''), nullif(${leads.sourceMeta}->>'nhanh_source', ''), case when ${leads.sourceMeta}->>'imported' = 'true' then 'Import/Nhanh' else 'Website' end)`,
        n: count(),
      })
      .from(leads)
      .where(inProj)
      .groupBy(sql`1`)
      .orderBy(sql`count(*) desc`)
      .limit(5),
    db
      .select({
        n: count(),
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          inProj,
          isNotNull(leads.closedAt),
          gte(leads.closedAt, dayStart),
          lte(leads.closedAt, endToday),
        ),
      ),
    db
      .select({
        revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .innerJoin(leads, eq(leads.id, resaleOrders.leadId))
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, dayStart),
          lte(resaleOrders.closedAt, endToday),
          hideWholesaleCond(user),
        ),
      ),
    // 21/09/2026 — ĐÃ BỎ truy vấn "số cuộc gọi hôm nay": kết quả không hiện ở đâu trên
    // trang. Nó join lead_activities (39k dòng) × leads mỗi lần mở dashboard.
    // PHÂN BỐ TRẠNG THÁI của lead landing TẠO TRONG THÁNG — cho ô "Tỷ lệ chuyển đổi".
    // Cùng một tệp ở tử và mẫu: chốt/đang tư vấn/từ chối đều là lead sinh ra tháng này.
    // (Trước đây tử là "lead chốt trong tháng" bất kể sinh ra khi nào → 3/2 = 150%, và
    // "Từ chối 19%" là số gõ tay.)
    db
      .select({ status: leads.status, n: count() })
      .from(leads)
      .where(and(inProj, landingOnlyCond(), gte(leads.createdAt, monthStart)))
      .groupBy(leads.status),
  ]);
  const myNeedCall = Number(myNeedCallR[0]?.n ?? 0);
  const resaleRevenue = Number(resaleRevR[0]?.revenue ?? 0);
  const boQuen = Number(boQuenR[0]?.n ?? 0);
  const dungYen = Number(dungYenR[0]?.n ?? 0);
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
    const [
      assignedRows,
      careRows,
      callsTodayRows,
      closedTodayRows,
      boQuenRows,
    ] = await Promise.all([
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
    const closedByUid = new Map(
      closedTodayRows.map((r) => [r.uid, Number(r.n)]),
    );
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
  const todayRevenue =
    Number(todayClosedR[0]?.revenue ?? 0) +
    Number(todayResaleRevR[0]?.revenue ?? 0);
  // Tỉ lệ chốt chỉ trên lead LANDING ở CẢ tử lẫn mẫu — nếu không, tháng chạy import
  // Nhanh sẽ thấy tỉ lệ nhảy vọt mà chẳng ai gọi thêm cuộc nào.
  const monthClosedLanding = Number(monthClosedR[0]?.landing ?? 0);
  // Tỉ lệ chốt CÙNG TỆP: lead landing tạo trong tháng đã chốt / lead landing tạo trong tháng.
  const dem = (ds: readonly string[]) =>
    trangThaiThangR
      .filter((r) => ds.includes(r.status))
      .reduce((t, r) => t + Number(r.n), 0);
  const phanBo = {
    daMua: dem(["chot", "len_don"]),
    dangTuVan: dem(["moi", "dang_goi", "hen_lai"]),
    tuChoi: dem(["bo"]),
    choChia: dem(["cho_chia"]),
  };
  const closeRate =
    monthN > 0 ? Math.round((phanBo.daMua / monthN) * 100) : null;
  const shippedN = Number(shippedR[0]?.n ?? 0);
  const sourceBaseRows = sourceRows.length > 0 ? sourceRows : sourceRowsAll;
  const sourceChartRows = sourceBaseRows.map((r, i) => ({
    name: r.source || "Website",
    value: Number(r.n ?? 0),
    color:
      [
        "bg-primary",
        "bg-violet-500",
        "bg-cyan-500",
        "bg-amber-400",
        "bg-slate-400",
      ][i] ?? "bg-slate-400",
  }));

  const revenueDays: { label: string; revenue: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(dayStart.getTime() - i * 86400_000);
    const key = vnDateString(d);
    revenueDays.push({
      label: `${key.slice(8, 10)}/${key.slice(5, 7)}`,
      revenue:
        Number(dailyLeadRevenueRows.find((r) => r.day === key)?.revenue ?? 0) +
        Number(dailyResaleRevenueRows.find((r) => r.day === key)?.revenue ?? 0),
    });
  }

  const queueN = Number(queueR[0]?.n ?? 0);

  // MỤC TIÊU THÁNG (18/09/2026) — tính sau các truy vấn chính vì đọc cả bảng nhân sự.
  // + đếm đơn bị đổi nguồn bên Nhanh (21/09/2026) cho dòng cảnh báo.
  const [tongKet, vaiTroJob, lechNguonRows] = await Promise.all([
    tongKetThang(project.id, thangChon, user),
    getProjectRole(user, project.id),
    donLechNguon(user),
  ]);
  const soLechNguon = lechNguonRows.length;
  const coQuyenDatMucTieu =
    vaiTroJob === "admin" || vaiTroJob === "ql" || vaiTroJob === "project_admin";

  return (
    // MOBILE: đảo thứ tự bằng `order-*` — VIỆC PHẢI LÀM ("Cần xử lý hôm nay" + cảnh
    // báo lead bỏ quên) lên trước, 5 thẻ KPI (số để đọc, không bấm được) xuống dưới.
    // `lg:order-none` trả về đúng thứ tự DOM trên desktop. Dùng flex+gap thay `space-y-4`
    // vì `space-y-*` tính theo thứ tự DOM, đảo `order` là lề nhảy lung tung.
    <div className="flex flex-col gap-3 lg:min-h-0 lg:max-h-[calc(100dvh-4.75rem)] lg:overflow-y-auto lg:overflow-x-hidden lg:pr-1">
      <DashboardHero
        userName={user.displayName}
        projectName={project.name}
        now={nowTs}
        myNeedCall={myNeedCall}
        queue={queueN}
      />

      {/* Sức khỏe hệ thống — chỉ admin. Thu gọn khi bình thường (chỉ 1 thanh mảnh),
          tự bung + đỏ khi có cron trễ hoặc backup cũ. Mobile đẩy xuống cuối. */}
      {user.role === "admin" && (
        <div className="order-last hidden lg:order-none">
          <SystemHealth />
        </div>
      )}

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Link href="/leads">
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
        </Link>
        <Link href="/leads">
          <StatTile
            icon={Inbox}
            tone="green"
            label="Khách hàng mới"
            count={monthN}
            sub={
              monthImported > 0
                ? `+ ${monthImported} khách cũ nhập từ Nhanh`
                : "lead từ landing"
            }
          />
        </Link>
        <Link href="/sales">
          <StatTile
            icon={BadgeCheck}
            tone="primary"
            label="Đơn chốt tháng"
            count={monthClosed}
            sub={`${monthClosedLanding} lead landing · ${shippedN} đơn giao`}
          />
        </Link>
        <Link href="/sales">
          <StatTile
            icon={Wallet}
            tone="amber"
            accent
            label="Doanh số hôm nay"
            count={todayRevenue}
            countFormat="moneyCompact"
            sub={
              todayRevenue > 0
                ? formatMoney(todayRevenue)
                : "chưa phát sinh hôm nay"
            }
          />
        </Link>
        <Link href="/sales">
          <StatTile
            icon={Wallet}
            tone="red"
            label="Doanh thu tháng"
            count={totalRevenue}
            countFormat="moneyCompact"
            sub={`${formatMoney(totalRevenue)} · ${shippedN} đơn giao thành công`}
          />
        </Link>
      </div>

      {tongKet && (
        <MucTieuPanel
          projectId={project.id}
          thang={thangChon}
          danhSachThang={dsThang}
          tk={tongKet}
          coQuyenDat={coQuyenDatMucTieu}
        />
      )}

      {/* TÀI CHÍNH THÁNG (25/09/2026): doanh thu/chi phí PR %, lợi nhuận tạm tính, top 5
          SP. Cùng tháng + cùng doanh thu với khối Mục tiêu ở trên. Suspense: có gọi Meta. */}
      {tongKet && (
        <Suspense fallback={<TaiChinhPanelCho />}>
          <TaiChinhPanel
            projectId={project.id}
            thang={thangChon}
            doanhThu={tongKet.donDau.rev + tongKet.taiMua.rev}
            user={user}
          />
        </Suspense>
      )}

      <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1fr]">
        <Card className="min-h-[12rem] lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="font-heading flex items-center gap-2 text-base">
              <Wallet className="size-5 text-primary" aria-hidden />
              Doanh thu 30 ngày
            </CardTitle>
            <Link
              href="/reports/overview"
              className="text-primary text-xs underline-offset-2 hover:underline"
            >
              Chi tiết →
            </Link>
          </CardHeader>
          <CardContent>
            <MonthlyRevenueChart data={revenueDays} />
          </CardContent>
        </Card>
        <ActivityPanel
          boQuen={boQuen}
          dungYen={dungYen}
          donKet={donKetProj}
          queue={queueN}
          lechNguon={soLechNguon}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <SourcePanel rows={sourceChartRows} />
        <TeamPanel rows={teamRows.slice(0, 5)} />
        <ConversionPanel
          closeRate={closeRate}
          monthClosedLanding={phanBo.daMua}
          monthN={monthN}
          phanBo={phanBo}
          totalRevenue={totalRevenue}
          shippedN={shippedN}
        />
      </div>

      <AutoRefresh seconds={60} />
    </div>
  );
}

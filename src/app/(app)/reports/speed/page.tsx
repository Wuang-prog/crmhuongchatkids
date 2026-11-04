import Link from "next/link";
import { inArray, sql } from "drizzle-orm";
import { ArrowRight, Gauge, Hourglass, Inbox, Timer, Zap } from "lucide-react";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { resolvePeriod, vnDateString } from "@/lib/format";
import { WORK_ACTIVITY_TYPES } from "@/lib/lead-interactions";
import { LANDING_ONLY_NOTE, landingOnlyRaw } from "@/lib/lead-source";
import { getProjectsForUser, requireRolePage } from "@/lib/scope";
import {
  bucketBySpeed,
  formatResponseTime,
  isSmallSample,
  MIN_SAMPLE,
  speedLift,
  summarizeSpeed,
  type SpeedSample,
} from "@/lib/speed-to-lead";
import { canSeeWholesale } from "@/lib/wholesale";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { SectionLabel } from "@/components/section-label";
import { StatTile } from "@/components/stat-tile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Tốc độ gọi lead · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string };

type Row = { pid: number; uid: number | null; closed: boolean; minutes: string | null };

/** Tô cảnh báo khi % gọi nhanh quá thấp / % bỏ quên quá cao. */
function pctCls(pct: number | null, good: "high" | "low"): string {
  if (pct === null) return "";
  const bad = good === "high" ? pct < 30 : pct > 20;
  const ok = good === "high" ? pct >= 60 : pct <= 5;
  if (bad) return "text-destructive";
  if (ok) return "text-status-chot";
  return "text-accent-warm";
}

/**
 * Ô "Tỉ lệ chốt": mẫu < MIN_SAMPLE thì KHÔNG hiện %, hiện "mẫu nhỏ (n=X)".
 * Một dòng n=1 hiện "0%" cùng cỡ chữ với dòng n=45 là cái bẫy đọc ra kết luận ngược.
 */
function CloseRateCell({ leads: n, rate }: { leads: number; rate: number | null }) {
  if (isSmallSample(n)) {
    return (
      <span className="text-muted-foreground text-xs font-normal whitespace-nowrap">
        mẫu nhỏ (n={n})
      </span>
    );
  }
  return <>{rate !== null ? `${rate}%` : "—"}</>;
}

export default async function SpeedReportPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const projects = await getProjectsForUser(user);
  if (projects.length === 0) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const projectIds = projects.map((p) => p.id);

  // Với MỖI lead LANDING về trong kỳ: thời gian từ lúc lead vào CRM (created_at) đến lần
  // đầu có NGƯỜI đụng tới (activity "làm việc" đầu tiên của một user thật).
  //   • LOẠI đơn nhập từ Nhanh khỏi TOÀN BỘ trang (KHÔNG loại lead nạp từ CSV Sheet cũ —
  //     đó là lead quảng cáo thật, telesale có gọi) — xem lead-source.ts.
  //     Chúng vào CRM đã ở trạng thái chốt và không ai gọi, nên rơi hết vào nhóm "chưa ai
  //     đụng tới" và đẩy tỉ lệ chốt nhóm đó lên 49% (cao hơn nhóm gọi nhanh) → đọc ra kết
  //     luận NGƯỢC "gọi chậm chốt tốt hơn". Lọc xong nhóm đó chốt 0% (số prod 05/08/2026).
  //   • user_id IS NOT NULL loại hết dấu vết HỆ THỐNG (webhook tạo lead, import Nhanh,
  //     log CAPI) — những thứ đó không phải "sale đã xử lý".
  //   • WORK_ACTIVITY_TYPES (dùng chung với badge tương tác trên card lead) loại 'tao',
  //     'chia', 'thu_hoi' — chia lead cho sale KHÔNG phải là đã gọi khách.
  // LATERAL + index (lead_id, created_at desc) → mỗi lead 1 lần tra, không quét cả bảng.
  const touchTypes = sql.join(
    WORK_ACTIVITY_TYPES.map((t) => sql`${t}`),
    sql`, `,
  );
  const res = await db.execute(sql`
    select
      l.project_id as pid,
      l.assigned_to as uid,
      (l.closed_at is not null) as closed,
      case when t.first_at is null then null
           else extract(epoch from (t.first_at - l.created_at)) / 60.0 end as minutes
    from ${leads} l
    left join lateral (
      select min(a.created_at) as first_at
      from ${leadActivities} a
      where a.lead_id = l.id
        and a.user_id is not null
        and a.type::text in (${touchTypes})
    ) t on true
    where l.project_id in (${sql.join(
      projectIds.map((id) => sql`${id}`),
      sql`, `,
    )})
      and l.created_at >= ${from}
      and l.created_at <= ${to}
      and ${landingOnlyRaw("l")}
      ${canSeeWholesale(user) ? sql.empty() : sql`and l.wholesale = false`}
  `);
  const rows = ((res as unknown as { rows?: Row[] }).rows ?? []).map((r) => ({
    pid: Number(r.pid),
    uid: r.uid === null ? null : Number(r.uid),
    closed: Boolean(r.closed),
    minutes: r.minutes === null ? null : Number(r.minutes),
  }));

  const all: SpeedSample[] = rows.map((r) => ({
    minutes: r.minutes,
    closed: r.closed,
  }));
  const total = summarizeSpeed(all);
  const buckets = bucketBySpeed(all);

  // Theo JOB
  const byProject = projects
    .map((p) => {
      const stats = summarizeSpeed(
        rows.filter((r) => r.pid === p.id).map((r) => ({ minutes: r.minutes, closed: r.closed })),
      );
      return { id: p.id, name: p.name, slug: p.slug, stats };
    })
    .filter((r) => r.stats.leads > 0)
    .sort((a, b) => b.stats.leads - a.stats.leads);

  // Theo SALE (người đang giữ lead). Lead chưa chia gom vào 1 dòng riêng — đó chính là
  // phần "chậm" mà QL sửa được ngay bằng cách chia sớm hơn.
  const uids = [...new Set(rows.map((r) => r.uid).filter((v): v is number => v !== null))];
  const staff =
    uids.length > 0
      ? await db
          .select({ id: users.id, displayName: users.displayName })
          .from(users)
          .where(inArray(users.id, uids))
      : [];
  const nameById = new Map(staff.map((u) => [u.id, u.displayName]));
  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  const saleKeys = [
    ...new Set(rows.map((r) => `${r.pid}|${r.uid ?? ""}`)),
  ];
  const bySale = saleKeys
    .map((key) => {
      const [pidStr, uidStr] = key.split("|");
      const pid = Number(pidStr);
      const uid = uidStr === "" ? null : Number(uidStr);
      const stats = summarizeSpeed(
        rows
          .filter((r) => r.pid === pid && r.uid === uid)
          .map((r) => ({ minutes: r.minutes, closed: r.closed })),
      );
      return {
        key,
        pid,
        uid,
        name: uid === null ? "Chưa chia cho ai" : (nameById.get(uid) ?? `#${uid}`),
        projectName: projectNameById.get(pid) ?? `#${pid}`,
        stats,
      };
    })
    .sort((a, b) => b.stats.leads - a.stats.leads);

  const multiProject = projects.length > 1;
  // Gọi <5 phút chốt cao gấp mấy lần gọi sau 30 phút — bằng dữ liệu của CHÍNH công ty.
  // null = chưa đủ mẫu → UI nói thẳng "chưa đủ dữ liệu", KHÔNG bịa tỉ lệ từ n=1.
  const lift = speedLift(buckets);
  const untouchedBucket = buckets.find((b) => b.key === "untouched");
  // "Lead bỏ trống" bấm được → mở /leads đúng nhóm đó (cùng kỳ, chưa ai xử lý, chỉ
  // landing). Bộ lọc `act=none` của /leads dùng CHUNG định nghĩa "đã có người xử lý"
  // với trang này (hoạt động tay của user thật) nên số khớp nhau.
  const untouchedHref = `/leads?act=none&src=landing&dtype=tao&from=${vnDateString(
    from,
  )}&to=${vnDateString(to)}`;
  const smallTotal = isSmallSample(total.leads);

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Timer}
        title="Tốc độ gọi lead"
        description={`${projects.length} job · ${label} · chỉ lead từ landing · từ lúc lead về đến lần đầu sale đụng tới`}
        actions={
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
        }
      />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Inbox} label="Lead landing trong kỳ" count={total.leads} />
        <StatTile
          icon={Gauge}
          tone="amber"
          accent
          label="Trung vị phản hồi"
          value={formatResponseTime(total.medianMinutes)}
          sub={`${total.touched}/${total.leads} lead đã được xử lý`}
        />
        {/* Kỳ có quá ít lead thì % là số ảo → hiện thẳng "mẫu nhỏ", không tô xanh/đỏ. */}
        <StatTile
          icon={Zap}
          tone={
            smallTotal
              ? "muted"
              : total.pctUnder5 !== null && total.pctUnder5 >= 60
                ? "green"
                : "red"
          }
          label="Gọi trong 5 phút"
          value={
            smallTotal
              ? `mẫu nhỏ (n=${total.leads})`
              : total.pctUnder5 !== null
                ? `${total.pctUnder5}%`
                : "—"
          }
          sub={
            smallTotal
              ? `${total.under5} lead gọi <5 phút · dưới 30 phút: ${total.under30}`
              : `${total.under5} lead · dưới 30 phút: ${total.pctUnder30 ?? 0}%`
          }
        />
        <StatTile
          icon={Hourglass}
          tone="muted"
          label="Chưa ai đụng tới"
          value={
            smallTotal
              ? `mẫu nhỏ (n=${total.leads})`
              : total.pctUntouched !== null
                ? `${total.pctUntouched}%`
                : "—"
          }
          sub={
            total.untouched > 0 ? (
              <Link
                href={untouchedHref}
                className="text-primary hover:text-primary/80 inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
              >
                {total.untouched} lead bỏ trống — mở danh sách
                <ArrowRight className="size-3" aria-hidden />
              </Link>
            ) : (
              "0 lead bỏ trống"
            )
          }
        />
      </div>

      {/* Bảng ĐINH: tốc độ ↔ tỉ lệ chốt, bằng số của chính công ty. */}
      <section className="space-y-2">
        <SectionLabel>Tốc độ ↔ tỉ lệ chốt</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[480px]">
            <TableHeader>
              <TableRow>
                <TableHead>Nhóm tốc độ</TableHead>
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Chốt</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {buckets.map((b) => {
                const small = isSmallSample(b.leads);
                return (
                  <TableRow
                    key={b.key}
                    className={cn("hc-row", small && "opacity-55")}
                  >
                    <TableCell className="font-medium">
                      {b.label}
                      {b.key === "untouched" && b.leads > 0 && (
                        <Link
                          href={untouchedHref}
                          className="text-primary hover:text-primary/80 ml-2 text-xs font-normal underline-offset-2 hover:underline"
                        >
                          xem danh sách
                        </Link>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{b.leads}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.closed}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold tabular-nums",
                        !small && b.key === "under5" && "text-status-chot",
                      )}
                    >
                      <CloseRateCell leads={b.leads} rate={b.closeRate} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">
          <b>{LANDING_ONLY_NOTE}</b>{" "}
          Dòng dưới {MIN_SAMPLE} lead bị làm mờ và hiện “mẫu nhỏ (n=X)” thay cho % — vài
          lead không đủ để kết luận điều gì, và KHÔNG được dùng để tính câu so sánh bên
          dưới.{" "}
          {lift !== null ? (
            <>
              Trong kỳ này, lead gọi <b>dưới 5 phút</b> chốt cao gấp{" "}
              <b>{lift.toFixed(1).replace(".", ",")} lần</b> lead gọi sau 30 phút.{" "}
            </>
          ) : (
            <>
              Kỳ này <b>chưa đủ dữ liệu để so sánh</b> tốc độ với tỉ lệ chốt (cần ít
              nhất {MIN_SAMPLE} lead ở CẢ nhóm “gọi &lt; 5 phút” lẫn nhóm “sau 30 phút”)
              — nên trang này không đưa ra bội số nào cả.{" "}
            </>
          )}
          Số liệu ngành: gọi trong 5 phút đầu → khả năng qualify cao gấp ~21 lần so với
          gọi sau 30 phút; chất lượng lead rớt ~80% sau mốc 5 phút. Lead đã tốn tiền
          quảng cáo để có — để nguội là đốt tiền, không phải “gọi sau cũng được”.
          {untouchedBucket && untouchedBucket.leads > 0 && (
            <>
              {" "}
              Nhóm <b>chưa ai đụng tới</b> ({untouchedBucket.leads} lead) bấm vào cột
              trái để mở đúng danh sách đó ở /leads.
            </>
          )}
        </p>
      </section>

      <section className="space-y-2">
        <SectionLabel>Theo job</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[680px]">
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Trung vị</TableHead>
                <TableHead className="text-right">&lt; 5 phút</TableHead>
                <TableHead className="text-right">&lt; 30 phút</TableHead>
                <TableHead className="text-right">Chưa xử lý</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {byProject.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground h-20 text-center">
                    Chưa có lead nào về trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {byProject.map((r) => (
                <TableRow
                  key={r.id}
                  className={cn("hc-row", isSmallSample(r.stats.leads) && "opacity-55")}
                >
                  <TableCell className="font-medium">
                    {r.name}
                    <span className="text-muted-foreground ml-1.5 font-mono text-xs">
                      /{r.slug}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.stats.leads}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatResponseTime(r.stats.medianMinutes)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-medium tabular-nums",
                      pctCls(r.stats.pctUnder5, "high"),
                    )}
                  >
                    {r.stats.pctUnder5 ?? 0}%
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.stats.pctUnder30 ?? 0}%
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      pctCls(r.stats.pctUntouched, "low"),
                    )}
                  >
                    {r.stats.pctUntouched ?? 0}%
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    <CloseRateCell leads={r.stats.leads} rate={r.stats.closeRate} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>Theo từng sale</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Sale</TableHead>
                {multiProject && <TableHead>Job</TableHead>}
                <TableHead className="text-right">Lead</TableHead>
                <TableHead className="text-right">Trung vị</TableHead>
                <TableHead className="text-right">&lt; 5 phút</TableHead>
                <TableHead className="text-right">&lt; 30 phút</TableHead>
                <TableHead className="text-right">Chưa xử lý</TableHead>
                <TableHead className="text-right">Tỉ lệ chốt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bySale.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={multiProject ? 8 : 7}
                    className="text-muted-foreground h-20 text-center"
                  >
                    Chưa có lead nào về trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {bySale.map((r) => (
                <TableRow
                  key={r.key}
                  className={cn("hc-row", isSmallSample(r.stats.leads) && "opacity-55")}
                >
                  <TableCell
                    className={cn(
                      "font-medium",
                      r.uid === null && "text-muted-foreground italic",
                    )}
                  >
                    {r.name}
                  </TableCell>
                  {multiProject && (
                    <TableCell className="text-muted-foreground text-xs">
                      {r.projectName}
                    </TableCell>
                  )}
                  <TableCell className="text-right tabular-nums">{r.stats.leads}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatResponseTime(r.stats.medianMinutes)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-medium tabular-nums",
                      pctCls(r.stats.pctUnder5, "high"),
                    )}
                  >
                    {r.stats.pctUnder5 ?? 0}%
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.stats.pctUnder30 ?? 0}%
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      pctCls(r.stats.pctUntouched, "low"),
                    )}
                  >
                    {r.stats.pctUntouched ?? 0}%
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    <CloseRateCell leads={r.stats.leads} rate={r.stats.closeRate} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <p className="text-muted-foreground text-xs leading-relaxed">
        <b>Cách đọc:</b> {LANDING_ONLY_NOTE} Mốc tính là <b>ngày lead VỀ</b> (created_at) trong kỳ đã chọn —
        không phải ngày gọi. Thời gian phản hồi = từ lúc lead về đến <b>hoạt động tay đầu
        tiên</b> của một tài khoản thật (gọi / ghi chú / đổi trạng thái / chăm sóc / lên
        đơn). Việc hệ thống (webhook tạo lead, import từ Nhanh, log CAPI) và việc chia lead
        cho sale KHÔNG tính là đã xử lý. Dùng <b>trung vị</b> chứ không phải trung bình:
        vài lead bị bỏ quên vài ngày sẽ kéo lệch trung bình. Cột <b>% dưới 5/30 phút</b>{" "}
        lấy mẫu số là TỔNG lead (lead chưa ai gọi cũng là chậm). <b>Tỉ lệ chốt</b> tính
        theo nhóm lead về trong kỳ (chốt lúc nào cũng tính) nên so được trực tiếp với tốc
        độ; dòng dưới {MIN_SAMPLE} lead làm mờ và hiện “mẫu nhỏ (n=X)” thay cho %. Dòng{" "}
        <i>“Chưa chia cho ai”</i> = lead còn nằm hàng chờ — đồng hồ vẫn chạy. Danh sách mở
        ra ở /leads bám <b>job đang chọn</b> ở thanh chuyển job, còn trang này gộp{" "}
        {projects.length} job — đổi job nếu số không khớp.
      </p>
    </div>
  );
}

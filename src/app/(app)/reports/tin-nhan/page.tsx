import Link from "next/link";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { MessagesSquare, Megaphone } from "lucide-react";
import { db } from "@/db";
import { conversations, leads, projectAdConfigs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { formatMoney, resolvePeriod, vnDateString } from "@/lib/format";
import { giaTriDonGocSql } from "@/lib/gia-tri-goc";
import { fetchAdInsights, type AdInsight } from "@/lib/meta-ads";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { NoProject } from "@/components/no-project";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = { title: "Phễu tin nhắn · HC CRM" };

// ════════════════════════════════════════════════════════════════════════════
// PHỄU TIN NHẮN — tiền quảng cáo → hội thoại → khách để lại SĐT → lead → chốt → tiền.
//
// Sếp chốt 08/09/2026: đang có phễu landing, chưa có phễu tin nhắn dù tiền đổ vào quảng
// cáo tin nhắn. Trang này dựng khung đủ các bậc; hai bậc "để lại SĐT" và "quảng cáo nào
// dẫn tới" chỉ có dữ liệu khi page nối qua PANCAKE (Pancake trả `recent_phone_numbers`
// và `ad_ids`). Kéo bằng API Facebook trực tiếp chỉ gắn được lead khi khách gõ số vào
// tin — đo 14/09/2026: 14/69.384 hội thoại. Trang PHẢI nói rõ điều này thay vì hiện một
// cái phễu gần như trống rồi để người đọc kết luận "chat không ra tiền".
// ════════════════════════════════════════════════════════════════════════════

type SP = { period?: string; from?: string; to?: string };

export default async function PheuTinNhanPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Marketing (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "marketing"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const pid = project.id;

  // "Trong kỳ" = hội thoại CÓ HOẠT ĐỘNG trong kỳ (tin_cuoi_at). Không dùng created_at của
  // CRM: 69k hội thoại được kéo lịch sử về cùng một ngày nên created_at vô nghĩa.
  const trongKy = and(
    eq(conversations.projectId, pid),
    gte(conversations.tinCuoiAt, from),
    lte(conversations.tinCuoiAt, to),
  );

  const [[tong], [chot], theoAd, nhaCungCap] = await Promise.all([
    db
      .select({
        hoiThoai: sql<number>`count(*)::int`,
        dangCho: sql<number>`count(*) filter (where ${conversations.tinCuoiTuKhach})::int`,
        daTraLoi: sql<number>`count(*) filter (where ${conversations.tinCuoiTuKhach} = false)::int`,
        chuaRo: sql<number>`count(*) filter (where ${conversations.tinCuoiTuKhach} is null)::int`,
        ganLead: sql<number>`count(*) filter (where ${conversations.leadId} is not null)::int`,
        coQuangCao: sql<number>`count(*) filter (where ${conversations.quangCaoIds} is not null and cardinality(${conversations.quangCaoIds}) > 0)::int`,
      })
      .from(conversations)
      .where(trongKy),
    // Lead gắn với hội thoại trong kỳ → bao nhiêu đã chốt, bao nhiêu tiền (đơn gốc).
    db
      .select({
        leadChot: sql<number>`count(distinct ${leads.id}) filter (where ${leads.status} in ('chot','len_don'))::int`,
        doanhThu: sql<number>`coalesce(sum(case when ${leads.status} in ('chot','len_don') then ${giaTriDonGocSql()} else 0 end), 0)::bigint`,
      })
      .from(conversations)
      .innerJoin(leads, eq(leads.id, conversations.leadId))
      .where(trongKy),
    // Theo quảng cáo: một hội thoại có thể do nhiều ad dẫn tới — unnest rồi đếm.
    db
      .select({
        adId: sql<string>`ad`,
        hoiThoai: sql<number>`count(*)::int`,
        ganLead: sql<number>`count(*) filter (where ${conversations.leadId} is not null)::int`,
        leadChot: sql<number>`count(*) filter (where ${leads.status} in ('chot','len_don'))::int`,
        doanhThu: sql<number>`coalesce(sum(case when ${leads.status} in ('chot','len_don') then ${giaTriDonGocSql()} else 0 end), 0)::bigint`,
      })
      .from(conversations)
      .leftJoin(leads, eq(leads.id, conversations.leadId))
      .innerJoin(sql`unnest(${conversations.quangCaoIds}) as ad`, sql`true`)
      .where(trongKy)
      .groupBy(sql`ad`)
      .orderBy(sql`count(*) desc`)
      .limit(30),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(sql`channel_accounts`)
      .where(sql`project_id = ${pid} and active and nha_cung_cap = 'pancake'`),
  ]);

  const coPancake = Number(nhaCungCap[0]?.n ?? 0) > 0;
  const hoiThoai = Number(tong?.hoiThoai ?? 0);
  const ganLead = Number(tong?.ganLead ?? 0);
  const leadChot = Number(chot?.leadChot ?? 0);
  const doanhThu = Number(chot?.doanhThu ?? 0);
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 1000) / 10}%` : "—");

  // ── Chi tiêu theo ĐÚNG những quảng cáo đã dẫn tới hội thoại ──────────────────
  // Không hiện chi tiêu toàn job: 2 job dùng chung tài khoản ads và camp landing lẫn vào,
  // chia ra "tiền/hội thoại" là sai. Chỉ khớp spend theo ad_id có trong hội thoại.
  let spendTheoAd = new Map<string, AdInsight>();
  let adsNote: string | null = null;
  if (theoAd.length > 0) {
    const cfg = await db.query.projectAdConfigs.findFirst({
      where: eq(projectAdConfigs.projectId, pid),
    });
    if (cfg?.enabled && cfg.fbAdAccountId && cfg.fbTokenCipher) {
      try {
        const r = await fetchAdInsights(
          cfg.fbAdAccountId,
          decryptSecret(cfg.fbTokenCipher),
          "last_30d",
          [],
          { from: vnDateString(from), to: vnDateString(to) },
        );
        if (r.ok) spendTheoAd = new Map(Object.entries(r.ads));
        else adsNote = `Không lấy được chi tiêu Meta: ${r.error}`;
      } catch {
        adsNote = "Không giải mã được token ads của job này.";
      }
    } else {
      adsNote = "Job chưa bật ads Meta ở Project & webhook — chưa ghép được chi tiêu.";
    }
  }
  const tongSpend = theoAd.reduce(
    (s, r) => s + (spendTheoAd.get(r.adId)?.spend ?? 0),
    0,
  );

  return (
    <div className="space-y-3">
      <PageHeader
        icon={MessagesSquare}
        title="Phễu tin nhắn"
        description={`${project.name} · ${label} · hội thoại có hoạt động trong kỳ`}
        actions={<PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />}
      />

      {!coPancake && (
        <div className="border-accent-warm/40 bg-accent-warm/10 rounded-md border px-3 py-2.5 text-sm">
          <p className="text-accent-warm font-medium">
            Hai bậc giữa của phễu đang thiếu dữ liệu — không phải chat không ra tiền.
          </p>
          <p className="text-muted-foreground mt-1">
            Page đang kéo bằng API Facebook trực tiếp, chỉ gắn được lead khi khách{" "}
            <b>gõ số điện thoại vào tin</b>. Nối page qua <b>Pancake</b> (mục{" "}
            <Link href="/settings/channels" className="underline">
              Kênh chat
            </Link>
            ) thì Pancake trả sẵn SĐT khách và quảng cáo dẫn tới hội thoại — phễu mới đủ
            các bậc.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile icon={MessagesSquare} label="Hội thoại" value={String(hoiThoai)} />
        <StatTile
          label="Khách đang chờ"
          tone={Number(tong?.dangCho) > 0 ? "amber" : undefined}
          value={String(tong?.dangCho ?? 0)}
          sub={`đã trả lời ${tong?.daTraLoi ?? 0} · chưa rõ ${tong?.chuaRo ?? 0}`}
        />
        <StatTile
          label="Gắn được lead"
          value={String(ganLead)}
          sub={`${pct(ganLead, hoiThoai)} hội thoại`}
        />
        <StatTile
          label="Lead đã chốt"
          value={String(leadChot)}
          sub={`${pct(leadChot, ganLead)} lead gắn`}
        />
        <StatTile tone="green" accent label="Doanh thu đơn gốc" value={formatMoney(doanhThu)} />
        <StatTile
          icon={Megaphone}
          label="Từ quảng cáo"
          value={String(tong?.coQuangCao ?? 0)}
          sub={tongSpend > 0 ? `chi tiêu ${formatMoney(tongSpend)}` : "hội thoại biết ad nguồn"}
        />
      </div>

      {theoAd.length > 0 ? (
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>Quảng cáo</TableHead>
                <TableHead className="text-right">Chi tiêu</TableHead>
                <TableHead className="text-right">Hội thoại</TableHead>
                <TableHead className="text-right">Tiền / hội thoại</TableHead>
                <TableHead className="text-right">Gắn lead</TableHead>
                <TableHead className="text-right">Chốt</TableHead>
                <TableHead className="text-right">Doanh thu</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {theoAd.map((r) => {
                const ad = spendTheoAd.get(r.adId);
                const spend = ad?.spend ?? 0;
                return (
                  <TableRow key={r.adId}>
                    <TableCell>
                      <div className="font-medium">{ad?.adName ?? `Ad ${r.adId}`}</div>
                      <div className="text-muted-foreground text-xs">
                        {ad?.campaignName ?? "—"} · <span className="font-mono">{r.adId}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {spend > 0 ? formatMoney(spend) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.hoiThoai}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {spend > 0 && r.hoiThoai > 0 ? formatMoney(Math.round(spend / r.hoiThoai)) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.ganLead}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.leadChot}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(Number(r.doanhThu))}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {adsNote && <p className="text-accent-warm p-2 text-xs">{adsNote}</p>}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Chưa có hội thoại nào trong kỳ biết được quảng cáo nguồn. Sau khi nối Pancake,
          mỗi hội thoại từ quảng cáo sẽ mang <span className="font-mono">ad_ids</span> và
          bảng này tự có số.
        </p>
      )}

      <p className="text-muted-foreground text-xs">
        Kỳ: {vnDateString(from)} – {vnDateString(to)}, tính theo hội thoại có tin trong kỳ.
        <b> Gắn lead</b> = hội thoại khớp SĐT với một lead trong job. <b>Doanh thu đơn gốc</b> =
        COD đơn Nhanh đầu tiên của lead đã chốt (cùng cách tính với Bán hàng). Chi tiêu chỉ
        ghép theo đúng quảng cáo đã dẫn tới hội thoại, không lấy chi tiêu toàn job.
      </p>
    </div>
  );
}

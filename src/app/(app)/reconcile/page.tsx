import Link from "next/link";
import { and, desc, eq, gt, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { Coins, HandCoins, Wallet } from "lucide-react";
import { db } from "@/db";
import { shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { mapNhanhStatus } from "@/lib/nhanh";
import { SHIPPING_META } from "@/lib/shipping-meta";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { cn } from "@/lib/utils";
import { ReconcileTable, type ReconcileOrder } from "./reconcile-table";
import { SyncNhanhButton } from "./sync-button";

export const metadata = { title: "Đối soát COD · HC CRM" };

type SP = { period?: string; from?: string; to?: string; cod?: string };

export default async function ReconcilePage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <p className="text-muted-foreground">Chưa có project nào.</p>;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const codFilter =
    sp.cod === "received" || sp.cod === "all" ? sp.cod : "pending";
  const pid = project.id;

  // ĐÃ NHẬN = đơn ĐÃ GIAO thành công (Nhanh "Thành công") — tự động, KHÔNG đánh dấu tay.
  // CHƯA NHẬN = đơn còn trên đường (đang giao / đã xác nhận / chờ xác nhận).
  // Hủy/Hoàn: hiện ở tab "Tất cả" nhưng KHÔNG tính tiền (không có COD thu).
  const PENDING_STATUS = ["dang_giao", "da_xac_nhan", "cho_xac_nhan"] as const;

  const base = [
    eq(shippingOrders.projectId, pid),
    // CHỈ đơn đã thật sự lên Nhanh (có nhanhOrderId) mới vào đối soát COD — loại bản ghi
    // lỗi (lên đơn thất bại, không có mã Nhanh) khỏi khoản "COD chưa nhận" ảo.
    isNotNull(shippingOrders.nhanhOrderId),
    gt(shippingOrders.codAmount, 0),
    gte(shippingOrders.createdAt, from),
    lte(shippingOrders.createdAt, to),
  ];
  const listWhere =
    codFilter === "received"
      ? [...base, eq(shippingOrders.status, "da_giao")]
      : codFilter === "all"
        ? base
        : [...base, inArray(shippingOrders.status, [...PENDING_STATUS])];

  const [agg, breakdown, list] = await Promise.all([
    db
      .select({
        nReceived: sql<number>`count(*) filter (where ${shippingOrders.status} = 'da_giao')::int`,
        totalReceived: sql<number>`coalesce(sum(${shippingOrders.codAmount}) filter (where ${shippingOrders.status} = 'da_giao'), 0)::bigint`,
        nPending: sql<number>`count(*) filter (where ${shippingOrders.status} in ('dang_giao','da_xac_nhan','cho_xac_nhan'))::int`,
        totalPending: sql<number>`coalesce(sum(${shippingOrders.codAmount}) filter (where ${shippingOrders.status} in ('dang_giao','da_xac_nhan','cho_xac_nhan')), 0)::bigint`,
        nAll: sql<number>`count(*)::int`,
      })
      .from(shippingOrders)
      .where(and(...base)),
    // Phân bố theo trạng thái THẬT của Nhanh (statusName trong rawResponse) — mọi trạng thái.
    db
      .select({
        st: sql<string>`coalesce(${shippingOrders.rawResponse}->>'statusName', 'Khác')`,
        n: sql<number>`count(*)::int`,
        cod: sql<number>`coalesce(sum(${shippingOrders.codAmount}), 0)::bigint`,
      })
      .from(shippingOrders)
      .where(and(...base))
      .groupBy(sql`coalesce(${shippingOrders.rawResponse}->>'statusName', 'Khác')`)
      .orderBy(sql`count(*) desc`),
    db.query.shippingOrders.findMany({
      where: and(...listWhere),
      orderBy: desc(shippingOrders.createdAt),
      limit: 500,
      with: { lead: { columns: { name: true, phone: true } } },
    }),
  ]);

  const a = agg[0];
  const pendingTotal = Number(a?.totalPending ?? 0);
  const receivedTotal = Number(a?.totalReceived ?? 0);
  const nPending = Number(a?.nPending ?? 0);
  const nReceived = Number(a?.nReceived ?? 0);
  const nAll = Number(a?.nAll ?? 0);

  const orders: ReconcileOrder[] = list.map((o) => ({
    id: o.id,
    nhanhOrderId: o.nhanhOrderId,
    name: o.lead?.name ?? "—",
    phone: o.lead?.phone ?? "",
    cod: o.codAmount ?? 0,
    status: o.status,
    isMock: o.isMock,
    createdAt: o.createdAt.toISOString(),
    // đơn đồng bộ từ Nhanh (createdBy = null) → note = "trạng thái Nhanh · sale · nguồn"
    note: o.createdBy === null ? (o.note ?? null) : null,
  }));

  const qsBase = new URLSearchParams({
    period: sp.period ?? "month",
    ...(sp.from ? { from: sp.from } : {}),
    ...(sp.to ? { to: sp.to } : {}),
  });
  const tab = (key: string, text: string, n: number) => {
    const q = new URLSearchParams(qsBase);
    q.set("cod", key);
    const active = codFilter === key;
    return (
      <Link
        href={`/reconcile?${q.toString()}`}
        className={cn(
          "focus-visible:ring-ring/40 inline-flex items-center rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
          active
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-muted-foreground hover:text-foreground",
        )}
      >
        {text} <span className="ml-1 tabular-nums">({n})</span>
      </Link>
    );
  };

  return (
    <div className="space-y-3 lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={HandCoins}
        title="Đối soát COD"
        description={`${project.name} · ${label} · đơn Nhanh khớp SĐT lead, theo ngày tạo đơn`}
        actions={
          <>
            <SyncNhanhButton />
            <PeriodFilter
              period={sp.period ?? "month"}
              from={sp.from}
              to={sp.to}
            />
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3">
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="COD chưa nhận"
          value={formatMoney(pendingTotal)}
          sub={`${nPending} đơn · đang giao`}
        />
        <StatTile
          icon={Coins}
          tone="green"
          label="COD đã nhận"
          value={formatMoney(receivedTotal)}
          sub={`${nReceived} đơn · đã giao`}
        />
      </div>

      {breakdown.length > 0 && (
        <div className="space-y-2">
          <SectionLabel>
            Phân bố trạng thái · <span className="tabular-nums">{nAll}</span> đơn
          </SectionLabel>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {breakdown.map((b) => {
              const meta = SHIPPING_META[mapNhanhStatus(b.st)];
              const Icon = meta.Icon;
              const cv = meta.cssVar;
              return (
                <div
                  key={b.st}
                  className="from-card to-muted/40 ring-foreground/10 rounded-xl bg-gradient-to-b p-3 shadow-tactile ring-1"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex size-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        color: `var(${cv})`,
                        backgroundColor: `color-mix(in oklab, var(${cv}) 14%, transparent)`,
                      }}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="text-muted-foreground truncate text-xs font-medium">
                      {b.st}
                    </span>
                  </div>
                  <p
                    className="font-heading mt-2 text-2xl leading-none font-semibold tabular-nums"
                    style={{ color: `var(${cv})` }}
                  >
                    {b.n}
                    <span className="text-muted-foreground ml-1 text-sm font-normal">
                      đơn
                    </span>
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                    {formatMoney(b.cod)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tab("pending", "Chưa nhận", nPending)}
        {tab("received", "Đã nhận", nReceived)}
        {tab("all", "Tất cả", nAll)}
      </div>

      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        <ReconcileTable orders={orders} />
      </div>

      <p className="text-muted-foreground text-xs leading-relaxed">
        Đơn kéo từ Nhanh.vn (khớp SĐT lead), theo ngày tạo đơn. <b>COD đã nhận</b> =
        đơn Nhanh <b>Thành công (đã giao)</b> — tự động, không cần đánh dấu tay.{" "}
        <b>Chưa nhận</b> = đơn còn đang giao/chờ xác nhận. Đơn Hủy/Hoàn hiện ở “Tất
        cả” nhưng không tính vào tiền. Bấm <b>Đồng bộ đơn Nhanh</b> để cập nhật mới nhất.
      </p>
    </div>
  );
}

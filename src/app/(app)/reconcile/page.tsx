import Link from "next/link";
import { and, desc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { Coins, HandCoins, Wallet } from "lucide-react";
import { db } from "@/db";
import { shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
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
  const codFilter = sp.cod === "paid" || sp.cod === "all" ? sp.cod : "unpaid";
  const pid = project.id;

  const base = [
    eq(shippingOrders.projectId, pid),
    gt(shippingOrders.codAmount, 0),
    gte(shippingOrders.createdAt, from),
    lte(shippingOrders.createdAt, to),
  ];
  const listWhere =
    codFilter === "all"
      ? base
      : [...base, eq(shippingOrders.codPaid, codFilter === "paid")];

  const [sums, list] = await Promise.all([
    db
      .select({
        paid: shippingOrders.codPaid,
        n: sql<number>`count(*)::int`,
        // Tổng COD chỉ tính đơn CÒN HIỆU LỰC — bỏ Hủy/Hoàn (không có tiền thu).
        nColl: sql<number>`count(*) filter (where ${shippingOrders.status} not in ('huy','tra_hang'))::int`,
        totalColl: sql<number>`coalesce(sum(${shippingOrders.codAmount}) filter (where ${shippingOrders.status} not in ('huy','tra_hang')), 0)::bigint`,
      })
      .from(shippingOrders)
      .where(and(...base))
      .groupBy(shippingOrders.codPaid),
    db.query.shippingOrders.findMany({
      where: and(...listWhere),
      orderBy: desc(shippingOrders.createdAt),
      limit: 500,
      with: { lead: { columns: { name: true, phone: true } } },
    }),
  ]);

  const paidRow = sums.find((r) => r.paid);
  const unpaidRow = sums.find((r) => !r.paid);
  // Tiền tile: chỉ đơn còn hiệu lực (bỏ hủy/hoàn). Đếm tab: tất cả đơn (khớp danh sách).
  const unpaidTotal = Number(unpaidRow?.totalColl ?? 0);
  const paidTotal = Number(paidRow?.totalColl ?? 0);
  const unpaidNColl = Number(unpaidRow?.nColl ?? 0);
  const paidNColl = Number(paidRow?.nColl ?? 0);
  const unpaidN = Number(unpaidRow?.n ?? 0);
  const paidN = Number(paidRow?.n ?? 0);

  const orders: ReconcileOrder[] = list.map((o) => ({
    id: o.id,
    nhanhOrderId: o.nhanhOrderId,
    name: o.lead?.name ?? "—",
    phone: o.lead?.phone ?? "",
    cod: o.codAmount ?? 0,
    status: o.status,
    isMock: o.isMock,
    createdAt: o.createdAt.toISOString(),
    codPaid: o.codPaid,
    codPaidAt: o.codPaidAt?.toISOString() ?? null,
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
          "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
          active
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-muted-foreground hover:text-foreground",
        )}
      >
        {text} ({n})
      </Link>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading flex items-center gap-2 text-xl font-semibold">
            <HandCoins className="text-primary size-5" aria-hidden />
            Đối soát COD
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {project.name} · {label} · đơn Nhanh khớp SĐT lead, theo ngày tạo đơn
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <SyncNhanhButton />
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="COD chưa nhận"
          value={formatMoney(unpaidTotal)}
          sub={`${unpaidNColl} đơn · bỏ hủy/hoàn`}
        />
        <StatTile
          icon={Coins}
          tone="green"
          label="COD đã nhận"
          value={formatMoney(paidTotal)}
          sub={`${paidNColl} đơn`}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {tab("unpaid", "Chưa nhận", unpaidN)}
        {tab("paid", "Đã nhận", paidN)}
        {tab("all", "Tất cả", unpaidN + paidN)}
      </div>

      <ReconcileTable orders={orders} />

      <p className="text-muted-foreground text-xs leading-relaxed">
        Bản tạm nhập tay khi chưa nối Nhanh.vn. Đánh dấu “Đã nhận” khi bên vận
        chuyển trả tiền COD. <b>Khi Nhanh.vn chạy thật</b>, hệ thống sẽ tự cập nhật
        trạng thái nhận tiền vào cùng cột này (không phải làm lại) — mục nhập tay có
        ghi người bấm để phân biệt.
      </p>
    </div>
  );
}

import Link from "next/link";
import { docSoHien, HienThem } from "@/components/hien-them";
import { and, desc, eq, gt, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { CircleAlert, Coins, HandCoins, Truck, Wallet } from "lucide-react";
import { db } from "@/db";
import { shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { PageHeader } from "@/components/page-header";
import { donLechNguon } from "@/lib/nhanh-nguon-nhan-su";
import { NguonLechPanel } from "./nguon-lech-panel";
import { cn } from "@/lib/utils";
import { ReconcileTable, type ReconcileOrder } from "./reconcile-table";
import { SyncNhanhButton } from "./sync-button";
import { NoProject } from "@/components/no-project";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { laVanPhong } from "@/lib/vai-tro";

export const metadata = { title: "Đối soát COD · Hương Chất Kids - CRM" };

type SP = {
  period?: string;
  from?: string;
  to?: string;
  cod?: string;
  /** Mốc thời gian áp cho kỳ: tao (ngày tạo) | xacnhan (ngày xác nhận) | nhan (ngày nhận hàng). */
  moc?: string;
  /** Trạng thái cụ thể của đơn (một trong 6 giá trị shipping_status). */
  tt?: string;
  /** Số đơn đang hiện trong bảng (HienThem, 17/11/2026). */
  n?: string;
};

/**
 * LỌC ĐƠN THEO MỐC + TRẠNG THÁI (14/09/2026 — chị Hương: "lọc đơn hàng theo ngày tạo,
 * ngày xác nhận, tháng tạo, tháng nhận, trạng thái của từng đơn").
 *
 * Trước đây màn này chỉ lọc theo NGÀY TẠO và ba nhóm trạng thái. Giờ chọn được mốc nào
 * áp cho kỳ, và soi riêng từng trạng thái. "Tháng tạo"/"tháng nhận" = chọn mốc + Kỳ.
 */
const MOC = {
  tao: { cot: shippingOrders.createdAt, nhan: "ngày tạo đơn" },
  xacnhan: { cot: shippingOrders.confirmedAt, nhan: "ngày xác nhận" },
  nhan: { cot: shippingOrders.shippedAt, nhan: "ngày nhận hàng" },
} as const;
type MocKey = keyof typeof MOC;
const TRANG_THAI = [
  "cho_xac_nhan",
  "da_xac_nhan",
  "dang_giao",
  "da_giao",
  "tra_hang",
  "huy",
] as const;
const TEN_TT: Record<(typeof TRANG_THAI)[number], string> = {
  cho_xac_nhan: "Chờ xác nhận",
  da_xac_nhan: "Đã xác nhận",
  dang_giao: "Đang giao",
  da_giao: "Đã giao",
  tra_hang: "Trả hàng",
  huy: "Huỷ",
};

export default async function ReconcilePage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Kế toán (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const codFilter =
    sp.cod === "received" || sp.cod === "all" ? sp.cod : "pending";
  const pid = project.id;
  const moc: MocKey = sp.moc && Object.hasOwn(MOC, sp.moc) ? (sp.moc as MocKey) : "tao";
  const tt = (TRANG_THAI as readonly string[]).includes(sp.tt ?? "")
    ? (sp.tt as (typeof TRANG_THAI)[number])
    : null;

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
    // Kỳ áp vào MỐC đang chọn. Mốc xác nhận/nhận hàng có thể null (đơn cũ, đơn chưa
    // tới bước đó) — null thì không nằm trong khoảng, tự rơi ra, đúng ý.
    gte(MOC[moc].cot, from),
    lte(MOC[moc].cot, to),
  ];
  const listWhere = tt
    ? [...base, eq(shippingOrders.status, tt)]
    : codFilter === "received"
      ? [...base, eq(shippingOrders.status, "da_giao")]
      : codFilter === "all"
        ? base
        : [...base, inArray(shippingOrders.status, [...PENDING_STATUS])];

  const [agg, list] = await Promise.all([
    db
      .select({
        nReceived: sql<number>`count(*) filter (where ${shippingOrders.status} = 'da_giao')::int`,
        totalReceived: sql<number>`coalesce(sum(${shippingOrders.codAmount}) filter (where ${shippingOrders.status} = 'da_giao'), 0)::bigint`,
        nPending: sql<number>`count(*) filter (where ${shippingOrders.status} in ('dang_giao','da_xac_nhan','cho_xac_nhan'))::int`,
        totalPending: sql<number>`coalesce(sum(${shippingOrders.codAmount}) filter (where ${shippingOrders.status} in ('dang_giao','da_xac_nhan','cho_xac_nhan')), 0)::bigint`,
        nAll: sql<number>`count(*)::int`,
        // TIỀN ĐÃ VỀ THẬT. Đối chiếu payload v3 THẬT ngày 23/07/2026 (43 đơn prod):
        //  • businessPayment ≈ cod_amount trừ phí, CÓ NGAY từ lúc tạo đơn kể cả đơn hủy
        //    → đây là tiền shop SẼ nhận, KHÔNG phải tiền đã nhận. Cộng nó lên = số ảo
        //    to hơn cả doanh thu (đo được 123.424.000₫ trong khi đã giao chỉ 60.753.500₫).
        //  • businessPaymentStatus = cờ ĐÃ THANH TOÁN. Hiện = 0 ở CẢ 43/43 đơn kể cả 17
        //    đơn đã giao → Nhanh CHƯA hoàn đồng nào (hoặc chưa bật gửi tín hiệu này).
        // Vì vậy CHỈ cộng khi status > 0. Ra 0₫ là ĐÚNG sự thật, không phải lỗi.
        nPaid: sql<number>`count(*) filter (where coalesce((${shippingOrders.rawResponse}->'_v3'->>'businessPaymentStatus')::numeric, 0) > 0)::int`,
        totalPaid: sql<number>`coalesce(sum((${shippingOrders.rawResponse}->'_v3'->>'businessPayment')::numeric) filter (where coalesce((${shippingOrders.rawResponse}->'_v3'->>'businessPaymentStatus')::numeric, 0) > 0), 0)::bigint`,
        // Đơn hỏng (thất bại/hủy/hoàn) — tiền KHÔNG bao giờ về, cần thấy tỉ lệ để chỉnh
        // chất lượng chốt chứ không phải khoe như một khoản doanh thu.
        nLost: sql<number>`count(*) filter (where ${shippingOrders.status} in ('tra_hang','huy'))::int`,
        totalLost: sql<number>`coalesce(sum(${shippingOrders.codAmount}) filter (where ${shippingOrders.status} in ('tra_hang','huy')), 0)::bigint`,
      })
      .from(shippingOrders)
      .where(and(...base)),
    db.query.shippingOrders.findMany({
      where: and(...listWhere),
      orderBy: desc(shippingOrders.createdAt),
      limit: 500,
      with: { lead: { columns: { name: true, phone: true } } },
    }),
  ]);

  // Đơn CRM mà Nhanh đang ghi nguồn khác — không phụ thuộc bộ lọc kỳ/trạng thái ở trên
  // (đây là cảnh báo dữ liệu hỏng, không phải một lát cắt báo cáo).
  const lechNguonRows = await donLechNguon(user);

  const a = agg[0];
  const pendingTotal = Number(a?.totalPending ?? 0);
  const receivedTotal = Number(a?.totalReceived ?? 0);
  const nPending = Number(a?.nPending ?? 0);
  const nReceived = Number(a?.nReceived ?? 0);
  const nAll = Number(a?.nAll ?? 0);
  const paidTotal = Number(a?.totalPaid ?? 0);
  const nPaid = Number(a?.nPaid ?? 0);
  const lostTotal = Number(a?.totalLost ?? 0);
  const nLost = Number(a?.nLost ?? 0);
  const lostRate = nAll > 0 ? Math.round((nLost / nAll) * 100) : 0;

  const soHien = docSoHien(sp.n, 500);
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
    ...(moc !== "tao" ? { moc } : {}),
  });
  /** Link đổi mốc / trạng thái, giữ nguyên kỳ đang xem. */
  const linkVoi = (doi: Record<string, string | undefined>) => {
    const q = new URLSearchParams(qsBase);
    if (sp.cod) q.set("cod", sp.cod);
    if (tt) q.set("tt", tt);
    for (const [k, v] of Object.entries(doi)) {
      if (v === undefined) q.delete(k);
      else q.set(k, v);
    }
    return `/reconcile?${q.toString()}`;
  };
  const tab = (key: string, text: string, n: number) => {
    // Bấm tab nhóm thì bỏ lọc trạng thái cụ thể — hai cái loại trừ nhau.
    const active = !tt && codFilter === key;
    return (
      <Link
        href={linkVoi({ cod: key, tt: undefined })}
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
        description={`${project.name} · ${label} · đơn Nhanh khớp SĐT lead, theo ${MOC[moc].nhan}`}
        actions={
          <>
            <Button asChild variant="outline" size="sm" className="h-9 pointer-coarse:min-h-11">
              <a href={`/api/export/don-hang?project=${project.id}&${qsBase.toString()}`}>
                <Download />
                Tải Excel đơn hàng
              </a>
            </Button>
            {!laVanPhong(user.role) && <SyncNhanhButton />}
            <PeriodFilter
              period={sp.period ?? "month"}
              from={sp.from}
              to={sp.to}
              giuThem={{
                moc: moc !== "tao" ? moc : undefined,
                cod: sp.cod,
                tt: tt ?? undefined,
              }}
            />
          </>
        }
      />

      {/* 3 mốc TIỀN theo đúng đời thật của một đồng COD: còn trên đường → đã giao
          (hãng còn giữ tiền) → tiền về tài khoản. Cộng 1 ô rủi ro. Đã BỎ dải 6 card
          "phân bố trạng thái" vì nó lặp y nguyên 2 con số ở trên + 3 tab bên dưới. */}
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={Truck}
          tone="amber"
          label="Đang trên đường"
          value={formatMoney(pendingTotal)}
          sub={`${nPending} đơn · chưa giao xong`}
        />
        <StatTile
          icon={Wallet}
          label="Đã giao · chờ hoàn tiền"
          value={formatMoney(receivedTotal)}
          sub={`${nReceived} đơn · hãng còn giữ`}
        />
        <StatTile
          icon={Coins}
          tone={nPaid > 0 ? "green" : "muted"}
          accent={nPaid > 0}
          label="Nhanh đã hoàn tiền"
          value={nPaid > 0 ? formatMoney(paidTotal) : "—"}
          sub={
            nPaid > 0
              ? `${nPaid} đơn đã về tài khoản`
              : "Nhanh chưa gửi tín hiệu hoàn tiền"
          }
        />
        <StatTile
          icon={CircleAlert}
          tone={nLost > 0 ? "red" : undefined}
          label="Hỏng · không thu được"
          value={formatMoney(lostTotal)}
          sub={`${nLost} đơn · ${lostRate}% tổng đơn`}
        />
      </div>

      {/* Đơn bị sửa nguồn bên Nhanh — báo trước khi QL đọc số doanh thu theo nguồn. */}
      <NguonLechPanel rows={lechNguonRows} />

      <div className="flex flex-wrap items-center gap-2">
        {tab("pending", "Đang giao", nPending)}
        {tab("received", "Đã giao", nReceived)}
        {tab("all", "Tất cả", nAll)}

        {/* MỐC THỜI GIAN cho kỳ đang chọn — tạo / xác nhận / nhận hàng. */}
        <span className="text-muted-foreground ml-2 text-xs">Kỳ tính theo:</span>
        {(Object.keys(MOC) as MocKey[]).map((k) => (
          <Link
            key={k}
            href={linkVoi({ moc: k === "tao" ? undefined : k })}
            className={cn(
              "rounded-md border px-2 py-1 text-xs font-medium",
              moc === k
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted/50",
            )}
          >
            {MOC[k].nhan}
          </Link>
        ))}
      </div>

      {/* TRẠNG THÁI CỤ THỂ — soi riêng từng bước của đơn, không chỉ ba nhóm. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground text-xs">Trạng thái:</span>
        {TRANG_THAI.map((k) => (
          <Link
            key={k}
            href={linkVoi({ tt: tt === k ? undefined : k })}
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px] font-medium",
              tt === k
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted/50",
            )}
          >
            {TEN_TT[k]}
          </Link>
        ))}
        {tt && (
          <Link href={linkVoi({ tt: undefined })} className="text-muted-foreground text-[11px] underline">
            bỏ lọc
          </Link>
        )}
      </div>

      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {/* 50 đơn trước, bấm Hiện thêm (17/11/2026): trả cả 500 đơn một lượt làm trang ~520KB — chuyển tab "Đã giao" bằng next/link
            bị Next bỏ dở (rà soát bằng Edge headless), bảng cũng nặng trên điện thoại. */}
        <ReconcileTable orders={orders.slice(0, soHien)} />
        <HienThem dangHien={soHien} tong={orders.length} tran={500} href={(n) => linkVoi({ cod: sp.cod, tt: tt ?? undefined, n: String(n) })} />
      </div>

      {orders.length >= 500 && (
        <p className="text-accent-warm text-xs">
          Bảng hiển thị tối đa 500 đơn mới nhất — các con số TIỀN phía trên vẫn tính
          đủ toàn bộ đơn trong kỳ. Thu hẹp kỳ (tháng/tuần) để xem chi tiết từng đơn.
        </p>
      )}

      <p className="text-muted-foreground text-xs">
        Chỉ lấy đơn Nhanh có SĐT trùng lead trong CRM này, kỳ tính theo{" "}
        <b>{MOC[moc].nhan}</b>. Mốc <b>ngày xác nhận</b> chỉ có với đơn đổi trạng thái từ
        14/09/2026 trở đi.{" "}
        <b>Đã giao</b> = hàng tới tay khách nhưng hãng vận chuyển CÒN GIỮ tiền.{" "}
        <b>Nhanh đã hoàn tiền</b> = tiền thật đã về tài khoản shop.
      </p>
    </div>
  );
}

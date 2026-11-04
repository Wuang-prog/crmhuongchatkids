import { and, count, eq, gt, gte, isNotNull, lte, sql } from "drizzle-orm";
import {
  Boxes,
  ChevronRight,
  Package,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { db } from "@/db";
import { leads, nhanhProducts, resaleOrders, shippingOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import {
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import { formatDateTime, formatMoney, resolvePeriod } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { PeriodFilter } from "@/components/period-filter";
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
// KHÁCH SỈ nằm ngoài MỌI con số của QL (quy tắc ghi ở dashboard). Thiếu lọc thì báo
// cáo này ra số KHÁC các báo cáo đã lọc cùng kỳ, và QL nhìn thấy doanh số khách sỉ
// mà sếp giữ riêng. Hàm trả undefined với admin nên admin vẫn thấy đủ.
import { canSeeWholesale, hideWholesaleCond } from "@/lib/wholesale";
import { khoaCuaHang } from "@/lib/nhanh-cred";

export const metadata = { title: "Báo cáo sản phẩm · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string };

type Agg = { name: string; orders: number; qty: number; revenue: number };

export default async function ProductReportPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Marketing (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "marketing"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  // QL / marketing (30/10/2026): không xem giá vốn TB / lãi gộp — chỉ số lượng + doanh thu.
  const day = xemGiaVon(user.role);
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const pid = project.id;

  // Lọc KHÁCH SỈ cho 2 truy vấn SQL THÔ bên dưới (truy vấn dựng bằng query builder thì
  // dùng `hideWholesaleCond`). Hai bảng này không FROM leads nên phải soi ngược qua
  // lead_id. Admin xem được khách sỉ → không thêm điều kiện nào.
  const locSiSql = canSeeWholesale(user)
    ? sql.empty()
    : sql`and not exists (select 1 from ${leads} wl where wl.id = ${resaleOrders.leadId} and wl.wholesale)`;
  const locSiDon = canSeeWholesale(user)
    ? sql.empty()
    : sql`and not exists (select 1 from ${leads} wl where wl.id = s.lead_id and wl.wholesale)`;

  // Chuẩn hóa nhẹ để gộp: lower(btrim(product)). Hiển thị = min(btrim) (1 cách viết).
  const [firstRows, resaleRows] = await Promise.all([
    db
      .select({
        key: sql<string>`lower(btrim(${leads.product}))`,
        name: sql<string>`min(btrim(${leads.product}))`,
        orders: count(),
        qty: sql<number>`coalesce(sum(coalesce(${leads.qty}, 1)), 0)::int`,
        revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
          isNotNull(leads.product),
          sql`btrim(${leads.product}) <> ''`,
          hideWholesaleCond(user),
        ),
      )
      .groupBy(sql`lower(btrim(${leads.product}))`),
    // ĐƠN TÁI MUA — 11/08/2026 tách theo TỪNG DÒNG sản phẩm.
    // Trước đây một đơn chỉ mang một tên, nên khách mua canxi + D3 thì D3 biến mất khỏi
    // báo cáo. Giờ đơn mới có cột `products` = [{ten, sl, gia}] và mỗi dòng chỉ được
    // tính ĐÚNG PHẦN TIỀN của nó (sl × gia) — cộng trọn giá trị đơn cho từng dòng là
    // nhân đôi doanh thu. Đơn CŨ không có `products` thì vẫn dùng tên ở cột `product`
    // và trọn giá trị đơn, y như trước.
    db.execute<{ key: string; name: string; orders: number; qty: number; revenue: number }>(sql`
      with tach as (
        select
          case when ${resaleOrders.products} is null
               then btrim(${resaleOrders.product})
               else btrim(d->>'ten') end as ten,
          case when ${resaleOrders.products} is null
               then ${resaleOrders.value}
               else (coalesce((d->>'sl')::bigint, 0) * coalesce((d->>'gia')::bigint, 0))
          end as tien,
          case when ${resaleOrders.products} is null then 1
               else coalesce((d->>'sl')::int, 1) end as sl,
          ${resaleOrders.id} as don_id
        from ${resaleOrders}
        left join lateral jsonb_array_elements(
          case when jsonb_typeof(${resaleOrders.products}) = 'array'
               then ${resaleOrders.products} else '[]'::jsonb end
        ) as d on true
        where ${resaleOrders.projectId} = ${pid}
          and ${resaleOrders.closedAt} >= ${from}
          and ${resaleOrders.closedAt} <= ${to}
          ${locSiSql}
      )
      select lower(ten) as key, min(ten) as name,
             count(distinct don_id)::int as orders,
             coalesce(sum(sl), 0)::int as qty,
             coalesce(sum(tien), 0)::bigint as revenue
      from tach
      where ten is not null and ten <> ''
      group by lower(ten)
    `),
  ]);

  const map = new Map<string, Agg>();
  for (const r of firstRows) {
    map.set(r.key, {
      name: r.name,
      orders: Number(r.orders),
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    });
  }
  // db.execute trả về QueryResult (có `.rows`), khác các query dựng bằng query builder
  // vốn trả thẳng mảng — phải lấy `.rows` ra mới lặp được.
  for (const r of resaleRows.rows) {
    const e = map.get(r.key) ?? { name: r.name, orders: 0, qty: 0, revenue: 0 };
    // `orders` ở đây là số đơn có chứa SẢN PHẨM NÀY (count distinct đơn), nên cộng vào
    // dòng của từng sản phẩm là đúng. Nhưng KHÔNG được dùng nó làm SỐ LƯỢNG: từ
    // 11/08/2026 một đơn tái mua có thể gồm nhiều sản phẩm với số lượng riêng, nên
    // "3 hộp canxi trong 1 đơn" mà lấy số đơn thì báo cáo ghi 1. Lấy `qty` thật.
    e.orders += Number(r.orders);
    e.qty += Number(r.qty ?? r.orders);
    e.revenue += Number(r.revenue);
    if (!e.name) e.name = r.name;
    map.set(r.key, e);
  }
  const rows = [...map.values()].sort(
    (a, b) => b.revenue - a.revenue || b.qty - a.qty,
  );

  // ── MỤC 12: theo MÃ KHO NHANH thật (không chỉ tên tự do). Đơn Nhanh đã đồng bộ mang
  // sẵn từng dòng sản phẩm có productCode/productName/quantity/avgCost (giá vốn) —
  // gom lại được báo cáo "bán mã nào nhiều + LÃI GỘP" mà bảng trên (gộp theo tên gõ
  // tay) không có. Loại đơn hủy/hoàn. Đây là READ-ONLY từ dữ liệu đã có, KHÔNG gọi API
  // mới, KHÔNG đụng luồng lên đơn. (Tồn kho hiện tại cần API kho Nhanh — xem chú thích.)
  const skuRes = await db.execute(sql`
    select
      pr->>'productCode' as code,
      min(pr->>'productName') as name,
      sum((pr->>'quantity')::numeric)::int as qty,
      round(avg(nullif((pr->>'avgCost')::numeric, 0)))::bigint as avg_cost,
      sum((pr->>'productMoney')::numeric)::bigint as revenue
    from ${shippingOrders} s
    cross join lateral jsonb_array_elements(s.raw_response->'products') pr
    where s.project_id = ${pid}
      and s.nhanh_order_id is not null
      and s.raw_response ? 'products'
      and s.status not in ('tra_hang','huy')
      and s.created_at >= ${from} and s.created_at <= ${to}
      and coalesce(pr->>'productCode','') <> ''
      ${locSiDon}
    group by pr->>'productCode'
    order by qty desc
  `);
  type SkuRow = {
    code: string;
    name: string;
    qty: number;
    avg_cost: string | null;
    revenue: string;
  };
  const skuRows = ((skuRes as unknown as { rows?: SkuRow[] }).rows ?? []).map((r) => {
    const qty = Number(r.qty) || 0;
    const avgCost = r.avg_cost != null ? Number(r.avg_cost) : null;
    const revenue = Number(r.revenue) || 0;
    // Lãi gộp ước tính = doanh thu hàng − giá vốn TB × số lượng (chỉ khi có giá vốn).
    const profit = avgCost != null ? revenue - avgCost * qty : null;
    return { code: r.code, name: r.name, qty, avgCost, revenue, profit };
  });
  const skuTotal = skuRows.reduce(
    (t, r) => ({
      qty: t.qty + r.qty,
      revenue: t.revenue + r.revenue,
      profit: t.profit + (r.profit ?? 0),
    }),
    { qty: 0, revenue: 0, profit: 0 },
  );
  // Mã BÁN ĐƯỢC nhưng chưa khai giá vốn: doanh thu của chúng vẫn vào tổng, còn lãi thì
  // cộng 0 → "Lãi gộp ước tính" là con số SÀN. Đếm ra để nói thật trên thẻ KPI.
  const soMaThieuVon = skuRows.filter((r) => r.profit === null).length;

  // ── TỒN KHO hiện tại (kho Hương Chất Kids). Danh mục Nhanh (nhanh_products) đã có sẵn
  // trong DB kèm remain (tồn), giá bán, mã — chỉ đọc, KHÔNG gọi API mới. Đây là snapshot
  // theo synced_at; chưa tự làm mới (cần đường đồng bộ danh mục — hạng mục riêng, cần
  // test với Nhanh). Hiện mã còn hàng, nhiều nhất trước.
  const stockRows = await db
    .select({
      code: nhanhProducts.code,
      name: nhanhProducts.name,
      price: nhanhProducts.price,
      remain: nhanhProducts.remain,
      syncedAt: nhanhProducts.syncedAt,
    })
    .from(nhanhProducts)
    .where(
      and(
        eq(nhanhProducts.active, true),
        gt(nhanhProducts.remain, 0),
        eq(nhanhProducts.businessId, (await khoaCuaHang(pid)) ?? ""),
      ),
    )
    .orderBy(sql`${nhanhProducts.remain} desc`)
    .limit(200);
  const stockSyncedAt = stockRows[0]?.syncedAt ?? null;
  const totals = rows.reduce(
    (t, r) => ({
      orders: t.orders + r.orders,
      qty: t.qty + r.qty,
      revenue: t.revenue + r.revenue,
    }),
    { orders: 0, qty: 0, revenue: 0 },
  );

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Package}
        title="Báo cáo sản phẩm"
        description={`${project.name} · ${label} · sản phẩm THỰC bán (mã kho Nhanh) + đăng ký landing`}
        actions={
          <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />
        }
      />

      {/* BẢNG CHÍNH: sản phẩm THỰC BÁN theo mã kho Nhanh. Đây mới đo đúng "bán mã nào
          nhiều nhất" — vì khách đăng ký landing "dk3 390k" nhưng sale up lên "Canxi
          2.48tr" thì thứ bán ra là Canxi, không phải dk3. Kèm giá vốn → LÃI GỘP. */}
      {skuRows.length > 0 && (
        <section className="space-y-2">
          <SectionLabel>Sản phẩm THỰC bán · theo mã kho Nhanh</SectionLabel>
          <div className={cn("grid grid-cols-2 gap-3", day && "sm:grid-cols-3")}>
            <StatTile
              icon={Boxes}
              label="Số lượng bán"
              value={String(skuTotal.qty)}
            />
            <StatTile
              icon={Wallet}
              tone="amber"
              accent
              label="Doanh thu hàng"
              value={formatMoney(skuTotal.revenue)}
            />
            {/* NÓI THẬT KHI SỐ CHƯA ĐỦ (03/09/2026): mã thiếu giá vốn được cộng lãi = 0
                nhưng DOANH THU của mã đó vẫn cộng đủ → lãi gộp hiện ra THẤP HƠN thực tế
                mà không có dấu hiệu nào. Giữ nguyên cách tính, chỉ ghi rõ còn mấy mã chưa
                khai giá vốn để người đọc biết con số này là sàn, không phải số thật. */}
            {day && (
            <StatTile
              icon={TrendingUp}
              tone="green"
              label="Lãi gộp ước tính"
              value={formatMoney(skuTotal.profit)}
              sub={
                soMaThieuVon > 0
                  ? `${soMaThieuVon} mã chưa khai giá vốn — lãi thật cao hơn`
                  : undefined
              }
            />
            )}
          </div>
          <div className="border-border overflow-x-auto rounded-lg border">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Mã · Tên sản phẩm</TableHead>
                  <TableHead className="text-right">SL bán</TableHead>
                  {day && <TableHead className="text-right">Giá vốn TB</TableHead>}
                  <TableHead className="text-right">Doanh thu</TableHead>
                  {day && <TableHead className="text-right">Lãi gộp</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {skuRows.map((r, i) => (
                  <TableRow key={r.code + i} className="hc-row">
                    <TableCell className="text-muted-foreground font-mono">
                      {i + 1}
                    </TableCell>
                    <TableCell>
                      <span className="text-muted-foreground font-mono text-xs">
                        {r.code}
                      </span>
                      <span className="ml-2 font-medium">{r.name}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.qty}</TableCell>
                    {day && (
                      <TableCell className="text-muted-foreground text-right tabular-nums">
                        {r.avgCost != null ? formatMoney(r.avgCost) : "—"}
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.revenue)}
                    </TableCell>
                    {day && (
                      <TableCell
                        className={cn(
                          "text-right font-medium tabular-nums",
                          r.profit != null && r.profit < 0 && "text-destructive",
                        )}
                      >
                        {r.profit != null ? formatMoney(r.profit) : "—"}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                <TableRow className="bg-muted/50 font-semibold">
                  <TableCell />
                  <TableCell>Tổng</TableCell>
                  <TableCell className="text-right tabular-nums">{skuTotal.qty}</TableCell>
                  {day && <TableCell />}
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(skuTotal.revenue)}
                  </TableCell>
                  {day && (
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(skuTotal.profit)}
                    </TableCell>
                  )}
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Lấy từ <b>đơn Nhanh đã đồng bộ</b> trong kỳ (trừ hủy/hoàn), theo mã sản phẩm
            THẬT — đo đúng thứ sale bán ra, không phải sản phẩm khách đăng ký ở landing.
            {day ? "Giá vốn = avgCost Nhanh; lãi gộp = doanh thu − giá vốn × số lượng (ước tính, chưa trừ phí ship/CK). " : ""}Xem <b>tồn kho hiện tại</b> ở khối cuối trang.
          </p>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile
          icon={ShoppingCart}
          label="Số đơn · kỳ"
          value={String(totals.orders)}
        />
        <StatTile icon={Boxes} label="Số lượng" value={String(totals.qty)} />
        <StatTile
          icon={Wallet}
          tone="amber"
          accent
          label="Doanh thu"
          value={formatMoney(totals.revenue)}
        />
      </div>

      <section className="space-y-2">
      <SectionLabel>Theo đăng ký landing (khách hỏi mua gì)</SectionLabel>
      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[520px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Sản phẩm</TableHead>
              <TableHead className="text-right">Số đơn</TableHead>
              <TableHead className="text-right">Số lượng</TableHead>
              <TableHead className="text-right">Doanh thu</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground h-20 text-center">
                  Chưa có đơn nào (có ghi sản phẩm) trong kỳ.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r, i) => (
              <TableRow key={r.name + i}>
                <TableCell className="text-muted-foreground font-mono">
                  {i + 1}
                </TableCell>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right tabular-nums">{r.orders}</TableCell>
                <TableCell className="text-right tabular-nums">{r.qty}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(r.revenue)}
                </TableCell>
              </TableRow>
            ))}
            {rows.length > 0 && (
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell />
                <TableCell>Tổng</TableCell>
                <TableCell className="text-right tabular-nums">{totals.orders}</TableCell>
                <TableCell className="text-right tabular-nums">{totals.qty}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(totals.revenue)}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      </section>

      <p className="text-muted-foreground text-xs leading-relaxed">
        Bảng này gộp theo <b>sản phẩm khách đăng ký ở landing</b> (trường của lead) —
        cho biết khách hỏi mua gì, KHÔNG phải thứ thực bán. Ví dụ khách đăng ký “dk3”
        390k nhưng sale up lên Canxi 2.48tr thì đây vẫn ghi “dk3”. Muốn đo <b>bán mã
        nào nhiều nhất</b> xem bảng “Sản phẩm THỰC bán” ở trên.
      </p>

      {/* MỤC 12 — TỒN KHO: danh mục Nhanh + số còn ở kho, đọc từ nhanh_products. */}
      {stockRows.length > 0 && (
        <section className="space-y-2">
          <details className="group">
            <summary className="marker:content-none flex cursor-pointer list-none items-center gap-1.5 select-none">
              <ChevronRight
                className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-open:rotate-90"
                aria-hidden
              />
              <SectionLabel className="cursor-pointer">
                Tồn kho hiện tại · {stockRows.length} mã còn hàng
              </SectionLabel>
            </summary>
            <div className="border-border mt-2 overflow-x-auto rounded-lg border">
              <Table className="min-w-[480px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Mã · Tên sản phẩm</TableHead>
                    <TableHead className="text-right">Giá bán</TableHead>
                    <TableHead className="text-right">Còn kho</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stockRows.map((r) => (
                    <TableRow key={r.code ?? r.name} className="hc-row">
                      <TableCell>
                        <span className="text-muted-foreground font-mono text-xs">
                          {r.code ?? "—"}
                        </span>
                        <span className="ml-2 font-medium">{r.name}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-right tabular-nums">
                        {r.price ? formatMoney(r.price) : "—"}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-medium tabular-nums",
                          (r.remain ?? 0) <= 5 && "text-accent-warm",
                        )}
                      >
                        {r.remain}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
              Tồn kho kho Hương Chất Kids, lấy từ danh mục Nhanh đã đồng bộ
              {stockSyncedAt
                ? ` · cập nhật ${formatDateTime(stockSyncedAt.toISOString())}`
                : ""}
              . Số ≤ 5 tô cam (sắp hết). <b>Chưa tự làm mới</b> — cần nối đường đồng bộ
              danh mục (hạng mục riêng).
            </p>
          </details>
        </section>
      )}
    </div>
  );
}

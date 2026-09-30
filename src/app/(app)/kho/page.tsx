import Link from "next/link";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { Package, PackageSearch, Search, Warehouse } from "lucide-react";
import { db } from "@/db";
import { nhanhProducts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { khoaCuaHang } from "@/lib/nhanh-cred";
import { dongSpSql, slDongSql, tenDongSql } from "@/lib/tien-hang-don";
import { formatDateTime, formatMoney, vnDateString } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Kho · HC CRM" };

/**
 * KHO TỔNG (01/10/2026 — vai trò `kho`, chủ chọn "Đơn + tồn kho, không doanh thu").
 * Hai tab: ĐƠN HÀNG (mã đơn, hàng, COD, hãng VC, trạng thái — KHÔNG tên/SĐT khách, không
 * tổng doanh thu) và TỒN KHO (danh mục Nhanh của cửa hàng job, ít hàng lên trước).
 * Chỉ đọc. Admin/QL cũng mở được để xem như kho thấy.
 */
const TT: Record<string, { nhan: string; mau: string }> = {
  cho_xac_nhan: { nhan: "Chờ xác nhận", mau: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  da_xac_nhan: { nhan: "Đã xác nhận", mau: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  dang_giao: { nhan: "Đang giao", mau: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200" },
  da_giao: { nhan: "Đã giao", mau: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  tra_hang: { nhan: "Hoàn", mau: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200" },
  huy: { nhan: "Huỷ", mau: "bg-muted text-muted-foreground" },
};

const ngayHopLe = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export default async function KhoPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; tu?: string; den?: string; tt?: string; q?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "kho"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const tab = sp.tab === "ton" ? "ton" : "don";
  const q = (sp.q ?? "").trim();

  const homNay = vnDateString();
  const tu = ngayHopLe(sp.tu) ?? vnDateString(new Date(Date.parse(`${homNay}T00:00:00+07:00`) - 6 * 86_400_000));
  const den = ngayHopLe(sp.den) ?? homNay;
  const tt = sp.tt && TT[sp.tt] ? sp.tt : "";

  const href = (o: Record<string, string>) => {
    const p = new URLSearchParams({ tab, tu, den, ...(tt ? { tt } : {}), ...(q ? { q } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/kho?${p}`;
  };

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Warehouse}
        title="Kho · đơn hàng"
        description={`${project.name} · đơn Nhanh và tồn kho — chỉ xem`}
      />
      <nav className="flex gap-1.5" aria-label="Chọn bảng">
        {[
          { k: "don", nhan: "Đơn hàng", Icon: Package },
          { k: "ton", nhan: "Tồn kho", Icon: PackageSearch },
        ].map(({ k, nhan, Icon }) => (
          <Link
            key={k}
            href={href({ tab: k })}
            aria-current={tab === k ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11",
              tab === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden /> {nhan}
          </Link>
        ))}
      </nav>
      {tab === "don" ? (
        <BangDon projectId={project.id} tu={tu} den={den} tt={tt} q={q} href={href} />
      ) : (
        <BangTon projectId={project.id} q={q} tab={tab} />
      )}
    </div>
  );
}

async function BangDon({
  projectId,
  tu,
  den,
  tt,
  q,
  href,
}: {
  projectId: number;
  tu: string;
  den: string;
  tt: string;
  q: string;
  href: (o: Record<string, string>) => string;
}) {
  const khoang = sql`s.created_at >= ${`${tu}T00:00:00+07:00`}::timestamptz and s.created_at < (${`${den}T00:00:00+07:00`}::timestamptz + interval '1 day')`;
  // Khách sỉ sếp giữ riêng — kho không thấy (như mọi báo cáo người không phải admin).
  const pham = sql`s.project_id = ${projectId} and s.is_mock = false and l.wholesale = false and ${khoang}`;
  const tim = q.length >= 2 ? sql`and (s.nhanh_order_id ilike ${`%${q}%`} or exists (select 1 from jsonb_array_elements(${dongSpSql("s")}) p where ${tenDongSql("p")} ilike ${`%${q}%`}))` : sql``;
  const [dem, rows] = await Promise.all([
    db.execute<{ status: string; n: number }>(sql`
      select s.status::text as status, count(*)::int as n
      from shipping_orders s join leads l on l.id = s.lead_id
      where ${pham} ${tim} group by 1`),
    db.execute<{
      id: number;
      ma: string | null;
      luc: string;
      status: string;
      carrier: string | null;
      van_don: string | null;
      cod: string | null;
      hang: string | null;
      sl: string | null;
    }>(sql`
      select s.id, s.nhanh_order_id as ma, s.created_at as luc, s.status::text as status,
             -- Hãng + mã vận đơn: webhook Nhanh gửi trong raw_response.data.carrier (cột carrier thường trống).
             coalesce(nullif(s.carrier, ''), nullif(s.raw_response->'data'->'carrier'->>'name', '')) as carrier,
             nullif(s.raw_response->'data'->'carrier'->>'carrierCode', '') as van_don,
             s.cod_amount as cod,
             (select string_agg(coalesce(${tenDongSql("p")}, p->>'code', p->>'productCode', '?') || ' ×' || ${slDongSql("p")}::int, ' · ')
                from jsonb_array_elements(${dongSpSql("s")}) p) as hang,
             (select sum(${slDongSql("p")}) from jsonb_array_elements(${dongSpSql("s")}) p) as sl
      from shipping_orders s join leads l on l.id = s.lead_id
      where ${pham} ${tim} ${tt ? sql`and s.status = ${tt}` : sql``}
      order by s.created_at desc
      limit 300`),
  ]);
  const soTheo = new Map(dem.rows.map((r) => [r.status, Number(r.n)]));
  const tong = [...soTheo.values()].reduce((a, b) => a + b, 0);

  return (
    <>
      <form method="GET" className="hc-panel flex flex-wrap items-end gap-2 p-2.5">
        <input type="hidden" name="tab" value="don" />
        {tt && <input type="hidden" name="tt" value={tt} />}
        <label className="text-xs font-medium">
          Từ ngày
          <Input type="date" name="tu" defaultValue={tu} className="h-9 w-40 pointer-coarse:h-11" />
        </label>
        <label className="text-xs font-medium">
          Đến ngày
          <Input type="date" name="den" defaultValue={den} className="h-9 w-40 pointer-coarse:h-11" />
        </label>
        <Input
          name="q"
          defaultValue={q}
          placeholder="Mã đơn / tên sản phẩm…"
          className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
        />
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Xem
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Link href={href({ tt: "" })} className={chip(!tt)}>
          Tất cả <span className="tabular-nums opacity-80">{tong.toLocaleString("vi-VN")}</span>
        </Link>
        {Object.entries(TT).map(([k, v]) => (
          <Link key={k} href={href({ tt: k })} className={chip(tt === k)}>
            {v.nhan} <span className="tabular-nums opacity-80">{(soTheo.get(k) ?? 0).toLocaleString("vi-VN")}</span>
          </Link>
        ))}
      </div>
      {rows.rows.length === 0 ? (
        <EmptyState icon={Package} title="Không có đơn" description="Đổi khoảng ngày hoặc bộ lọc." />
      ) : (
        <div className="hc-panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Mã đơn</th>
                <th className="px-3 py-2 font-medium">Lúc lên</th>
                <th className="px-3 py-2 font-medium">Hàng</th>
                <th className="px-3 py-2 text-right font-medium">SL</th>
                <th className="px-3 py-2 text-right font-medium">COD</th>
                <th className="px-3 py-2 font-medium">Hãng VC</th>
                <th className="px-3 py-2 font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.rows.map((r) => (
                <tr key={r.id} className="border-border/60 border-b last:border-0 align-top">
                  <td className="px-3 py-2 font-mono text-xs">{r.ma ?? "—"}</td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap tabular-nums">{formatDateTime(r.luc)}</td>
                  <td className="min-w-56 px-3 py-2">{r.hang ?? <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.sl ? Number(r.sl) : "—"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatMoney(Number(r.cod ?? 0))}</td>
                  <td className="px-3 py-2 text-xs">
                    {r.carrier ?? "—"}
                    {r.van_don && <span className="text-muted-foreground block font-mono">{r.van_don}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TT[r.status]?.mau)}>
                      {TT[r.status]?.nhan ?? r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.rows.length === 300 && (
            <p className="text-muted-foreground border-t px-3 py-2 text-xs">Hiện 300 đơn mới nhất — thu hẹp ngày để xem hết.</p>
          )}
        </div>
      )}
    </>
  );
}

async function BangTon({ projectId, q, tab }: { projectId: number; q: string; tab: string }) {
  const cuaHang = await khoaCuaHang(projectId);
  if (cuaHang == null) {
    return <EmptyState icon={PackageSearch} title="Job chưa cắm Nhanh" description="Chưa có danh mục sản phẩm để xem tồn kho." />;
  }
  const rows = await db
    .select({ id: nhanhProducts.id, code: nhanhProducts.code, name: nhanhProducts.name, remain: nhanhProducts.remain, price: nhanhProducts.price })
    .from(nhanhProducts)
    .where(
      and(
        eq(nhanhProducts.businessId, cuaHang),
        eq(nhanhProducts.active, true),
        q.length >= 2 ? or(ilike(nhanhProducts.name, `%${q}%`), ilike(nhanhProducts.code, `%${q}%`)) : undefined,
      ),
    )
    // Hết/ít hàng lên đầu — việc kho cần làm trước.
    .orderBy(sql`coalesce(${nhanhProducts.remain}, 0)`, asc(nhanhProducts.name))
    .limit(1000);
  const het = rows.filter((r) => (r.remain ?? 0) <= 0).length;

  return (
    <>
      <form method="GET" className="hc-panel flex flex-wrap items-center gap-2 p-2.5">
        <input type="hidden" name="tab" value={tab} />
        <Input name="q" defaultValue={q} placeholder="Tên / mã sản phẩm…" className="h-9 min-w-0 flex-1 pointer-coarse:h-11" />
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Tìm
        </Button>
      </form>
      <p className="text-muted-foreground text-xs">
        {rows.length.toLocaleString("vi-VN")} sản phẩm · <b className="text-destructive">{het}</b> hết hàng · số tồn theo kho
        đã chọn của cửa hàng Nhanh, cập nhật mỗi đêm.
      </p>
      <div className="hc-panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground border-b text-left text-xs">
            <tr>
              <th className="px-3 py-2 font-medium">Sản phẩm</th>
              <th className="px-3 py-2 font-medium">Mã</th>
              <th className="px-3 py-2 text-right font-medium">Tồn</th>
              <th className="px-3 py-2 text-right font-medium">Giá bán</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-border/60 border-b last:border-0">
                <td className="px-3 py-1.5">{r.name}</td>
                <td className="text-muted-foreground px-3 py-1.5 font-mono text-xs">{r.code ?? ""}</td>
                <td
                  className={cn(
                    "px-3 py-1.5 text-right font-semibold tabular-nums",
                    (r.remain ?? 0) <= 0 ? "text-destructive" : (r.remain ?? 0) < 10 ? "text-amber-600" : "",
                  )}
                >
                  {r.remain ?? "—"}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.price != null ? formatMoney(Number(r.price)) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function chip(dang: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-11 ${
    dang ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
  }`;
}

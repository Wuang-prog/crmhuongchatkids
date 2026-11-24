import Link from "next/link";
import { sql } from "drizzle-orm";
import { Ban, PackageSearch, PackageX, Percent, Search, Truck, Undo2 } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { dongSpSql, slDongSql, tenDongSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { KyLocForm } from "@/components/ky-loc-form";
import { StatTile } from "@/components/stat-tile";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { docSoHien, HienThem } from "@/components/hien-them";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";

export const metadata = { title: "Đơn hoàn / huỷ · Hương Chất Kids - CRM" };

/**
 * ĐƠN HOÀN / HUỶ (24/11/2026 — chủ: "1 tab đơn hoàn/ hủy ở mục vận hành để theo dõi các đơn đó").
 * Nhóm CRM `huy` / `tra_hang` (webhook Nhanh + cron đồng bộ). Kỳ lọc theo NGÀY LÊN ĐƠN như Tình trạng đơn.
 * Mã Nhanh (lib/nhanh-trang-thai.ts): hoàn = 61 Thất bại · 71 Đang chuyển hoàn · 74 Xác nhận hoàn · 72 Đã chuyển hoàn;
 * huỷ = 58 Hãng VC huỷ · 63 Khách huỷ · 64 Hệ thống huỷ · 68 Hết hàng.
 * "Hàng chưa về kho" = 61 / 71 / 74 — đơn cần theo dõi tới khi Nhanh báo Đã chuyển hoàn (72).
 * Phí VC mất = carrier.shipFee của đơn hoàn (hãng vẫn thu phí chiều đi).
 * 24/11/2026 — chủ: "tất cả tài khoản đều có thể truy cập". Admin / QL / kế toán / kho / marketing
 * xem cả job; đội bán (sale, resale, cskh, sale_page) chỉ đơn của mình (dkDonCuaNguoi như Tình trạng đơn).
 * Kho + marketing KHÔNG thấy tên / SĐT khách; kho KHÔNG thấy tiền.
 */
const MA_HOAN = [61, 71, 74, 72];
const MA_HUY = [58, 63, 64, 68];
const MA_CHUA_VE = [61, 71, 74];
const NHOM: Record<string, string> = { huy: "Huỷ", tra_hang: "Hoàn" };

export default async function DonHoanHuyPage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; nhom?: string; ma?: string; q?: string; ns?: string; n?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page", "ke_toan", "kho", "marketing"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const nhom = sp.nhom === "huy" || sp.nhom === "tra_hang" || sp.nhom === "chua_ve" ? sp.nhom : "";
  const ma = sp.ma && [...MA_HOAN, ...MA_HUY].includes(Number(sp.ma)) ? Number(sp.ma) : null;
  const q = (sp.q ?? "").trim();
  const soHien = docSoHien(sp.n);

  const xemHet = ["admin", "ql", "ke_toan", "kho", "marketing"].includes(user.role);
  const anKhach = user.role === "kho" || user.role === "marketing";
  const anTien = user.role === "kho";
  const xemChiTiet = ["admin", "ql", "sale_page", "resale", "cskh"].includes(user.role); // = quyền /tinh-trang-don/[id]
  const ds = await docNhanSuBanHang(project.id);
  const dong = xemHet ? ds.find((d) => d.id === Number(sp.ns)) : undefined;
  const dongMinh = ds.find((d) => d.userId === user.id);
  const cuaAi = !xemHet
    ? dkDonCuaNguoi(dongMinh ? [dongMinh] : [], "s", user.id)
    : dong
      ? dkDonCuaNguoi([dong], "s")
      : sql`true`;
  const anSi = canSeeWholesale(user) ? sql`` : sql`and coalesce(l.wholesale, false) = false`;
  const timSo = q.replace(/[\s.\-#()]/g, "").replace(/^\+?84(?=\d{9}$)/, "0");
  const timTheo = /^\d+$/.test(timSo) ? timSo : q;
  const dangTim = timTheo.length >= 2;
  const tim = !dangTim
    ? sql``
    : anKhach
      ? sql`and s.nhanh_order_id ilike ${`%${timTheo}%`}`
      : sql`and (s.nhanh_order_id ilike ${`%${timTheo}%`} or s.customer_mobile ilike ${`%${timTheo}%`} or s.customer_name ilike ${`%${timTheo}%`})`;
  const khoang = dangTim ? sql`` : sql`and s.created_at >= ${ky.from} and s.created_at <= ${ky.to}`;
  // Phạm vi chung (mọi trạng thái) — để tính tỷ lệ huỷ / hoàn trên tổng đơn kỳ.
  const pham = sql`s.project_id = ${project.id} and s.is_mock = false and s.nhanh_order_id is not null
    ${khoang} and ${cuaAi} ${anSi} ${tim}`;
  const hoanHuy = sql`s.status in ('huy', 'tra_hang')`;
  const locDs =
    ma != null
      ? sql`and s.nhanh_trang_thai = ${ma}`
      : nhom === "chua_ve"
        ? sql`and s.nhanh_trang_thai in (61, 71, 74)`
        : nhom
          ? sql`and s.status = ${nhom}`
          : sql``;
  const phiVc = sql`coalesce(nullif(regexp_replace(coalesce(s.raw_response->'carrier'->>'shipFee', ''), '[^0-9]', '', 'g'), '')::bigint, 0)`;

  const [tongKy, dem, theoNv, rows] = await Promise.all([
    db.execute<{ n: number }>(sql`
      select count(*)::int as n from shipping_orders s left join leads l on l.id = s.lead_id where ${pham}`),
    db.execute<{ status: string; ma: number | null; n: number; tien: string; phi: string }>(sql`
      select s.status::text as status, s.nhanh_trang_thai as ma, count(*)::int as n,
             coalesce(sum(${tienHangDonSql("s")}), 0)::bigint as tien,
             coalesce(sum(case when s.status = 'tra_hang' then ${phiVc} else 0 end), 0)::bigint as phi
      from shipping_orders s left join leads l on l.id = s.lead_id
      where ${pham} and ${hoanHuy} group by 1, 2`),
    db.execute<{ nv: string; tong: number; huy: number; hoan: number }>(sql`
      select coalesce(u.display_name, nullif(s.raw_response->'info'->>'saleName', ''), 'Chưa rõ') as nv,
             count(*)::int as tong,
             count(*) filter (where s.status = 'huy')::int as huy,
             count(*) filter (where s.status = 'tra_hang')::int as hoan
      from shipping_orders s left join leads l on l.id = s.lead_id left join users u on u.id = s.created_by
      where ${pham} group by 1
      having count(*) filter (where s.status in ('huy', 'tra_hang')) > 0
      order by count(*) filter (where s.status in ('huy', 'tra_hang')) desc, 1 limit 30`),
    db.execute<{
      id: number;
      lead_id: number;
      ma: string;
      luc: string;
      status: string;
      ma_nhanh: number | null;
      ten: string;
      sdt: string;
      tien: string;
      phi: string;
      carrier: string | null;
      van_don: string | null;
      hang: string | null;
      ghi_chu: string | null;
      cap_nhat: string | null;
      nv: string | null;
    }>(sql`
      select s.id, s.lead_id, s.nhanh_order_id as ma, s.created_at as luc, s.status::text as status, s.nhanh_trang_thai as ma_nhanh,
             s.customer_name as ten, s.customer_mobile as sdt, ${tienHangDonSql("s")}::bigint as tien,
             case when s.status = 'tra_hang' then ${phiVc} else 0 end as phi,
             coalesce(nullif(s.carrier, ''), nullif(s.raw_response->'carrier'->>'name', ''), nullif(s.raw_response->'data'->'carrier'->>'name', '')) as carrier,
             coalesce(nullif(s.raw_response->'carrier'->>'carrierCode', ''), nullif(s.raw_response->'data'->'carrier'->>'carrierCode', '')) as van_don,
             (select string_agg(coalesce(${tenDongSql("p")}, '?') || ' ×' || ${slDongSql("p")}::int, ' · ')
                from jsonb_array_elements(${dongSpSql("s")}) p) as hang,
             nullif(s.raw_response->'info'->>'privateDescription', '') as ghi_chu,
             case when s.raw_response->'info'->>'updatedAt' ~ '^[0-9]{9,11}$' then to_timestamp((s.raw_response->'info'->>'updatedAt')::bigint) end as cap_nhat,
             coalesce(u.display_name, nullif(s.raw_response->'info'->>'saleName', '')) as nv
      from shipping_orders s left join leads l on l.id = s.lead_id
      left join users u on u.id = s.created_by
      where ${pham} and ${hoanHuy} ${locDs}
      order by s.created_at desc
      limit ${soHien}`),
  ]);

  const tong = Number(tongKy.rows[0]?.n ?? 0);
  const cong = (f: (r: (typeof dem.rows)[number]) => boolean) => {
    const x = dem.rows.filter(f);
    return { n: x.reduce((a, r) => a + Number(r.n), 0), tien: x.reduce((a, r) => a + Number(r.tien), 0), phi: x.reduce((a, r) => a + Number(r.phi), 0) };
  };
  const huy = cong((r) => r.status === "huy");
  const hoan = cong((r) => r.status === "tra_hang");
  const chuaVe = cong((r) => r.ma != null && MA_CHUA_VE.includes(Number(r.ma)));
  const soMa = new Map<number, number>();
  for (const r of dem.rows) if (r.ma != null) soMa.set(Number(r.ma), (soMa.get(Number(r.ma)) ?? 0) + Number(r.n));
  const tongLoc =
    ma != null ? (soMa.get(ma) ?? 0) : nhom === "chua_ve" ? chuaVe.n : nhom === "huy" ? huy.n : nhom === "tra_hang" ? hoan.n : huy.n + hoan.n;
  const pct = (a: number) => (tong ? `${((a / tong) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` : "—");

  const href = (o: Record<string, string>) => {
    const p = new URLSearchParams({
      ky: ky.kieu,
      v: ky.giaTri,
      ...(nhom ? { nhom } : {}),
      ...(ma != null ? { ma: String(ma) } : {}),
      ...(q ? { q } : {}),
      ...(dong ? { ns: String(dong.id) } : {}),
      ...o,
    });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/don-hoan-huy?${p}`;
  };

  return (
    <div className="space-y-3">
      <PageHeader
        icon={PackageX}
        title="Đơn hoàn / huỷ"
        description={`${project.name} · ${!xemHet ? "đơn của tôi" : (dong?.ten ?? "mọi người")} · ${dangTim ? `tìm “${q}” trong mọi thời gian` : `${ky.nhan} (theo ngày lên đơn)`} · trạng thái Nhanh gửi về`}
      />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile icon={Ban} tone="muted" label="Đơn huỷ" value={huy.n.toLocaleString("vi-VN")} sub={`${pct(huy.n)} tổng đơn${anTien ? "" : ` · ${formatMoney(huy.tien)}`}`} />
        <StatTile icon={Undo2} tone="red" label="Đơn hoàn" value={hoan.n.toLocaleString("vi-VN")} sub={`${pct(hoan.n)} tổng đơn${anTien ? "" : ` · ${formatMoney(hoan.tien)}`}`} />
        <StatTile icon={Truck} tone="amber" label="Hàng hoàn chưa về kho" value={chuaVe.n.toLocaleString("vi-VN")} sub="Thất bại · đang chuyển hoàn · xác nhận hoàn" />
        <StatTile
          icon={Percent}
          label="Tỷ lệ huỷ + hoàn"
          value={pct(huy.n + hoan.n)}
          sub={`${(huy.n + hoan.n).toLocaleString("vi-VN")}/${tong.toLocaleString("vi-VN")} đơn${anTien ? "" : ` · phí VC đơn hoàn ${formatMoney(hoan.phi)}`}`}
        />
      </div>

      <form method="GET" className="flex flex-wrap gap-2">
        <input type="hidden" name="ky" value={ky.kieu} />
        <input type="hidden" name="v" value={ky.giaTri} />
        {nhom && <input type="hidden" name="nhom" value={nhom} />}
        {ma != null && <input type="hidden" name="ma" value={ma} />}
        <Input
          type="search"
          enterKeyHint="search"
          name="q"
          defaultValue={q}
          aria-label={anKhach ? "Tìm theo mã đơn" : "Tìm đơn theo mã đơn, tên hoặc SĐT khách"}
          placeholder={anKhach ? "Mã đơn…" : "Mã đơn / tên / SĐT khách…"}
          className="h-9 min-w-[60%] flex-1 pointer-coarse:h-11"
        />
        {xemHet && (
        <select
          name="ns"
          defaultValue={dong ? String(dong.id) : ""}
          aria-label="Lọc theo nhân viên"
          className="border-input bg-card h-9 min-w-40 flex-1 rounded-lg border px-2 text-sm sm:flex-none pointer-coarse:h-11"
        >
          <option value="">Mọi nhân viên</option>
          {ds
            .filter((d) => d.dangLam)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.ten} · {d.nhom === "sale" ? "Sale" : "CSKH"}
              </option>
            ))}
        </select>
        )}
        <Button type="submit" size="sm" variant="outline" className="pointer-coarse:h-11">
          <Search className="size-4" /> Tìm / lọc
        </Button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        <Link href={href({ nhom: "", ma: "" })} className={chip(!nhom && ma == null)}>
          Tất cả <span className="tabular-nums opacity-80">{(huy.n + hoan.n).toLocaleString("vi-VN")}</span>
        </Link>
        <Link href={href({ nhom: "chua_ve", ma: "" })} className={chip(nhom === "chua_ve" && ma == null)}>
          Chưa về kho <span className="tabular-nums opacity-80">{chuaVe.n.toLocaleString("vi-VN")}</span>
        </Link>
        <Link href={href({ nhom: "tra_hang", ma: "" })} className={chip(nhom === "tra_hang" && ma == null)}>
          Hoàn <span className="tabular-nums opacity-80">{hoan.n.toLocaleString("vi-VN")}</span>
        </Link>
        <Link href={href({ nhom: "huy", ma: "" })} className={chip(nhom === "huy" && ma == null)}>
          Huỷ <span className="tabular-nums opacity-80">{huy.n.toLocaleString("vi-VN")}</span>
        </Link>
        <span className="bg-border mx-1 w-px self-stretch" aria-hidden />
        {[...MA_HOAN, ...MA_HUY]
          .filter((m) => soMa.has(m))
          .map((m) => (
            <Link key={m} href={href({ ma: String(m), nhom: "" })} className={chip(ma === m)}>
              {tenTrangThaiNhanh(m)} <span className="tabular-nums opacity-80">{(soMa.get(m) ?? 0).toLocaleString("vi-VN")}</span>
            </Link>
          ))}
      </div>

      {xemHet && theoNv.rows.length > 0 && !dong && (
        <details className="hc-panel p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Theo nhân viên lên đơn · {theoNv.rows.length} người</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[420px] text-xs">
              <thead className="text-muted-foreground text-left">
                <tr>
                  <th className="py-1 pr-2 font-medium">Nhân viên</th>
                  <th className="py-1 pr-2 text-right font-medium">Tổng đơn</th>
                  <th className="py-1 pr-2 text-right font-medium">Huỷ</th>
                  <th className="py-1 pr-2 text-right font-medium">Hoàn</th>
                  <th className="py-1 text-right font-medium">Tỷ lệ huỷ + hoàn</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {theoNv.rows.map((r) => (
                  <tr key={r.nv} className="border-border/60 border-t">
                    <td className="py-1 pr-2">{r.nv}</td>
                    <td className="py-1 pr-2 text-right">{r.tong}</td>
                    <td className="py-1 pr-2 text-right">{r.huy}</td>
                    <td className="py-1 pr-2 text-right">{r.hoan}</td>
                    <td className="py-1 text-right font-semibold">
                      {((100 * (Number(r.huy) + Number(r.hoan))) / Math.max(1, Number(r.tong))).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {rows.rows.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Không có đơn hoàn / huỷ" description="Đổi kỳ lọc, nhân viên hoặc trạng thái." />
      ) : (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
          {rows.rows.map((r) => {
            const chuaVeKho = r.ma_nhanh != null && MA_CHUA_VE.includes(Number(r.ma_nhanh));
            return (
              <li key={r.id} className={cn("hc-panel space-y-1 p-3 text-sm", chuaVeKho && "ring-1 ring-amber-400/50")}>
                <div className="flex items-center gap-2">
                  {xemChiTiet ? (
                    <Link href={`/tinh-trang-don/${r.id}`} className="text-primary font-mono text-xs hover:underline" title="Xem chi tiết đơn như trên Nhanh">
                      #{r.ma} · chi tiết
                    </Link>
                  ) : (
                    <span className="font-mono text-xs">#{r.ma}</span>
                  )}
                  <span
                    className={cn(
                      "ml-auto rounded-full px-2 py-0.5 text-xs font-semibold",
                      r.status === "tra_hang"
                        ? "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {tenTrangThaiNhanh(r.ma_nhanh) ?? NHOM[r.status] ?? r.status}
                  </span>
                </div>
                {anKhach ? null : user.role === "ke_toan" ? (
                  <p className="font-medium">
                    {r.ten} · <span className="font-normal tabular-nums">{r.sdt}</span>
                  </p>
                ) : (
                  <Link href={`/khach-hang/${r.lead_id}`} className="block font-medium hover:underline">
                    {r.ten} · <span className="font-normal tabular-nums">{r.sdt}</span>
                  </Link>
                )}
                {r.nv && <p className="text-muted-foreground text-xs">NV: {r.nv}</p>}
                <p className="text-muted-foreground line-clamp-2 text-xs">{r.hang ?? "—"}</p>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                  {!anTien && <span className="font-semibold tabular-nums">Tiền hàng {formatMoney(Number(r.tien ?? 0))}</span>}
                  {!anTien && Number(r.phi) > 0 && <span className="tabular-nums text-rose-600 dark:text-rose-300">Phí VC {formatMoney(Number(r.phi))}</span>}
                  <span className="text-muted-foreground">
                    {r.carrier ?? "Chưa có hãng"}
                    {r.van_don ? ` · ${r.van_don}` : ""}
                  </span>
                </p>
                {r.ghi_chu && <p className="text-muted-foreground line-clamp-2 text-[11px] italic">Ghi chú: {r.ghi_chu}</p>}
                <p className="text-muted-foreground text-[11px] tabular-nums">
                  Lên {formatDateTime(r.luc)}
                  {r.cap_nhat ? ` · Nhanh cập nhật ${formatDateTime(r.cap_nhat)}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <HienThem dangHien={soHien} tong={tongLoc} href={(n) => href({ n: String(n) })} />
    </div>
  );
}

function chip(dang: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-11 ${
    dang ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
  }`;
}

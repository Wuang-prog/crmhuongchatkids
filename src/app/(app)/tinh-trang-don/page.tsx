import Link from "next/link";
import { sql } from "drizzle-orm";
import { Download, PackageSearch, Search, Truck } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy } from "@/lib/ky-loc";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { dongSpSql, slDongSql, tenDongSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";
import { formatDateTime, formatMoney, vnDateString } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { KyLocForm } from "@/components/ky-loc-form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { docSoHien, HienThem } from "@/components/hien-them";
import { tenTrangThaiNhanh, THU_TU_TRANG_THAI_NHANH } from "@/lib/nhanh-trang-thai";

export const metadata = { title: "Tình trạng đơn · Hương Chất Kids - CRM" };

/**
 * TÌNH TRẠNG ĐƠN (01/10/2026 — chủ: "Sale xem được các đơn hàng của mình đang ở tình trạng
 * thế nào, lấy dữ liệu từ Nhanh đẩy về"). Trạng thái = `shipping_orders.status`, do webhook
 * Nhanh + cron đồng bộ 2h/lần cập nhật. Đơn "của mình" theo đúng luật tính doanh số
 * (dkDonCuaNguoi). Hiện MỌI trạng thái, kể cả huỷ / hoàn.
 *
 * 10/10/2026 — KHỚP NHANH (chủ: "tình trạng đơn hàng vẫn đang chưa khớp với dữ liệu trên nhanh"):
 * nhãn + bộ lọc theo MÃ trạng thái gốc Nhanh (`nhanh_trang_thai`, 18 mã — lib/nhanh-trang-thai.ts),
 * màu theo nhóm CRM. Đơn cũ chưa có mã thì hiện theo nhóm CRM.
 *
 * 02/10/2026 — ADMIN / QL: TOÀN BỘ đơn của job (chủ: "thêm chức năng tình trạng đơn toàn bộ
 * các đơn hàng") — có trên menu Vận hành, lọc theo nhân viên, hiện người lên đơn, tải Excel.
 */
const TT: Record<string, { nhan: string; mau: string }> = {
  cho_xac_nhan: { nhan: "Chờ xác nhận", mau: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  da_xac_nhan: { nhan: "Đã xác nhận", mau: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  dang_giao: { nhan: "Đang giao", mau: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200" },
  da_giao: { nhan: "Đã giao", mau: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  tra_hang: { nhan: "Hoàn", mau: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200" },
  huy: { nhan: "Huỷ", mau: "bg-muted text-muted-foreground" },
};

export default async function TinhTrangDonPage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string; tt?: string; ma?: string; q?: string; ns?: string; n?: string }>;
}) {
  const user = await requireUser();
  // 02/10/2026 — + CSKH (resale, CSKH page): đơn của chính mình.
  requireRolePage(user, ["admin", "ql", "sale_page", "resale", "cskh"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const tt = sp.tt && TT[sp.tt] ? sp.tt : "";
  // Lọc theo mã Nhanh (ưu tiên) — "ma=40" = Đã đóng gói.
  const ma = sp.ma && tenTrangThaiNhanh(Number(sp.ma)) ? Number(sp.ma) : null;
  const q = (sp.q ?? "").trim();
  // Ẩn / hiện (19/10/2026): mặc định 50 đơn, "Hiện thêm" qua ?n= (components/hien-them.tsx).
  const soHien = docSoHien(sp.n);
  const quanLy = user.role === "admin" || user.role === "ql";

  const ds = await docNhanSuBanHang(project.id);
  const dong = quanLy ? ds.find((d) => d.id === Number(sp.ns)) : ds.find((d) => d.userId === user.id);
  // Sale page: đơn của mình (chưa nối bảng nhân sự → đơn tự lên từ CRM). Quản lý: mọi đơn
  // hoặc của người đang chọn.
  const cuaAi = quanLy && !dong ? sql`true` : dkDonCuaNguoi(dong ? [dong] : [], "s", quanLy ? undefined : user.id);
  const anSi = canSeeWholesale(user) ? sql`` : sql`and coalesce(l.wholesale, false) = false`;
  // 04/11/2026 — chủ: "bản mobile không thấy công cụ tìm kiếm theo SĐT hoặc mã đơn".
  // Gõ đúng như đang thấy trên màn hình vẫn phải ra: "#877825068", "0358 447 544", "+84358447544".
  const timSo = q.replace(/[\s.\-#()]/g, "").replace(/^\+?84(?=\d{9}$)/, "0");
  const timTheo = /^\d+$/.test(timSo) ? timSo : q;
  const dangTim = timTheo.length >= 2;
  const tim = dangTim
    ? sql`and (s.nhanh_order_id ilike ${`%${timTheo}%`} or s.customer_mobile ilike ${`%${timTheo}%`} or s.customer_name ilike ${`%${timTheo}%`})`
    : sql``;
  // Đang tìm thì tìm MỌI THỜI GIAN: tra đơn tháng trước mà vẫn đang chọn tháng này thì trước đây ra 0 đơn, tưởng không có.
  const khoang = dangTim ? sql`` : sql`and s.created_at >= ${ky.from} and s.created_at <= ${ky.to}`;
  const pham = sql`s.project_id = ${project.id} and s.is_mock = false and s.nhanh_order_id is not null
    ${khoang} and ${cuaAi} ${anSi} ${tim}`;

  const [dem, rows] = await Promise.all([
    db.execute<{ ma: number | null; status: string; n: number }>(sql`
      select s.nhanh_trang_thai as ma, s.status::text as status, count(*)::int as n
      from shipping_orders s left join leads l on l.id = s.lead_id where ${pham} group by 1, 2`),
    db.execute<{
      id: number;
      lead_id: number;
      ma: string;
      luc: string;
      status: string;
      ma_nhanh: number | null;
      ten: string;
      sdt: string;
      cod: string | null;
      carrier: string | null;
      van_don: string | null;
      hang: string | null;
      xac_nhan: string | null;
      gui_di: string | null;
      nv: string | null;
    }>(sql`
      select s.id, s.lead_id, s.nhanh_order_id as ma, s.created_at as luc, s.status::text as status, s.nhanh_trang_thai as ma_nhanh,
             s.customer_name as ten, s.customer_mobile as sdt, s.cod_amount as cod,
             coalesce(nullif(s.carrier, ''), nullif(s.raw_response->'data'->'carrier'->>'name', '')) as carrier,
             coalesce(nullif(s.raw_response->'carrier'->>'carrierCode', ''), nullif(s.raw_response->'data'->'carrier'->>'carrierCode', '')) as van_don,
             (select string_agg(coalesce(${tenDongSql("p")}, '?') || ' ×' || ${slDongSql("p")}::int, ' · ')
                from jsonb_array_elements(${dongSpSql("s")}) p) as hang,
             s.confirmed_at as xac_nhan, s.shipped_at as gui_di,
             coalesce(u.display_name, nullif(s.raw_response->'info'->>'saleName', '')) as nv
      from shipping_orders s left join leads l on l.id = s.lead_id
      left join users u on u.id = s.created_by
      where ${pham} ${ma != null ? sql`and s.nhanh_trang_thai = ${ma}` : tt ? sql`and s.status = ${tt} and s.nhanh_trang_thai is null` : sql``}
      order by s.created_at desc
      limit ${soHien}`),
  ]);
  // Đếm theo mã Nhanh; đơn chưa có mã gom theo nhóm CRM.
  const soMa = new Map<number, number>();
  const soNhom = new Map<string, number>();
  for (const r of dem.rows) {
    if (r.ma != null && tenTrangThaiNhanh(Number(r.ma))) soMa.set(Number(r.ma), (soMa.get(Number(r.ma)) ?? 0) + Number(r.n));
    else soNhom.set(r.status, (soNhom.get(r.status) ?? 0) + Number(r.n));
  }
  const tong = dem.rows.reduce((a, r) => a + Number(r.n), 0);
  const tongLoc = ma != null ? (soMa.get(ma) ?? 0) : tt ? (soNhom.get(tt) ?? 0) : tong;
  const href = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ky: ky.kieu, v: ky.giaTri, ...(tt ? { tt } : {}), ...(ma != null ? { ma: String(ma) } : {}), ...(q ? { q } : {}), ...(dong && quanLy ? { ns: String(dong.id) } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/tinh-trang-don?${p}`;
  };

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Truck}
        title="Tình trạng đơn"
        description={`${project.name} · ${quanLy ? (dong?.ten ?? "mọi người") : "đơn của bạn"} · ${dangTim ? `tìm “${q}” trong mọi thời gian` : ky.nhan} · trạng thái Nhanh gửi về`}
      />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />
      <form method="GET" className="flex flex-wrap gap-2">
        <input type="hidden" name="ky" value={ky.kieu} />
        <input type="hidden" name="v" value={ky.giaTri} />
        {tt && <input type="hidden" name="tt" value={tt} />}
        {ma != null && <input type="hidden" name="ma" value={ma} />}
        {/* Ô tìm + nút Tìm chiếm cả hàng đầu trên điện thoại; ô nhân viên + Excel xuống hàng dưới. */}
        <Input
          type="search"
          enterKeyHint="search"
          name="q"
          defaultValue={q}
          aria-label="Tìm đơn theo mã đơn, tên hoặc SĐT khách"
          placeholder="Mã đơn / tên / SĐT khách…"
          className="h-9 min-w-[60%] flex-1 pointer-coarse:h-11"
        />
        <Button type="submit" size="sm" variant="outline" className="pointer-coarse:h-11">
          <Search className="size-4" /> Tìm
        </Button>
        {quanLy && (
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
        {quanLy && (
          <Button type="submit" size="sm" variant="outline" className="pointer-coarse:h-11">
            Lọc
          </Button>
        )}
        {quanLy && (
          <a
            href={`/api/export/don-hang?project=${project.id}&period=custom&from=${vnDateString(ky.from)}&to=${vnDateString(ky.to)}`}
            className="border-input bg-card hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium pointer-coarse:h-11"
          >
            <Download className="size-4" aria-hidden /> Excel
          </a>
        )}
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Link href={href({ tt: "", ma: "" })} className={chip(!tt && ma == null)}>
          Tất cả <span className="tabular-nums opacity-80">{tong.toLocaleString("vi-VN")}</span>
        </Link>
        {THU_TU_TRANG_THAI_NHANH.filter((m) => soMa.has(m)).map((m) => (
          <Link key={m} href={href({ ma: String(m), tt: "" })} className={chip(ma === m)}>
            {tenTrangThaiNhanh(m)} <span className="tabular-nums opacity-80">{(soMa.get(m) ?? 0).toLocaleString("vi-VN")}</span>
          </Link>
        ))}
        {Object.entries(TT)
          .filter(([k]) => soNhom.has(k))
          .map(([k, v]) => (
            <Link key={k} href={href({ tt: k, ma: "" })} className={chip(tt === k && ma == null)} title="Đơn cũ chưa đọc được mã trạng thái Nhanh — hiện theo nhóm CRM">
              {v.nhan} (cũ) <span className="tabular-nums opacity-80">{(soNhom.get(k) ?? 0).toLocaleString("vi-VN")}</span>
            </Link>
          ))}
      </div>

      {rows.rows.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Không có đơn" description="Đổi kỳ lọc hoặc trạng thái." />
      ) : (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
          {rows.rows.map((r) => (
            <li key={r.id} className="hc-panel space-y-1 p-3 text-sm">
              <div className="flex items-center gap-2">
                <Link href={`/tinh-trang-don/${r.id}`} className="text-primary font-mono text-xs hover:underline" title="Xem chi tiết đơn như trên Nhanh">
                  #{r.ma} · chi tiết
                </Link>
                <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-semibold", TT[r.status]?.mau)}>
                  {tenTrangThaiNhanh(r.ma_nhanh) ?? TT[r.status]?.nhan ?? r.status}
                </span>
              </div>
              <Link href={`/khach-hang/${r.lead_id}`} className="block font-medium hover:underline">
                {r.ten} · <span className="font-normal tabular-nums">{r.sdt}</span>
              </Link>
              {quanLy && r.nv && <p className="text-muted-foreground text-xs">NV: {r.nv}</p>}
              <p className="text-muted-foreground line-clamp-2 text-xs">{r.hang ?? "—"}</p>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                <span className="font-semibold tabular-nums">COD {formatMoney(Number(r.cod ?? 0))}</span>
                <span className="text-muted-foreground">
                  {r.carrier ?? "Chưa có hãng"}
                  {r.van_don ? ` · ${r.van_don}` : ""}
                </span>
              </p>
              <p className="text-muted-foreground text-[11px] tabular-nums">
                Lên {formatDateTime(r.luc)}
                {r.xac_nhan ? ` · xác nhận ${formatDateTime(r.xac_nhan)}` : ""}
                {r.gui_di ? ` · gửi đi ${formatDateTime(r.gui_di)}` : ""}
              </p>
            </li>
          ))}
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

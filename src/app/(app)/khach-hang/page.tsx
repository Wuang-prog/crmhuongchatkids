import Link from "next/link";
import { and, count, desc, eq, ilike, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { IdCard, Search, SearchX } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject, nguoiXemTraCuu } from "@/lib/scope";
import { hideWholesaleCond } from "@/lib/wholesale";
import { HANG_KHACH_LOC, HANG_META, isHangKhach, type HangKhach } from "@/lib/hang-khach";
import { thongKeMuaTheoLead } from "@/lib/ho-so-khach";
import { xemToanBoDon } from "@/lib/pham-vi-don";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/lib/status-meta";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
import { NoProject } from "@/components/no-project";
import { Pagination } from "@/components/pagination";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CreateLeadDialog } from "@/app/(app)/leads/create-lead-dialog";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";
import { Clock, Crown, Download, Filter, Gem, Sprout, UserRoundCheck, UserX } from "lucide-react";
import { dkLocNhanh, docLocNhanh, NGAY_LAU_CHAM, type LocNhanh } from "@/lib/loc-nhanh-khach";
import { s9KhachCuaToi, S9_LEADS } from "@/lib/khach-cua-toi";
import { hangHieuLuc, khoangHangTv, timHangTv, type HangTv } from "@/lib/hang-thanh-vien";
import { layDsHangTv, tongHieuLucSql } from "@/lib/hang-thanh-vien-db";
import { MAU_TV } from "@/lib/mau-hang-tv";
import { cn } from "@/lib/utils";
import { laDoiBan } from "@/lib/vai-tro";
import { locKhachLamViec } from "@/lib/khach-an";

export const metadata = { title: "Thông tin khách hàng · Hương Chất Kids - CRM" };

const PAGE_SIZE = 30;

/**
 * DANH SÁCH VÀO HỒ SƠ 360 (18/09/2026). Khác /leads (bảng làm việc của QL: lọc trạng
 * thái, chia số, thu hồi): màn này xếp theo GIÁ TRỊ KHÁCH — VIP trước — để QL/CSKH
 * chọn ai đáng xem kỹ. Sale/CSKH chỉ thấy khách của mình.
 */
export default async function KhachHangListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; hang?: string; tv?: string; page?: string; an?: string; kho?: string; xep?: string; cua?: string; loc?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  // HẠNG KHÁCH (cột cache) tính trên MỌI đơn của khách — người không phải admin lọc/sắp/đếm
  // theo nó là đọc gián tiếp lịch sử mua của người khác (28/09/2026). Chỉ admin dùng.
  const xemHet = xemToanBoDon(user);
  // 02/10/2026 — đội bán cũng lọc/sắp theo hạng khách ("giống như admin").
  const xemHang = xemHet || laDoiBan(user.role);
  const hang = xemHang && isHangKhach(sp.hang) ? sp.hang : "";
  // HẠNG THÀNH VIÊN (Silver/Gold/Diamond theo tổng đã mua — 30/09/2026). Khác "hạng khách"
  // ở trên: nhãn này mọi người đều thấy trên thẻ khách (để áp giảm giá) nên ai cũng lọc
  // được — phạm vi khách vẫn theo quyền (conds).
  const dsHangTv = await layDsHangTv();
  const tvHang = timHangTv(sp.tv, dsHangTv);
  const tv = tvHang?.khoa ?? "";
  const page = Math.max(1, Number(sp.page) || 1);
  // LỌC NHANH (02/12/2026, lib/loc-nhanh-khach.ts): lâu chưa được chăm / không phản hồi.
  const loc = docLocNhanh(sp.loc);

  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const conds: SQL[] = [eq(leads.projectId, project.id)];
  // KHÁCH ĐÃ ẨN (01/10/2026): chỉ admin xem, ở mục "Đã ẩn" (?an=1) — để khôi phục.
  const xemAn = user.role === "admin" && sp.an === "1";
  const anSi = xemAn ? and(hideWholesaleCond(user) ?? sql`true`, isNotNull(leads.anLuc)) : locKhachLamViec(user, { gomKhoLoai: true });
  if (anSi) conds.push(anSi);
  // KHO LOẠI (08/11/2026): mục riêng ?kho=1 — khách không còn nhu cầu, ai tra cứu được khách đều xem.
  const xemKho = !xemAn && sp.kho === "1";
  if (xemKho) conds.push(isNotNull(leads.khoLoaiLuc));
  // 01/10/2026 — sale/resale TRA CỨU được MỌI khách của job (chỉ đọc — hồ sơ tự ẩn nút làm
  // việc với khách không phải của mình). Trước đây chỉ khách mình gọi / chăm.
  // 02/10/2026 — đội bán (kể cả Sale page / CSKH page) thấy MỌI khách như admin; chỉ
  // Marketing (làm hộp thư) giữ phạm vi khách đã nhắn page.
  if (user.role === "marketing") {
    // CSKH page (25/09/2026): khách ĐÃ NHẮN PAGE của job — cùng phạm vi quyền xem.
    conds.push(
      sql`exists (select 1 from conversations c where c.lead_id = ${leads.id} and c.project_id = ${leads.projectId})`,
    );
  }
  // KHÁCH CỦA TÔI (01/12/2026, lib/khach-cua-toi.ts) — MẶC ĐỊNH với đội bán để chủ động chăm;
  // "Tất cả khách" (?cua=tat) vẫn tra cứu cả job như trước. Đang tìm SĐT/tên thì tìm cả job
  // (gõ số là muốn ra khách, kể cả khách chưa thuộc ai) trừ khi chủ động chọn ?cua=toi.
  const coCuaToi = laDoiBan(user.role) || user.role === "ql";
  const cuaToi =
    coCuaToi && !xemAn && (sp.cua === "toi" || (laDoiBan(user.role) && !user.xemTatCaKhach && sp.cua !== "tat" && q.length < 2));
  if (cuaToi) conds.push(sql`${S9_LEADS} in (${await s9KhachCuaToi(project.id, user.id)})`);
  if (q.length >= 2) {
    const t = `%${q}%`;
    conds.push(or(ilike(leads.phone, t), ilike(leads.name, t))!);
  }
  // Điều kiện hạng tách riêng: chip đếm theo hạng dùng phạm vi KHÔNG có nó.
  const dieuKienHang: SQL | null = hang
    ? hang === "tiem_nang"
      ? sql`coalesce(${leads.hangKhach}, 'tiem_nang') = 'tiem_nang'`
      : eq(leads.hangKhach, hang)
    : null;
  const dieuKienTv: SQL | null = tvHang ? dkHangTv(tvHang, dsHangTv) : null;
  const dieuKienLoc: SQL | null = loc ? dkLocNhanh(loc) : null;
  const where = and(
    ...conds,
    ...(dieuKienHang ? [dieuKienHang] : []),
    ...(dieuKienTv ? [dieuKienTv] : []),
    ...(dieuKienLoc ? [dieuKienLoc] : []),
  );

  // Xếp theo hạng (VIP → thân thiết → mới → rủi ro → tiềm năng) rồi mới nhất trước.
  const thuTuHang = sql`case ${leads.hangKhach}
    when 'vip' then 0 when 'than_thiet' then 1 when 'moi' then 2 when 'rui_ro' then 3 else 4 end`;

  // SẮP XẾP (01/10/2026 — chủ: "sắp xếp từ mới nhất đến cũ"). Mặc định MỚI NHẤT (khách nhập
  // từ Nhanh: ngày tạo = đơn đầu); đang lọc hạng thành viên thì mặc định mua nhiều nhất.
  // "VIP trước" chỉ cho người xem được hạng khách (xemHang).
  // + "lau" (01/12/2026): LÂU CHƯA MUA trước — khách đã từng nhận hàng, ngày giao cuối cũ nhất lên đầu.
  const xep: "moi" | "mua" | "tong" | "hang" | "lau" =
    sp.xep === "mua" || sp.xep === "tong" || sp.xep === "moi" || sp.xep === "lau"
      ? sp.xep
      : sp.xep === "hang" && xemHang
        ? "hang"
        : tv
          ? "tong"
          : "moi";
  const [rows, [{ total }], demHang, staff, demTv, demLauCham, demKph] = await Promise.all([
    db.query.leads.findMany({
      where,
      orderBy:
        xep === "tong"
          ? [desc(tongHieuLucSql(dsHangTv)), desc(leads.createdAt)]
          : xep === "hang"
            ? [thuTuHang, desc(leads.createdAt)]
            : xep === "mua"
              ? [sql`${leads.deliveredAt} desc nulls last`, desc(leads.createdAt)]
              : xep === "lau"
                ? [sql`${leads.deliveredAt} asc nulls last`, desc(leads.createdAt)]
                : [desc(leads.createdAt), desc(leads.id)],
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    db.select({ total: count() }).from(leads).where(where),
    // Đếm theo hạng trong phạm vi (bỏ điều kiện hạng đang chọn) — chip số ở đầu trang.
    xemHang
      ? db
          .select({ hang: leads.hangKhach, n: count() })
          .from(leads)
          .where(and(...conds))
          .groupBy(leads.hangKhach)
      : Promise.resolve([] as { hang: string | null; n: number }[]),
    user.role === "admin" || user.role === "ql" ? getProjectStaff(project.id) : [],
    // Đếm theo hạng thành viên trong phạm vi (bỏ điều kiện hạng TV đang chọn). Chỉ đếm
    // khách từ hạng thấp nhất trở lên, gom theo ngưỡng — số hạng do admin đặt.
    db
      .select({ tong: leads.tongMua, ghiDe: leads.hangTvGhiDe, n: count() })
      .from(leads)
      .where(
        and(
          ...conds,
          ...(dieuKienHang ? [dieuKienHang] : []),
          sql`${tongHieuLucSql(dsHangTv)} >= ${dsHangTv[dsHangTv.length - 1].tu}`,
        ),
      )
      .groupBy(leads.tongMua, leads.hangTvGhiDe)
      .then((r) => {
        const dem: Record<string, number> = {};
        for (const x of r) {
          const h = hangHieuLuc(x.tong, x.ghiDe, dsHangTv);
          if (h) dem[h.khoa] = (dem[h.khoa] ?? 0) + Number(x.n);
        }
        return dem;
      }),
    // Số trên chip Lọc nhanh — trong phạm vi đang xem (Khách của tôi / tìm), không tính hạng đang chọn.
    db.select({ n: count() }).from(leads).where(and(...conds, dkLocNhanh("lau_cham"))).then((r) => Number(r[0]?.n ?? 0)),
    db.select({ n: count() }).from(leads).where(and(...conds, dkLocNhanh("kph"))).then((r) => Number(r[0]?.n ?? 0)),
  ]);
  // Tra cứu = thấy trọn lịch sử mua trên thẻ khách (lib/scope.ts nguoiXemTraCuu).
  // 07/10/2026: gộp theo SĐT — khách có nhiều hồ sơ (page chat + đơn Nhanh) thẻ nào cũng đủ lịch sử.
  // eslint-disable-next-line react-hooks/purity -- trang server, dựng lại mỗi lần mở: lấy giờ hiện tại là đúng ý
  const tk = await thongKeMuaTheoLead(rows.map((r) => r.id), nguoiXemTraCuu(user), Date.now(), { theoSdt: true });
  const soTheoHang = new Map<string, number>();
  for (const d of demHang) soTheoHang.set(d.hang ?? "tiem_nang", Number(d.n));
  const totalPages = Math.max(1, Math.ceil(Number(total) / PAGE_SIZE));
  const href = (over: { q?: string; hang?: string; tv?: string; page?: number; xep?: string; cua?: string; loc?: LocNhanh | "" }) => {
    const p = new URLSearchParams();
    const qq = over.q ?? q;
    const hh = over.hang ?? hang;
    const tt = over.tv ?? tv;
    const xx = over.xep ?? (sp.xep ? xep : "");
    const cc = over.cua ?? (sp.cua === "toi" || sp.cua === "tat" ? sp.cua : "");
    if (cc) p.set("cua", cc);
    if (qq) p.set("q", qq);
    if (hh) p.set("hang", hh);
    const ll = over.loc ?? loc;
    if (ll) p.set("loc", ll);
    if (tt) p.set("tv", tt);
    if (xx) p.set("xep", xx);
    if (xemAn) p.set("an", "1");
    if (xemKho) p.set("kho", "1");
    if (over.page && over.page > 1) p.set("page", String(over.page));
    const s = p.toString();
    return `/khach-hang${s ? `?${s}` : ""}`;
  };

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={IdCard}
        title={cuaToi ? "Khách của tôi" : "Thông tin khách hàng"}
        description={`${project.name} · ${Number(total).toLocaleString("vi-VN")} khách${cuaToi ? " bạn phụ trách / từng bán / chat page" : ""}${hang ? ` · ${HANG_META[hang as HangKhach].label}` : ""}${tvHang ? ` · ${tvHang.ten}` : ""}${loc === "lau_cham" ? ` · lâu chưa được chăm (> ${NGAY_LAU_CHAM} ngày)` : loc === "kph" ? " · không phản hồi" : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 pointer-coarse:min-h-11">
              <a href={`/api/export/khach-hang?project=${project.id}${q ? `&q=${encodeURIComponent(q)}` : ""}${tv ? `&tv=${tv}` : ""}`}>
                <Download />
                Tải Excel
              </a>
            </Button>
            {(user.role === "admin" || user.role === "ql") && (
              <CreateLeadDialog projectId={project.id} staff={staff} canAssign />
            )}
          </div>
        }
      />

      {coCuaToi && !xemAn && (
        <div className="mb-2 flex flex-wrap gap-1.5 lg:flex-none">
          <Link
            href={href({ cua: "toi", q: "", page: 1 })}
            className={chipCls(cuaToi)}
            aria-current={cuaToi ? "page" : undefined}
            title="Khách được giao gọi / chăm cho bạn, khách từng mua đơn của bạn, khách chat page mang thẻ tên bạn"
          >
            <UserRoundCheck className="size-3.5" aria-hidden /> Khách của tôi
          </Link>
          <Link href={href({ cua: "tat", page: 1 })} className={chipCls(!cuaToi)} aria-current={!cuaToi ? "page" : undefined}>
            Tất cả khách (tra cứu)
          </Link>
          {cuaToi && (
            <Link href="/khach-can-cham" className="text-primary ml-1 self-center text-xs hover:underline">
              Khách hạng cần chăm →
            </Link>
          )}
        </div>
      )}

      {/* LỌC NHANH (02/12/2026 — chủ: "bộ lọc khách VIP, tiềm năng, lâu không được chăm sóc, không phản hồi"). Chọn một
          nhóm là bỏ nhóm kia; vẫn trong phạm vi Khách của tôi / Tất cả + ô tìm. */}
      {!xemAn && (
        <div className="hc-panel mb-2 flex flex-wrap items-center gap-1.5 p-2 lg:flex-none">
          <span className="text-muted-foreground mr-0.5 inline-flex items-center gap-1 text-xs font-medium">
            <Filter className="size-3.5" aria-hidden /> Lọc nhanh
          </span>
          <Link href={href({ hang: "", loc: "", page: 1 })} className={chipCls(!loc && !hang)} aria-current={!loc && !hang ? "page" : undefined}>
            Tất cả
          </Link>
          {xemHang && (
            <>
              <Link href={href({ hang: "vip", loc: "", page: 1 })} className={chipCls(hang === "vip" && !loc)} aria-current={hang === "vip" ? "page" : undefined}>
                <Crown className="size-3.5" aria-hidden /> Khách VIP
                <span className="tabular-nums opacity-80">{(soTheoHang.get("vip") ?? 0).toLocaleString("vi-VN")}</span>
              </Link>
              <Link
                href={href({ hang: "tiem_nang", loc: "", page: 1 })}
                className={chipCls(hang === "tiem_nang" && !loc)}
                aria-current={hang === "tiem_nang" ? "page" : undefined}
                title="Khách chưa mua đơn nào"
              >
                <Sprout className="size-3.5" aria-hidden /> Khách tiềm năng
                <span className="tabular-nums opacity-80">{(soTheoHang.get("tiem_nang") ?? 0).toLocaleString("vi-VN")}</span>
              </Link>
            </>
          )}
          <Link
            href={href({ loc: "lau_cham", hang: "", page: 1 })}
            className={chipCls(loc === "lau_cham")}
            aria-current={loc === "lau_cham" ? "page" : undefined}
            title={`Khách đã mua, hơn ${NGAY_LAU_CHAM} ngày không ai gọi / ghi chú / chăm (tính cả các hồ sơ cùng SĐT); không gồm khách "Không phản hồi"`}
          >
            <Clock className="size-3.5" aria-hidden /> Lâu không được chăm (&gt;{NGAY_LAU_CHAM} ngày)
            <span className="tabular-nums opacity-80">{demLauCham.toLocaleString("vi-VN")}</span>
          </Link>
          <Link
            href={href({ loc: "kph", hang: "", page: 1 })}
            className={chipCls(loc === "kph")}
            aria-current={loc === "kph" ? "page" : undefined}
            title='Khách đã được gắn thẻ "Không phản hồi"'
          >
            <UserX className="size-3.5" aria-hidden /> Không phản hồi
            <span className="tabular-nums opacity-80">{demKph.toLocaleString("vi-VN")}</span>
          </Link>
        </div>
      )}

      <form method="GET" className="hc-panel mb-3 flex flex-wrap items-center gap-2 p-2.5 lg:flex-none">
        {cuaToi && <input type="hidden" name="cua" value="toi" />}
        {hang && <input type="hidden" name="hang" value={hang} />}
        {tv && <input type="hidden" name="tv" value={tv} />}
        {loc && <input type="hidden" name="loc" value={loc} />}
        <Input
          name="q"
          defaultValue={q}
          placeholder="Tìm SĐT / tên khách…"
          className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
        />
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Tìm
        </Button>
        {(q || hang || tv || loc) && (
          <Button asChild variant="ghost" size="sm" className="pointer-coarse:h-11">
            <Link href="/khach-hang">Xóa lọc</Link>
          </Button>
        )}
      </form>

      {/* KHÁCH ĐÃ ẨN (01/10/2026) — chỉ admin, để xem lại / khôi phục. KHO LOẠI (08/11/2026) — mọi người. */}
      <div className="mb-2 flex flex-wrap gap-1.5 lg:flex-none">
        <Link href={xemKho ? "/khach-hang" : "/khach-hang?kho=1"} className={chipCls(xemKho)} aria-current={xemKho ? "page" : undefined}>
          {xemKho ? "← Về tất cả khách" : "Kho loại"}
        </Link>
        {user.role === "admin" && (
          <Link href={xemAn ? "/khach-hang" : "/khach-hang?an=1"} className={chipCls(xemAn)} aria-current={xemAn ? "page" : undefined}>
            {xemAn ? "← Về khách đang hiện" : "Đã ẩn"}
          </Link>
        )}
      </div>
      {/* SẮP XẾP (01/10/2026). */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5 lg:flex-none">
        <span className="text-muted-foreground mr-0.5 text-xs font-medium">Sắp xếp</span>
        {(
          [
            ["moi", "Mới nhất"],
            ["mua", "Mua gần nhất"],
            ["tong", "Mua nhiều nhất"],
            ["lau", "Lâu chưa mua"],
            ...(xemHang ? ([["hang", "VIP trước"]] as const) : []),
          ] as const
        ).map(([k, nhan]) => (
          <Link
            key={k}
            href={href({ xep: k, page: 1 })}
            className={chipCls(xep === k)}
            aria-current={xep === k ? "page" : undefined}
          >
            {nhan}
          </Link>
        ))}
      </div>

      {/* HẠNG THÀNH VIÊN — mọi vai trò (30/09/2026). */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5 lg:flex-none">
        <span className="text-muted-foreground mr-0.5 inline-flex items-center gap-1 text-xs font-medium">
          <Gem className="size-3.5" aria-hidden /> Hạng thành viên
        </span>
        <Link
          href={href({ tv: "", page: 1 })}
          className={chipCls(!tv)}
          aria-current={!tv ? "page" : undefined}
        >
          Tất cả
        </Link>
        {dsHangTv.map((h) => (
          <Link
            key={h.khoa}
            href={href({ tv: h.khoa, page: 1 })}
            className={chipTvCls(h, tv === h.khoa)}
            aria-current={tv === h.khoa ? "page" : undefined}
            title={`${h.ten}: tổng đã mua từ ${(h.tu / 1e6).toLocaleString("vi-VN")}tr — giảm ${h.giam}%`}
          >
            {h.ten}
            <span className="tabular-nums opacity-80">
              {(demTv?.[h.khoa] ?? 0).toLocaleString("vi-VN")}
            </span>
          </Link>
        ))}
      </div>

      {/* Chip hạng kèm số — bấm là lọc. Chỉ admin (xem xemHang). */}
      {xemHang && (
      <div className="mb-3 flex flex-wrap gap-1.5 lg:flex-none">
        <Link
          href={href({ hang: "", page: 1 })}
          className={chipCls(!hang)}
          aria-current={!hang ? "page" : undefined}
        >
          Tất cả
        </Link>
        {HANG_KHACH_LOC.map((h) => (
          <Link
            key={h.value}
            href={href({ hang: h.value, page: 1 })}
            className={chipCls(hang === h.value)}
            aria-current={hang === h.value ? "page" : undefined}
          >
            {h.label}
            <span className="tabular-nums opacity-80">
              {(soTheoHang.get(h.value) ?? 0).toLocaleString("vi-VN")}
            </span>
          </Link>
        ))}
      </div>
      )}

      <div className="min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {rows.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Không có khách nào"
            description={
              q ? "Thử từ khóa khác (SĐT hoặc tên)." : "Chưa có khách trong phạm vi bạn xem."
            }
          />
        ) : (
          <ul className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
            {rows.map((l) => {
              const t = tk.get(l.id);
              return (
                <li key={l.id}>
                  <Link
                    href={`/khach-hang/${l.id}`}
                    className={cn(
                      "bg-card border-border hover:border-primary/40 hc-lift block h-full rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
                      // Nền thẻ theo hạng thành viên (30/09/2026).
                      theHang(l.tongMua, l.hangTvGhiDe, dsHangTv),
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium">{l.name}</span>
                      {l.khoLoaiLuc && (
                    <span title={l.khoLoaiLyDo ?? undefined} className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                      Kho loại
                    </span>
                  )}
                      <HangThanhVienBadge tongMua={l.tongMua} ghiDe={l.hangTvGhiDe} />
                      <HangKhachBadge
                        hang={t?.hang.hang}
                        nguDong={t?.hang.nguDong}
                        coDonHong={t?.hang.coDonHong}
                      />
                      <StatusBadge status={l.status} className="ml-auto" />
                    </div>
                    <div className="mt-0.5">
                      <PhoneChip phone={l.phone} variant="plain" />
                    </div>
                    <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                      {t && t.soDonGiao > 0 ? (
                        <>
                          <span className="text-foreground font-medium">
                            {t.soDonGiao} đơn · {formatMoney(t.tongTien)}
                          </span>
                          {t.donCuoiAt && ` · gần nhất ${formatDate(t.donCuoiAt)}`}
                        </>
                      ) : (
                        <>Chưa mua · tạo {formatDate(l.createdAt)}</>
                      )}
                    </p>
                    {t && t.sanPham.length > 0 && (
                      <p className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">
                        {t.sanPham.map((s) => s.ten).join(" · ")}
                      </p>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination page={page} totalPages={totalPages} hrefFor={(p) => href({ page: p })} />
      </div>
    </div>
  );
}

/** Điều kiện SQL "khách thuộc hạng thành viên X" — cùng ngưỡng với hangThanhVien(). */
function dkHangTv(h: HangTv, ds: HangTv[]): SQL {
  const { tu, den } = khoangHangTv(h, ds);
  const t = tongHieuLucSql(ds);
  return den == null ? sql`${t} >= ${tu}` : sql`${t} >= ${tu} and ${t} < ${den}`;
}

function theHang(tongMua: number, ghiDe: string | null, ds: HangTv[]): string | undefined {
  const h = hangHieuLuc(tongMua, ghiDe, ds);
  return h ? MAU_TV[h.mau].the : undefined;
}

function chipTvCls(h: HangTv, dang: boolean) {
  return dang
    ? `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold shadow-sm transition-colors pointer-coarse:min-h-11 ${MAU_TV[h.mau].chip}`
    : chipCls(false);
}

function chipCls(dang: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11 ${
    dang
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-muted-foreground hover:text-foreground"
  }`;
}

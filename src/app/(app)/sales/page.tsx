import { and, count, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import Link from "next/link";
import { Download, ShoppingCart, Users2 } from "lucide-react";
import { db } from "@/db";
import { leads, nhanhSaleMap, resaleOrders, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { laDienThoai } from "@/lib/thiet-bi";
import { hideWholesaleCond } from "@/lib/wholesale";
import { hideWholesaleByLeadCond } from "@/lib/wholesale";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import {
  formatDateTime,
  formatMoney,
  resolvePeriod,
  vnDateString,
  formatMoneyCompact,
} from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";
import { GanNvInline } from "./gan-nv-inline";
import { getProjectTeam } from "@/lib/scope";
import { laVanPhong } from "@/lib/vai-tro";

export const metadata = { title: "Bán hàng · Hương Chất Kids - CRM" };

const LIMIT = 400;

type SP = {
  period?: string;
  from?: string;
  to?: string;
  nv?: string;
  nvn?: string;
};

type SaleRow = {
  kind: "first" | "resale";
  date: Date;
  name: string;
  phone: string;
  product: string | null;
  value: number;
  staff: string | null;
  staffId: number | null;
  /** Tên nhân viên ghi trên đơn Nhanh, khi lead không gán cho ai trong CRM. */
  nhanhSale: string | null;
};

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  // + Kế toán (01/10/2026, chỉ xem — lib/vai-tro.ts).
  requireRolePage(user, ["admin", "ql", "ke_toan"]);
  const chiXem = laVanPhong(user.role);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period, sp.from, sp.to);
  const dienThoai = await laDienThoai();
  const pid = project.id;
  /** Đang soi riêng một nhân viên (bấm từ bảng tổng hợp bên dưới). 0 = xem tất cả. */
  const nvId = Number(sp.nv) || 0;
  /** Nhân viên bên Nhanh (không có tài khoản CRM) — lọc theo TÊN vì họ không có id. */
  const nvNhanh = (sp.nvn ?? "").trim();

  // ĐIỀU KIỆN KỲ dùng lại cho cả 4 truy vấn dưới — viết một chỗ để không lệch nhau.
  const kyDonDau = and(
    eq(leads.projectId, pid),
    isNotNull(leads.closedAt),
    gte(leads.closedAt, from),
    lte(leads.closedAt, to),
    hideWholesaleCond(user),
  );
  const kyTaiMua = and(
    eq(resaleOrders.projectId, pid),
    gte(resaleOrders.closedAt, from),
    lte(resaleOrders.closedAt, to),
    hideWholesaleByLeadCond(user, resaleOrders.leadId),
  );

  const [firstSum, resaleSum, firstRows, resaleRows, nvDau, nvTai] =
    await Promise.all([
      db
        .select({
          n: count(),
          revenue: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
        })
        .from(leads)
        .where(
          and(
            eq(leads.projectId, pid),
            isNotNull(leads.closedAt),
            gte(leads.closedAt, from),
            lte(leads.closedAt, to),
            hideWholesaleCond(user),
          ),
        ),
      db
        .select({
          n: count(),
          revenue: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
        })
        .from(resaleOrders)
        .where(
          and(
            eq(resaleOrders.projectId, pid),
            gte(resaleOrders.closedAt, from),
            lte(resaleOrders.closedAt, to),
            hideWholesaleByLeadCond(user, resaleOrders.leadId),
          ),
        ),
      db.query.leads.findMany({
        where: and(
          eq(leads.projectId, pid),
          isNotNull(leads.closedAt),
          gte(leads.closedAt, from),
          lte(leads.closedAt, to),
          hideWholesaleCond(user),
        ),
        orderBy: desc(leads.closedAt),
        limit: LIMIT,
        columns: {
          name: true,
          phone: true,
          product: true,
          value: true,
          realValue: true,
          closedAt: true,
          assignedTo: true,
          sourceMeta: true,
        },
        with: { assignee: { columns: { displayName: true } } },
      }),
      db.query.resaleOrders.findMany({
        where: and(
          eq(resaleOrders.projectId, pid),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
          hideWholesaleByLeadCond(user, resaleOrders.leadId),
        ),
        orderBy: desc(resaleOrders.closedAt),
        limit: LIMIT,
        with: {
          lead: { columns: { name: true, phone: true } },
          resaleUser: { columns: { displayName: true } },
        },
      }),
      // DOANH SỐ TỪNG NHÂN VIÊN — gom nhóm ở CSDL, KHÔNG cộng từ bảng chi tiết bên dưới:
      // bảng đó bị cắt còn 500 dòng, cộng từ đó là báo thiếu tiền cho người bán nhiều nhất.
      db
        .select({
          id: leads.assignedTo,
          ten: users.displayName,
          // Đơn đầu phần lớn do Nhanh nhập về, KHÔNG gán cho ai trong CRM. Gộp hết
          // vào một dòng "Chưa gán" thì đúng số tổng nhưng vô dụng — 07/09/2026 đo
          // được 17/17 đơn đầu của tháng rơi vào đó, 40,6 triệu không biết của ai.
          // Nhanh CÓ ghi tên người lên đơn trong source_meta; lấy ra làm tên hiển thị.
          tenNhanh: sql<string | null>`${leads.sourceMeta}->>'nhanh_sale'`,
          soDon: count(),
          doanhSo: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
        })
        .from(leads)
        .leftJoin(users, eq(users.id, leads.assignedTo))
        .where(kyDonDau)
        .groupBy(
          leads.assignedTo,
          users.displayName,
          sql`${leads.sourceMeta}->>'nhanh_sale'`,
        ),
      db
        .select({
          id: resaleOrders.resaleUserId,
          ten: users.displayName,
          soDon: count(),
          doanhSo: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
        })
        .from(resaleOrders)
        .leftJoin(users, eq(users.id, resaleOrders.resaleUserId))
        .where(kyTaiMua)
        .groupBy(resaleOrders.resaleUserId, users.displayName),
    ]);

  /**
   * Gộp hai nguồn về MỘT dòng cho mỗi nhân viên: đơn đầu (họ là người chốt) + tái mua
   * (họ là người chăm up thêm). Một người có thể có cả hai.
   */
  type DongNV = {
    /** Tài khoản CRM, nếu người này có. */
    id: number | null;
    /** Tên trên đơn Nhanh, khi người này KHÔNG có tài khoản CRM. */
    tenNhanh: string | null;
    ten: string;
    donDau: number;
    taiMua: number;
    doanhSo: number;
  };
  const bangNV = new Map<string, DongNV>();
  const lay = (
    id: number | null,
    ten: string | null,
    tenNhanh?: string | null,
  ): DongNV => {
    const key = id ? `u${id}` : tenNhanh ? `n:${tenNhanh}` : "khong";
    let d = bangNV.get(key);
    if (!d) {
      d = {
        id,
        tenNhanh: id ? null : (tenNhanh ?? null),
        ten: ten ?? tenNhanh ?? "Chưa gán",
        donDau: 0,
        taiMua: 0,
        doanhSo: 0,
      };
      bangNV.set(key, d);
    }
    return d;
  };
  for (const r of nvDau) {
    const d = lay(r.id, r.ten, r.tenNhanh);
    d.donDau += Number(r.soDon);
    d.doanhSo += Number(r.doanhSo);
  }
  for (const r of nvTai) {
    const d = lay(r.id, r.ten);
    d.taiMua += Number(r.soDon);
    d.doanhSo += Number(r.doanhSo);
  }
  const dsNV = [...bangNV.values()].sort((a, b) => b.doanhSo - a.doanhSo);

  // Tên bên Nhanh đã được khai ứng với tài khoản nào — để ô chọn hiện sẵn đúng người
  // thay vì để trống như chưa từng gán.
  const [dsMap, nhanSuJob] = await Promise.all([
    db.query.nhanhSaleMap.findMany({
      where: eq(nhanhSaleMap.projectId, pid),
    }),
    getProjectTeam(pid),
  ]);
  const mapTheoTen = new Map(dsMap.map((m) => [m.tenNhanh, m.userId]));
  const tenNhanSu = new Map(nhanSuJob.map((u) => [u.id, u.displayName]));
  const nvDangXem = nvId
    ? (bangNV.get(`u${nvId}`)?.ten ?? null)
    : nvNhanh
      ? (bangNV.get(`n:${nvNhanh}`)?.ten ?? nvNhanh)
      : null;

  const firstN = Number(firstSum[0]?.n ?? 0);
  const resaleN = Number(resaleSum[0]?.n ?? 0);
  const firstRev = Number(firstSum[0]?.revenue ?? 0);
  const resaleRev = Number(resaleSum[0]?.revenue ?? 0);

  const moiDong: SaleRow[] = [
    ...firstRows.map((l) => ({
      kind: "first" as const,
      date: l.closedAt as Date,
      name: l.name,
      phone: l.phone,
      product: l.product,
      value: l.realValue ?? l.value ?? 0,
      // Đơn nhập từ Nhanh không gán cho ai trong CRM — nhưng Nhanh CÓ ghi tên người
      // lên đơn. Hiện tên đó thay vì "—" để cột Nhân viên không trống một cách vô ích.
      staff:
        l.assignee?.displayName ??
        (l.sourceMeta as { nhanh_sale?: string } | null)?.nhanh_sale ??
        null,
      staffId: l.assignedTo,
      nhanhSale:
        (l.sourceMeta as { nhanh_sale?: string } | null)?.nhanh_sale ?? null,
    })),
    ...resaleRows.map((o) => ({
      kind: "resale" as const,
      date: o.closedAt,
      name: o.lead?.name ?? "—",
      phone: o.lead?.phone ?? "",
      product: o.product,
      value: o.value,
      staff: o.resaleUser?.displayName ?? null,
      staffId: o.resaleUserId,
      nhanhSale: null,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());
  // Cat SAU KHI GOP hai nguon — nen co "dang xem thieu" phai tinh tu so dong THAT SU bi
  // cat, khong phai tu viec mot nguon co vuot tran rieng hay khong (03/09/2026):
  // 300 don dau + 300 don tai mua = 600, cat con 500 -> mat 100 dong ma co cu van tat.
  // Bấm một nhân viên ở bảng tổng hợp → bảng chi tiết chỉ còn đơn của người đó.
  // Ô thống kê và bảng tổng hợp GIỮ NGUYÊN cả kỳ, để không mất mốc so sánh.
  const daLoc = nvId
    ? moiDong.filter((r) => r.staffId === nvId)
    : nvNhanh
      ? moiDong.filter((r) => r.nhanhSale === nvNhanh)
      : moiDong;
  const rows = daLoc.slice(0, 500);
  const soDongBiCat = daLoc.length - rows.length;

  const qs = new URLSearchParams({
    period: sp.period ?? "month",
    ...(sp.from ? { from: sp.from } : {}),
    ...(sp.to ? { to: sp.to } : {}),
  }).toString();
  const capped = soDongBiCat > 0 || firstN > LIMIT || resaleN > LIMIT;

  return (
    <div className="space-y-3 lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={ShoppingCart}
        title="Bán hàng"
        description={`${project.name} · ${label} · đơn đầu + tái mua theo ngày chốt`}
        actions={
          <>
            <PeriodFilter
              period={sp.period ?? "month"}
              from={sp.from}
              to={sp.to}
              giuThem={{
                nv: nvId ? String(nvId) : undefined,
                nvn: nvNhanh || undefined,
              }}
            />
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 pointer-coarse:min-h-11"
            >
              <a href={`/api/export/sales?project=${pid}&${qs}`}>
                <Download />
                Tải Excel
              </a>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          icon={ShoppingCart}
          label="Tổng đơn"
          value={String(firstN + resaleN)}
        />
        <StatTile label="Đơn đầu" value={String(firstN)} />
        <StatTile label="Tái mua" value={String(resaleN)} />
        <StatTile
          tone="amber"
          accent
          label="Doanh số kỳ"
          // Số gọn ("380,1 tr") để không vỡ dòng giữa con số trên điện thoại (đo 16/09:
          // "380.096.16 / 8 ₫" ở lưới 2 cột 390px); số đầy đủ nằm ở dòng phụ.
          value={formatMoneyCompact(firstRev + resaleRev)}
          sub={
            resaleRev > 0
              ? `${formatMoney(firstRev + resaleRev)} · đơn đầu ${formatMoney(firstRev)} · tái mua ${formatMoney(resaleRev)}`
              : formatMoney(firstRev + resaleRev)
          }
        />
      </div>

      {/* DOANH SỐ TỪNG NHÂN VIÊN trong kỳ (yêu cầu chị QL 07/09/2026).
          Trước đây trang này chỉ có cột "Nhân viên" trên từng dòng đơn — muốn biết ai
          bán bao nhiêu phải tự cộng tay qua 500 dòng, mà 500 dòng đó lại đã bị cắt bớt.
          Số dưới đây gom nhóm thẳng ở CSDL nên đúng cả kỳ, không phụ thuộc bảng chi tiết. */}
      {dsNV.length > 0 && (
        <details open className="hc-panel">
          <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-semibold select-none">
            <Users2 className="text-primary size-4" aria-hidden />
            Doanh số theo nhân viên ({dsNV.length} người)
            <span className="text-muted-foreground ml-auto text-xs font-normal">
              bấm một dòng để xem riêng đơn của người đó
            </span>
          </summary>
          <div className="overflow-x-auto">
            <Table className="min-w-[560px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead className="text-right">Đơn đầu</TableHead>
                  <TableHead className="text-right">Tái mua</TableHead>
                  <TableHead className="text-right">Tổng đơn</TableHead>
                  <TableHead className="text-right">Doanh số</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dsNV.map((d) => {
                  const dangChon = d.id
                    ? nvId > 0 && d.id === nvId
                    : Boolean(d.tenNhanh) && d.tenNhanh === nvNhanh;
                  const bamDuoc = Boolean(d.id || d.tenNhanh);
                  const q = new URLSearchParams({
                    period: sp.period ?? "month",
                    ...(sp.from ? { from: sp.from } : {}),
                    ...(sp.to ? { to: sp.to } : {}),
                    ...(dangChon
                      ? {}
                      : d.id
                        ? { nv: String(d.id) }
                        : d.tenNhanh
                          ? { nvn: d.tenNhanh }
                          : {}),
                  }).toString();
                  return (
                    <TableRow
                      key={d.id ?? `n:${d.tenNhanh ?? ""}`}
                      className={dangChon ? "bg-primary/10" : undefined}
                    >
                      <TableCell className="font-medium">
                        {bamDuoc ? (
                          <Link
                            href={`/sales?${q}`}
                            className="hover:underline"
                          >
                            {d.ten}
                            {!d.id && (
                              <span className="text-muted-foreground ml-1.5 text-[11px] font-normal">
                                · lên đơn trên Nhanh
                              </span>
                            )}
                            {dangChon && (
                              <span className="text-primary ml-1.5 text-[11px]">
                                (đang xem · bấm để bỏ lọc)
                              </span>
                            )}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">{d.ten}</span>
                        )}
                        {/* GÁN TÊN NHANH VÀO TÀI KHOẢN CRM (08/09/2026).
                            Đơn đầu về từ Nhanh không mang tài khoản CRM nào — tháng 9
                            có 17/17 đơn đầu vô chủ. Khai một lần ở đây thì đơn cũ được
                            gán bù ngay, và mọi lần đồng bộ sau tự gán đúng người. */}
                        {d.tenNhanh && !chiXem && (
                          <GanNvInline
                            projectId={pid}
                            tenNhanh={d.tenNhanh}
                            daGan={mapTheoTen.get(d.tenNhanh) ?? null}
                            staff={nhanSuJob}
                          />
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {d.donDau}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {d.taiMua}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {d.donDau + d.taiMua}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(d.doanhSo)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* ĐÃ GÁN RỒI THÌ VẪN PHẢI SỬA ĐƯỢC (08/09/2026).
              Gán xong, đơn về đúng tài khoản nên dòng "tên Nhanh" biến mất khỏi bảng
              trên — đúng ý, nhưng cũng có nghĩa là không còn ô nào để đổi hay gỡ nếu
              lỡ chọn nhầm người. Khối này giữ lại toàn bộ liên kết đã khai. */}
          {dsMap.length > 0 && (
            <div className="border-border/60 border-t p-3">
              <p className="text-muted-foreground mb-2 text-[11px] font-medium tracking-wide uppercase">
                Tên bên Nhanh đã gán ({dsMap.length})
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-2">
                {dsMap.map((m) => (
                  <li key={m.id} className="flex items-center gap-1 text-sm">
                    <span className="font-medium">{m.tenNhanh}</span>
                    <span className="text-muted-foreground text-xs">→</span>
                    <span className="text-muted-foreground text-xs">
                      {tenNhanSu.get(m.userId) ?? "?"}
                    </span>
                    {!chiXem && (
                      <GanNvInline
                        projectId={pid}
                        tenNhanh={m.tenNhanh}
                        daGan={m.userId}
                        staff={nhanSuJob}
                      />
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-2 text-[11px]">
                Gỡ một liên kết sẽ trả những đơn đã gán theo nó về lại “chưa có
                người”.
              </p>
            </div>
          )}
        </details>
      )}

      {nvDangXem && (
        <p className="border-primary/30 bg-primary/5 text-primary rounded-md border px-3 py-2 text-sm">
          Bảng chi tiết bên dưới đang lọc theo <b>{nvDangXem}</b> ({rows.length}{" "}
          đơn).{" "}
          <Link
            href={`/sales?${new URLSearchParams({
              period: sp.period ?? "month",
              ...(sp.from ? { from: sp.from } : {}),
              ...(sp.to ? { to: sp.to } : {}),
            }).toString()}`}
            className="underline"
          >
            Xem tất cả nhân viên
          </Link>
        </p>
      )}
      {capped && (
        <p className="text-muted-foreground text-xs">
          Đang hiển thị {rows.length} đơn mới nhất
          {soDongBiCat > 0 ? ` — ẩn ${soDongBiCat} đơn cũ hơn` : ""}. Số tổng
          phía trên vẫn tính đủ; xuất CSV để xem toàn bộ.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title={
            nvDangXem
              ? `${nvDangXem} chưa có đơn nào trong kỳ`
              : "Chưa có đơn nào trong kỳ"
          }
          description="Thử đổi kỳ lọc phía trên — đơn được gom theo ngày chốt."
        />
      ) : (
        <>
          {/* MOBILE: bảng 6 cột rộng 832px trong khung 364px → cột "Giá trị" và "Nhân
            viên" (2 cột QL cần nhất) nằm ngoài màn, phải cuộn ngang mới thấy. Đổi sang
            thẻ dọc: mọi thông tin trong 1 màn, không cuộn ngang. */}
          {/* VẼ MỘT PHIÊN BẢN theo thiết bị (16/09/2026): trước đây vẽ cả thẻ dọc lẫn bảng
            rồi giấu một bên → 189 đơn = 871KB HTML, render gấp đôi. */}
          {dienThoai ? (
            <ul className="space-y-2">
              {rows.map((r, i) => (
                <li
                  key={i}
                  className="hc-panel p-3"
                  style={{
                    borderLeftColor:
                      r.kind === "resale"
                        ? "var(--status-len-don)"
                        : "var(--status-chot)",
                    borderLeftWidth: 3,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{r.name}</p>
                      {r.phone && (
                        <PhoneChip
                          phone={r.phone}
                          variant="plain"
                          className="mt-0.5"
                        />
                      )}
                    </div>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold tabular-nums">
                        {formatMoney(r.value)}
                      </span>
                      <span
                        className={
                          "mt-0.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium " +
                          (r.kind === "resale"
                            ? "bg-status-len-don/10 text-status-len-don"
                            : "bg-status-chot/10 text-status-chot")
                        }
                      >
                        {r.kind === "resale" ? "Tái mua" : "Đơn đầu"}
                      </span>
                    </span>
                  </div>
                  <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                    <span className="tabular-nums">
                      {formatDateTime(r.date)}
                    </span>
                    <span>NV: {r.staff ?? "—"}</span>
                  </div>
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {r.product ?? "—"}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="lg:min-h-0 lg:flex-1">
              <Table className="min-w-[720px]">
                <TableHeader className="bg-card sticky top-0 z-10">
                  <TableRow>
                    <TableHead>Ngày chốt</TableHead>
                    <TableHead>Loại</TableHead>
                    <TableHead>Khách</TableHead>
                    <TableHead>Sản phẩm</TableHead>
                    <TableHead>Nhân viên</TableHead>
                    <TableHead className="text-right">Giá trị</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-muted-foreground text-sm tabular-nums">
                        {formatDateTime(r.date)}
                      </TableCell>
                      <TableCell>
                        <span
                          className={
                            "rounded px-1.5 py-0.5 text-[11px] font-medium " +
                            (r.kind === "resale"
                              ? "bg-status-len-don/10 text-status-len-don"
                              : "bg-status-chot/10 text-status-chot")
                          }
                        >
                          {r.kind === "resale" ? "Tái mua" : "Đơn đầu"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{r.name}</div>
                        {r.phone && (
                          <PhoneChip phone={r.phone} variant="plain" />
                        )}
                      </TableCell>
                      <TableCell className="max-w-40 truncate">
                        {r.product ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {r.staff ?? "—"}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatMoney(r.value)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
      <p className="text-muted-foreground text-xs">
        Kỳ: {vnDateString(from)} – {vnDateString(to)}. “Đơn đầu” = lead chốt;
        “Tái mua” = đơn resale up thêm. Doanh số kỳ = tổng cả hai theo ngày
        chốt.
      </p>
    </div>
  );
}

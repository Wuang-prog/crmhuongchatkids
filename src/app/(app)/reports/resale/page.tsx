import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Download, Repeat2 } from "lucide-react";
import { db } from "@/db";
import { tongGiaTriDonGocSql } from "@/lib/gia-tri-goc";
import { leads, resaleOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hideWholesaleByLeadCond, hideWholesaleCond } from "@/lib/wholesale";
import {
  getProjectResaleStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  vnDateString,
  vnEndOfToday,
  vnMonthStart,
  vnMonthStartAgo,
} from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";

export const metadata = { title: "Thưởng resale · Hương Chất Kids - CRM" };

type Filters = { from?: string; to?: string };

function dayStart(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+07:00`);
  return isNaN(d.getTime()) ? null : d;
}
function dayEnd(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T23:59:59.999+07:00`);
  return isNaN(d.getTime()) ? null : d;
}

export default async function ResaleReportPage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const f = await searchParams;
  const from = dayStart(f.from) ?? vnMonthStart();
  const to = dayEnd(f.to) ?? vnEndOfToday();
  const fromStr = vnDateString(from);
  const toStr = f.to ?? vnDateString(vnEndOfToday());

  const since12 = vnMonthStartAgo(11); // hồi quy 12 tháng (độc lập bộ lọc kỳ)

  const [
    resaleStaff,
    assignedRows,
    khachUpKy,
    orderRows,
    detail,
    chiaMonthly,
    upMonthly,
    khachUpMonthly,
    bySalePair,
  ] = await Promise.all([
    getProjectResaleStaff(project.id),
    // Lead ĐƯỢC CHIA trong kỳ (resale_assigned_at) theo từng resale
    db
      .select({
        rid: leads.resaleUserId,
        n: sql<number>`count(*)::int`,
        // DOANH SỐ NHẬN = tổng giá trị ĐƠN GỐC của khách được chia trong kỳ.
        // Tách hẳn khỏi doanh thu up: người nhận 100 khách trị giá 200tr mà up được
        // 10tr khác hẳn người nhận 20 khách trị giá 30tr cũng up 10tr. Gộp chung một
        // cột thì không thấy được chênh lệch đó, tính thưởng và giao việc đều lệch.
        // THEO ĐƠN GỐC (14/09/2026): `real_value` bị đè mỗi lần lên đơn tái mua, nên
        // DS nhận đổi theo doanh số up — đúng cái cột này sinh ra để TÁCH khỏi. Đo:
        // 146/1.834 khách lệch, ~60 triệu. Xem lib/gia-tri-goc.ts.
        dsNhan: tongGiaTriDonGocSql(),
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.resaleUserId),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, from),
          lte(leads.resaleAssignedAt, to),
          // MẪU SỐ phải cùng phạm vi với TỬ SỐ. Sáng 03/09 chỉ thêm lọc khách sỉ cho
          // orderRows (tử số) mà quên đây → với QL, tỉ lệ up bị chia cho mẫu số CÓ kèm
          // khách sỉ, tụt giả và khác hẳn số admin thấy. Đây là bảng dùng để CHIA THƯỞNG.
          hideWholesaleCond(user),
        ),
      )
      .groupBy(leads.resaleUserId),
    /**
     * KHÁCH ĐÃ UP trong NHÓM ĐƯỢC CHIA CỦA KỲ (cohort) — 03/09/2026.
     *
     * Trước đây "Tỉ lệ up" của kỳ lấy SỐ ĐƠN up trong kỳ chia cho SỐ LEAD được chia
     * trong kỳ — hai nhóm người khác nhau: khách chia tháng 6 mà mua lại tháng 8 thì
     * tháng 8 có tử số mà không có mẫu số. Đúng lỗi "450%" mà khối 12 tháng ngay dưới
     * đã phải sửa. Nay đếm ĐÚNG tập con: trong số khách được chia kỳ này, bao nhiêu
     * người đã mua lại — nên tỉ lệ không bao giờ vượt 100%.
     */
    db
      .select({
        rid: leads.resaleUserId,
        khachUp: sql<number>`count(distinct ${leads.id})::int`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.resaleUserId),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, from),
          lte(leads.resaleAssignedAt, to),
          hideWholesaleCond(user),
          sql`exists (select 1 from ${resaleOrders} ro where ro.lead_id = ${leads.id})`,
        ),
      )
      .groupBy(leads.resaleUserId),
    // Đơn UP trong kỳ (closed_at) theo từng resale
    db
      .select({
        rid: resaleOrders.resaleUserId,
        n: sql<number>`count(*)::int`,
        val: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
          // 03/09/2026 — CÙNG TRANG MÀ HAI BẢNG LỆCH NHAU: bảng tổng theo resale cộng cả
          // khách sỉ, còn bảng theo sale gốc (truy vấn chi tiết bên dưới) thì đã lọc. QL
          // đối chiếu hai bảng thấy "DS up" khác nhau là mất tin vào cả báo cáo. Dùng ĐÚNG
          // hàm mà truy vấn chi tiết dùng (query này không FROM leads nên phải bản ByLead).
          hideWholesaleByLeadCond(user, resaleOrders.leadId),
        ),
      )
      .groupBy(resaleOrders.resaleUserId),
    // Chi tiết từng đơn tái mua trong kỳ (kèm sale chốt đơn gốc = assignee của lead)
    db.query.resaleOrders.findMany({
      where: and(
        eq(resaleOrders.projectId, project.id),
        gte(resaleOrders.closedAt, from),
        lte(resaleOrders.closedAt, to),
        hideWholesaleByLeadCond(user, resaleOrders.leadId),
      ),
      orderBy: desc(resaleOrders.closedAt),
      limit: 500,
      with: {
        lead: {
          columns: { name: true, phone: true },
          with: { assignee: { columns: { displayName: true } } },
        },
        resaleUser: { columns: { displayName: true } },
      },
    }),
    // HỒI QUY 12 tháng — khách được chia + doanh số đơn GỐC theo tháng CHIA
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.resaleAssignedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        khach: sql<number>`count(*)::int`,
        goc: tongGiaTriDonGocSql(),
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, since12),
          hideWholesaleCond(user), // cùng phạm vi với khachUpMonthly (tử số)
        ),
      )
      .groupBy(sql`1`),
    // HỒI QUY 12 tháng — doanh số UP theo tháng CHỐT đơn tái mua
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${resaleOrders.closedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        up: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, since12),
          hideWholesaleByLeadCond(user, resaleOrders.leadId), // khớp bảng kỳ ở trên
        ),
      )
      .groupBy(sql`1`),
    /**
     * TỈ LỆ UP THEO NHÓM KHÁCH ĐƯỢC CHIA (cohort) — đếm theo THÁNG ĐƯỢC CHIA, giống
     * hệt mẫu số `khach`, nên tỉ lệ không bao giờ vượt 100%.
     *
     * Bản đầu (11/08/2026) đếm khách theo THÁNG CHỐT đơn tái mua rồi chia cho khách
     * được chia trong tháng đó — hai nhóm người khác nhau. Khách chia tháng 6 mà mua
     * lại tháng 8 thì tháng 8 có tử số mà không có mẫu số tương ứng: 2 khách mới được
     * chia, 9 khách cũ mua lại → in ra "450%".
     */
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${leads.resaleAssignedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`,
        khachUp: sql<number>`count(distinct ${leads.id})::int`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, project.id),
          isNotNull(leads.resaleAssignedAt),
          gte(leads.resaleAssignedAt, since12),
          hideWholesaleCond(user),
          sql`exists (select 1 from ${resaleOrders} ro where ro.lead_id = ${leads.id})`,
        ),
      )
      .groupBy(sql`1`),
    // MỤC 27 — doanh số up theo cặp RESALE × SALE GỐC (lead.assigned_to): "Chúc chăm số
    // của Tín được bao nhiêu" → thưởng cho sale có số được chăm tốt. Kỳ theo bộ lọc.
    db
      .select({
        rid: resaleOrders.resaleUserId,
        sid: leads.assignedTo,
        n: sql<number>`count(*)::int`,
        val: sql<number>`coalesce(sum(${resaleOrders.value}), 0)::bigint`,
      })
      .from(resaleOrders)
      .innerJoin(leads, eq(leads.id, resaleOrders.leadId))
      .where(
        and(
          eq(resaleOrders.projectId, project.id),
          gte(resaleOrders.closedAt, from),
          lte(resaleOrders.closedAt, to),
          // Khách sỉ KHÔNG được cộng vào doanh số up của bất kỳ sale nào — truy vấn
          // `detail` ngay phía trên đã lọc, chỗ này bị bỏ sót nên tiền khách sỉ đội
          // vào cơ sở tính thưởng.
          hideWholesaleCond(user),
        ),
      )
      .groupBy(resaleOrders.resaleUserId, leads.assignedTo),
  ]);

  // Tên resale + sale cho bảng cặp — 1 query gộp mọi uid xuất hiện.
  const pairUids = [
    ...new Set(
      bySalePair.flatMap((r) => [r.rid, r.sid]).filter((v): v is number => v != null),
    ),
  ];
  const pairUsers =
    pairUids.length > 0
      ? await db.query.users.findMany({
          where: (u, { inArray: inArr }) => inArr(u.id, pairUids),
          columns: { id: true, displayName: true },
        })
      : [];
  const pairName = new Map(pairUsers.map((u) => [u.id, u.displayName]));
  const salePairs = bySalePair
    .map((r) => ({
      resale: pairName.get(r.rid) ?? `#${r.rid}`,
      sale: r.sid != null ? (pairName.get(r.sid) ?? `#${r.sid}`) : "— (không có sale gốc)",
      n: Number(r.n),
      val: Number(r.val),
    }))
    .sort((a, b) => a.resale.localeCompare(b.resale, "vi") || b.val - a.val);

  // Dựng 12 tháng liên tục + luỹ kế doanh số up
  const regMonths: {
    key: string;
    label: string;
    khach: number;
    goc: number;
    up: number;
    cumUp: number;
    khachUp: number;
  }[] = [];
  let cumUp = 0;
  for (let i = 11; i >= 0; i--) {
    const shifted = new Date(vnMonthStartAgo(i).getTime() + 7 * 3600_000);
    const key = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
    const c = chiaMonthly.find((r) => r.month === key);
    const u = upMonthly.find((r) => r.month === key);
    const up = Number(u?.up ?? 0);
    cumUp += up;
    regMonths.push({
      key,
      label: `${key.slice(5, 7)}/${key.slice(2, 4)}`,
      khach: Number(c?.khach ?? 0),
      goc: Number(c?.goc ?? 0),
      up,
      cumUp,
      khachUp: Number(khachUpMonthly.find((r) => r.month === key)?.khachUp ?? 0),
    });
  }

  // TỔNG 12 tháng — chị QL cần nhìn tổng DS nhận và tỉ lệ up chung, không phải tự cộng.
  const regTotal = regMonths.reduce(
    (a, m) => ({
      khach: a.khach + m.khach,
      goc: a.goc + m.goc,
      up: a.up + m.up,
      khachUp: a.khachUp + m.khachUp,
    }),
    { khach: 0, goc: 0, up: 0, khachUp: 0 },
  );

  const assignedByRid = new Map(
    assignedRows.map((r) => [r.rid, { n: Number(r.n), dsNhan: Number(r.dsNhan) }]),
  );
  const orderByRid = new Map(
    orderRows.map((r) => [r.rid, { n: Number(r.n), val: Number(r.val) }]),
  );
  // Khách trong cohort của kỳ đã mua lại — mẫu số và tử số cùng một nhóm người.
  const khachUpByRid = new Map(
    khachUpKy.map((r) => [r.rid, Number(r.khachUp)]),
  );

  const summary = resaleStaff
    .map((s) => {
      const a = assignedByRid.get(s.id) ?? { n: 0, dsNhan: 0 };
      const assigned = a.n;
      const o = orderByRid.get(s.id) ?? { n: 0, val: 0 };
      const khachUp = khachUpByRid.get(s.id) ?? 0;
      return {
        id: s.id,
        name: s.displayName,
        assigned,
        dsNhan: a.dsNhan,
        orders: o.n,
        value: o.val,
        khachUp,
        // TỈ LỆ UP = trong số khách ĐƯỢC CHIA KỲ NÀY, bao nhiêu % đã mua lại (cohort).
        // KHÔNG dùng số ĐƠN up chia cho số lead chia — đó là hai nhóm khác nhau.
        upRate: assigned > 0 ? Math.round((khachUp / assigned) * 100) : null,
        // Up được bao nhiêu đồng trên mỗi đồng doanh số nhận — thước đo so sánh
        // được giữa người nhận tệp to và người nhận tệp nhỏ.
        tyLeTien: a.dsNhan > 0 ? Math.round((o.val / a.dsNhan) * 1000) / 10 : null,
      };
    })
    .sort((a, b) => b.value - a.value || b.orders - a.orders);

  const totals = summary.reduce(
    (t, s) => ({
      assigned: t.assigned + s.assigned,
      khachUp: t.khachUp + s.khachUp,
      dsNhan: t.dsNhan + s.dsNhan,
      orders: t.orders + s.orders,
      value: t.value + s.value,
    }),
    { assigned: 0, khachUp: 0, dsNhan: 0, orders: 0, value: 0 },
  );
  const qs = new URLSearchParams({ from: fromStr, to: toStr }).toString();

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Repeat2}
        title="Thưởng resale"
        description={`${project.name} · lead được chia theo ngày chia · đơn up theo ngày chốt`}
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <form method="GET" className="flex items-end gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">Từ</span>
                <DateField name="from" defaultValue={fromStr} className="w-[150px]" />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField name="to" defaultValue={toStr} className="w-[150px]" />
              </label>
              <Button type="submit" size="sm" className="h-9 pointer-coarse:h-11">
                Lọc
              </Button>
            </form>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 pointer-coarse:h-11"
            >
              <a href={`/api/export/resale?project=${project.id}&${qs}`}>
                <Download />
                Tải Excel
              </a>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile icon={Repeat2} label="Đơn up · kỳ" value={String(totals.orders)} />
        <StatTile label="Lead được chia" value={String(totals.assigned)} />
        <StatTile label="DS nhận (đơn gốc)" value={formatMoney(totals.dsNhan)} />
        <StatTile
          label="Tỉ lệ up"
          value={totals.assigned > 0 ? `${Math.round((totals.khachUp / totals.assigned) * 100)}%` : "—"}
        />
        <StatTile
          tone="amber"
          accent
          label="Doanh thu tái mua"
          value={formatMoney(totals.value)}
        />
      </div>

      {/* Bảng tổng theo resale */}
      <section className="space-y-2">
      <SectionLabel>Tổng theo resale · kỳ đã chọn</SectionLabel>
      <div className="border-border overflow-x-auto rounded-lg border">
        <Table className="min-w-[560px]">
          <TableHeader>
            <TableRow>
              <TableHead>Resale</TableHead>
              <TableHead className="text-right">Lead được chia</TableHead>
              {/* DOANH SỐ NHẬN — tiền của đơn GỐC, không phải tiền người này làm ra.
                  Để cạnh doanh thu up mới so được ai nhận tệp to mà up ít. */}
              <TableHead className="text-right">DS nhận</TableHead>
              <TableHead className="text-right">Đơn up</TableHead>
              <TableHead className="text-right">Tỉ lệ up</TableHead>
              <TableHead className="text-right">DS up</TableHead>
              <TableHead className="text-right">Up / DS nhận</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground h-20 text-center">
                  Chưa có tài khoản resale trong job này. Tạo user role resale ở mục
                  Người dùng, rồi chia hàng chờ resale cho họ.
                </TableCell>
              </TableRow>
            )}
            {summary.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell className="text-right tabular-nums">{s.assigned}</TableCell>
                <TableCell className="text-muted-foreground text-right tabular-nums">
                  {s.dsNhan > 0 ? formatMoney(s.dsNhan) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{s.orders}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {s.upRate !== null ? `${s.upRate}%` : "—"}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(s.value)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {s.tyLeTien !== null ? `${s.tyLeTien}%` : "—"}
                </TableCell>
              </TableRow>
            ))}
            {summary.length > 0 && (
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell>Tổng</TableCell>
                <TableCell className="text-right tabular-nums">{totals.assigned}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(totals.dsNhan)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{totals.orders}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {totals.assigned > 0 ? `${Math.round((totals.orders / totals.assigned) * 100)}%` : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(totals.value)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {totals.dsNhan > 0
                    ? `${Math.round((totals.value / totals.dsNhan) * 1000) / 10}%`
                    : "—"}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      </section>

      {/* MỤC 27 — doanh số up theo cặp Resale × Sale gốc: "Chúc chăm số của Tín được
          bao nhiêu/tháng" → căn cứ tính thưởng cho SALE có số được chăm tốt. */}
      <section className="space-y-2">
        <SectionLabel>Doanh số up theo sale gốc · kỳ đã chọn</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow>
                <TableHead>Resale chăm</TableHead>
                <TableHead>Sale chốt đơn gốc</TableHead>
                <TableHead className="text-right">Đơn up</TableHead>
                <TableHead className="text-right">Doanh số up</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {salePairs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground h-20 text-center">
                    Chưa có đơn tái mua nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {salePairs.map((p) => (
                <TableRow key={`${p.resale}·${p.sale}`}>
                  <TableCell className="font-medium">{p.resale}</TableCell>
                  <TableCell>{p.sale}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.n}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(p.val)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground text-xs">
          Nhóm theo người chốt đơn GỐC của khách (sale được gán lead) — khách import từ
          Nhanh không có sale gốc hiện ở dòng “—”.
        </p>
      </section>

      {/* Chi tiết từng đơn — có cột sale chốt đơn gốc để đối chiếu thưởng 2 bên */}
      <section className="space-y-2">
        <SectionLabel>Chi tiết đơn tái mua ({detail.length})</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Ngày chốt</TableHead>
                <TableHead>Khách</TableHead>
                <TableHead>Resale up</TableHead>
                <TableHead>Sale chốt đơn gốc</TableHead>
                <TableHead className="text-right">Giá trị</TableHead>
                <TableHead>Ghi chú</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground h-20 text-center">
                    Chưa có đơn tái mua nào trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {detail.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="text-muted-foreground text-sm">
                    {formatDate(o.closedAt)}
                  </TableCell>
                  <TableCell>
                    <span className="font-medium">{o.lead?.name ?? "—"}</span>{" "}
                    <span className="text-muted-foreground font-mono text-xs">
                      {o.lead?.phone ?? ""}
                    </span>
                  </TableCell>
                  <TableCell>{o.resaleUser?.displayName ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {o.lead?.assignee?.displayName ?? "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(o.value)}
                  </TableCell>
                  <TableCell className="text-muted-foreground max-w-40 truncate text-xs">
                    {o.note ?? ""}
                    {o.capiSent ? "" : " · (đang gửi CAPI)"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          Đơn tái mua ghi nhận theo <b>ngày chốt</b> · {formatDateTime(from)} –{" "}
          {formatDateTime(to)}. Cột “Sale chốt đơn gốc” = người đang gán đơn gốc của
          khách (để đối chiếu chia thưởng 2 bên).
        </p>
      </section>

      {/* Hồi quy resale 12 tháng — độc lập bộ lọc kỳ ở trên */}
      <section className="space-y-2">
        <SectionLabel>Hồi quy resale · 12 tháng</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow>
                <TableHead>Tháng</TableHead>
                <TableHead className="text-right">Khách nhận</TableHead>
                <TableHead className="text-right">Khách up</TableHead>
                {/* Tỉ lệ up từng tháng — thước đo chính của đội chăm sóc. */}
                <TableHead className="text-right">Tỉ lệ up</TableHead>
                <TableHead className="text-right">DS đơn gốc</TableHead>
                <TableHead className="text-right">DS up</TableHead>
                <TableHead className="text-right">Luỹ kế up</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {regMonths.map((m) => (
                <TableRow key={m.key}>
                  <TableCell className="font-mono">{m.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.khach}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.khachUp > 0 ? m.khachUp : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {/* Chỉ tính khi tháng đó CÓ khách được chia — không có mẫu số thì
                        để gạch, đừng hiện 0% (đọc thành "chăm kém" trong khi thực ra
                        chưa ai được giao khách tháng đó). */}
                    {m.khach > 0
                      ? `${Math.round((m.khachUp / m.khach) * 100)}%`
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.goc > 0 ? formatMoney(m.goc) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.up > 0 ? formatMoney(m.up) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(m.cumUp)}
                  </TableCell>
                </TableRow>
              ))}
              {/* DÒNG TỔNG — chị QL cần nhìn thẳng tổng DS nhận và tỉ lệ up chung,
                  không phải tự cộng 12 dòng. */}
              <TableRow className="bg-muted/40 font-medium">
                <TableCell className="font-mono">Tổng</TableCell>
                <TableCell className="text-right tabular-nums">{regTotal.khach}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {regTotal.khachUp}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {regTotal.khach > 0
                    ? `${Math.round((regTotal.khachUp / regTotal.khach) * 100)}%`
                    : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {regTotal.goc > 0 ? formatMoney(regTotal.goc) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {regTotal.up > 0 ? formatMoney(regTotal.up) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(regTotal.up)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          <b>Tỉ lệ up</b> = khách có đơn tái mua ÷ khách nhận trong tháng (đếm theo
          KHÁCH, một khách mua lại 2 lần vẫn tính 1). ·{" "}
          <b>Tỉ lệ up</b> tính theo NHÓM khách được chia trong tháng đó: bao nhiêu người
          trong nhóm ấy đã từng mua lại (nên không bao giờ vượt 100%). <b>DS up</b> là
          tiền thu về TRONG tháng, có thể đến từ khách được chia tháng trước. ·{" "}
          Khách nhận &amp; DS đơn gốc theo <b>tháng được chia</b> cho resale · DS up
          theo <b>tháng chốt</b> đơn tái mua · Luỹ kế up = cộng dồn DS up từ đầu bảng.
        </p>
      </section>
    </div>
  );
}

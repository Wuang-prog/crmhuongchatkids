import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectTeam, getSelectedProject, requireRolePage } from "@/lib/scope";
import { ROLE_LABEL, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NoProject } from "@/components/no-project";
import { hideWholesaleCond } from "@/lib/wholesale";

export const metadata = { title: "Data theo tháng gốc · Hương Chất Kids - CRM" };

type Xem = "data" | "chot" | "ds" | "tile";
const CHE_DO: { key: Xem; nhan: string }[] = [
  { key: "data", nhan: "Số data" },
  { key: "chot", nhan: "Đã chốt" },
  { key: "ds", nhan: "DS nhận" },
  { key: "tile", nhan: "Tỉ lệ chốt" },
];

type O = { n: number; chot: number; ds: number };

/**
 * DATA ĐANG CẦM CHIA THEO THÁNG GỐC — chị QL hỏi 27/08/2026: "nhân viên nhận data thì
 * biết data gốc từ tháng nào" (250 data = 100 T7 + 100 T6 + 50 T5).
 *
 * Ma trận: mỗi nhân sự một dòng, mỗi THÁNG TẠO LEAD một cột. Chuyển 4 chế độ để ô hiện:
 * số data đang cầm / đã chốt / doanh số nhận / tỉ lệ chốt — biết data tháng nào ra tiền.
 */
export default async function DataThangPage({
  searchParams,
}: {
  searchParams: Promise<{ xem?: string }>;
}) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }
  const pid = project.id;
  const sp = await searchParams;
  const xem: Xem = CHE_DO.some((c) => c.key === sp.xem) ? (sp.xem as Xem) : "data";

  const thangSql = sql<string>`to_char(${leads.createdAt} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM')`;
  const [team, rows] = await Promise.all([
    getProjectTeam(pid),
    db
      .select({
        uid: leads.assignedTo,
        thang: thangSql,
        n: count(),
        chot: sql<number>`count(${leads.closedAt})::int`,
        ds: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})) filter (where ${leads.closedAt} is not null), 0)::bigint`,
      })
      .from(leads)
      .where(
        and(
          eq(leads.projectId, pid),
          isNotNull(leads.assignedTo),
          // Khách sỉ ngoài mọi con số của QL — khớp các báo cáo khác.
          hideWholesaleCond(user),
        ),
      )
      .groupBy(leads.assignedTo, thangSql),
  ]);

  const thangs = [...new Set(rows.map((r) => r.thang))].sort().reverse();
  const oByUid = new Map<number, Map<string, O>>();
  for (const r of rows) {
    if (r.uid == null) continue;
    if (!oByUid.has(r.uid)) oByUid.set(r.uid, new Map());
    oByUid
      .get(r.uid)!
      .set(r.thang, { n: Number(r.n), chot: Number(r.chot), ds: Number(r.ds) });
  }

  // Gộp ô theo người + theo cột, để tính tổng đúng theo từng chế độ.
  function gop(list: O[]): O {
    return list.reduce(
      (a, b) => ({ n: a.n + b.n, chot: a.chot + b.chot, ds: a.ds + b.ds }),
      { n: 0, chot: 0, ds: 0 },
    );
  }
  function hien(o: O | undefined): string {
    if (!o || o.n === 0) return "·";
    if (xem === "data") return String(o.n);
    if (xem === "chot") return o.chot > 0 ? String(o.chot) : "·";
    if (xem === "ds") return o.ds > 0 ? formatMoney(o.ds) : "·";
    return o.n > 0 ? `${Math.round((o.chot / o.n) * 100)}%` : "·";
  }

  const dsNguoi = team
    .map((u) => {
      const m = oByUid.get(u.id) ?? new Map<string, O>();
      return { id: u.id, name: u.displayName, role: u.role, theoThang: m, tong: gop([...m.values()]) };
    })
    .sort((a, b) => b.tong.n - a.tong.n);

  const tongCot = new Map<string, O>();
  for (const t of thangs) {
    tongCot.set(t, gop(dsNguoi.map((n) => n.theoThang.get(t)).filter(Boolean) as O[]));
  }
  const tongTong = gop(dsNguoi.map((n) => n.tong));

  const nhanThang = (t: string) => `T${Number(t.slice(5, 7))}/${t.slice(2, 4)}`;

  return (
    <div className="space-y-4 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={CalendarClock}
        title="Data theo tháng gốc"
        description={`${project.name} · ${tongTong.n} data đang cầm · chia theo tháng tạo lead`}
        actions={
          <div className="border-border inline-flex overflow-hidden rounded-md border text-xs">
            {CHE_DO.map((c) => (
              <Link
                key={c.key}
                href={`/reports/data-thang?xem=${c.key}`}
                className={cn(
                  "px-2.5 py-1.5 transition-colors",
                  xem === c.key
                    ? "bg-primary text-primary-foreground font-medium"
                    : "hover:bg-muted",
                )}
              >
                {c.nhan}
              </Link>
            ))}
          </div>
        }
      />

      {thangs.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Chưa có nhân sự nào đang cầm data.
        </p>
      ) : (
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow>
                <TableHead>Nhân sự</TableHead>
                {thangs.map((t) => (
                  <TableHead key={t} className="text-right whitespace-nowrap">
                    {nhanThang(t)}
                  </TableHead>
                ))}
                <TableHead className="text-right font-semibold">Tổng</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dsNguoi.map((n) => (
                <TableRow key={n.id}>
                  <TableCell className="font-medium">
                    {n.name}
                    {ROLE_LABEL[n.role] && (
                      <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                        {ROLE_LABEL[n.role]}
                      </span>
                    )}
                  </TableCell>
                  {thangs.map((t) => {
                    const o = n.theoThang.get(t);
                    const s = hien(o);
                    return (
                      <TableCell
                        key={t}
                        className={cn(
                          "text-right tabular-nums",
                          s === "·" && "text-muted-foreground/40",
                        )}
                      >
                        {s}
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-right font-semibold tabular-nums">
                    {hien(n.tong)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="border-border border-t font-semibold">
                <TableCell>Tổng {dsNguoi.length} người</TableCell>
                {thangs.map((t) => (
                  <TableCell key={t} className="text-right tabular-nums">
                    {hien(tongCot.get(t))}
                  </TableCell>
                ))}
                <TableCell className="text-right tabular-nums">{hien(tongTong)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}

      <p className="text-muted-foreground text-xs leading-relaxed">
        Ô = lead <b>đang giữ</b> của người đó, chia theo <b>tháng tạo lead</b> (data gốc
        về CRM tháng nào). Nút góc phải đổi ô hiện: <b>Số data</b> · <b>Đã chốt</b> (bao
        nhiêu đơn) · <b>DS nhận</b> (tiền chốt được) · <b>Tỉ lệ chốt</b> (chốt/data) — để
        biết data tháng nào ra tiền, ai đang ôm data cũ chưa cày.{" "}
        <b>Lưu ý:</b> đơn khách cũ nhập từ Nhanh lấy theo ngày chạy import, không phải
        ngày khách mua thật.
      </p>
    </div>
  );
}

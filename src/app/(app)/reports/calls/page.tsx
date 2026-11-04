import { PhoneCall } from "lucide-react";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { StatTile } from "@/components/stat-tile";
import { DateField } from "@/components/date-field";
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
import { canSeeWholesale } from "@/lib/wholesale";

export const metadata = { title: "Báo cáo cuộc gọi · Hương Chất Kids - CRM" };

type Filters = { from?: string; to?: string };

/** "YYYY-MM-DD" theo giờ VN. */
function ngayVn(d: Date): string {
  return new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

function hopLe(s: string | undefined): string | null {
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export default async function CallsReportPage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql"]);
  const f = await searchParams;
  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }

  const homNay = ngayVn(new Date());
  const toStr = hopLe(f.to) ?? homNay;
  // Mặc định 7 ngày gần nhất — QL cần thấy xu hướng, không chỉ một ngày.
  const fromStr =
    hopLe(f.from) ??
    ngayVn(new Date(new Date(`${toStr}T00:00:00+07:00`).getTime() - 6 * 86_400_000));

  // Gọi theo NGƯỜI × NGÀY. Đếm cả số cuộc bấm lẫn số KHÁCH khác nhau: bấm 5 lần
  // vào cùng một khách không bằng gọi 5 khách, mà chỉ nhìn tổng cuộc thì không thấy.
  // Khách sỉ ngoài mọi con số của QL — khớp các báo cáo khác (admin vẫn thấy đủ).
  const locSi = canSeeWholesale(user) ? sql.empty() : sql`and l.wholesale = false`;

  const rows = await db.execute<{
    user_id: number;
    ten: string;
    ngay: string;
    so_cuoc: number;
    so_khach: number;
  }>(sql`
    select a.user_id,
           u.display_name as ten,
           to_char(a.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as ngay,
           count(*)::int as so_cuoc,
           count(distinct a.lead_id)::int as so_khach
    from lead_activities a
    join users u on u.id = a.user_id
    join leads l on l.id = a.lead_id
    where a.type = 'goi'
      and l.project_id = ${project.id}
      ${locSi}
      and (a.created_at at time zone 'Asia/Ho_Chi_Minh')::date
          between ${fromStr}::date and ${toStr}::date
    group by a.user_id, u.display_name, 3
    order by 3 desc, so_cuoc desc
  `);

  /**
   * KHÁCH ĐÃ GỌI TÍNH TRÊN CẢ KỲ, KHÔNG CỘNG DỒN THEO NGÀY (03/09/2026).
   *
   * Truy vấn trên gom theo NGƯỜI × NGÀY nên `count(distinct lead_id)` chỉ distinct
   * trong PHẠM VI MỘT NGÀY; cộng các ngày lại là đếm trùng khách. Gọi lại một khách 5
   * ngày thành "5 khách". Bộ lọc mặc định 7 ngày nên sai ngay lần mở đầu — và cột
   * "Đã chạm" (khách đã gọi ÷ việc cần chăm) bị thổi lên, QL kết luận đội đã chăm đủ
   * trong khi còn hàng chục khách chưa ai gọi. Truy vấn này gộp cả kỳ nên đúng.
   */
  const khachCaKy = await db.execute<{ user_id: number; so_khach: number }>(sql`
    select a.user_id, count(distinct a.lead_id)::int as so_khach
    from lead_activities a
    join leads l on l.id = a.lead_id
    where a.type = 'goi'
      and l.project_id = ${project.id}
      ${locSi}
      and (a.created_at at time zone 'Asia/Ho_Chi_Minh')::date
          between ${fromStr}::date and ${toStr}::date
    group by 1
  `);
  const khachCaKyTheoNguoi = new Map(
    khachCaKy.rows.map((r) => [Number(r.user_id), Number(r.so_khach)]),
  );

  // Việc chăm ĐẾN HẠN trong kỳ, theo người đang giữ khách — mẫu số của câu hỏi
  // "hôm nay cần chăm 50 số, đã gọi hết chưa".
  const canCham = await db.execute<{ user_id: number; n: number }>(sql`
    select l.resale_user_id as user_id, count(*)::int as n
    from care_tasks t
    join leads l on l.id = t.lead_id
    where t.project_id = ${project.id}
      and l.resale_user_id is not null
      ${locSi}
      and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date
          between ${fromStr}::date and ${toStr}::date
    group by 1
  `);
  const canChamTheoNguoi = new Map(
    canCham.rows.map((r) => [Number(r.user_id), Number(r.n)]),
  );

  // Gộp theo người cho bảng tổng
  const theoNguoi = new Map<
    number,
    { ten: string; cuoc: number; khach: number; ngay: Set<string> }
  >();
  for (const r of rows.rows) {
    const id = Number(r.user_id);
    const cur = theoNguoi.get(id) ?? {
      ten: r.ten,
      cuoc: 0,
      khach: 0,
      ngay: new Set<string>(),
    };
    cur.cuoc += Number(r.so_cuoc);
    // KHÔNG cộng dồn r.so_khach (distinct theo NGÀY → đếm trùng). Số đúng lấy từ
    // `khachCaKyTheoNguoi` bên dưới.
    cur.ngay.add(r.ngay);
    theoNguoi.set(id, cur);
  }
  const bangNguoi = [...theoNguoi.entries()]
    .map(([id, v]) => ({
      id,
      ten: v.ten,
      cuoc: v.cuoc,
      khach: khachCaKyTheoNguoi.get(id) ?? 0,
      soNgay: v.ngay.size,
      canCham: canChamTheoNguoi.get(id) ?? 0,
    }))
    .sort((a, b) => b.cuoc - a.cuoc);

  const tongCuoc = bangNguoi.reduce((t, r) => t + r.cuoc, 0);
  const tongKhach = bangNguoi.reduce((t, r) => t + r.khach, 0);

  // Ngày × người cho bảng chi tiết
  const cacNgay = [...new Set(rows.rows.map((r) => r.ngay))];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={PhoneCall}
        title="Báo cáo cuộc gọi"
        description={`${project.name} · ${fromStr} → ${toStr}`}
        actions={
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
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile icon={PhoneCall} label="Lượt gọi" value={String(tongCuoc)} />
        <StatTile label="Khách đã gọi" value={String(tongKhach)} />
        <StatTile label="Nhân sự có gọi" value={String(bangNguoi.length)} />
        <StatTile
          label="Ngày có hoạt động"
          value={`${cacNgay.length} ngày`}
        />
      </div>

      {/* CẢNH BÁO ĐO LƯỜNG — nói thẳng khi số liệu chưa đáng tin, thay vì để QL
          nhìn bảng rỗng rồi kết luận nhân viên không làm việc. */}
      {tongCuoc < 20 && (
        <div className="border-accent-warm/40 bg-accent-warm/10 text-accent-warm rounded-md border px-3 py-2 text-sm">
          Số liệu còn rất ít. Cuộc gọi chỉ được ghi khi nhân viên bấm số{" "}
          <b>ngay trong CRM</b> — gọi bằng cách đọc số rồi bấm máy thì hệ thống không
          thấy. Từ 23/08/2026 ô số điện thoại ở mọi màn danh sách đã bấm gọi được, nên
          số liệu sẽ đầy dần từ ngày này. Đừng dùng bảng này đánh giá giai đoạn trước đó.
        </div>
      )}

      <section className="space-y-2">
        <SectionLabel>Tổng theo nhân sự · kỳ đã chọn</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow>
                <TableHead>Nhân sự</TableHead>
                <TableHead className="text-right">Lượt gọi</TableHead>
                <TableHead className="text-right">Khách đã gọi</TableHead>
                <TableHead className="text-right">Ngày có gọi</TableHead>
                <TableHead className="text-right">TB/ngày</TableHead>
                {/* Mẫu số cho câu hỏi "cần chăm 50 số, đã gọi hết chưa" */}
                <TableHead className="text-right">Việc chăm đến hạn</TableHead>
                <TableHead className="text-right">Đã chạm</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bangNguoi.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-muted-foreground h-20 text-center"
                  >
                    Chưa có cuộc gọi nào được ghi trong kỳ này.
                  </TableCell>
                </TableRow>
              )}
              {bangNguoi.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.ten}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.cuoc}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.khach}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.soNgay}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.soNgay > 0 ? Math.round(r.cuoc / r.soNgay) : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-right tabular-nums">
                    {r.canCham > 0 ? r.canCham : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {/* Bỏ kẹp trần 100%: mẫu số nay đã đúng (khách distinct CẢ KỲ), nên
                        con số vượt 100% là TÍN HIỆU THẬT — người đó gọi cả khách ngoài
                        danh sách việc đến hạn. Kẹp lại là giấu mất thông tin đó, đúng
                        thứ từng che lỗi đếm trùng trước đây. */}
                    {r.canCham > 0
                      ? `${Math.round((r.khach / r.canCham) * 100)}%`
                      : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-2">
        <SectionLabel>Chi tiết theo ngày</SectionLabel>
        <div className="border-border overflow-x-auto rounded-lg border">
          <Table className="min-w-[520px]">
            <TableHeader>
              <TableRow>
                <TableHead>Ngày</TableHead>
                <TableHead>Nhân sự</TableHead>
                <TableHead className="text-right">Lượt gọi</TableHead>
                <TableHead className="text-right">Khách</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="text-muted-foreground h-20 text-center"
                  >
                    Không có dữ liệu trong kỳ.
                  </TableCell>
                </TableRow>
              )}
              {rows.rows.map((r, i) => (
                <TableRow key={`${r.ngay}-${r.user_id}-${i}`}>
                  <TableCell className="font-mono text-xs">{r.ngay}</TableCell>
                  <TableCell>{r.ten}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number(r.so_cuoc)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number(r.so_khach)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <p className="text-muted-foreground text-xs">
        <b>Lượt gọi</b> = số lần bấm gọi trong CRM. <b>Khách đã gọi</b> = số khách khác
        nhau — bấm 5 lần vào một khách không bằng gọi 5 khách. <b>Việc chăm đến hạn</b>{" "}
        = số việc trong lịch chăm D3·D7·D15·D30·D45·D60 rơi vào kỳ này của khách người đó
        đang giữ. <b>Đã chạm</b> = khách đã gọi ÷ việc đến hạn, chặn trần 100%.
      </p>
    </div>
  );
}

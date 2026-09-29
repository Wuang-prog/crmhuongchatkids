import Link from "next/link";
import { and, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { IdCard, Search, SearchX } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectStaff, getSelectedProject } from "@/lib/scope";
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
import { Download } from "lucide-react";

export const metadata = { title: "Thông tin khách hàng · HC CRM" };

const PAGE_SIZE = 30;

/**
 * DANH SÁCH VÀO HỒ SƠ 360 (18/09/2026). Khác /leads (bảng làm việc của QL: lọc trạng
 * thái, chia số, thu hồi): màn này xếp theo GIÁ TRỊ KHÁCH — VIP trước — để QL/CSKH
 * chọn ai đáng xem kỹ. Sale/CSKH chỉ thấy khách của mình.
 */
export default async function KhachHangListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; hang?: string; page?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  // HẠNG KHÁCH (cột cache) tính trên MỌI đơn của khách — người không phải admin lọc/sắp/đếm
  // theo nó là đọc gián tiếp lịch sử mua của người khác (28/09/2026). Chỉ admin dùng.
  const xemHet = xemToanBoDon(user);
  const hang = xemHet && isHangKhach(sp.hang) ? sp.hang : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const conds: SQL[] = [eq(leads.projectId, project.id)];
  const anSi = hideWholesaleCond(user);
  if (anSi) conds.push(anSi);
  if (user.role === "sale" || user.role === "resale") {
    conds.push(
      or(eq(leads.assignedTo, user.id), eq(leads.resaleUserId, user.id))!,
    );
  }
  if (user.role === "cskh") {
    // CSKH page (25/09/2026): khách ĐÃ NHẮN PAGE của job — cùng phạm vi quyền xem.
    conds.push(
      sql`exists (select 1 from conversations c where c.lead_id = ${leads.id} and c.project_id = ${leads.projectId})`,
    );
  }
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
  const where = and(...conds, ...(dieuKienHang ? [dieuKienHang] : []));

  // Xếp theo hạng (VIP → thân thiết → mới → rủi ro → tiềm năng) rồi mới nhất trước.
  const thuTuHang = sql`case ${leads.hangKhach}
    when 'vip' then 0 when 'than_thiet' then 1 when 'moi' then 2 when 'rui_ro' then 3 else 4 end`;

  const [rows, [{ total }], demHang, staff] = await Promise.all([
    db.query.leads.findMany({
      where,
      orderBy: xemHet ? [thuTuHang, desc(leads.createdAt)] : [desc(leads.createdAt)],
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    db.select({ total: count() }).from(leads).where(where),
    // Đếm theo hạng trong phạm vi (bỏ điều kiện hạng đang chọn) — chip số ở đầu trang.
    xemHet
      ? db
          .select({ hang: leads.hangKhach, n: count() })
          .from(leads)
          .where(and(...conds))
          .groupBy(leads.hangKhach)
      : Promise.resolve([] as { hang: string | null; n: number }[]),
    user.role === "admin" || user.role === "ql" ? getProjectStaff(project.id) : [],
  ]);
  const tk = await thongKeMuaTheoLead(rows.map((r) => r.id), user);
  const soTheoHang = new Map<string, number>();
  for (const d of demHang) soTheoHang.set(d.hang ?? "tiem_nang", Number(d.n));
  const totalPages = Math.max(1, Math.ceil(Number(total) / PAGE_SIZE));
  const href = (over: { q?: string; hang?: string; page?: number }) => {
    const p = new URLSearchParams();
    const qq = over.q ?? q;
    const hh = over.hang ?? hang;
    if (qq) p.set("q", qq);
    if (hh) p.set("hang", hh);
    if (over.page && over.page > 1) p.set("page", String(over.page));
    const s = p.toString();
    return `/khach-hang${s ? `?${s}` : ""}`;
  };

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={IdCard}
        title="Thông tin khách hàng"
        description={`${project.name} · ${Number(total).toLocaleString("vi-VN")} khách${hang ? ` · ${HANG_META[hang as HangKhach].label}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 pointer-coarse:min-h-11">
              <a href={`/api/export/khach-hang?project=${project.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}>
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

      <form method="GET" className="hc-panel mb-3 flex flex-wrap items-center gap-2 p-2.5 lg:flex-none">
        {hang && <input type="hidden" name="hang" value={hang} />}
        <Input
          name="q"
          defaultValue={q}
          placeholder="Tìm SĐT / tên khách…"
          className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
        />
        <Button type="submit" size="sm" className="pointer-coarse:h-11">
          <Search className="size-4" /> Tìm
        </Button>
        {(q || hang) && (
          <Button asChild variant="ghost" size="sm" className="pointer-coarse:h-11">
            <Link href="/khach-hang">Xóa lọc</Link>
          </Button>
        )}
      </form>

      {/* Chip hạng kèm số — bấm là lọc. Chỉ admin (xem xemHet). */}
      {xemHet && (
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
                    className="bg-card border-border hover:border-primary/40 hc-lift block h-full rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium">{l.name}</span>
                      <HangThanhVienBadge tongMua={l.tongMua} />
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

function chipCls(dang: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11 ${
    dang
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-muted-foreground hover:text-foreground"
  }`;
}

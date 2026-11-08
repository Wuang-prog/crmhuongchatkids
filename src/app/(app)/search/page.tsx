import Link from "next/link";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { ChevronRight, PackageSearch, Search, SearchX } from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { getProjectResaleStaff, getProjectStaff, getSelectedProject } from "@/lib/scope";
import { timSanPhamCoKhach } from "@/lib/khach-theo-sp";
import { laVanPhong } from "@/lib/vai-tro";
import { AssignInline } from "./assign-inline";
import { AssignResaleInline } from "./assign-resale-inline";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/lib/status-meta";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { CallButton } from "@/components/call-button";
import { EmptyState } from "@/components/empty-state";
import { xemTienLead } from "@/lib/pham-vi-don";
import { laDoiPage } from "@/lib/vai-tro";
import { locKhachLamViec } from "@/lib/khach-an";

export const metadata = { title: "Tìm kiếm · Hương Chất Kids - CRM" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireUser();
  const { q } = await searchParams;
  const query = (q ?? "").trim();

  let rows: Awaited<ReturnType<typeof db.query.leads.findMany>> = [];
  if (query.length >= 2) {
    const text = `%${query}%`;
    const match = or(ilike(leads.phone, text), ilike(leads.name, text))!;

    if (user.role === "admin") {
      rows = await db.query.leads.findMany({
        where: match,
        orderBy: desc(leads.createdAt),
        limit: 50,
        with: { project: { columns: { name: true } } },
      });
    } else {
      const memberIds = await getMemberProjectIds(user.id);
      const inMembers =
        memberIds.length > 0
          ? inArray(leads.projectId, memberIds)
          : eq(leads.id, -1);
      const scope =
        user.role === "ql"
          ? inMembers
          : laDoiPage(user.role)
            ? // CSKH page (25/09/2026): khách ĐÃ NHẮN PAGE của job — cùng phạm vi với
              // quyền xem khách (canViewLead + laKhachNhanPage ở lib/scope.ts).
              and(
                inMembers,
                sql`exists (select 1 from conversations c where c.lead_id = ${leads.id} and c.project_id = ${leads.projectId})`,
              )!
            : // sale / resale (01/10/2026): TRA CỨU mọi khách trong job mình là thành viên —
              // khách không phải của mình mở hồ sơ 360 chỉ đọc (link bên dưới).
              inMembers;
      // Tìm kiếm là cửa dễ lộ nhất: gõ đúng SĐT khách sỉ là ra. Chặn ở đây luôn.
      rows = await db.query.leads.findMany({
        where: and(match, scope, locKhachLamViec(user, { gomKhoLoai: true })),
        orderBy: desc(leads.createdAt),
        limit: 50,
        with: { project: { columns: { name: true } } },
      });
    }
  }

  // TÌM THEO SẢN PHẨM (30/10/2026 — chủ: "đánh tên sản phẩm bất kì và hiện ra hết các khách đã mua"): cùng ô
  // tìm, thêm nhóm "Sản phẩm" (job đang chọn, khớp tên / mã không dấu) → bấm mở danh sách khách đã mua.
  const sanPham =
    query.length >= 2 && !laVanPhong(user.role)
      ? await getSelectedProject(user).then(({ project }) => (project ? timSanPhamCoKhach(project.id, query) : []))
      : [];

  // MỤC 14 — QL/admin chia số NGAY tại kết quả tìm. Nạp nhân sự sale của đúng những
  // project xuất hiện trong kết quả (kết quả có thể trải nhiều job với admin).
  const canAssign = user.role === "admin" || user.role === "ql";
  const staffByProject = new Map<number, { id: number; displayName: string }[]>();
  // Nhân sự nhận CHĂM SÓC (resale) theo project — để chia resale ngay tại kết quả tìm.
  const resaleByProject = new Map<number, { id: number; displayName: string }[]>();
  if (canAssign && rows.length > 0) {
    const pids = [...new Set(rows.map((l) => l.projectId))];
    const [saleLists, resaleLists] = await Promise.all([
      Promise.all(pids.map((pid) => getProjectStaff(pid))),
      Promise.all(pids.map((pid) => getProjectResaleStaff(pid))),
    ]);
    pids.forEach((pid, i) => {
      staffByProject.set(
        pid,
        saleLists[i].map((s) => ({ id: s.id, displayName: s.displayName })),
      );
      resaleByProject.set(
        pid,
        resaleLists[i].map((s) => ({ id: s.id, displayName: s.displayName })),
      );
    });
  }

  return (
    <div className="lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        className="mb-4"
        icon={Search}
        title={<>Tìm kiếm{query && <> · “{query}”</>}</>}
      />

      {sanPham.length > 0 && (
        <section className="mb-4">
          <h2 className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase">
            <PackageSearch className="size-3.5" aria-hidden /> Sản phẩm · xem khách đã mua
          </h2>
          <ul className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
            {sanPham.map((p) => (
              <li key={p.nhanhId}>
                <Link
                  href={`/khach-theo-san-pham?sp=${p.nhanhId}`}
                  className="bg-card border-border hover:bg-muted/50 flex items-center gap-2 rounded-lg border p-2.5 pointer-coarse:min-h-12"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.ten}</span>
                    <span className="text-muted-foreground text-xs">
                      {p.ma && <span className="font-mono">{p.ma} · </span>}
                      <b className="text-foreground tabular-nums">{p.soKhach.toLocaleString("vi-VN")}</b> khách đã mua
                    </span>
                  </span>
                  <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {query.length < 2 ? (
        <EmptyState
          icon={Search}
          title="Nhập từ khóa để tìm"
          description="Nhập tối thiểu 2 ký tự (SĐT, tên khách hoặc tên sản phẩm) vào ô tìm trên cùng."
        />
      ) : rows.length === 0 && sanPham.length > 0 ? null : rows.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Không tìm thấy lead nào"
          description="Bạn chỉ tìm được trong phạm vi lead mình có quyền xem."
        />
      ) : (
        <ul className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
          {rows.map((l) => (
            <li
              key={l.id}
              className="bg-card border-border hc-glow flex h-full flex-col rounded-lg border"
            >
              <Link
                href={
                  // Khách không phải của mình → hồ sơ tra cứu (chỉ đọc), không vào trang làm việc.
                  (user.role === "sale" || user.role === "resale") &&
                  l.assignedTo !== user.id &&
                  l.resaleUserId !== user.id
                    ? `/khach-hang/${l.id}`
                    : `/lead/${l.id}`
                }
                className="focus-visible:ring-ring/40 block flex-1 p-3 focus-visible:ring-2 focus-visible:outline-none"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{l.name}</span>
                  {/* Chỉ admin thấy khách đã ẩn (để khôi phục) — 01/10/2026. */}
                  {l.anLuc && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                      Đã ẩn
                    </span>
                  )}
                  {l.khoLoaiLuc && (
                    <span title={l.khoLoaiLyDo ?? undefined} className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                      Kho loại
                    </span>
                  )}
                  <StatusBadge status={l.status} />
                  <span className="text-muted-foreground ml-auto text-xs">
                    {(l as unknown as { project: { name: string } }).project.name}
                  </span>
                </div>
                <PhoneChip phone={l.phone} className="mt-0.5" />
                <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                  {/* Tiền chỉ người chốt / admin thấy (28/09/2026, lib/pham-vi-don.ts). */}
                  {xemTienLead(user, l) ? `${formatMoney(l.realValue ?? l.value)} · ` : ""}
                  {formatDateTime(l.createdAt)}
                </p>
                {l.assignedTo && (
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    Đang gán:{" "}
                    <span className="text-foreground font-medium">
                      {staffByProject
                        .get(l.projectId)
                        ?.find((s) => s.id === l.assignedTo)?.displayName ?? "—"}
                    </span>
                  </p>
                )}
              </Link>
              {/* Gọi NGAY từ kết quả tìm — tra số xong bấm gọi luôn, không phải mở
                  thêm trang chi tiết. Nằm NGOÀI thẻ Link (không lồng <a> trong <a>). */}
              <div className="border-border flex items-center gap-2 border-t p-2">
                <CallButton
                  leadId={l.id}
                  phone={l.phone}
                  size="icon"
                  className="size-11 shrink-0 rounded-full"
                />
                <span className="text-muted-foreground truncate text-xs">
                  Bấm để gọi {l.phone}
                </span>
              </div>
              {/* MỤC 14 — chia ngay tại đây (nằm NGOÀI thẻ Link để bấm không nhảy trang) */}
              {canAssign && (
                <div className="border-border space-y-1.5 border-t p-2">
                  <AssignInline
                    leadId={l.id}
                    assignedTo={l.assignedTo}
                    staff={staffByProject.get(l.projectId) ?? []}
                  />
                  {/* GIAO CSKH — hiện với MỌI trạng thái (07/09/2026).
                      Trước đây ô này chỉ hiện khi lead đã chốt/lên đơn. Kẹt ở chỗ: ô
                      "Chia cho…" bên trên chỉ liệt kê người có vai trò SALE trong job,
                      nên một lead chưa chốt KHÔNG có đường nào giao cho CSKH cả — QL
                      phải nhờ người khác sửa tay trong CSDL. Nay QL tự giao được, và
                      mỗi lần giao lead chưa chốt đều ghi rõ trong nhật ký lead. */}
                  <AssignResaleInline
                    leadId={l.id}
                    resaleUserId={l.resaleUserId}
                    staff={resaleByProject.get(l.projectId) ?? []}
                    daChot={l.status === "chot" || l.status === "len_don"}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

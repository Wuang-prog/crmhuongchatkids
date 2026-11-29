import Link from "next/link";
import {
  dangLocCham,
  docLocCham,
  qsLocCham,
  whereLocCham,
} from "@/lib/loc-cham-soc";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  sql,
} from "drizzle-orm";
import {
  AlarmClock,
  HeartHandshake,
  History,
  Inbox,
  PhoneCall,
  PhoneOff,
} from "lucide-react";
import { db } from "@/db";
import { leadActivities, leads, type Lead } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import {
  getProjectsForUser,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import {
  formatDateTime,
  formatMoney,
  timeAgo,
  vnDayStart,
  vnEndOfToday,
} from "@/lib/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { STATUS_META, StatusBadge } from "@/lib/status-meta";
import {
  getLeadInteractions,
  type LeadInteraction,
} from "@/lib/lead-interactions";
import { leadCategory, LEAD_CATS, type LeadCat } from "@/lib/lead-category";
import { LeadActivityMeta } from "@/components/lead-activity-meta";
import { LeadAge } from "@/components/lead-age";
import { LeadQualityBadges } from "@/components/lead-quality-badges";
import { PhoneChip } from "@/components/phone-chip";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import {
  findDuplicateSuspects,
  isValidVnPhone,
  type DupSuspect,
} from "@/lib/lead-quality";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
import { CallButton } from "@/components/call-button";
import { QuickLeadActions } from "@/components/quick-lead-actions";
import { StarButton } from "@/components/star-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  needCallCond,
  orderNeedCall,
  type CallListKey,
} from "@/lib/call-queue";
import { LeadFilter } from "./lead-filter";
import { CreateLeadDialog } from "@/app/(app)/leads/create-lead-dialog";
import { docViecCham } from "@/lib/viec-cham-doc";
import { tongGiaTriDonGocSql } from "@/lib/gia-tri-goc";
import { ghiChuChamHien, laDoiTelesale, laKhachTuPageMeta, xemTienLead, xemToanBoDon } from "@/lib/pham-vi-don";
import { thongKeMuaTheoLead } from "@/lib/ho-so-khach";
import { CareTab, type CareLead, type TomTatDonCard } from "./care-tab";
import { locKhachLamViec } from "@/lib/khach-an";

export const metadata = { title: "Lead của tôi · Hương Chất Kids - CRM" };

function LeadCard({
  lead,
  due,
  stale,
  interaction,
  invalidPhone,
  dupOf,
  from,
  order,
  cat,
}: {
  lead: Lead;
  due?: boolean;
  /** Lead "đang gọi" bị bỏ quên >24h — nói rõ VÌ SAO nó nằm trong hàng cần gọi. */
  stale?: boolean;
  interaction?: LeadInteraction;
  invalidPhone?: boolean;
  dupOf?: DupSuspect | null;
  /** Hàng gọi đang đứng — để trang chi tiết có nút Trước/Tiếp (mục 18+20). */
  from?: CallListKey;
  /** Số thứ tự trong hàng gọi (1-based) — sale gọi lần lượt 1→2→3… */
  order?: number;
  /** Nhóm tiến độ tư vấn (mục 19) — dùng cho thẻ lọc. */
  cat?: LeadCat;
}) {
  const returning = Boolean(
    (lead.sourceMeta as Record<string, unknown> | null)?.returning,
  );
  return (
    <div
      // MỤC 19 — nhóm tiến độ tư vấn, để thẻ lọc ẩn/hiện bằng CSS.
      data-cat={cat}
      className="hc-panel hc-lift hover:border-primary/40 flex h-full items-center gap-2 p-2.5 transition-colors"
      style={{
        borderLeftColor: `var(${STATUS_META[lead.status].cssVar})`,
        borderLeftWidth: 3,
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Link
          href={from ? `/lead/${lead.id}?from=${from}` : `/lead/${lead.id}`}
          className="focus-visible:ring-ring/40 min-w-0 rounded-md focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {order !== undefined && (
              <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                {order}
              </span>
            )}
            <span className="font-semibold tracking-tight">{lead.name}</span>
            <StatusBadge status={lead.status} />
            {returning && <ReturningBadge />}
          </div>
          <PhoneChip
            phone={lead.phone}
            variant="chip"
            className="mt-1 text-sm"
          />
          <LeadQualityBadges
            invalidPhone={invalidPhone}
            dupOf={dupOf}
            className="mt-0.5"
          />
          <p className="text-muted-foreground mt-0.5 truncate text-xs">
            {lead.product ?? "—"} ·{" "}
            <span className="tabular-nums">{formatMoney(lead.value)}</span>
          </p>
          {due && lead.henLaiAt && (
            <p className="text-status-hen-lai mt-1 flex items-center gap-1 text-xs font-medium">
              <AlarmClock className="size-3" aria-hidden />
              Hẹn {formatDateTime(lead.henLaiAt)}
            </p>
          )}
          {stale && (
            <p className="text-status-bo mt-1 flex items-center gap-1 text-xs font-medium">
              <History className="size-3" aria-hidden />
              Đang gọi dở, bỏ quên{" "}
              {timeAgo(lead.updatedAt).replace(" trước", "")}
            </p>
          )}
          {/* ĐỒNG HỒ SLA — lead nằm trong tay bao lâu rồi, đổi màu theo ngưỡng. */}
          <LeadAge
            className="mt-1"
            at={(lead.assignedAt ?? lead.createdAt).toISOString()}
            status={lead.status}
            touched={Boolean(interaction?.lastAt)}
            prefix={lead.assignedAt ? "nhận" : "về"}
          />
        </Link>
        {/* 03/09/2026 — PHẢI NẰM NGOÀI <Link>. Nút mở ghi chú là <button> lồng trong <a>:
          stopPropagation KHÔNG huỷ được hành vi mặc định của thẻ <a>, mà lại chặn luôn
          onClick của next/link → trình duyệt TẢI LẠI CẢ TRANG sang /lead/[id] thay vì mở
          ghi chú. Đưa ra ngoài là hết lồng thẻ, bấm mới mở đúng panel ghi chú. */}
        <LeadActivityMeta interaction={interaction} leadId={lead.id} />
        {/* Thao tác nhanh — chỉ lead đang xử lý (khỏi mở lead để hẹn lại/ghi chú/bỏ). */}
        {(lead.status === "moi" ||
          lead.status === "dang_goi" ||
          lead.status === "hen_lai") && <QuickLeadActions leadId={lead.id} />}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1.5 self-start">
        <StarButton leadId={lead.id} starred={lead.starred} />
        <CallButton
          leadId={lead.id}
          phone={lead.phone}
          size="icon"
          className="size-10 rounded-full pointer-coarse:size-12"
        />
      </div>
    </div>
  );
}

/** Số việc lịch chăm hiện ở /my — đủ danh sách ở /viec-hom-nay. */
const SO_VIEC_CHAM_O_MY = 8;

export default async function MyLeadsPage({
  searchParams,
}: {
  // cq = tìm SĐT/tên trong khách chăm · cdf/cdt = lọc theo NGÀY GIAO SỐ (ngày được chia)
  // cgf/cgt = NGÀY GIAO HÀNG · cnf/cnt = NGÀY GHI CHÚ GẦN NHẤT · ccf/cct = LẦN CHĂM SÓC
  // GẦN NHẤT · chf/cht + chqh = HẸN CHĂM SÓC TIẾP (quá hạn) · cnhan = THẺ
  // (chị QL 14/09/2026: "Lọc ngày giao · Lọc ghi chú gần nhất · Gắn thẻ" cho màn chăm sóc)
  searchParams: Promise<{
    tab?: string;
    /** Số khách chăm hiện (60, 120, … 300) — nút "Xem thêm". */
    cn?: string;
    cq?: string;
    cdf?: string;
    cdt?: string;
    cmon?: string;
    cgf?: string;
    cgt?: string;
    cnf?: string;
    cnt?: string;
    ccf?: string;
    cct?: string;
    chf?: string;
    cht?: string;
    chqh?: string;
    cnhan?: string;
  }>;
}) {
  const user = await requireUser();
  // QL cũng trực tiếp gọi lead (nhận về mình) → dùng chung màn "Lead của tôi" với sale.
  // admin cũng vào được (tránh ngõ cụt nếu admin tự nhận lead).
  // 29/11/2026: Sale page + CSKH page nhận số chia ở hàng chờ → có màn Việc như sale.
  requireRolePage(user, ["sale", "resale", "ql", "admin", "sale_page", "cskh"]);
  const sp = await searchParams;
  // BỘ LỌC CHĂM SÓC — đọc MỘT CHỖ (lib/loc-cham-soc.ts) để thanh "← Trước · Tiếp →"
  // ở trang khách dùng đúng bộ lọc này. 24/09/2026: lọc ra 97 khách mà thanh vẫn chạy
  // 1/644 vì hai nơi tự dựng điều kiện riêng.
  const loc = docLocCham(sp);
  const locQs = qsLocCham(sp);
  const careSearch = loc.q;
  // Lọc theo NGÀY GIAO SỐ (resale_assigned_at) — chị QL chia số theo đợt, CSKH lọc đúng
  // đợt mình vừa nhận (yêu cầu 27/07/2026).

  // Lọc thêm cho CSKH (14/09/2026): ngày GIAO HÀNG, ngày GHI CHÚ GẦN NHẤT, THẺ. Ba thứ
  // này /leads đã có nhưng CSKH không vào được /leads — họ chỉ có màn này.
  const careNhan = loc.nhan;
  // Ghi chú gần nhất = max(created_at) ghi chú TAY (note hoặc chăm sóc) — khách chưa
  // có ghi chú thì max = null → không khớp, tự rơi ra khi lọc theo ngày ghi chú.
  const dangLocCare = dangLocCham(loc);
  // admin thường không nằm project_members → scope theo mọi project admin thấy được
  // (để lead admin tự nhận vẫn hiện). ql/sale/resale scope theo project mình là member.
  const memberIds =
    user.role === "admin"
      ? (await getProjectsForUser(user)).map((p) => p.id)
      : await getMemberProjectIds(user.id);
  /**
   * THÊM SỐ BẰNG TAY NGAY TẠI MÀN LÀM VIỆC (07/09/2026 — chị QL yêu cầu).
   *
   * Nút này vốn CHỈ có ở /leads, mà /leads chặn chỉ admin/QL vào. Nghĩa là sale và
   * CSKH — đúng những người đang cầm điện thoại khi khách quen giới thiệu người mới
   * — KHÔNG có cửa nào để nhập số, dù server (taoLeadThuCong) vốn đã cho phép họ và
   * còn revalidate sẵn đường dẫn /my. Số ghi ra giấy rồi mất.
   *
   * Sale/CSKH thêm thì số tự về tay chính họ (không có ô "Giao cho"); QL/admin thêm
   * ở đây cũng về tay mình — muốn chia cho người khác thì dùng /leads như cũ.
   */
  const { project: jobDangChon } = await getSelectedProject(user);
  // resale: chỉ chăm sóc, không có lead gọi (assigned_to) → bỏ hẳn query lead gọi.
  // 29/11/2026: resale CÓ THỂ được chia số gọi ở hàng chờ → luôn đọc lead gọi; màn chỉ-chăm-sóc
  // chỉ dùng khi resale KHÔNG giữ số gọi nào (xem `chiChamSoc` bên dưới).
  const isResale = false;
  const laResale = user.role === "resale";
  const endTodayCare = vnEndOfToday();

  // Chăm sóc: query TÁCH — resale có thể giữ hàng nghìn khách, không load hết 1 lần.
  const careScope = and(
    eq(leads.resaleUserId, user.id),
    // KHÔNG lọc theo trạng thái (07/09/2026).
    //
    // Trước đây chỉ liệt kê lead `chot`/`len_don`. Đúng khi khách vào tay CSKH chỉ
    // bằng một đường: hàng chờ chăm sóc sau bán. Nay có thêm hai đường — QL giao tay
    // một số chưa chốt, và chính CSKH tự nhập số khách quen giới thiệu — cả hai đều
    // tạo lead trạng thái `moi`. Giữ bộ lọc cũ thì số được giao NẰM TRONG CSDL mà
    // không màn hình nào của người nhận hiện ra: giao xong coi như mất.
    // Thẻ trạng thái vẫn hiện trên từng dòng nên không lẫn khách đã mua với khách mới.
    inArray(leads.projectId, memberIds),
    locKhachLamViec(user),
  );
  /**
   * LỌC THEO THÁNG KHÁCH NHẬN HÀNG (`delivered_at`).
   *
   * 11/08/2026 — nhân viên chăm sóc muốn "lọc số theo tháng để gọi, như tài khoản QL
   * nhìn được". Màn QL (/resale) có sẵn ô "Tháng giao" kèm số lượng, nhưng màn đó chỉ
   * admin/QL vào được; người chăm sóc chỉ có tab này, mà tab này lại chỉ lọc theo NGÀY
   * ĐƯỢC CHIA SỐ — không phải thứ họ cần khi muốn gọi lại khách mua tháng nào.
   *
   * Dùng `delivered_at` (ngày khách nhận hàng) chứ không dùng ngày chia: khách mua
   * tháng nào là mốc gọi lại có ý nghĩa, còn ngày chia chỉ phản ánh lúc quản lý bấm nút.
   */
  const cmon = loc.thang;
  // Mốc đầu/cuối tháng tính THẲNG TỪ CHUỖI "YYYY-MM", không đi qua getUTCMonth().
  //
  // Bản đầu (11/08/2026) sai đúng chỗ này: `new Date("2026-08-01T00:00:00+07:00")` là
  // 2026-07-31T17:00Z, nên `getUTCMonth()` trả về THÁNG 7; cộng 1 ra lại tháng 8 và mốc
  // cuối rơi vào 31/07 16:59Z — tức KẾT THÚC TRƯỚC LÚC BẮT ĐẦU. Mọi tháng đều ra rỗng
  // trong khi ô chọn vẫn ghi "08/2026 (412)". Cả tính năng chết mà nhìn như không có lỗi.

  // 28/09/2026 (chủ: "tối ưu tốc độ mượt mà"): tải 60 khách trước, bấm "Xem thêm" lên
  // tới 300 — trước đây dựng sẵn 200 thẻ, trang của CSKH nặng ~700KB mỗi lần mở.
  // 03/10/2026 (chủ: "khách được chia load rất lâu" — đo điện thoại tầm trung: 4.050 phần tử,
  // ~4,9s lần đầu, các trang khác ~900 phần tử): còn 30 thẻ/lượt, bấm "Xem thêm" +30.
  const BUOC_CHAM = 30;
  const CARE_LIST_LIMIT = Math.min(300, Math.max(BUOC_CHAM, Math.floor((Number(sp.cn) || BUOC_CHAM) / BUOC_CHAM) * BUOC_CHAM));
  const xemThemCham = (tab: string | null) =>
    CARE_LIST_LIMIT >= 300
      ? null
      : `/my?${[tab ? `tab=${tab}` : "", locQs, `cn=${CARE_LIST_LIMIT + BUOC_CHAM}`].filter(Boolean).join("&")}`;

  const [
    myLeads,
    needCallRows,
    myTotalR,
    careDueRows,
    careListRows,
    careTotalR,
    careByMonth,
    thangNhanSo,
  ] =
    memberIds.length > 0
      ? await Promise.all([
          isResale
            ? Promise.resolve([] as Lead[])
            : db.query.leads.findMany({
                where: and(
                  eq(leads.assignedTo, user.id),
                  inArray(leads.projectId, memberIds),
                  locKhachLamViec(user),
                ),
                // Lead ưu tiên (sao) lên đầu — khớp nav Trước/Tiếp (call-queue).
                orderBy: [desc(leads.starred), desc(leads.updatedAt)],
                limit: 500,
              }),
          /**
           * LEAD CẦN GỌI — TRUY VẤN RIÊNG, KHÔNG ĐI QUA TRẦN 500 (03/09/2026).
           *
           * Trước đây tab "Cần gọi" lọc lại từ chính mảng `myLeads` đã cắt còn 500 lead
           * mới cập nhật nhất. Sale giữ hơn 500 khách thì lead cần gọi nằm ngoài 500 đó
           * BIẾN MẤT khỏi màn hình — không ai gọi, không ai biết. Đây là tiền quảng cáo
           * đã tiêu mà khách nằm im. Dùng chung `needCallCond()` với badge ở layout và
           * dashboard nên ba nơi luôn ra cùng một con số.
           */
          isResale
            ? Promise.resolve([] as Lead[])
            : db.query.leads.findMany({
                where: and(
                  eq(leads.assignedTo, user.id),
                  inArray(leads.projectId, memberIds),
                  locKhachLamViec(user),
                  needCallCond(new Date()),
                ),
                orderBy: [desc(leads.starred), desc(leads.updatedAt)],
              }),
          // Tổng lead đang giữ — để nói THẬT khi tab "Tất cả" bị cắt ở 500.
          isResale
            ? Promise.resolve([{ n: 0 }])
            : db
                .select({ n: count() })
                .from(leads)
                .where(
                  and(
                    eq(leads.assignedTo, user.id),
                    inArray(leads.projectId, memberIds),
                    locKhachLamViec(user),
                  ),
                ),
          // Hôm nay cần chăm — đến hẹn (resaleNextAt <= cuối hôm nay). Ẩn khi đang tìm.
          dangLocCare
            ? Promise.resolve([] as Lead[])
            : db.query.leads.findMany({
                where: and(careScope, lte(leads.resaleNextAt, endTodayCare)),
                orderBy: asc(leads.resaleNextAt),
                limit: 300,
              }),
          // Danh sách duyệt (gần nhất) HOẶC kết quả tìm SĐT/tên, có thể kèm lọc theo
          // NGÀY GIAO SỐ (resale_assigned_at).
          db.query.leads.findMany({
            where: whereLocCham(loc, careScope),
            // Thứ tự PHẢI khớp hàng "my-care" trong lib/call-queue.ts — lệch thứ tự là
            // nút Tiếp nhảy sang khách khác với thứ tự trên danh sách.
            orderBy: desc(leads.closedAt),
            limit: CARE_LIST_LIMIT,
          }),
          db.select({ n: count() }).from(leads).where(careScope),
          // Số khách theo THÁNG NHẬN HÀNG — để ô chọn tháng hiện luôn số lượng, người
          // chăm sóc biết tháng nào còn bao nhiêu khách mà chia việc gọi.
          db
            .select({
              mon: sql`to_char(date_trunc('month', ${leads.deliveredAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`.mapWith(
                String,
              ),
              n: sql`count(*)::int`.mapWith(Number),
            })
            .from(leads)
            .where(and(careScope, isNotNull(leads.deliveredAt)))
            .groupBy(sql`1`)
            .orderBy(sql`1 desc`),
          // SỐ ĐƯỢC CHIA THEO THÁNG + DOANH SỐ NHẬN (26/08/2026).
          //
          // Sếp vào thử tài khoản nhân viên: người cầm 500 số cần biết tháng 8 nhận
          // 100 số trị giá bao nhiêu, tháng 7 nhận 200 số trị giá bao nhiêu. Trước
          // đây màn này chỉ đếm được số khách theo tháng GIAO HÀNG, không có tiền và
          // không theo tháng ĐƯỢC CHIA — hai mốc khác hẳn nhau.
          db
            .select({
              mon: sql`to_char(date_trunc('month', ${leads.resaleAssignedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`.mapWith(
                String,
              ),
              n: sql`count(*)::int`.mapWith(Number),
              // THEO ĐƠN GỐC, không theo real_value hiện tại (14/09/2026) — real_value
              // bị đè mỗi lần lên đơn tái mua nên DS nhận tháng cũ nhảy số. Xem
              // lib/gia-tri-goc.ts.
              ds: tongGiaTriDonGocSql().mapWith(Number),
            })
            .from(leads)
            .where(and(careScope, isNotNull(leads.resaleAssignedAt)))
            .groupBy(sql`1`)
            .orderBy(sql`1 desc`),
        ])
      : [
          [] as Lead[], // myLeads
          [] as Lead[], // needCallRows
          [{ n: 0 }], // myTotalR
          [] as Lead[], // careDueRows
          [] as Lead[], // careListRows
          [{ n: 0 }], // careTotalR
          [] as { mon: string; n: number }[],
          [] as { mon: string; n: number; ds: number }[],
        ];

  // Ghi chú TAY gần nhất (note/cham_soc) cho card chăm sóc — chị QL cần thấy dòng chăm
  // cuối cùng ngay trên danh sách, không phải mở từng khách.
  const careInteractions = await getLeadInteractions(
    [...new Set([...careDueRows, ...careListRows].map((l) => l.id))],
    user,
  );

  // Khách được giao CHĂM: "Chốt: …" là đơn đầu do người khác bán, ghi chú chăm có tóm tắt
  // lịch sử mua → che (28/09/2026, lib/pham-vi-don.ts). Phải chạy TRƯỚC toCareLead.
  const doiTls = await laDoiTelesale(user);
  for (const l of [...careDueRows, ...careListRows]) {
    if (!xemTienLead(user, l)) {
      l.value = null;
      l.realValue = null;
    }
    // Đội TLsale nhận khách từ page: chỉ lấy SĐT, không đọc ghi chú chăm của đội page.
    l.resaleNote = doiTls && laKhachTuPageMeta(l.sourceMeta)
      ? null
      : ghiChuChamHien(user, l.resaleNote, l.resaleUserId === user.id);
  }
  const toCareLead = (l: Lead): CareLead => ({
    id: l.id,
    tongMua: l.tongMua,
    hangTvGhiDe: l.hangTvGhiDe,
    name: l.name,
    phone: l.phone,
    status: l.status,
    value: l.value,
    realValue: l.realValue,
    closedAt: l.closedAt?.toISOString() ?? null,
    deliveredAt: l.deliveredAt?.toISOString() ?? null,
    resaleAssignedAt: l.resaleAssignedAt?.toISOString() ?? null,
    resaleNextAt: l.resaleNextAt?.toISOString() ?? null,
    resaleNote: l.resaleNote,
    lastNote: careInteractions.get(l.id)?.lastNote ?? null,
    lastAt: careInteractions.get(l.id)?.lastAt ?? null,
    nhan: l.nhan ?? [],
    createdAt: l.createdAt.toISOString(),
  });
  const careDue = careDueRows.map(toCareLead);
  const dueIdSet = new Set(careDue.map((l) => l.id));
  // Danh sách duyệt bỏ những khách đã nằm ở "hôm nay cần chăm" (khỏi lặp).
  const careList = careListRows
    .filter((l) => dangLocCare || !dueIdSet.has(l.id))
    .map(toCareLead);
  const careTotal = Number(careTotalR[0]?.n ?? 0);

  // BẢNG THÀNH TÍCH HÔM NAY (giờ VN) cho người GỌI (sale/ql/admin) — tự theo dõi tiến độ.
  const dayStart = vnDayStart();
  const [callsTodayR, closedTodayR] =
    !isResale && memberIds.length > 0
      ? await Promise.all([
          db
            .select({ n: count() })
            .from(leadActivities)
            .where(
              and(
                eq(leadActivities.userId, user.id),
                eq(leadActivities.type, "goi"),
                gte(leadActivities.createdAt, dayStart),
              ),
            ),
          db
            .select({
              n: count(),
              rev: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`,
            })
            .from(leads)
            .where(
              and(
                eq(leads.assignedTo, user.id),
                inArray(leads.projectId, memberIds),
                inArray(leads.status, ["chot", "len_don"]),
                isNotNull(leads.closedAt),
                gte(leads.closedAt, dayStart),
              ),
            ),
        ])
      : [[{ n: 0 }], [{ n: 0, rev: 0 }]];
  // "DS nhận" = giá trị ĐƠN GỐC do người khác bán → chỉ admin (28/09/2026, pham-vi-don).
  const thangNhanSoHien = thangNhanSo.map((m) => ({
    ...m,
    ds: xemToanBoDon(user) ? m.ds : null,
  }));
  const callsToday = Number(callsTodayR[0]?.n ?? 0);
  const closedToday = Number(closedTodayR[0]?.n ?? 0);
  const revToday = Number(closedTodayR[0]?.rev ?? 0);

  // LỊCH CHĂM SAU GIAO HÀNG — việc do cron sinh ở mốc D3/D7/D15/D30/D45/D60.
  // Lấy khách CỦA MÌNH + khách chưa ai chăm (3.153 khách đã giao hiện không thuộc về
  // ai; khoá lại thì không ai gọi được). Không tự gán — ai gọi thì bấm "Đã gọi".
  // Đơn đã mua của các khách đang hiện — CSKH cần biết trước khi bấm gọi.
  // 18/09/2026: đổi sang lib/ho-so-khach (chỉ đếm đơn GIAO THÀNH CÔNG + hạng khách),
  // cùng nguồn với trang chi tiết và /resale. Ép về khối phẳng để đưa sang client.
  const donTheoLead: Record<number, TomTatDonCard> = Object.fromEntries(
    [
      ...(
        await thongKeMuaTheoLead(
          [...new Set([...careDueRows, ...careListRows].map((l) => l.id))],
          user,
        )
      ).entries(),
    ].map(([id, t]) => [
      id,
      {
        soDon: t.soDonGiao,
        tongTien: t.tongTien,
        soDonHong: t.soDonHong,
        ganNhat: t.donCuoiAt,
        sanPham: t.sanPham.map((s) => s.ten),
        hang: t.hang,
      },
    ]),
  );

  const viecCham = await docViecCham({
    nguoiXem: user,
    projectIds: memberIds,
    chiCuaUserId: user.id,
    // 03/10/2026: chỉ 8 việc gần hạn nhất (+1 để biết còn nữa) — đủ việc ở trang
    // /viec-hom-nay. 30 thẻ việc ở đây chiếm ~1/3 dung lượng trang.
    limit: SO_VIEC_CHAM_O_MY + 1,
  });

  // resale: màn chỉ có danh sách khách chăm sóc (tái dùng CareTab của sale).
  const chiChamSoc = laResale && Number(myTotalR?.[0]?.n ?? 0) === 0;
  if (chiChamSoc) {
    return (
      <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
        <PageHeader
          icon={HeartHandshake}
          title="Khách chăm sóc"
          description={`${careTotal.toLocaleString("vi-VN")} khách được giao chăm sóc & up đơn tái mua`}
          className="mb-3 lg:flex-none"
          actions={
            jobDangChon ? <CreateLeadDialog projectId={jobDangChon.id} /> : null
          }
        />
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
          <CareTab
            viecCham={viecCham}
            due={careDue}
            list={careList}
            total={careTotal}
            search={careSearch}
            dateFrom={sp.cdf}
            dateTo={sp.cdt}
            giaoFrom={sp.cgf}
            giaoTo={sp.cgt}
            noteFrom={sp.cnf}
            noteTo={sp.cnt}
            chamFrom={sp.ccf}
            chamTo={sp.cct}
            henFrom={sp.chf}
            henTo={sp.cht}
            henQuaHan={sp.chqh === "1"}
            qs={locQs}
            gioiHan={CARE_LIST_LIMIT}
            xemThemHref={xemThemCham(null)}
            nhan={careNhan || undefined}
            month={cmon || undefined}
            byMonth={careByMonth}
            thangNhanSo={thangNhanSoHien}
            donTheoLead={donTheoLead}
          />
        </div>
      </div>
    );
  }

  // Hoạt động gần nhất + note mới nhất của lead mình (nhắc lần gọi trước, tránh gọi lặp)
  const myInteractions = await getLeadInteractions(myLeads.map((l) => l.id), user);
  const myDupMap = findDuplicateSuspects(
    myLeads.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      createdAt: l.createdAt.toISOString(),
    })),
  );

  // Server component chạy mỗi request — lấy giờ hiện tại tại đây là chủ đích
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  // Dùng CHUNG hàm sắp xếp với call-queue (nút Trước/Tiếp ở trang chi tiết) — nếu mỗi
  // nơi tự sort thì thứ tự sẽ lệch và "Tiếp" nhảy sai khách.
  // Lấy từ truy vấn RIÊNG (không bị trần 500) — xem chú thích ở khối truy vấn.
  const needCall = orderNeedCall(needCallRows, now);
  const myTotal = Number(myTotalR?.[0]?.n ?? myLeads.length);
  // MỤC 19 — đếm theo nhóm tiến độ để hiện số trên từng thẻ lọc.
  const catCounts = Object.fromEntries(LEAD_CATS.map((c) => [c, 0])) as Record<
    LeadCat,
    number
  >;
  for (const l of myLeads) {
    catCounts[leadCategory(l.status, myInteractions.get(l.id))] += 1;
  }

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        icon={PhoneCall}
        title="Việc của tôi"
        description={`${needCall.length} cần gọi · ${careTotal.toLocaleString("vi-VN")} khách chăm sóc`}
        className="mb-3 lg:flex-none"
        actions={
          jobDangChon ? <CreateLeadDialog projectId={jobDangChon.id} /> : null
        }
      />

      {/* Thành tích HÔM NAY của mình — tự theo dõi tiến độ. Tự làm mới định kỳ nên lead
          hẹn tới giờ nổi lên (tab Cần gọi) và số liệu cập nhật mà không cần F5. */}
      <AutoRefresh seconds={120} />
      <div className="mb-2.5 flex flex-wrap gap-1.5 lg:flex-none">
        <div className="hc-panel flex items-center gap-1.5 px-2.5 py-1.5">
          <PhoneCall className="text-primary size-4" aria-hidden />
          <span className="text-muted-foreground text-xs">Hôm nay đã gọi</span>
          <span className="font-semibold tabular-nums">{callsToday}</span>
        </div>
        <div className="hc-panel flex items-center gap-1.5 px-2.5 py-1.5">
          <span className="text-status-chot text-xs font-medium">Chốt</span>
          <span className="font-semibold tabular-nums">{closedToday}</span>
        </div>
        <div className="hc-panel flex items-center gap-1.5 px-2.5 py-1.5">
          <span className="text-muted-foreground text-xs">Doanh số</span>
          <span className="text-status-chot font-semibold tabular-nums">
            {formatMoney(revToday)}
          </span>
        </div>
      </div>

      {/* defaultValue theo ?tab= để pagination/tìm/ nút "← danh sách" của tab Chăm sóc
          reload vẫn ở đúng tab (trước đây /my?tab=care vẫn mở tab Cần gọi). */}
      <Tabs
        defaultValue={sp.tab === "care" || sp.tab === "all" ? sp.tab : "need"}
        className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
      >
        <TabsList className="w-full pointer-coarse:h-11 lg:flex-none">
          <TabsTrigger value="need" className="flex-1">
            Cần gọi ({needCall.length})
          </TabsTrigger>
          <TabsTrigger value="all" className="flex-1">
            Tất cả (
            {myLeads.length === myTotal
              ? myLeads.length
              : `${myLeads.length}/${myTotal}`}
            )
          </TabsTrigger>
          <TabsTrigger value="care" className="flex-1">
            Chăm sóc ({careTotal.toLocaleString("vi-VN")})
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="need"
          className="hc-stagger mt-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))] lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 lg:content-start"
        >
          {needCall.length === 0 && (
            <EmptyState
              className="col-span-full"
              icon={PhoneOff}
              title="Không còn lead cần gọi"
              description="Lead mới được chia, hẹn tới giờ, hoặc đang gọi dở mà quá 24 giờ chưa đụng lại sẽ hiện ở đây."
            />
          )}
          {needCall.map((l, i) => (
            <LeadCard
              key={l.id}
              lead={l}
              due={l.status === "hen_lai"}
              stale={l.status === "dang_goi"}
              interaction={myInteractions.get(l.id)}
              invalidPhone={!isValidVnPhone(l.phone)}
              dupOf={myDupMap.get(l.id) ?? null}
              from="my-need"
              order={i + 1}
            />
          ))}
        </TabsContent>
        <TabsContent
          value="all"
          className="mt-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1"
        >
          {myLeads.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Chưa có lead nào"
              description="Lead được chia cho bạn sẽ hiện ở đây."
            />
          ) : (
            <LeadFilter counts={catCounts}>
              {myLeads.map((l, i) => (
                <LeadCard
                  key={l.id}
                  lead={l}
                  interaction={myInteractions.get(l.id)}
                  invalidPhone={!isValidVnPhone(l.phone)}
                  dupOf={myDupMap.get(l.id) ?? null}
                  from="my-all"
                  order={i + 1}
                  cat={leadCategory(l.status, myInteractions.get(l.id))}
                />
              ))}
            </LeadFilter>
          )}
        </TabsContent>
        <TabsContent
          value="care"
          className="mt-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1"
        >
          <CareTab
            viecCham={viecCham}
            due={careDue}
            list={careList}
            total={careTotal}
            search={careSearch}
            dateFrom={sp.cdf}
            dateTo={sp.cdt}
            giaoFrom={sp.cgf}
            giaoTo={sp.cgt}
            noteFrom={sp.cnf}
            noteTo={sp.cnt}
            chamFrom={sp.ccf}
            chamTo={sp.cct}
            henFrom={sp.chf}
            henTo={sp.cht}
            henQuaHan={sp.chqh === "1"}
            qs={locQs}
            gioiHan={CARE_LIST_LIMIT}
            xemThemHref={xemThemCham("care")}
            nhan={careNhan || undefined}
            month={cmon || undefined}
            byMonth={careByMonth}
            thangNhanSo={thangNhanSoHien}
            donTheoLead={donTheoLead}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

import Link from "next/link";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  isNotNull,
  lte,
  notInArray,
  sql,
} from "drizzle-orm";
import {
  CalendarClock,
  Database,
  HeartHandshake,
  Inbox,
  PhoneCall,
  Truck,
  Upload,
  Webhook,
} from "lucide-react";
import { db } from "@/db";
import { leads, type Lead } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getLeadInteractions } from "@/lib/lead-interactions";
import {
  getProjectResaleStaff,
  getSelectedProject,
  requireRolePage,
} from "@/lib/scope";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  ROLE_LABEL,
  vnEndOfToday,
} from "@/lib/format";
import {
  MIN_ORDER_OPTIONS,
  MIN_VALUE_OPTIONS,
  MAX_ASSIGN_BATCH,
  RESALE_PAGE_SIZE,
  RESALE_SORT_OPTIONS,
  monthLabel,
  paginate,
  parseMinOrders,
  parseMinValue,
  parsePage,
  parseResaleSort,
  splitImportCode,
  vnDayEndOf,
  vnDayStartOf,
  vnMonthRange,
} from "@/lib/resale-queue";
import { STATUS_META, StatusBadge } from "@/lib/status-meta";
import { resaleEligibleCond, resaleVisibleCond } from "@/lib/resale-gate";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
import { PageHeader } from "@/components/page-header";
import { PhoneChip } from "@/components/phone-chip";
import { EmptyState } from "@/components/empty-state";
import { Pagination } from "@/components/pagination";
import { shippingOrders } from "@/db/schema";
import { NHANH_IMPORT_PROJECT_SLUG } from "@/lib/nhanh-import-success";
import { docViecCham } from "@/lib/viec-cham-doc";
import { thongKeMuaTheoLead, type ThongKeMua } from "@/lib/ho-so-khach";
import { HANG_KHACH_LOC, isHangKhach } from "@/lib/hang-khach";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { tongGiaTriDonGocSql } from "@/lib/gia-tri-goc";
import { ghiChuChamHien, xemTienLead, xemToanBoDon } from "@/lib/pham-vi-don";
import { CareTaskList } from "@/components/care-task-list";
import { ResaleAssignClient } from "./resale-assign-client";
import { ResaleReassignClient } from "./resale-reassign-client";
import { ImportNhanhSuccessButton } from "./import-success-button";
import { NoProject } from "@/components/no-project";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";
import { locKhachLamViec } from "@/lib/khach-an";

export const metadata = { title: "Chăm sóc sau bán · Hương Chất Kids - CRM" };

type Filters = {
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
  lpage?: string; // trang của danh sách "Đã gán resale"
  amon?: string; // "YYYY-MM" — THÁNG NHẬN SỐ (resale_assigned_at) của danh sách đã gán
  anv?: string; // id người chăm đang giữ
  // --- Hàng chờ chia (tiền tố q) ---
  qmon?: string; // "YYYY-MM" — tháng GIAO HÀNG
  qfrom?: string; // ngày giao từ
  qto?: string; // ngày giao đến
  qmin?: string; // số đơn đã mua tối thiểu
  qval?: string; // giá trị tích luỹ tối thiểu (VND)
  qhang?: string; // hạng khách (lib/hang-khach) — cột cache leads.hang_khach
  qsort?: string; // recent | orders | stale
  qpage?: string;
};

/** Số lead "đã gán" mỗi trang — trước đây đổ 200 thẻ 1 lượt cùng 300 thẻ hàng chờ. */
const ASSIGNED_PAGE_SIZE = RESALE_PAGE_SIZE;
/** Trần thẻ "Hôm nay cần chăm" hiển thị cùng lúc. */
const DUE_LIMIT = 30;

function ResaleRow({
  lead,
  highlight,
  lastNote,
  don,
}: {
  lead: Lead;
  highlight?: boolean;
  /** Tóm tắt đơn đã mua + hạng — QL chia số cần biết khách này giá trị thế nào. */
  don?: ThongKeMua;
  /**
   * GHI CHÚ TAY GẦN NHẤT (note/cham_soc) của khách.
   *
   * 11/08/2026 — chị QL cần "nhìn bên ngoài để xem ghi chú gần nhất là gì", không phải
   * mở từng khách. Màn /leads và tab Chăm sóc ở /my đã có, riêng màn này thì chưa —
   * mà đây đúng là màn QL dùng để phân việc chăm sóc.
   */
  lastNote?: string | null;
}) {
  const { code, name } = splitImportCode(lead.name);
  return (
    <Link
      href={`/lead/${lead.id}`}
      className="bg-card border-border hover:border-primary/40 hc-lift block h-full rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
      style={{
        borderLeftColor: `var(${STATUS_META[lead.status].cssVar})`,
        borderLeftWidth: 3,
        ...(highlight
          ? {
              backgroundColor:
                "color-mix(in oklab, var(--accent-warm) 7%, var(--card))",
            }
          : {}),
      }}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{name}</span>
        <StatusBadge status={lead.status} />
        <HangThanhVienBadge tongMua={lead.tongMua} ghiDe={lead.hangTvGhiDe} />
        <HangKhachBadge
          hang={don?.hang.hang}
          nguDong={don?.hang.nguDong}
          coDonHong={don?.hang.coDonHong}
        />
      </div>
      {/* Mã import Sheet cũ tách khỏi tên — để đối chiếu, không chen vào tên khách. */}
      {code && (
        <span className="text-muted-foreground font-mono text-[10px]">
          {code}
        </span>
      )}
      <div className="mt-0.5">
        <PhoneChip phone={lead.phone} variant="plain" />
      </div>
      <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
        <span>Chốt: {formatMoney(lead.realValue ?? lead.value)}</span>
        <span>Giao: {formatDate(lead.deliveredAt)}</span>
        {lead.resaleNextAt && (
          <span
            className={highlight ? "text-accent-warm font-medium" : undefined}
          >
            <CalendarClock className="mr-0.5 inline size-3" aria-hidden />
            Chăm: {formatDateTime(lead.resaleNextAt)}
          </span>
        )}
      </div>
      {/* ĐƠN ĐÃ MUA — 26/08/2026, trước đây thẻ chỉ có tên + SĐT + một số tiền. */}
      {don && don.soDonGiao > 0 && (
        <div className="border-border/60 mt-1.5 border-t pt-1.5">
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
            <span className="text-foreground font-medium">
              {don.soDonGiao} đơn · {formatMoney(don.tongTien)}
            </span>
            {don.donCuoiAt && <span>gần nhất {formatDate(don.donCuoiAt)}</span>}
            {don.soDonHong > 0 && (
              <span className="text-status-bo">{don.soDonHong} trả/hủy</span>
            )}
          </div>
          {don.sanPham.length > 0 && (
            <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
              {don.sanPham.map((s) => s.ten).join(" · ")}
            </p>
          )}
        </div>
      )}
      {/* Ưu tiên ghi chú TAY gần nhất (người chăm vừa gọi vừa ghi); không có thì mới
          hiện ghi chú cố định của hồ sơ. */}
      {(lastNote || lead.resaleNote) && (
        <p className="text-muted-foreground mt-1 truncate text-xs italic">
          {lastNote ?? lead.resaleNote}
        </p>
      )}
    </Link>
  );
}

export default async function ResalePage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const user = await requireUser();
  // Màn quản lý chăm sóc (giao số + xem toàn bộ) — chỉ admin/QL.
  // Sale xem "Chăm sóc" của mình trong tab ở /my.
  requireRolePage(user, ["admin", "ql"]);
  const f = await searchParams;

  // "Hôm nay" theo giờ VN, không theo giờ server (UTC)
  const endToday = vnEndOfToday();
  // Server component chạy mỗi request — lấy mốc hiện tại 1 lần cho badge "Mới giao".
  // eslint-disable-next-line react-hooks/purity
  const freshCutoff = Date.now() - 3 * 86400_000;

  const { project } = await getSelectedProject(user);
  if (!project) {
    return <NoProject coTheTao={user.role === "admin"} />;
  }
  const heading = project.name;
  const scopeConds = [
    eq(leads.projectId, project.id),
    inArray(leads.status, ["chot", "len_don"]),
    // Khách sỉ không vào hàng chờ chăm sóc — sếp tự giữ mối.
    ...(locKhachLamViec(user) ? [locKhachLamViec(user)!] : []),
  ];
  /**
   * ĐANG GIỮ = mọi khách đứng tên một CSKH, KHÔNG lọc trạng thái.
   *
   * Hàng chờ chia thì vẫn chỉ nhận lead đã chốt & đã giao (scopeConds ở trên) — đó
   * là hàng sau bán thật. Nhưng con số "đang giữ" phải đếm ĐÚNG những gì người đó
   * đang cầm, kể cả số QL giao tay hoặc chính họ tự nhập (trạng thái `moi`), nếu
   * không thì ô đảo số hiện (0) trong khi danh sách bên trong vẫn ra khách.
   */
  const scopeGiu = [
    eq(leads.projectId, project.id),
    ...(locKhachLamViec(user) ? [locKhachLamViec(user)!] : []),
  ];

  // Hàng chờ chia = đã đủ điều kiện resale, chưa gán ai.
  const queueBase = [
    ...scopeConds,
    isNull(leads.resaleUserId),
    resaleEligibleCond(),
  ];

  /* ---------------- Bộ lọc hàng chờ ---------------- */
  // Tệp mua lại là nơi ra lãi (ROAS đơn đầu < 1) → QL phải lọc được theo NGÀY GIAO,
  // SỐ ĐƠN ĐÃ MUA và GIÁ TRỊ TÍCH LUỸ rồi chia cả tệp trong 1 lệnh.
  const qmon = /^\d{4}-\d{2}$/.test(f.qmon ?? "") ? f.qmon! : "";
  const monRange = vnMonthRange(qmon);
  const qFromD = monRange?.from ?? vnDayStartOf(f.qfrom);
  const qToD = monRange?.to ?? vnDayEndOf(f.qto);
  // 28/09/2026 — PHẠM VI ĐƠN (lib/pham-vi-don.ts): số đơn đã mua, tích luỹ, hạng là LỊCH
  // SỬ MUA của khách (đơn người khác bán). Người chia data (QL) chia theo tên + SĐT: không
  // lọc/sắp/hiện các số đó. Chỉ admin.
  const xemHet = xemToanBoDon(user);
  const minOrders = xemHet ? parseMinOrders(f.qmin) : 0;
  const minValue = xemHet ? parseMinValue(f.qval) : 0;
  const qhang = xemHet && isHangKhach(f.qhang) ? f.qhang : "";
  const sortXin = parseResaleSort(f.qsort);
  const sort = !xemHet && sortXin === "orders" ? "recent" : sortXin;

  // Số đơn + tổng COD của từng khách. CLAUDE.md: import Nhanh gom đơn THEO SĐT →
  // 1 khách = 1 lead + n `shipping_orders`, nên đếm theo lead_id là đếm theo khách.
  const orderAgg = db
    .select({
      leadId: shippingOrders.leadId,
      nOrders: sql<number>`count(*)::int`.as("n_orders"),
      totalCod: sql<number>`coalesce(sum(${shippingOrders.codAmount}), 0)`.as(
        "total_cod",
      ),
    })
    .from(shippingOrders)
    .where(
      and(
        eq(shippingOrders.projectId, project.id),
        // 11/08/2026 — CHỈ TÍNH ĐƠN THẬT SỰ MUA. Trước đây gộp mọi đơn bất kể trạng
        // thái, nên khách đặt 3 lần rồi BOM HÀNG cả 3 (`huy`/`tra_hang`) vẫn hiện
        // "3 đơn · 4.500.000₫ tích luỹ", lọt qua bộ lọc "đã mua ≥3 đơn" và được đẩy
        // lên đầu hàng VIP cho QL chia — đúng loại khách phải xếp xuống cuối.
        // Đơn thử (is_mock) cũng phải loại, nếu không số tích luỹ là số ảo.
        // Cùng cách loại trừ mà /reconcile dùng khi tính tiền.
        notInArray(shippingOrders.status, ["huy", "tra_hang"]),
        eq(shippingOrders.isMock, false),
      ),
    )
    .groupBy(shippingOrders.leadId)
    .as("order_agg");

  const nOrdersExpr = sql<number>`coalesce(${orderAgg.nOrders}, 0)`;
  const totalCodExpr = sql<number>`coalesce(${orderAgg.totalCod}, 0)`;

  const queueWhere = and(
    ...queueBase,
    ...(qFromD ? [gte(leads.deliveredAt, qFromD)] : []),
    ...(qToD ? [lte(leads.deliveredAt, qToD)] : []),
    ...(minOrders > 0 ? [sql`${nOrdersExpr} >= ${minOrders}`] : []),
    ...(minValue > 0 ? [sql`${totalCodExpr} >= ${minValue}`] : []),
    // HẠNG KHÁCH (18/09/2026) — cột cache; null coi như tiềm năng (cùng luật /leads).
    ...(qhang
      ? [
          qhang === "tiem_nang"
            ? sql`coalesce(${leads.hangKhach}, 'tiem_nang') = 'tiem_nang'`
            : eq(leads.hangKhach, qhang),
        ]
      : []),
  );

  // Sắp xếp: mua gần nhất trước (mặc định) / mua nhiều đơn nhất / lâu chưa chăm nhất.
  // Luôn kèm id làm mốc phá hoà — thiếu nó thì phân trang lặp/nhảy cóc bản ghi.
  const queueOrder =
    sort === "orders"
      ? [desc(nOrdersExpr), desc(leads.deliveredAt), desc(leads.id)]
      : sort === "stale"
        ? [asc(leads.deliveredAt), asc(leads.id)]
        : [desc(leads.deliveredAt), desc(leads.id)];

  const queueSelect = {
    id: leads.id,
    name: leads.name,
    phone: leads.phone,
    value: leads.value,
    realValue: leads.realValue,
    closedAt: leads.closedAt,
    updatedAt: leads.updatedAt,
    deliveredAt: leads.deliveredAt,
    resaleNote: leads.resaleNote,
    sourceMeta: leads.sourceMeta,
    hangKhach: leads.hangKhach,
    nOrders: nOrdersExpr,
    totalCod: totalCodExpr,
  };

  const [queueTotalR, byMonth, bySource, resaleStaff, holdingR, waitingR] =
    await Promise.all([
      // Tổng SỐ THẬT theo bộ lọc đang chọn — không bị chặn bởi phân trang.
      db
        .select({ n: count() })
        .from(leads)
        .leftJoin(orderAgg, eq(orderAgg.leadId, leads.id))
        .where(queueWhere),
      // Phân bổ hàng chờ theo THÁNG GIAO — dropdown chia trọn từng đợt giao.
      db
        .select({
          mon: sql<string>`to_char(${leads.deliveredAt} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM')`,
          n: count(),
        })
        .from(leads)
        .where(and(...queueBase))
        .groupBy(sql`1`)
        .orderBy(sql`1 desc`),
      // Nguồn data hàng chờ (theo bộ lọc đang chọn): Nhanh / Import CSV / Webhook. Đây là
      // 3 ĐƯỜNG DATA VÀO CRM, khác với phân loại landing-vs-khách-cũ ở `lead-source.ts`:
      // "Import CSV" (Sheet cũ) THUỘC nhóm landing, chỉ "Nhanh.vn" mới là khách tự mua.
      db
        .select({
          // 11/08/2026 — PHÂN LOẠI THEO `import_source`, KHÔNG theo cờ `nhanh_import`.
          // Có HAI đường kéo đơn Nhanh về: `nhanh-import-success.ts` gắn cờ
          // `nhanh_import`, còn `nhanh-sync.ts` gắn `nhanh_sync` và KHÔNG gắn
          // `nhanh_import`. Điều kiện cũ vì thế đẩy toàn bộ khách của đường sync vào ô
          // "Import CSV (Sheet cũ · landing)" — QL đọc thành khách quảng cáo, và huy
          // hiệu "Nhanh" trên thẻ không bao giờ hiện.
          // Ranh giới đúng (xem lead-source.ts): nạp từ Sheet cũ có
          // `import_source = 'sheet'` và LÀ lead landing; mọi bản ghi `imported` khác
          // đều là đơn khách cũ kéo từ Nhanh.
          nhanh: sql<number>`count(*) filter (where ${leads.sourceMeta}->>'imported' = 'true' and coalesce(${leads.sourceMeta}->>'import_source','') <> 'sheet')::int`,
          importCsv: sql<number>`count(*) filter (where ${leads.sourceMeta}->>'import_source' = 'sheet')::int`,
          webhook: sql<number>`count(*) filter (where coalesce(${leads.sourceMeta}->>'imported','') <> 'true')::int`,
        })
        .from(leads)
        .leftJoin(orderAgg, eq(orderAgg.leadId, leads.id))
        .where(queueWhere),
      getProjectResaleStaff(project.id),
      // Mỗi người đang GIỮ bao nhiêu khách — QL nhìn số này để không dồn cho người quá tải.
      db
        .select({ uid: leads.resaleUserId, n: count() })
        .from(leads)
        .where(and(...scopeGiu, isNotNull(leads.resaleUserId)))
        .groupBy(leads.resaleUserId),
      // Lead đã chốt nhưng CHƯA GIAO — chưa đủ điều kiện vào hàng chờ chăm sóc.
      db
        .select({ n: count() })
        .from(leads)
        .where(
          and(
            ...scopeConds,
            isNull(leads.resaleUserId),
            isNull(leads.deliveredAt),
          ),
        ),
    ]);

  const queueTotal = Number(queueTotalR[0]?.n ?? 0);
  const qPage = paginate(queueTotal, parsePage(f.qpage), RESALE_PAGE_SIZE);

  const [unassigned, batchIdRows] = await Promise.all([
    db
      .select(queueSelect)
      .from(leads)
      .leftJoin(orderAgg, eq(orderAgg.leadId, leads.id))
      .where(queueWhere)
      .orderBy(...queueOrder)
      .limit(qPage.limit)
      .offset(qPage.offset),
    // "Chọn tất cả kết quả lọc": id của TOÀN BỘ tệp lọc, cắt đúng trần 1 lệnh chia (200).
    // Lấy ở server để client không phải tải 3.600 thẻ mới chọn được hết.
    db
      .select({ id: leads.id })
      .from(leads)
      .leftJoin(orderAgg, eq(orderAgg.leadId, leads.id))
      .where(queueWhere)
      .orderBy(...queueOrder)
      .limit(MAX_ASSIGN_BATCH),
  ]);

  const waitingDelivery = Number(waitingR[0]?.n ?? 0);
  // Tổng mọi tháng (không theo bộ lọc) — cho nhãn option "Mọi tháng".
  const queueGrandTotal = byMonth.reduce((s, m) => s + Number(m.n), 0);
  const src = bySource[0] ?? { nhanh: 0, importCsv: 0, webhook: 0 };
  const holdingBy = new Map(
    holdingR.map((r) => [r.uid as number, Number(r.n)]),
  );

  // Lần import Nhanh gần nhất (từ cron hoặc thủ công) để hiển thị trên UI
  const lastImport = await db
    .select({ createdAt: shippingOrders.createdAt })
    .from(shippingOrders)
    .where(
      and(
        eq(shippingOrders.projectId, project.id),
        isNotNull(shippingOrders.nhanhOrderId),
        isNull(shippingOrders.createdBy),
        eq(shippingOrders.isMock, false),
      ),
    )
    .orderBy(desc(shippingOrders.createdAt))
    .limit(1);

  /* ---------------- Danh sách ĐÃ GÁN (lọc + phân trang ở SQL) ---------------- */
  // ĐÃ GÁN nghĩa là ĐÃ CÓ NGƯỜI CHĂM. Trước đây khối này dùng `resaleVisibleCond()`
  // (đã giao HOẶC đã gán) nên gộp luôn 3.602 khách của hàng chờ vào cùng danh sách —
  // không lộ ra vì bị chặn ở limit 200. Có phân trang là con số thật hiện lên, phải
  // đúng nghĩa nhãn: chỉ khách đã có resale_user_id.
  /**
   * THÁNG NHẬN SỐ + NGƯỜI CHĂM (chị QL 15/09/2026: "fix cả phần tài khoản QL lọc được
   * tháng nhận — số mới về chị chia đi là kiểm soát được tổng bao nhiêu số"). Mốc là
   * `resale_assigned_at` (lúc QL bấm chia), không phải ngày giao hàng hay ngày tạo.
   */
  const amon = /^\d{4}-\d{2}$/.test(f.amon ?? "") ? f.amon! : "";
  const amonRange = vnMonthRange(amon);
  const anv = Number(f.anv) || 0;
  const assignedWhere = and(
    ...scopeConds,
    resaleVisibleCond(),
    isNotNull(leads.resaleUserId),
    ...(amonRange
      ? [
          gte(leads.resaleAssignedAt, amonRange.from),
          lte(leads.resaleAssignedAt, amonRange.to),
        ]
      : []),
    ...(anv ? [eq(leads.resaleUserId, anv)] : []),
    ...(vnDayStartOf(f.from)
      ? [gte(leads.createdAt, vnDayStartOf(f.from)!)]
      : []),
    ...(vnDayEndOf(f.to) ? [lte(leads.createdAt, vnDayEndOf(f.to)!)] : []),
    ...(vnDayStartOf(f.dfrom)
      ? [gte(leads.deliveredAt, vnDayStartOf(f.dfrom)!)]
      : []),
    ...(vnDayEndOf(f.dto) ? [lte(leads.deliveredAt, vnDayEndOf(f.dto)!)] : []),
  );

  const [dueTotalR, assignedTotalR, thangNhanSo] = await Promise.all([
    db
      .select({ n: count() })
      .from(leads)
      .where(
        and(
          ...scopeConds,
          resaleVisibleCond(),
          lte(leads.resaleNextAt, endToday),
        ),
      ),
    db.select({ n: count() }).from(leads).where(assignedWhere),
    // SỐ ĐÃ CHIA THEO THÁNG NHẬN (cả job, theo người chăm đang lọc nếu có) + DS đơn gốc.
    db
      .select({
        mon: sql<string>`to_char(date_trunc('month', ${leads.resaleAssignedAt} at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM')`.mapWith(
          String,
        ),
        n: sql<number>`count(*)::int`.mapWith(Number),
        ds: tongGiaTriDonGocSql().mapWith(Number),
      })
      .from(leads)
      .where(
        and(
          ...scopeConds,
          resaleVisibleCond(),
          isNotNull(leads.resaleUserId),
          isNotNull(leads.resaleAssignedAt),
          ...(anv ? [eq(leads.resaleUserId, anv)] : []),
        ),
      )
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`),
  ]);
  const dueTotal = Number(dueTotalR[0]?.n ?? 0);
  const assignedTotal = Number(assignedTotalR[0]?.n ?? 0);
  const lPage = paginate(assignedTotal, parsePage(f.lpage), ASSIGNED_PAGE_SIZE);

  const [dueToday, list] = await Promise.all([
    db.query.leads.findMany({
      where: and(
        ...scopeConds,
        resaleVisibleCond(),
        lte(leads.resaleNextAt, endToday),
      ),
      orderBy: asc(leads.resaleNextAt),
      limit: DUE_LIMIT,
    }),
    db.query.leads.findMany({
      where: assignedWhere,
      orderBy: [desc(leads.closedAt), desc(leads.id)],
      limit: lPage.limit,
      offset: lPage.offset,
    }),
    // Panel "Đảo số" (mục 17) TỰ nạp khách của người nguồn theo yêu cầu qua
    // /api/leads/by-resale khi QL chọn — không nạp sẵn ở đây nữa (mẫu 300-gần-nhất từng
    // giấu mất khách của nhân viên gán lâu → panel báo "chưa giữ khách nào" dù đang giữ).
  ]);

  // LỊCH CHĂM SAU GIAO HÀNG (mốc D3/D7/D15/D30/D45/D60) — do cron sinh-viec-cham sinh ra.
  // Khác với "Hôm nay cần chăm" bên dưới: cái đó chỉ hiện khách được GÕ HẸN TAY, còn
  // cái này tự nổi lên theo ngày giao nên không phụ thuộc ai có nhớ đặt hẹn hay không.
  // Màn này chỉ admin/QL vào được nên xem cả job; người chăm xem bản của mình ở /my.
  const vcThieuNote = await docViecCham({
    nguoiXem: user,
    projectIds: [project.id],
    limit: DUE_LIMIT,
  });

  const dueIds = new Set(dueToday.map((l) => l.id));
  const listRest = list.filter((l) => !dueIds.has(l.id));
  // Ghi chu TAY gan nhat cho tung khach dang hien — de chi QL doc thang tren danh sach,
  // khong phai mo tung nguoi. Dung chung ham voi /leads va tab Cham soc o /my.
  const ghiChu = await getLeadInteractions(
    [
      ...new Set([
        ...[...dueToday, ...listRest].map((l) => l.id),
        ...vcThieuNote.map((v) => v.leadId),
      ]),
    ],
    user,
  );
  // Đơn đã mua + HẠNG của mọi khách đang hiện trên màn này (18/09/2026: đổi sang
  // lib/ho-so-khach — cùng nguồn với trang chi tiết; chỉ đếm đơn GIAO THÀNH CÔNG).
  const donTheoLead = await thongKeMuaTheoLead(
    [...new Set([...dueToday, ...listRest].map((l) => l.id))],
    user,
  );
  // Tiền chốt trên thẻ khách: chỉ khi mình đang giữ khách (hoặc admin).
  for (const l of [...dueToday, ...listRest]) {
    if (!xemTienLead(user, l)) {
      l.value = null;
      l.realValue = null;
    }
    l.resaleNote = ghiChuChamHien(user, l.resaleNote, l.resaleUserId === user.id);
  }

  const viecCham = vcThieuNote.map((v) => ({
    ...v,
    lastNote: ghiChu.get(v.leadId)?.lastNote ?? null,
  }));

  /** Giữ nguyên các tham số KHÁC khi đổi 1 tham số (phân trang/sắp xếp không mất bộ lọc). */
  const queueHref = (over: Partial<Record<keyof Filters, string>>) => {
    const p = new URLSearchParams();
    const cur: Partial<Record<keyof Filters, string | undefined>> = {
      from: f.from,
      to: f.to,
      dfrom: f.dfrom,
      dto: f.dto,
      lpage: f.lpage,
      amon,
      anv: anv ? String(anv) : "",
      qmon,
      qfrom: f.qfrom,
      qto: f.qto,
      qmin: minOrders ? String(minOrders) : "",
      qval: minValue ? String(minValue) : "",
      qhang,
      qsort: sort === "recent" ? "" : sort,
      qpage: f.qpage,
      ...over,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    const qs = p.toString();
    return `/resale${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col">
      <PageHeader
        className="mb-3 lg:flex-none"
        icon={HeartHandshake}
        title="Chăm sóc sau bán"
        description={heading}
      />

      {project.slug === NHANH_IMPORT_PROJECT_SLUG && (
        <div className="bg-card border-border mb-3 rounded-lg border p-3">
          <ImportNhanhSuccessButton
            lastSyncAt={lastImport[0]?.createdAt?.toISOString() ?? null}
          />
        </div>
      )}

      <div className="space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {waitingDelivery > 0 && (
          <Link
            href="/reconcile"
            className="border-status-len-don/30 bg-status-len-don/8 text-status-len-don focus-visible:ring-ring/40 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:brightness-95 focus-visible:ring-2 focus-visible:outline-none"
          >
            <Truck className="size-4 shrink-0" aria-hidden />
            <span>
              <b className="tabular-nums">{waitingDelivery}</b> đơn đã chốt{" "}
              <b>đang chờ giao</b> — chưa vào hàng chờ chăm sóc. Xem ở Đối soát
              COD →
            </span>
          </Link>
        )}

        <section className="space-y-2">
          {/* Card bộ lọc hàng chờ: ngày giao · số đơn đã mua · giá trị tích luỹ · sắp xếp */}
          <div className="bg-card border-border rounded-lg border p-3">
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <Inbox className="text-status-len-don size-4" aria-hidden />
              <span className="text-sm font-semibold">Hàng chờ chia</span>
              <span className="bg-status-len-don/15 text-status-len-don rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums">
                {queueTotal.toLocaleString("vi-VN")} khách
              </span>
              {queueTotal !== queueGrandTotal && (
                <span className="text-muted-foreground text-xs tabular-nums">
                  / {queueGrandTotal.toLocaleString("vi-VN")} toàn hàng chờ
                </span>
              )}
            </div>

            <form
              method="GET"
              className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3 lg:grid-cols-7"
            >
              {/* Giữ bộ lọc của danh sách "Đã gán" khi submit form này */}
              <input type="hidden" name="from" value={f.from ?? ""} />
              <input type="hidden" name="to" value={f.to ?? ""} />
              <input type="hidden" name="dfrom" value={f.dfrom ?? ""} />
              <input type="hidden" name="dto" value={f.dto ?? ""} />
              <input type="hidden" name="amon" value={amon} />
              <input type="hidden" name="anv" value={anv ? String(anv) : ""} />
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Tháng giao
                </span>
                <select
                  name="qmon"
                  defaultValue={qmon}
                  className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
                >
                  <option value="">
                    Mọi tháng ({queueGrandTotal.toLocaleString("vi-VN")})
                  </option>
                  {byMonth.map((m) => (
                    <option key={m.mon} value={m.mon}>
                      {monthLabel(m.mon)} ({Number(m.n).toLocaleString("vi-VN")}
                      )
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Giao từ
                </span>
                <DateField
                  name="qfrom"
                  defaultValue={f.qfrom ?? ""}
                  className="w-full"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">đến</span>
                <DateField
                  name="qto"
                  defaultValue={f.qto ?? ""}
                  className="w-full"
                />
              </label>
              {/* Lọc theo lịch sử mua — chỉ admin (28/09/2026). */}
              {xemHet && (
              <>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Số đơn đã mua
                </span>
                <select
                  name="qmin"
                  defaultValue={String(minOrders)}
                  className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
                >
                  {MIN_ORDER_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Tích luỹ
                </span>
                <select
                  name="qval"
                  defaultValue={String(minValue)}
                  className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
                >
                  {MIN_VALUE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-[11px]">
                  Hạng khách
                </span>
                <select
                  name="qhang"
                  defaultValue={qhang}
                  className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
                >
                  <option value="">Mọi hạng</option>
                  {HANG_KHACH_LOC.map((h) => (
                    <option key={h.value} value={h.value}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </label>
              </>
              )}
              <div className="flex items-end gap-2">
                <label className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-muted-foreground text-[11px]">
                    Sắp xếp
                  </span>
                  <select
                    name="qsort"
                    defaultValue={sort}
                    className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
                  >
                    {RESALE_SORT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="submit"
                  size="sm"
                  className="h-9 pointer-coarse:min-h-11"
                >
                  Lọc
                </Button>
              </div>
            </form>

            {/* Nguồn data đến từ đâu */}
            <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
              <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-md border px-2 py-1">
                <Database
                  className="text-status-len-don size-3.5"
                  aria-hidden
                />
                Nhanh.vn:{" "}
                <b className="tabular-nums">
                  {src.nhanh.toLocaleString("vi-VN")}
                </b>
              </span>
              <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-md border px-2 py-1">
                <Upload className="text-accent-warm size-3.5" aria-hidden />
                Import CSV (Sheet cũ · landing):{" "}
                <b className="tabular-nums">
                  {src.importCsv.toLocaleString("vi-VN")}
                </b>
              </span>
              <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-md border px-2 py-1">
                <Webhook className="text-primary size-3.5" aria-hidden />
                Webhook/Landing:{" "}
                <b className="tabular-nums">
                  {src.webhook.toLocaleString("vi-VN")}
                </b>
              </span>
            </div>
          </div>

          <ResaleAssignClient
            leads={unassigned.map((l) => {
              const { code, name } = splitImportCode(l.name);
              return {
                id: l.id,
                name,
                code,
                phone: l.phone,
                realValue: xemHet ? (l.realValue ?? l.value) : null,
                closedAt: (l.closedAt ?? l.updatedAt).toISOString(),
                deliveredAt: l.deliveredAt ? l.deliveredAt.toISOString() : null,
                nOrders: xemHet ? Number(l.nOrders ?? 0) : 0,
                totalCod: xemHet ? Number(l.totalCod ?? 0) : 0,
                hangKhach: xemHet && isHangKhach(l.hangKhach) ? l.hangKhach : null,
                resaleNote: ghiChuChamHien(user, l.resaleNote),
                nhanhImport: (() => {
                  // Cùng ranh giới với ô đếm phía trên: `imported` VÀ KHÔNG phải nạp từ
                  // Sheet cũ. Thiếu vế sau thì 135 lead nạp từ Sheet — vốn là lead QUẢNG
                  // CÁO thật, có fbclid/campaign_id — bị dán nhãn "Nhanh" (khách tự mua).
                  const m =
                    (l.sourceMeta as Record<string, unknown> | null) ?? {};
                  return m.imported === true && m.import_source !== "sheet";
                })(),
                // MỤC 22: giao trong 3 ngày gần đây = khách MỚI nhận hàng → badge "Mới giao"
                freshDelivered:
                  l.deliveredAt != null &&
                  l.deliveredAt.getTime() > freshCutoff,
              };
            })}
            batchIds={batchIdRows.map((r) => r.id)}
            queueTotal={queueTotal}
            page={qPage.page}
            totalPages={qPage.totalPages}
            resaleStaff={resaleStaff.map((s) => ({
              id: s.id,
              displayName: s.displayName,
              roleLabel: ROLE_LABEL[s.role] ?? s.role,
              holding: holdingBy.get(s.id) ?? 0,
            }))}
          />
          <Pagination
            page={qPage.page}
            totalPages={qPage.totalPages}
            hrefFor={(p) => queueHref({ qpage: String(p) })}
          />
        </section>

        {viecCham.length > 0 && (
          <section>
            <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <PhoneCall className="size-4" aria-hidden />
              Lịch chăm sau giao hàng ({viecCham.length})
            </h2>
            <p className="text-muted-foreground mb-2 text-xs">
              Tự nổi lên ở mốc D3 · D7 · D15 · D30 · D45 · D60 kể từ ngày giao thành
              công. Gọi xong bấm <b>Đã gọi</b> để mốc sau còn hiện đúng.
            </p>
            <CareTaskList rows={viecCham} />
          </section>
        )}

        {dueToday.length > 0 && (
          <section>
            <h2 className="text-accent-warm mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <CalendarClock className="size-4" aria-hidden />
              Hôm nay cần chăm ({dueTotal})
            </h2>
            <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
              {dueToday.map((l) => (
                <ResaleRow
                  key={l.id}
                  lead={l}
                  highlight
                  lastNote={ghiChu.get(l.id)?.lastNote ?? null}
                  don={donTheoLead.get(l.id)}
                />
              ))}
            </div>
            {dueTotal > dueToday.length && (
              <p className="text-muted-foreground mt-2 text-[11px]">
                Đang hiện {dueToday.length}/{dueTotal} khách tới hạn — chăm xong
                sẽ hiện tiếp.
              </p>
            )}
          </section>
        )}

        <section>
          <h2 className="mb-2 text-sm font-semibold">
            Đã gán resale ({assignedTotal.toLocaleString("vi-VN")})
          </h2>
          {/* MỤC 17 — đảo số chăm sóc giữa 2 resale (QL/admin). Panel tự nạp khách của người
            nguồn theo yêu cầu qua /api/leads/by-resale (không phụ thuộc mẫu nạp sẵn). */}
          <ResaleReassignClient
            resaleStaff={resaleStaff.map((s) => ({
              id: s.id,
              displayName: s.displayName,
              holding: holdingBy.get(s.id) ?? 0,
            }))}
          />
          {/* SỐ ĐÃ CHIA THEO THÁNG NHẬN — QL nhìn là biết đợt tháng này chia bao nhiêu số,
            trị giá bao nhiêu (theo đơn gốc). Bấm một dòng = lọc danh sách theo tháng đó. */}
          {thangNhanSo.length > 0 && (
            <div className="border-border mb-3 overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[360px] text-sm">
                <thead>
                  <tr className="bg-muted/40 text-muted-foreground text-[11px] uppercase">
                    <th className="px-3 py-2 text-left font-semibold">
                      Tháng nhận số
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Số data
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">
                      DS nhận (đơn gốc)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {thangNhanSo.map((m) => (
                    <tr
                      key={m.mon}
                      className={
                        "border-border/60 border-t" +
                        (amon === m.mon ? " bg-primary/5" : "")
                      }
                    >
                      <td className="px-3 py-1.5">
                        <Link
                          href={queueHref({
                            amon: amon === m.mon ? "" : m.mon,
                            lpage: "",
                          })}
                          className="text-primary font-mono text-xs underline-offset-2 hover:underline"
                        >
                          {m.mon.slice(5, 7)}/{m.mon.slice(0, 4)}
                        </Link>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {m.n.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {xemHet ? formatMoney(m.ds) : "—"}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-muted/40 border-border border-t font-semibold">
                    <td className="px-3 py-1.5">
                      Tổng{anv ? " (người đang lọc)" : ""}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {thangNhanSo
                        .reduce((t, m) => t + m.n, 0)
                        .toLocaleString("vi-VN")}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {xemHet
                        ? formatMoney(thangNhanSo.reduce((t, m) => t + m.ds, 0))
                        : "—"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <form
            method="GET"
            className="bg-card border-border mb-3 grid grid-cols-2 items-end gap-2 rounded-lg border p-3 sm:grid-cols-4 lg:grid-cols-7"
          >
            {/* Giữ bộ lọc hàng chờ khi submit form này */}
            <input type="hidden" name="qmon" value={qmon} />
            <input type="hidden" name="qmin" value={minOrders || ""} />
            <input type="hidden" name="qval" value={minValue || ""} />
            <input type="hidden" name="qhang" value={qhang} />
            <input type="hidden" name="qsort" value={sort} />
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">
                Tháng nhận số
              </span>
              <select
                name="amon"
                defaultValue={amon}
                className="border-input bg-background h-9 rounded-md border px-2 text-sm pointer-coarse:min-h-11"
              >
                <option value="">Mọi tháng</option>
                {thangNhanSo.map((m) => (
                  <option key={m.mon} value={m.mon}>
                    {m.mon.slice(5, 7)}/{m.mon.slice(0, 4)} (
                    {m.n.toLocaleString("vi-VN")})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">
                Người chăm
              </span>
              <select
                name="anv"
                defaultValue={anv ? String(anv) : ""}
                className="border-input bg-background h-9 rounded-md border px-2 text-sm pointer-coarse:min-h-11"
              >
                <option value="">Mọi người</option>
                {resaleStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} (
                    {(holdingBy.get(s.id) ?? 0).toLocaleString("vi-VN")})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Tạo từ</span>
              <DateField
                name="from"
                defaultValue={f.from ?? ""}
                className="w-[150px]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">đến</span>
              <DateField
                name="to"
                defaultValue={f.to ?? ""}
                className="w-[150px]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">Giao từ</span>
              <DateField
                name="dfrom"
                defaultValue={f.dfrom ?? ""}
                className="w-[150px]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[11px]">đến</span>
              <DateField
                name="dto"
                defaultValue={f.dto ?? ""}
                className="w-[150px]"
              />
            </label>
            <Button
              type="submit"
              size="sm"
              className="h-9 pointer-coarse:min-h-11"
            >
              Lọc
            </Button>
            {(amon || anv || f.from || f.to || f.dfrom || f.dto) && (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-9 pointer-coarse:min-h-11"
              >
                <Link
                  href={queueHref({
                    amon: "",
                    anv: "",
                    from: "",
                    to: "",
                    dfrom: "",
                    dto: "",
                    lpage: "",
                  })}
                >
                  Xoá lọc
                </Link>
              </Button>
            )}
          </form>
          <div className="hc-stagger grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
            {listRest.map((l) => (
              <ResaleRow
                key={l.id}
                lead={l}
                lastNote={ghiChu.get(l.id)?.lastNote ?? null}
                don={donTheoLead.get(l.id)}
              />
            ))}
            {listRest.length === 0 && (
              <EmptyState
                className="col-span-full"
                icon={Inbox}
                title="Chưa có lead nào"
                description="Chưa có lead chốt/lên đơn khớp bộ lọc để chăm sóc."
              />
            )}
          </div>
          <Pagination
            page={lPage.page}
            totalPages={lPage.totalPages}
            hrefFor={(p) => queueHref({ lpage: String(p) })}
          />
        </section>
      </div>
    </div>
  );
}

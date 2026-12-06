import { relations, sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  serial,
  text,
  boolean,
  date,
  integer,
  bigint,
  timestamp,
  jsonb,
  numeric,
  real,
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// admin = toàn quyền; ql = leader quản lý job được phân;
// sale = gọi lead mới (assigned_to); resale = chăm khách sau bán + up đơn tái mua
// (được QL chia tay qua resale_user_id). Tách lại resale khỏi sale theo quy trình công ty.
// 01/10/2026 — thêm sale_page (tách khỏi cskh) + 3 vai trò VĂN PHÒNG chỉ xem (lib/vai-tro.ts).
export const userRole = pgEnum("user_role", [
  "admin",
  "ql",
  "sale",
  "resale",
  "cskh",
  "sale_page",
  "ke_toan",
  "kho",
  "marketing",
]);

// cho_chia = nằm hàng chờ QL chia tay (mặc định khi webhook tạo)
export const leadStatus = pgEnum("lead_status", [
  "cho_chia",
  "moi",
  "dang_goi",
  "hen_lai",
  "chot",
  "len_don",
  "bo",
]);

export const activityType = pgEnum("activity_type", [
  "tao",
  "chia",
  "goi",
  "doi_trang_thai",
  "note",
  "thu_hoi",
  "giao_resale",
  "cham_soc",
  "len_don", // tạo đơn giao hàng (Nhanh.vn)
  "tai_mua", // resale ghi đơn tái mua (up thêm sau bán)
]);

// Trạng thái đơn giao — map từ mã trạng thái Nhanh.vn về nhóm nội bộ.
export const shippingStatus = pgEnum("shipping_status", [
  "cho_xac_nhan", // mới tạo, chờ Nhanh/kho xác nhận
  "da_xac_nhan", // đã xác nhận, chờ đóng gói/giao vận
  "dang_giao", // đang vận chuyển
  "da_giao", // giao thành công
  "tra_hang", // hoàn/trả
  "huy", // hủy
]);

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  webhookSecret: text("webhook_secret").notNull(),
  /** Chăm chung (migration 0073): việc chăm của khách chưa ai phụ trách xếp vào các D cho cả đội — lib/cham-chung.ts. */
  chamChung: boolean("cham_chung").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  /** Giao diện cá nhân (lib/giao-dien.ts); null = Mặc định. */
  giaoDien: text("giao_dien"),
  role: userRole("role").notNull().default("sale"),
  active: boolean("active").notNull().default(true),
  // THU HỒI PHIÊN: token mang theo epoch lúc đăng nhập; đổi mật khẩu → tăng số này →
  // mọi phiên cũ (cookie 30 ngày trên máy khác, người nghỉ việc, máy dùng chung) hết
  // hiệu lực NGAY. Trước đây đổi mật khẩu không đuổi được ai đang đăng nhập sẵn.
  sessionEpoch: integer("session_epoch").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  // HỒ SƠ CÁ NHÂN (23/10/2026, migration 0086) — nhân viên tự điền; chỉ chính người đó + admin xem.
  ngaySinh: date("ngay_sinh"),
  diaChi: text("dia_chi"),
  /** Số CCCD đã mã hoá (lib/crypto.ts encryptSecret) — KHÔNG đọc thẳng ra màn hình. */
  cccdCipher: text("cccd_cipher"),
  hoSoLuc: timestamp("ho_so_luc", { withTimezone: true }),
  /** Mốc đổi ảnh đại diện (migration 0118) — ảnh ở bảng anh_dai_dien_nv; null = dùng chữ cái đầu. */
  anhDaiDienLuc: timestamp("anh_dai_dien_luc", { withTimezone: true }),
  /** Tab thanh bên người này tự ẩn (migration 0120, components/app-nav.tsx) — chỉ giao diện, không đổi quyền. */
  menuAn: jsonb("menu_an").$type<string[]>(),
  /** Được xem mục Zalo OA (migration 0132, lib/quyen-zalo-oa.ts) — admin luôn xem được. */
  xemZaloOa: boolean("xem_zalo_oa").notNull().default(false),
  /** Xem MỌI khách của job ở các danh sách (06/12/2026, migration 0136) — chỉ xem, không mở quyền làm việc. */
  xemTatCaKhach: boolean("xem_tat_ca_khach").notNull().default(false),
});

// VAI TRÒ TRONG TỪNG JOB (23/08/2026).
//
// Trước đây vai trò là TOÀN CỤC (users.role): một người là `ql` thì là QL ở MỌI job
// họ tham gia. Với nhân sự kiêm nhiệm 2-5 job — hiện đã có 4 người như vậy — điều đó
// vừa sai nghiệp vụ vừa là lỗ rò quyền: QL của job A tự động thành QL ở job B.
//
// `project_admin` = quản trị job: tự thêm nhân sự cho job mình, tự cắm tài khoản
// Nhanh/Page, xem báo cáo job. KHÔNG phải admin hệ thống — không tạo được job mới,
// không thấy job khác, không thấy khách sỉ.
export const projectRole = pgEnum("project_role", [
  "project_admin",
  "ql",
  "sale",
  "resale",
  // 25/09/2026 — đội trực page chat; đơn lên từ CRM tự đi nguồn Nhanh CSKH (migration 0048).
  "cskh",
  // 01/10/2026 (migration 0064) — Sale page (nguồn theo page) + văn phòng chỉ xem.
  "sale_page",
  "ke_toan",
  "kho",
  "marketing",
]);

export const projectMembers = pgTable(
  "project_members",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    // Vai trò của ĐÚNG người này trong ĐÚNG job này.
    // `users.role` giữ lại làm vai trò mặc định + cờ admin hệ thống trong lúc chuyển
    // tiếp; xem lib/scope.ts (getProjectRole).
    role: projectRole("role").notNull().default("sale"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.projectId] }),
    // Tra "job này có những ai, vai trò gì" — dùng ở mọi dropdown chia lead.
    index("project_members_project_role_idx").on(t.projectId, t.role),
  ],
);

export const leads = pgTable(
  "leads",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    address: text("address"),
    product: text("product"),
    qty: integer("qty"),
    // VND, không có phần thập phân; bigint để không lo tràn int4
    value: bigint("value", { mode: "number" }),
    // giữ nguyên khối tracking từ landing: ad_id/adset_id/campaign_id/utm_*/fbc/fbp/event_id...
    sourceMeta: jsonb("source_meta"),
    status: leadStatus("status").notNull().default("cho_chia"),
    assignedTo: integer("assigned_to").references(() => users.id),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    henLaiAt: timestamp("hen_lai_at", { withTimezone: true }),
    realValue: bigint("real_value", { mode: "number" }),
    // thời điểm chuyển sang chot/len_don lần đầu — báo cáo tháng dựa cột này
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // ngày giao hàng — resale lọc theo cột này
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /**
     * THẺ KHÁCH (14/09/2026 — chị QL: "thêm gắn thẻ"). Cùng bộ nhãn với hội thoại
     * (`lib/nhan-khach.ts`) để hộp thư và danh sách lead nói một ngôn ngữ.
     */
    nhan: text("nhan").array(),
    resaleUserId: integer("resale_user_id").references(() => users.id),
    // thời điểm QL chia lead cho resale — báo cáo thưởng "lead được chia trong kỳ" dựa cột này
    resaleAssignedAt: timestamp("resale_assigned_at", { withTimezone: true }),
    resaleNote: text("resale_note"),
    // hẹn ngày chăm sóc tiếp theo
    resaleNextAt: timestamp("resale_next_at", { withTimezone: true }),
    note: text("note"),
    // Purchase CAPI: cờ dedup + event_id (deterministic "purchase-{id}") — bắn 1
    // lần khi chốt. Import cũ (imported=true) đã bắn từ hệ cũ → không bắn lại.
    capiPurchaseSent: boolean("capi_purchase_sent").notNull().default(false),
    capiPurchaseEventId: text("capi_purchase_event_id"),
    capiPurchaseAt: timestamp("capi_purchase_at", { withTimezone: true }),
    // true khi real_value bị đổi SAU khi đã bắn CAPI (Meta giữ giá cũ) → badge nhắc đối chiếu
    capiValueChanged: boolean("capi_value_changed").notNull().default(false),
    // v3: id SP Nhanh gắn cho lead (chọn trong dialog lên đơn v3 — order/add v3 bắt product ID
    // thật). null = chưa map. CHƯA dùng tới khi bật order/add v3.
    nhanhProductId: integer("nhanh_product_id"),
    // KHÁCH SỈ: SĐT nằm trong `wholesale_customers` → CHỈ admin thấy lead này. Đánh cờ
    // thẳng trên lead (thay vì join mỗi lần) để mọi màn hình chỉ cần thêm 1 điều kiện
    // WHERE — sót một chỗ là lộ số cho telesale gọi nhầm.
    wholesale: boolean("wholesale").notNull().default(false),
    // ƯU TIÊN: sale/QL gắn "sao" lead nóng → sắp lên đầu danh sách gọi + lọc riêng.
    // Dùng chung ở cấp lead (cả đội thấy) cho CRM nhỏ này. starred_at để sắp sao mới trước.
    starred: boolean("starred").notNull().default(false),
    starredAt: timestamp("starred_at", { withTimezone: true }),
    /**
     * HẠNG KHÁCH — CACHE (18/09/2026). Giá trị: vip | than_thiet | moi | tiem_nang | rui_ro
     * (lib/hang-khach.ts). null = chưa tính (coi như tiem_nang). Chỉ để /leads, /resale
     * LỌC theo hạng; màn hình tính live từ đơn qua lib/ho-so-khach.ts. Cron đêm tính lại
     * cả job; đơn đổi sang giao/trả/hủy thì tính lại ngay lead đó.
     */
    hangKhach: text("hang_khach"),
    hangKhachAt: timestamp("hang_khach_at", { withTimezone: true }),
    /** Tổng tiền đơn Nhanh ĐÃ GIAO của mọi hồ sơ cùng SĐT trong job — hạng thành viên
     *  (lib/hang-thanh-vien.ts, migration 0058). Tính lại đêm + khi đơn đổi trạng thái. */
    tongMua: bigint("tong_mua", { mode: "number" }).notNull().default(0),
    /** ADMIN NÂNG HẠNG THÀNH VIÊN TAY (30/09/2026, migration 0063) — mã hạng (HangTv.khoa).
     *  Là SÀN: hạng hiệu lực = cao hơn giữa hạng này và hạng theo tổng mua (hangHieuLuc).
     *  Ghi cho MỌI hồ sơ cùng SĐT trong job, như tong_mua. */
    /** ADMIN ẨN KHÁCH (01/10/2026, migration 0066) — khách ĐÃ CÓ ĐƠN mà admin "xóa": biến
     *  khỏi mọi danh sách làm việc (lib/khach-an.ts), đơn + doanh thu + báo cáo giữ nguyên.
     *  null = đang hiện. Khách chưa có đơn thì xóa hẳn (leads/delete-actions.ts). */
    anLuc: timestamp("an_luc", { withTimezone: true }),
    anBoi: integer("an_boi"),
    anLyDo: text("an_ly_do"),
    /** MỘT SĐT = MỘT HỒ SƠ (08/11/2026, migration 0105): hồ sơ PHỤ trỏ về hồ sơ chính — ẩn khỏi
     *  danh sách làm việc, giữ cho tab Đơn website + báo cáo quảng cáo (lib/mot-sdt.ts). */
    gopVao: integer("gop_vao"),
    /** KHO LOẠI (08/11/2026): khách không còn nhu cầu — ẩn khỏi việc gọi/chăm/chiến dịch, tra SĐT
     *  vẫn ra, khách nhắn/đặt lại thì tự ra khỏi kho (lib/kho-loai.ts). */
    khoLoaiLuc: timestamp("kho_loai_luc", { withTimezone: true }),
    khoLoaiLyDo: text("kho_loai_ly_do"),
    khoLoaiBoi: integer("kho_loai_boi"),
    /** Đơn web đến từ đối tác (migration 0111): mã đối tác và nguồn "Đối tác". */
    maDoiTac: text("ma_doi_tac"),
    nguonDon: text("nguon_don"),
    hangTvGhiDe: text("hang_tv_ghi_de"),
    hangTvGhiDeLyDo: text("hang_tv_ghi_de_ly_do"),
    hangTvGhiDeBoi: integer("hang_tv_ghi_de_boi"),
    hangTvGhiDeLuc: timestamp("hang_tv_ghi_de_luc", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("leads_project_status_idx").on(t.projectId, t.status),
    index("leads_project_hang_idx").on(t.projectId, t.hangKhach),
    index("leads_assigned_status_idx").on(t.assignedTo, t.status),
    index("leads_resale_next_idx").on(t.resaleUserId, t.resaleNextAt),
    index("leads_project_created_idx").on(t.projectId, t.createdAt.desc()),
    // Kỳ chốt (/sales, dashboard, báo cáo tháng lọc closed_at theo kỳ) — 16/09/2026.
    index("leads_project_closed_idx")
      .on(t.projectId, t.closedAt)
      .where(sql`${t.closedAt} is not null`),
    // Huy hiệu "Hàng chờ" (layout, MỌI trang) + hai tab /queue: chỉ mục bộ phận đúng vị từ
    // → index-only 0,03ms thay vì quét 18k dòng cho_chia đánh giá JSON (16ms). 16/09/2026.
    index("leads_hang_cho_landing_idx")
      .on(t.projectId)
      .where(
        sql`${t.status} = 'cho_chia' and ${t.wholesale} = false and coalesce(${t.sourceMeta}->>'tu_hop_thu','') <> 'true'`,
      ),
    index("leads_hang_cho_page_idx")
      .on(t.projectId)
      .where(
        sql`${t.status} = 'cho_chia' and ${t.wholesale} = false and coalesce(${t.sourceMeta}->>'tu_hop_thu','') = 'true'`,
      ),
    index("leads_phone_idx").on(t.phone),
    // Mọi màn hình của sale/ql/resale đều lọc wholesale=false → cho vào index chính.
    index("leads_project_wholesale_idx").on(t.projectId, t.wholesale),
    // /ads khớp lead↔campaign qua source_meta->>'campaign_id' — index biểu thức để
    // khỏi seq-scan cả bảng leads mỗi lần mở dashboard ads.
    index("leads_project_campaign_idx").on(
      t.projectId,
      sql`(${t.sourceMeta} ->> 'campaign_id')`,
    ),
    // /ads tối ưu ở CẤP AD: gộp lead theo source_meta->>'ad_id' (và adset_id) — cùng
    // lý do như index campaign ở trên, khỏi seq-scan bảng leads mỗi lần mở bảng ad.
    index("leads_project_ad_idx").on(
      t.projectId,
      sql`(${t.sourceMeta} ->> 'ad_id')`,
    ),
    index("leads_project_adset_idx").on(
      t.projectId,
      sql`(${t.sourceMeta} ->> 'adset_id')`,
    ),
  ],
);

// LƯỢT XEM LANDING — mẫu số của TỈ LỆ ĐIỀN FORM (lead ÷ lượt xem).
//
// Vì sao có bảng này: chi phí mỗi lead = chi phí mỗi lượt xem ÷ (tỉ lệ bấm × tỉ lệ điền
// form). Trước đây hệ chỉ đo được CPL (vế trái) và tỉ lệ bấm (Meta) → CPL cao mà KHÔNG
// biết do quảng cáo đắt hay do trang đích kém, và mọi thay đổi landing (đổi thứ tự khối,
// ẩn giá, đổi CTA) đều bay mù. Có bảng này thì `/reports/funnel` tách được 2 nguyên nhân.
//
// KHÔNG CHỨA THÔNG TIN CÁ NHÂN: `visitor_id` là UUID ngẫu nhiên do landing sinh và giữ
// trong cookie 30 ngày — không tên/SĐT/IP (kể cả IP hash cũng không lưu).
//
// CHỐNG PHÌNH DB: unique (project, visitor, slug, NGÀY VN) + `on conflict do nothing`
// → 1 khách xem 1 trang 10 lần/ngày vẫn chỉ 1 dòng; cron dọn bản ghi > 90 ngày
// (`/api/cron/cleanup-page-views`).
export const pageViews = pgTable(
  "page_views",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    // Slug sản phẩm của landing (vd "vang-sua"). Chuỗi RỖNG khi landing không gửi —
    // KHÔNG để null vì cột nằm trong unique index dedupe, mà NULL không bao giờ "trùng"
    // NULL trong Postgres ⇒ null là mất luôn lưới chống phình DB.
    slug: text("slug").notNull().default(""),
    visitorId: text("visitor_id").notNull(),
    campaignId: text("campaign_id"),
    adsetId: text("adset_id"),
    adId: text("ad_id"),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    // NGÀY VN do SERVER tự tính (không tin client) — khóa dedupe theo ngày. Phải là cột
    // thật chứ không dùng biểu thức `created_at at time zone 'Asia/Ho_Chi_Minh'` trong
    // index: hàm đó chỉ STABLE, Postgres cấm đưa vào index.
    viewDate: date("view_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("page_views_project_created_idx").on(t.projectId, t.createdAt.desc()),
    index("page_views_project_campaign_idx").on(t.projectId, t.campaignId),
    uniqueIndex("page_views_daily_uniq").on(
      t.projectId,
      t.visitorId,
      t.slug,
      t.viewDate,
    ),
  ],
);

export const leadActivities = pgTable(
  "lead_activities",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id),
    // null = hệ thống tự động (webhook tạo, tự đổ hàng chờ resale)
    userId: integer("user_id").references(() => users.id),
    type: activityType("type").notNull(),
    content: text("content"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("lead_activities_lead_idx").on(t.leadId, t.createdAt.desc())],
);

// Đơn giao hàng đẩy sang Nhanh.vn. 1 lead có thể có nhiều đơn (giao lại / đổi trả).
export const shippingOrders = pgTable(
  "shipping_orders",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    // orderId Nhanh trả về (null nếu chưa gọi được API); mock = "MOCK-..."
    nhanhOrderId: text("nhanh_order_id"),
    carrier: text("carrier"),
    status: shippingStatus("status").notNull().default("cho_xac_nhan"),
    shipFee: bigint("ship_fee", { mode: "number" }),
    codAmount: bigint("cod_amount", { mode: "number" }),
    // Chiết khấu (%) áp cho đơn — trừ vào COD. Số tiền CK đã gộp vào khoản trừ gửi
    // Nhanh nên codAmount ĐÃ là số sau CK; cột này chỉ để HIỂN THỊ lại "CK 5%".
    discountPercent: integer("discount_percent"),
    // snapshot thông tin giao tại thời điểm lên đơn (sale sửa được trong dialog)
    customerName: text("customer_name").notNull(),
    customerMobile: text("customer_mobile").notNull(),
    customerAddress: text("customer_address"),
    note: text("note"),
    // Chống nhân đôi: client gửi 1 khóa duy nhất/lần bấm; INSERT onConflictDoNothing
    // theo khóa → double-click/retry mạng KHÔNG tạo 2 đơn (double COD). null = không dedup.
    idempotencyKey: text("idempotency_key"),
    // true = đơn tạo ở chế độ MOCK (chưa cắm key thật) — để lọc/dọn khi go-live
    isMock: boolean("is_mock").notNull().default(false),
    // Đối soát COD: đã nhận tiền COD từ bên vận chuyển chưa. Nhập TAY khi chưa có Nhanh;
    // khi Nhanh chạy sẽ tự set (cod_paid_by = null = do hệ thống/Nhanh, != null = nhập tay).
    codPaid: boolean("cod_paid").notNull().default(false),
    codPaidAt: timestamp("cod_paid_at", { withTimezone: true }),
    codPaidBy: integer("cod_paid_by").references(() => users.id),
    rawRequest: jsonb("raw_request"),
    rawResponse: jsonb("raw_response"),
    createdBy: integer("created_by").references(() => users.id),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    /**
     * NGÀY XÁC NHẬN — lần đầu đơn rời `cho_xac_nhan` (14/09/2026, chị Hương cần lọc
     * đơn theo ngày xác nhận). Ghi ở hàm áp trạng thái dùng chung (nhanh-order-status)
     * nên webhook lẫn cron đều điền. Đơn đổi trạng thái trước ngày thêm cột thì trống —
     * không đoán ngược.
     */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    /**
     * ĐÃ BÁO PURCHASE LÊN META cho ĐƠN NÀY (15/09/2026). Đơn kéo từ Nhanh (createdBy null)
     * trước đây bị bỏ qua vì tưởng "hệ kia đã bắn" — thực tế Ads Manager HCK hiện 157 lượt
     * mua · 0₫. Mỗi đơn Nhanh thành công = 1 Purchase có value, event_id theo mã đơn Nhanh.
     */
    capiSentAt: timestamp("capi_sent_at", { withTimezone: true }),
    /**
     * NGUỒN ĐƠN NHANH ĐANG GHI (21/09/2026) — đọc lại từ Nhanh khi đồng bộ, KHÁC với
     * nguồn CRM gửi đi (`raw_request->channel->>sourceName`).
     *
     * Vì sao cần: nguồn CRM gửi đã khoá cứng từ 12/09, nhưng người có tài khoản Nhanh
     * riêng vẫn sửa được đơn SAU KHI tạo — đo 20/09 thấy 3 đơn bị đổi TLsale → CSKH mà
     * không ai biết, báo cáo doanh số theo nguồn của chị QL hụt im lặng. Lưu lại để so
     * hai vế và cảnh báo (xem lib/nguon-don-lech.ts).
     */
    nhanhTrafficSource: text("nhanh_traffic_source"),
    /** Lần cuối đọc được nguồn từ Nhanh — biết số liệu còn tươi không. */
    nhanhTrafficSourceAt: timestamp("nhanh_traffic_source_at", {
      withTimezone: true,
    }),
    /** MÃ trạng thái gốc Nhanh (54…74 — lib/nhanh-trang-thai.ts), migration 0081. */
    nhanhTrangThai: integer("nhanh_trang_thai"),
    /** Lần cuối cron hỏi Nhanh trạng thái đơn này (migration 0121) — xoay vòng, đơn lâu chưa hỏi đi trước. */
    nhanhHoiLuc: timestamp("nhanh_hoi_luc", { withTimezone: true }),
    /** Đơn CTV (migration 0112): mã CTV + hồ sơ đơn web gốc — chỉ đơn ĐẦU lên từ đơn web qua link CTV (lib/don-ctv.ts). */
    maCtv: text("ma_ctv"),
    webLeadId: integer("web_lead_id"),
    /** Đơn Nhanh GỘP nhiều đơn web (migration 0115): hồ sơ đơn web thuộc đơn này — lên đơn tích "Gộp" hoặc admin ghép tay. */
    webLeadIds: integer("web_lead_ids").array(),
    /** Upsale trên đơn web (migration 0113): tiền các dòng sale đánh dấu Upsale (sau CK dòng) + người upsale (lib/upsale-thuan.ts). */
    tienUpsale: bigint("tien_upsale", { mode: "number" }),
    upsaleBy: integer("upsale_by"),
    /** Admin gán upsale tay (migration 0114) — có thì sửa đơn không tính lại theo dòng. */
    upsaleGanBoi: integer("upsale_gan_boi"),
    upsaleGanLuc: timestamp("upsale_gan_luc", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("shipping_orders_lead_idx").on(t.leadId, t.createdAt.desc()),
    // UNIQUE (partial) trên nhanh_order_id ≠ null: lưới DB chống 2 bản ghi cùng mã đơn
    // Nhanh → /reconcile cộng COD 2 lần (bổ trợ advisory lock ở nhanh-sync). Bỏ qua đơn
    // lỗi/mock chưa có mã (null không bị unique ràng buộc). Cũng phục vụ tra cứu theo mã.
    uniqueIndex("shipping_orders_nhanh_uniq")
      .on(t.nhanhOrderId)
      .where(sql`${t.nhanhOrderId} is not null`),
    index("shipping_orders_project_status_idx").on(t.projectId, t.status),
    // Chống double-submit lên đơn: 1 khóa/lần bấm, không tạo 2 đơn khi retry/2 tab.
    uniqueIndex("shipping_orders_idem_uniq")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
  ],
);

// Đơn TÁI MUA: resale up thêm sau bán. KHÔNG đè real_value đơn gốc — mỗi lần up = 1
// bản ghi mới (1 lead có thể nhiều đơn tái mua). Doanh thu thật → có bắn Purchase CAPI.
export const resaleOrders = pgTable(
  "resale_orders",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id),
    // denormalize project (lead không đổi project) — scope báo cáo thưởng nhanh
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    // resale up được đơn này (dùng chia thưởng)
    resaleUserId: integer("resale_user_id")
      .notNull()
      .references(() => users.id),
    // giá trị đơn up (VND, không thập phân)
    value: bigint("value", { mode: "number" }).notNull(),
    // sản phẩm của đơn tái mua (để báo cáo sản phẩm gộp cả đơn đầu + tái mua).
    // Giữ nguyên = TÓM TẮT dạng chữ ("Canxi Hàn + VITAMIN D3K2 DROP") cho các đơn cũ
    // và cho chỗ nào chỉ cần hiện một dòng.
    product: text("product"),
    // 11/08/2026 — CHI TIẾT TỪNG DÒNG: [{ten, sl, gia}]. Trước đây chỉ có 1 ô chữ nên
    // khách mua canxi + D3 thì telesale chỉ ghi được MỘT thứ, thứ còn lại biến mất khỏi
    // báo cáo sản phẩm.
    // Vì sao phải tách cột riêng thay vì nối chuỗi vào `product`: báo cáo
    // /reports/product gom nhóm theo ĐÚNG chuỗi đó rồi CỘNG `value` của cả đơn cho mỗi
    // nhóm. Nối "A + B" thành một chuỗi sẽ đẻ ra một "sản phẩm" thứ ba; còn tách chuỗi
    // ra hai dòng thì mỗi dòng lại ăn TRỌN giá trị đơn → doanh thu nhân đôi. Có giá
    // từng dòng mới chia đúng.
    products: jsonb("products").$type<
      { ten: string; sl: number; gia: number }[] | null
    >(),
    note: text("note"),
    // Chống nhân đôi doanh thu tái mua + Purchase CAPI: 1 khóa/lần bấm; double-submit
    // (double-click/retry/2 tab tuần tự) chỉ tạo 1 bản ghi. null = không dedup (client cũ).
    idempotencyKey: text("idempotency_key"),
    // ngày chốt đơn tái mua — báo cáo/doanh thu group theo cột này (mặc định now, sửa được)
    closedAt: timestamp("closed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Purchase CAPI riêng cho đơn tái mua: event_id "purchase-{leadId}-r{id}" (không đụng
    // dedup đơn gốc "purchase-{leadId}"). Bắn thật (doanh thu thật), không check imported.
    capiSent: boolean("capi_sent").notNull().default(false),
    capiEventId: text("capi_event_id"),
    capiAt: timestamp("capi_at", { withTimezone: true }),
    // thường = resaleUserId; QL/admin ghi hộ vẫn lưu người bấm ở đây
    createdBy: integer("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("resale_orders_lead_idx").on(t.leadId, t.createdAt.desc()),
    index("resale_orders_resale_user_idx").on(t.resaleUserId, t.closedAt),
    index("resale_orders_project_closed_idx").on(t.projectId, t.closedAt),
    // Chống double-submit ghi đơn tái mua: 1 khóa/lần bấm.
    uniqueIndex("resale_orders_idem_uniq")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
  ],
);

// VIỆC CHĂM SAU GIAO HÀNG — sinh tự động ở mốc D3/D7/D15/D30/D45/D60 kể từ ngày giao.
// Vì sao cần bảng riêng thay vì dùng lại `leads.resale_next_at`: cột đó chỉ giữ được
// MỘT hẹn, chăm xong phải nhớ gõ hẹn kế tiếp — đo ngày 13/08/2026 thì 4.412 khách đã
// giao chỉ có 13 hẹn, cả 13 đều quá hạn. Mỗi mốc là một dòng riêng mới theo dõi được
// mốc nào đã gọi, mốc nào bỏ, và không đè mất nhau.
export const viecChamTrangThai = pgEnum("viec_cham_trang_thai", [
  "cho",
  "xong",
  "bo_qua",
  // 28/09/2026 (0054): "Đã liên hệ, chờ phản hồi" — chưa xong, vẫn nằm trong danh sách.
  "da_lien_he",
]);

export const careTasks = pgTable(
  "care_tasks",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id),
    // denormalize project để lọc theo job mà không phải join
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    // 3 | 7 | 15 | 30 | 45 | 60 (mốc 5 cũ còn trong CSDL) — xem MOC_CHAM trong lib/viec-cham.ts
    moc: integer("moc").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: viecChamTrangThai("status").notNull().default("cho"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: integer("done_by").references(() => users.id),
    /** Đơn giao thành công sinh ra việc này (28/09/2026, 0054) — lịch tính THEO TỪNG ĐƠN. */
    shippingOrderId: integer("shipping_order_id").references(() => shippingOrders.id),
    /** Phản hồi của khách ở lần chăm này (nhân viên ghi). */
    phanHoi: text("phan_hoi"),
    capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }),
    capNhatBoi: integer("cap_nhat_boi").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Cron chạy lại nhiều lần vẫn KHÔNG đẻ trùng: insert dựa vào ràng buộc (đơn, mốc) —
    // 0054; việc cũ không gắn được đơn giữ ràng buộc (khách, mốc) — + onConflictDoNothing.
    uniqueIndex("care_tasks_don_moc_uniq")
      .on(t.shippingOrderId, t.moc)
      .where(sql`${t.shippingOrderId} is not null`),
    uniqueIndex("care_tasks_lead_moc_cu_uniq")
      .on(t.leadId, t.moc)
      .where(sql`${t.shippingOrderId} is null`),
    index("care_tasks_cho_idx").on(t.status, t.dueAt),
  ],
);

export const careTasksRelations = relations(careTasks, ({ one }) => ({
  lead: one(leads, {
    fields: [careTasks.leadId],
    references: [leads.id],
  }),
  project: one(projects, {
    fields: [careTasks.projectId],
    references: [projects.id],
  }),
  doer: one(users, {
    fields: [careTasks.doneBy],
    references: [users.id],
  }),
}));

export const leadsRelations = relations(leads, ({ one, many }) => ({
  project: one(projects, {
    fields: [leads.projectId],
    references: [projects.id],
  }),
  assignee: one(users, {
    fields: [leads.assignedTo],
    references: [users.id],
  }),
  resaleUser: one(users, {
    fields: [leads.resaleUserId],
    references: [users.id],
  }),
  activities: many(leadActivities),
  shippingOrders: many(shippingOrders),
  resaleOrders: many(resaleOrders),
}));

export const resaleOrdersRelations = relations(resaleOrders, ({ one }) => ({
  lead: one(leads, {
    fields: [resaleOrders.leadId],
    references: [leads.id],
  }),
  project: one(projects, {
    fields: [resaleOrders.projectId],
    references: [projects.id],
  }),
  resaleUser: one(users, {
    fields: [resaleOrders.resaleUserId],
    references: [users.id],
  }),
  creator: one(users, {
    fields: [resaleOrders.createdBy],
    references: [users.id],
  }),
}));

export const shippingOrdersRelations = relations(shippingOrders, ({ one }) => ({
  lead: one(leads, {
    fields: [shippingOrders.leadId],
    references: [leads.id],
  }),
  project: one(projects, {
    fields: [shippingOrders.projectId],
    references: [projects.id],
  }),
  creator: one(users, {
    fields: [shippingOrders.createdBy],
    references: [users.id],
  }),
}));

// Cấu hình tài khoản ads Meta cho mỗi project (1:1). Token LƯU MÃ HÓA
// (AES-256-GCM, key từ env ADS_TOKEN_SECRET) — không plaintext trong DB.
// Tách bảng riêng để không kéo token qua luồng query projects nóng (layout/scope).
export const projectAdConfigs = pgTable("project_ad_configs", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .unique()
    .references(() => projects.id),
  fbAdAccountId: text("fb_ad_account_id"),
  // Chuỗi mã hóa "ivB64.tagB64.ctB64" (xem src/lib/crypto.ts). Null = chưa nhập.
  fbTokenCipher: text("fb_token_cipher"),
  // Bộ lọc campaign mặc định (id1,id2) — kế thừa "Đang theo dõi" của dashboard cũ.
  campaignIds: text("campaign_ids"),
  enabled: boolean("enabled").notNull().default(false),
  // Purchase CAPI per-project (pixel + token CONVERSIONS API riêng, khác token ads_read).
  fbPixelId: text("fb_pixel_id"),
  fbCapiTokenCipher: text("fb_capi_token_cipher"),
  capiEnabled: boolean("capi_enabled").notNull().default(false),
  // Có giá trị → event vào Test Events (Events Manager) thay vì tính thật. Xóa = bật thật.
  capiTestEventCode: text("capi_test_event_code"),
  lastTestAt: timestamp("last_test_at", { withTimezone: true }),
  lastTestOk: boolean("last_test_ok"),
  lastTestNote: text("last_test_note"),
  updatedBy: integer("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Cấu hình Nhanh.vn per-project (source mapping cho "Nguồn đơn hàng" khi lên đơn).
// Nguồn đơn Nhanh v2 là TEXT (trafficSource) → map từ source_meta của lead. Sale sửa
// lại được khi lên đơn. 3 chuỗi khớp seed: facebook / mặc định / import cũ.
export const nhanhSettings = pgTable("nhanh_settings", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .unique()
    .references(() => projects.id),
  /**
   * Lần cuối cron import đơn Nhanh chạy cho job này.
   *
   * 08/09/2026 — mục tiêu 100 job. Cron import cũ lặp TUẦN TỰ qua MỌI job trong một
   * lượt, mỗi job quét 30 ngày đơn Nhanh. Với 100 job thì chắc chắn quá giờ, và job
   * ở cuối danh sách không bao giờ tới lượt — im lặng, không lỗi. Có mốc này thì mỗi
   * lượt chỉ nhận vài job LÂU NHẤT CHƯA IMPORT, xoay vòng cho công bằng.
   */
  lastImportAt: timestamp("last_import_at", { withTimezone: true }),
  sourceFacebook: text("source_facebook").notNull().default("Facebook Ads"),
  sourceDefault: text("source_default").notNull().default("Website"),
  /**
   * NGUỒN CHO ĐƠN LÊN TỪ HỘP THƯ (21/09/2026 — chủ: "2 luồng gửi lên Nhanh, telesale
   * và sale tách bạch"). Đơn bấm ở trang khách (gọi điện) đi `source_default`; đơn bấm
   * trong khung chat đi nguồn này. Bỏ trống = hai luồng chung một nguồn như trước.
   * `source_inbox_id` bắt buộc khi có tên: v3 định danh nguồn bằng ID, gửi tên lạ mà
   * thiếu ID thì Nhanh im lặng xếp vào nguồn cũ.
   */
  sourceInbox: text("source_inbox"),
  sourceInboxId: integer("source_inbox_id"),
  /**
   * NGUỒN CHO ĐƠN DO CSKH (role `resale`) LÊN — chủ 21/09/2026: "đơn telesale mã
   * TLsale, CSKH bắn lên phải mã khác". Mặc định CSKH = id 9 (đã tra thật trên Nhanh).
   */
  sourceCskh: text("source_cskh").notNull().default("CSKH"),
  sourceCskhId: integer("source_cskh_id").notNull().default(9),
  sourceImported: text("source_imported").notNull().default("Khác"),
  // Mã nhân viên bán CỐ ĐỊNH cho mọi đơn (công ty dùng chung "TLsale"). Tên để tra id;
  // nhanh_staff_id = id NV Nhanh sau khi tra /api/user/index (có token mới lấy được).
  nhanhStaffName: text("nhanh_staff_name").notNull().default("TLsale"),
  nhanhStaffId: text("nhanh_staff_id"),
  // v3: serviceId hãng VC cho order/add v3 (sendCarrierType=1 cần serviceId). null = chưa cấu hình.
  serviceId: integer("service_id"),
  // Cờ CUTOVER per-project: 'v2' (mặc định — chưa nhảy) | 'v3'. Rollback = đổi về 'v2'.
  // GIỮ 'v2' cho tới khi order/add v3 sẵn sàng + duyệt riêng.
  apiVersion: text("api_version").notNull().default("v2"),
  // ── TÀI KHOẢN NHANH RIÊNG CHO TỪNG JOB (21/08/2026) ──────────────────────────
  // Trước đây chỉ có MỘT bộ token trong biến môi trường + kho/nguồn viết cứng, nên
  // job thứ 3 trở đi không dùng được Nhanh. Chủ đã chốt: MỖI JOB MỘT TÀI KHOẢN.
  // Để trống = dùng lại biến môi trường như cũ, nên job đang chạy không phải đụng gì.
  nhanhAppId: text("nhanh_app_id"),
  nhanhBusinessId: text("nhanh_business_id"),
  // Mã hoá AES-GCM giống fb_token_cipher — token Nhanh cho phép tạo đơn, mất là mất tiền.
  nhanhTokenCipher: text("nhanh_token_cipher"),
  // Kho xuất hàng của job này. Trước viết cứng 216221 trong mã nguồn.
  nhanhDepotId: integer("nhanh_depot_id"),
  // Token webhook RIÊNG từng job. Trước dùng chung một token cho mọi job: lộ một cái
  // là giả mạo được trạng thái giao của TẤT CẢ job.
  webhookTokenCipher: text("webhook_token_cipher"),
  // CHO PHÉP DÙNG CHUNG TÀI KHOẢN CŨ (26/08/2026).
  //
  // Mặc định false: job chưa cắm tài khoản riêng thì KHÔNG được mượn tài khoản chung,
  // vì đẩy đơn sang gian hàng job khác là hỏng dữ liệu diện rộng.
  // Nhưng luật đó làm HC3DO chết ngõ cụt: 29 lead đã chốt không lên đơn được và
  // không có đường nào tự gỡ. Cờ này là van an toàn — chủ bật CÓ CHỦ Ý cho một job
  // cụ thể khi chấp nhận dùng chung gian hàng, thay vì để job đứng im chờ token.
  nhanhDungChung: boolean("nhanh_dung_chung").notNull().default(false),
  /** Khoá bí mật APP Nhanh riêng của job (mã hoá, migration 0067) — job có tài khoản Nhanh
   *  riêng thì app riêng (nhanh_app_id). Trống = dùng app chung NHANH_APP_ID/NHANH_SECRET. */
  nhanhAppSecretCipher: text("nhanh_app_secret_cipher"),
  /** ID nguồn mặc định trên Nhanh của cửa hàng riêng (migration 0061). */
  sourceDefaultId: integer("source_default_id"),
  /** Hạn token Nhanh (1 năm, không refresh — nhắc kết nối lại). */
  nhanhTokenHetHan: timestamp("nhanh_token_het_han", { withTimezone: true }),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// v3: catalog SP Nhanh (business 209643, dùng chung) — nguồn product ID THẬT cho order/add
// v3 (v3 bắt id SP, không nhận tên free-text). Sync từ /v3.0/product/list. CHƯA dùng tới khi
// bật order/add v3; giờ chỉ chứa dữ liệu để map.
export const nhanhProducts = pgTable(
  "nhanh_products",
  {
    id: serial("id").primaryKey(),
    nhanhId: integer("nhanh_id").notNull(), // id SP trên Nhanh
    /** Cửa hàng Nhanh của sản phẩm: "" = cửa hàng chung (biến môi trường), khác = businessId
     *  cửa hàng riêng của job (migration 0061). */
    businessId: text("business_id").notNull().default(""),
    code: text("code"),
    name: text("name").notNull(),
    weight: integer("weight"), // gram (shipping.weight) — cần tính phí ship v3
    price: bigint("price", { mode: "number" }), // prices.retail (VND)
    remain: integer("remain"), // tồn kho HC (inventory.depots[216221].remain)
    active: boolean("active").notNull().default(true),
    raw: jsonb("raw"),
    syncedAt: timestamp("synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("nhanh_products_cua_hang_uniq").on(t.businessId, t.nhanhId),
    index("nhanh_products_code_idx").on(t.code),
  ],
);

// Ảnh sản phẩm quản lý thêm vào Kho kiến thức (migration 0107) — lib/ai/anh-san-pham.ts.
export const khoKienThucAnh = pgTable(
  "kho_kien_thuc_anh",
  {
    id: serial("id").primaryKey(),
    khoId: integer("kho_id").notNull(),
    projectId: integer("project_id").notNull(),
    duLieu: text("du_lieu").notNull(),
    moTa: text("mo_ta"),
    /** Vector ảnh do dịch vụ so hình trên VPS tính (migration 0108). */
    vector: real("vector").array(),
    soLanLoi: integer("so_lan_loi").notNull().default(0),
    taoBoi: integer("tao_boi"),
    taoLuc: timestamp("tao_luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("kho_kien_thuc_anh_kho_idx").on(t.khoId), index("kho_kien_thuc_anh_project_idx").on(t.projectId)],
);

// SIMI so hình (migration 0106): đặc điểm bao bì đọc từ ảnh Nhanh — lib/ai/anh-san-pham.ts.
export const spAnhMoTa = pgTable(
  "sp_anh_mo_ta",
  {
    businessId: text("business_id").notNull(),
    nhanhId: integer("nhanh_id").notNull(),
    url: text("url").notNull(),
    moTa: text("mo_ta"),
    /** Vector ảnh do dịch vụ so hình trên VPS tính (migration 0108). */
    vector: real("vector").array(),
    soLanLoi: integer("so_lan_loi").notNull().default(0),
    capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.nhanhId] })],
);

// v3: cache địa chỉ (city/district/ward ID ↔ tên hành chính) — gợi ý resolve khi lên đơn
// v3 (order/add v3 bắt city/district/ward ID, không nhận tên free-text). Seed từ đơn cũ.
export const nhanhLocations = pgTable(
  "nhanh_locations",
  {
    cityId: integer("city_id").notNull(),
    districtId: integer("district_id").notNull(),
    wardId: integer("ward_id").notNull(),
    location: text("location").notNull(), // "Xã…, Huyện…, Tỉnh…"
  },
  (t) => [primaryKey({ columns: [t.cityId, t.districtId, t.wardId] })],
);

// ĐỊA GIỚI SAU SÁP NHẬP 01/07/2025 → xã CŨ (v1) — migration 0048 (22/09/2026).
// Nhanh vẫn khuyên lên đơn bằng mã 3 cấp cũ, nhưng khách đọc địa chỉ theo tên MỚI (không
// có huyện). Mỗi xã cũ (ward_id v1) nay thuộc xã/tỉnh mới nào — để ô chọn địa chỉ tìm được
// theo tên mới. Nguồn: VietMap (Administrative data provided by VietMap).
export const nhanhDiaGioiMoi = pgTable(
  "nhanh_dia_gioi_moi",
  {
    wardId: integer("ward_id").notNull(),
    xaMoi: text("xa_moi").notNull(),
    tinhMoi: text("tinh_moi").notNull(),
  },
  (t) => [primaryKey({ columns: [t.wardId, t.xaMoi] })],
);

// ĐỊA CHỈ 2 CẤP (02/10/2026, migration 0070) — bộ mã Nhanh locationVersion "v2": Tỉnh/TP →
// Phường/Xã (sau sáp nhập 2025). Khác bộ 3 cấp cũ `nhanh_locations`. Sync: lib/dia-gioi-v2.ts.
export const nhanhDiaGioiV2 = pgTable(
  "nhanh_dia_gioi_v2",
  {
    wardId: integer("ward_id").primaryKey(),
    ward: text("ward").notNull(),
    cityId: integer("city_id").notNull(),
    city: text("city").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("nhanh_dia_gioi_v2_city_idx").on(t.cityId)],
);

// ─── ADS AGENT — ĐÃ GỠ (dọn rác 05/08/2026) ─────────────────────────────────────
// `agent_config` (1 dòng) + `agent_decisions` (15 dòng, bản ghi cuối 23/07/2026) là dấu
// vết của bản thử agent tối ưu ad chạy trong CRM. Bản thử đã dừng: KHÔNG code nào trong
// `src` đọc/ghi 2 bảng này ngoài chính khai báo schema, và trình tối ưu ad đang chạy thật
// nằm ngoài CRM (`/usr/local/bin/ads-optimizer.js` trên VPS, state ở
// /var/lib/ads-optimizer, KHÔNG đụng 2 bảng này — đã kiểm 05/08/2026).
// Lịch sử bật/tắt ad thật vẫn nằm ở `admin_audit` (ads_pause/ads_activate) — GIỮ NGUYÊN.
// Migration sinh ra sẽ DROP 2 bảng; backup trước khi apply: /srv/backup/truoc-don-rac-*.dump

export const projectAdConfigsRelations = relations(
  projectAdConfigs,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectAdConfigs.projectId],
      references: [projects.id],
    }),
    updater: one(users, {
      fields: [projectAdConfigs.updatedBy],
      references: [users.id],
    }),
  }),
);

export const leadActivitiesRelations = relations(leadActivities, ({ one }) => ({
  lead: one(leads, {
    fields: [leadActivities.leadId],
    references: [leads.id],
  }),
  user: one(users, {
    fields: [leadActivities.userId],
    references: [users.id],
  }),
}));

// Nhật ký thao tác admin không hồi phục được (xóa cứng lead...). Append-only,
// KHÔNG FK cascade tới đối tượng bị xóa — detail giữ snapshot để tra sau khi mất bản gốc.
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: serial("id").primaryKey(),
    actorUserId: integer("actor_user_id").references(() => users.id),
    action: text("action").notNull(), // vd 'delete_lead'
    targetType: text("target_type").notNull().default("lead"),
    targetId: integer("target_id"),
    // snapshot đối tượng lúc xóa: {name, phone, status, projectId, realValue, capiPurchaseSent, shippingCount, activityCount}
    detail: jsonb("detail"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("admin_audit_created_idx").on(t.createdAt.desc())],
);

// KHÁCH SỈ — danh sách SĐT sếp giữ riêng, telesale KHÔNG được gọi (mục "Khách sỉ",
// chốt 24/07/2026). Lưu theo SĐT vì khách sỉ có thể chưa có lead nào trong CRM; khi
// webhook/import tạo lead trùng số thì lead đó tự bị cờ `leads.wholesale`.
// Phạm vi TOÀN HỆ THỐNG (không theo project) — cùng một khách sỉ thì job nào cũng phải
// tránh, và sếp quản danh sách này ở một chỗ duy nhất.
export const wholesaleCustomers = pgTable(
  "wholesale_customers",
  {
    id: serial("id").primaryKey(),
    // SĐT đã chuẩn hoá 0xxxxxxxxx (xem normPhone) — so khớp mới ăn chắc.
    phone: text("phone").notNull().unique(),
    name: text("name"),
    note: text("note"),
    createdBy: integer("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("wholesale_phone_idx").on(t.phone)],
);

export type User = typeof users.$inferSelect;
export type WholesaleCustomer = typeof wholesaleCustomers.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type LeadActivity = typeof leadActivities.$inferSelect;
export type ShippingOrder = typeof shippingOrders.$inferSelect;
export type ProjectAdConfig = typeof projectAdConfigs.$inferSelect;
export type AdminAudit = typeof adminAudit.$inferSelect;
export type ResaleOrder = typeof resaleOrders.$inferSelect;
export type NhanhSettings = typeof nhanhSettings.$inferSelect;
export type PageView = typeof pageViews.$inferSelect;

// ════════════════════════════════════════════════════════════════════════════
// HỘP THƯ HỢP NHẤT — nền cho chat Facebook Page (và sau này Zalo OA).
//
// Chủ chốt 26/08/2026: mỗi job tự gán tài khoản Facebook riêng, page riêng, dữ liệu
// riêng. Nên `project_id` có mặt từ bảng ĐẦU TIÊN — không lặp lại sai lầm một-gian-hàng
// của Nhanh, thứ đã chặn cứng job thứ ba suốt nhiều tuần.
//
// Vì sao tự làm thay vì đi qua Pancake: token Meta của công ty ĐÃ có sẵn quyền nhắn
// tin (đã kiểm: pages_messaging, pages_messaging_subscriptions, read_page_mailboxes)
// và đọc được hộp thư thật của cả 4 page. Đi qua bên thứ ba nghĩa là toàn bộ tin nhắn
// khách hàng nằm trên hạ tầng của họ.
// ════════════════════════════════════════════════════════════════════════════

/**
 * `khac` (14/09/2026): Pancake gom cả TikTok, WhatsApp, Telegram, Shopee… — những nền
 * tảng CRM chưa có tên riêng. Không có giá trị này thì page loại đó không nối được.
 */
export const kenhChat = pgEnum("kenh_chat", [
  "facebook",
  "instagram",
  "zalo_oa",
  "khac",
]);

/** Đường CRM nói chuyện với nền tảng: gọi API nền tảng trực tiếp, hay qua Pancake. */
export const nhaCungCapKenh = pgEnum("nha_cung_cap_kenh", [
  "truc_tiep",
  "pancake",
]);

/** Tài khoản kênh (page) đã nối vào MỘT job. */

/**
 * TÊN NGƯỜI LÊN ĐƠN BÊN NHANH  ➜  TÀI KHOẢN CRM.
 *
 * 08/09/2026 — đo trên tháng 9: 17/17 đơn đầu (40.652.400đ) KHÔNG gán được cho nhân
 * sự nào trong CRM. Lý do: đơn đầu về qua đồng bộ Nhanh, mà người lên đơn bên Nhanh
 * (Quỳnh Như, Vũ Phương Ly, Phạm Thu Huyền…) không có tài khoản CRM. Mọi báo cáo theo
 * người — doanh số, bảng xếp hạng, thưởng — vì thế mất trắng phần đơn đầu.
 *
 * Không đoán bằng cách khớp tên: công ty có hai người tên Hằng, ghép nhầm là sai tiền.
 * Quản lý tự chọn ai ứng với ai, lưu vào đây, rồi cả lúc đồng bộ lẫn lúc gán bù cho
 * đơn cũ đều đọc chung một bảng này.
 */
export const nhanhSaleMap = pgTable(
  "nhanh_sale_map",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    /** Tên đúng như Nhanh ghi trên đơn (`source_meta->>'nhanh_sale'`). */
    tenNhanh: text("ten_nhanh").notNull(),
    /** Tài khoản CRM tương ứng. */
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    /** Ai bấm gán — để truy khi số liệu đổi. */
    mappedBy: integer("mapped_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Một tên Nhanh chỉ ứng với MỘT tài khoản trong một job.
    uniqueIndex("nhanh_sale_map_uniq").on(t.projectId, t.tenNhanh),
  ],
);

export const channelAccounts = pgTable(
  "channel_accounts",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    kenh: kenhChat("kenh").notNull(),
    /**
     * NỐI QUA PANCAKE HAY GỌI THẲNG (14/09/2026 — sếp quyết: tạm không dùng API
     * Facebook nữa, cho user tự nối Pancake vào job).
     *
     * Cùng một page Facebook có thể nối bằng hai đường; đường nào thì lớp kéo tin /
     * trả lời phải gọi API khác hẳn. `external_id` vẫn là id gốc của page trên nền tảng
     * (Pancake dùng đúng id đó), nên đổi đường nối KHÔNG đổi khoá — hội thoại, nhãn,
     * ghi chú, người phụ trách đã có giữ nguyên.
     */
    nhaCungCap: nhaCungCapKenh("nha_cung_cap").notNull().default("truc_tiep"),
    /** Tên nền tảng Pancake báo về (`facebook`, `instagram`, `tiktok`, `zalo`…) — để hiện huy hiệu. */
    nenTang: text("nen_tang"),
    /** ID page/OA phía nền tảng. */
    externalId: text("external_id").notNull(),
    ten: text("ten").notNull(),
    /** Token của page, mã hoá AES-GCM như fb_token_cipher. */
    tokenCipher: text("token_cipher"),
    /**
     * ZALO: TOKEN LÀM MỚI + MỐC HẾT HẠN (08/09/2026).
     *
     * Facebook cho token page sống 60 ngày nên chỉ cần một ô. Zalo thì access_token
     * chỉ sống **1 giờ**, kèm một refresh_token sống 3 tháng — không tự làm mới là OA
     * rụng sau đúng 60 phút và mọi thứ im lặng dừng, không lỗi nào báo ra.
     *
     * ⚠️ Mỗi lần làm mới, Zalo trả refresh_token MỚI và huỷ cái cũ ngay. Phải ghi đè
     * cả hai ô, giữ lại cái cũ là lần sau mất quyền, phải nối lại tay.
     */
    refreshCipher: text("refresh_cipher"),
    tokenHetHan: timestamp("token_het_han", { withTimezone: true }),
    /** Người bấm nối — để biết ai chịu trách nhiệm tài khoản này. */
    connectedBy: integer("connected_by").references(() => users.id),
    active: boolean("active").notNull().default(true),
    /** Lần cuối kéo hội thoại về thành công. */
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    /**
     * KÉO LỊCH SỬ HỘP THƯ — con trỏ lật trang của Facebook.
     *
     * 04/09/2026 — cron chỉ kéo N hội thoại MỚI NHẤT mỗi phút, nên CRM mãi mãi chỉ có
     * phần ngọn: đo thật trên page Hương Chất là 100.000+ hội thoại bên Facebook mà
     * CSDL giữ 306. Con trỏ này để một tiến trình nền lật dần về quá khứ, mỗi lượt vài
     * trang, và nhớ được đang lật tới đâu giữa hai lần chạy.
     */
    backfillCursor: text("backfill_cursor"),
    /** Đã lật hết phần lịch sử cần lấy (hết trang hoặc chạm mốc thời gian). */
    backfillXong: boolean("backfill_xong").notNull().default(false),
    /** Đã quét được bao nhiêu hội thoại theo diện lịch sử — để báo tiến độ. */
    backfillDaQuet: integer("backfill_da_quet").notNull().default(0),
    /** Tiền tố nguồn Nhanh của page ("KT" page Kids, "KM" page Mommy) — đơn từ hộp thư đi
     *  "<tiền tố> <ads|mess> <mới|cũ>" (lib/nguon-page.ts, migration 0059). */
    nguonNhanh: text("nguon_nhanh"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Một page chỉ thuộc MỘT job — nối hai lần là tin nhắn nhân đôi và hai đội
    // cùng trả lời một khách.
    uniqueIndex("channel_accounts_kenh_external_uniq").on(t.kenh, t.externalId),
    index("channel_accounts_project_idx").on(t.projectId, t.active),
  ],
);

/** Một cuộc trò chuyện với một khách trên một kênh. */
export const conversations = pgTable(
  "conversations",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    channelAccountId: integer("channel_account_id")
      .notNull()
      .references(() => channelAccounts.id),
    /** ID hội thoại phía nền tảng (t_xxx của Messenger). */
    externalId: text("external_id").notNull(),
    /** ID người dùng phía nền tảng — để gửi tin trả lời. */
    khachExternalId: text("khach_external_id"),
    khachTen: text("khach_ten"),
    /** Nối với lead khi khớp được số điện thoại. null = chưa biết là ai. */
    leadId: integer("lead_id").references(() => leads.id),
    /** Người đang nhận xử lý. KHÔNG tự gán — ai bấm "Nhận" mới có. */
    assignedTo: integer("assigned_to").references(() => users.id),
    soTinChuaDoc: integer("so_tin_chua_doc").notNull().default(0),
    tinCuoi: text("tin_cuoi"),
    tinCuoiAt: timestamp("tin_cuoi_at", { withTimezone: true }),
    dongLuc: timestamp("dong_luc", { withTimezone: true }),
    /** Nhãn dán khách kiểu Pancake: "Quan tâm", "Đã chốt", "Cần gọi lại"… */
    nhan: text("nhan").array(),
    /** Đánh giá khách 1–5 sao — nhân viên tự chấm để phân loại. */
    danhGia: integer("danh_gia"),
    /**
     * TIN CUỐI CÙNG LÀ CỦA KHÁCH? — thước đo THẬT của "chưa trả lời".
     *
     * 08/09/2026 — trước đây màn hộp thư đếm "chưa trả lời" bằng `so_tin_chua_doc`
     * lấy thẳng từ Facebook. Sai: `unread_count` chỉ có nghĩa "page chưa bấm ĐÃ ĐỌC
     * trong Business Suite". Đo thật trên 260 hội thoại đã có nội dung: 249 cái
     * (96%) mang nhãn chưa đọc nhưng TIN CUỐI LÀ CỦA SHOP — tức đã trả lời rồi.
     * Màn hình vì thế báo 59.470 khách "chưa trả lời" trong khi phần lớn đã xong;
     * nhìn con số đó là hiểu sai hoàn toàn tình hình đội chăm.
     *
     * Cột này lưu đúng thứ cần biết: người nói câu cuối là khách (đang chờ shop) hay
     * là shop (đã xong). `null` = chưa kéo được tin nào nên chưa biết.
     */
    tinCuoiTuKhach: boolean("tin_cuoi_tu_khach"),
    /** Ảnh đại diện khách (link content.pancake.vn) — migration 0077, lib/anh-dai-dien.ts. */
    khachAvatar: text("khach_avatar"),
    /** Đã thử lấy ảnh lúc nào (kể cả khách không có ảnh) — để không hỏi lại mãi. */
    khachAvatarLuc: timestamp("khach_avatar_luc", { withTimezone: true }),
    /**
     * ĐỒNG BỘ TIN ĐẦY ĐỦ — CRM là nơi lưu lâu dài (14/09/2026).
     *
     * Pancake chỉ giữ tin nhắn 7 NGÀY. Cách "nạp tin khi mở ra xem" đủ cho Facebook
     * (Graph API giữ mãi) nhưng với Pancake thì hội thoại không ai mở trong 7 ngày là
     * mất vĩnh viễn — cả ở Pancake lẫn CRM. Nên cron phải CHỦ ĐỘNG kéo đủ tin của mọi
     * hội thoại có hoạt động mới, trước khi Pancake xoá.
     *
     * `tin_dong_bo_luc` = mốc tin_cuoi_at mà CRM đã kéo đủ tin tới đó. Hội thoại có
     * `tin_cuoi_at > tin_dong_bo_luc` (hoặc chưa có mốc) là còn thiếu → cron ưu tiên.
     * `so_tin_nen_tang` = message_count nền tảng báo, để biết còn thiếu bao nhiêu.
     */
    tinDongBoLuc: timestamp("tin_dong_bo_luc", { withTimezone: true }),
    /**
     * QUẢNG CÁO DẪN TỚI HỘI THOẠI (14/09/2026) — Pancake trả `ad_ids` cho hội thoại
     * bắt nguồn từ quảng cáo. Đây là mắt xích còn thiếu của phễu: tiền ads → hội
     * thoại → lead → đơn. Không có nó thì chỉ biết "có 800 hội thoại/ngày", không
     * biết đồng nào của camp nào đẻ ra hội thoại nào.
     */
    quangCaoIds: text("quang_cao_ids").array(),
    soTinNenTang: integer("so_tin_nen_tang"),
    /**
     * ĐÃ BÁO EVENT "Lead" (khách inbox để lại SĐT → gắn lead) lên Meta kèm PSID
     * (15/09/2026). Tín hiệu giữa phễu cho camp tin nhắn — dày hơn Purchase, sạch hơn
     * "bắt đầu hội thoại". Một hội thoại chỉ bắn một lần.
     */
    capiLeadAt: timestamp("capi_lead_at", { withTimezone: true }),
    /**
     * Số lần bắn "Lead" hỏng LIÊN TIẾP (21/09/2026). Chạm trần thì `capi_lead_at` được
     * đặt mốc 1970 = bỏ qua hẳn, để vài hội thoại hỏng vĩnh viễn không nghẽn đầu hàng
     * đợi (đo 21/09: 0 event gửi được suốt 6 ngày, 74 hội thoại xếp hàng sau 30 cái
     * hỏng đi hỏng lại). Xem `lib/capi-inbox.ts`.
     */
    nhanCapiHong: integer("nhan_capi_hong"),
    /** KHÁCH SPAM (04/12/2026, migration 0135): bỏ khỏi Khách đang chờ, thông báo tin mới, số đỏ. */
    spamLuc: timestamp("spam_luc", { withTimezone: true }),
    spamBoi: integer("spam_boi").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("conversations_dang_cho_idx")
      .on(t.projectId, t.tinCuoiAt)
      .where(sql`${t.tinCuoiTuKhach}`),
    uniqueIndex("conversations_channel_external_uniq").on(
      t.channelAccountId,
      t.externalId,
    ),
    // Hàng chờ hộp thư: job này, chưa đóng, mới nhất trước.
    index("conversations_project_idx").on(t.projectId, t.tinCuoiAt.desc()),
    index("conversations_assigned_idx").on(t.assignedTo, t.tinCuoiAt.desc()),
    index("conversations_lead_idx").on(t.leadId),
    // Cron Pancake ghép hội thoại theo PSID: (channel, khach_external_id). Trước khi có
    // chỉ mục (16/09/2026) mỗi lần tra là một lượt quét 300k dòng (47ms) — 648k lượt.
    index("conversations_khach_idx")
      .on(t.channelAccountId, t.khachExternalId)
      .where(sql`${t.khachExternalId} is not null`),
    // Hộp thư đếm gom theo page mỗi lần mở hội thoại — index-only scan (2MB). 16/09/2026.
    index("conversations_dem_idx").on(
      t.projectId,
      t.channelAccountId,
      t.tinCuoiTuKhach,
      t.assignedTo,
    ),
  ],
);

export const conversationMessages = pgTable(
  "conversation_messages",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id),
    /** ID tin phía nền tảng — chống lưu trùng khi webhook và kéo tay chồng nhau. */
    externalId: text("external_id"),
    /** true = khách gửi tới; false = shop trả lời. */
    tuKhach: boolean("tu_khach").notNull(),
    noiDung: text("noi_dung"),
    /** Ảnh/tệp đính kèm — giữ nguyên khối nền tảng trả về. */
    dinhKem: jsonb("dinh_kem"),
    /** Nhân viên gửi (chỉ tin đi). */
    guiBoi: integer("gui_boi").references(() => users.id),
    guiLuc: timestamp("gui_luc", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("conversation_messages_external_uniq")
      .on(t.externalId)
      .where(sql`${t.externalId} is not null`),
    index("conversation_messages_conv_idx").on(t.conversationId, t.guiLuc),
    // 0055: "Ảnh gần đây" — tin shop có đính kèm, lọc theo thời gian.
    index("conversation_messages_anh_shop_idx")
      .on(t.guiLuc)
      .where(sql`not ${t.tuKhach} and ${t.dinhKem} is not null`),
  ],
);

/**
 * GHIM HỘI THOẠI (28/09/2026, migration 0050) — riêng từng người: khách được ghim nằm
 * đầu danh sách Hộp thư của người đã ghim (như "Ghim hội thoại" của Pancake).
 */
export const hoiThoaiGhim = pgTable(
  "hoi_thoai_ghim",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.conversationId] })],
);

// Ghi chú nội bộ về khách trong một hội thoại (kiểu Pancake) — KHÔNG gửi cho khách,
// chỉ nhân viên thấy. Mỗi ghi chú gắn người viết để truy ai ghi gì.
export const conversationNotes = pgTable(
  "conversation_notes",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id),
    userId: integer("user_id").references(() => users.id),
    noiDung: text("noi_dung").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("conversation_notes_conv_idx").on(t.conversationId, t.createdAt),
  ],
);

/**
 * TIN NHẮN NHANH (21/09/2026 — chủ: "chỗ đoạn hội thoại thêm phần tin nhắn nhanh").
 *
 * Câu trả lời lặp đi lặp lại (bảng giá, CTKM, chính sách đổi trả, lời chào) gõ lại
 * mỗi ngày hàng trăm lần, mỗi người gõ một kiểu. Lưu sẵn theo JOB để cả đội dùng chung
 * một cách nói; `so_lan_dung` để cái hay dùng tự nổi lên đầu thay vì bắt người ta cuộn.
 *
 * Nội dung có thể chèn biến — xem `lib/tin-nhan-nhanh.ts`.
 */
export const tinNhanNhanh = pgTable(
  "tin_nhan_nhanh",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    /** Ký tự tắt (gõ "/" + ký tự tắt ở ô soạn tin), vd "fb.xanh", "Giá.canxi". */
    tieuDe: text("tieu_de").notNull(),
    noiDung: text("noi_dung").notNull(),
    /** Chủ đề để lọc (28/09/2026, 0056) — như cột "Chủ đề" của Pancake. */
    chuDe: text("chu_de"),
    /** Ảnh gửi kèm (link content.pancake.vn), tối đa 10 (0056). */
    anh: text("anh").array().notNull().default(sql`'{}'::text[]`),
    nguoiTao: integer("nguoi_tao")
      .notNull()
      .references(() => users.id),
    soLanDung: integer("so_lan_dung").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("tin_nhan_nhanh_job_idx").on(t.projectId, t.soLanDung.desc())],
);

/**
 * NGUỒN ĐƠN + MÃ NV NHANH RIÊNG CHO MỘT NGƯỜI (21/09/2026 — chủ: "sửa chỗ Thuỷ Tiên để
 * nguồn CSKH").
 *
 * Nguồn đơn vốn CỐ ĐỊNH theo job (`nhanh_settings.source_default` = TLsale) và màn lên
 * đơn không cho sửa — đúng, vì trước đây sale tự gõ "Resale" làm rơi 12 đơn khỏi báo cáo
 * của chị QL. Nhưng có người (Thuỷ Tiên) CÓ tài khoản Nhanh riêng và đơn của họ phải nằm
 * ở nguồn CSKH; trước khi có bảng này họ phải vào Nhanh sửa tay từng đơn — vừa mất công
 * vừa không ai biết đơn nào đã bị sửa.
 *
 * Nay quản lý khai sẵn ở Project & webhook: người nào → nguồn nào + mã NV Nhanh nào.
 * Vẫn KHÔNG ai sửa được lúc lên đơn — chỉ có bảng này quyết định.
 */
export const nhanhNguonNhanSu = pgTable(
  "nhanh_nguon_nhan_su",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    /** Tên nguồn đúng như Nhanh ghi (vd "CSKH"). */
    trafficSource: text("traffic_source").notNull(),
    /** ID nguồn trên Nhanh (CSKH = 9, TLsale = 31, Resale = 33) — v3 nhận ID. */
    trafficSourceId: integer("traffic_source_id"),
    /** Mã NV Nhanh của chính người đó (bỏ trống = dùng NV chung của job). */
    nhanhSaleId: integer("nhanh_sale_id"),
    updatedBy: integer("updated_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("nhanh_nguon_nhan_su_uniq").on(t.projectId, t.userId)],
);

/**
 * MỤC TIÊU DOANH THU THÁNG theo job (18/09/2026 — chủ: dashboard cần mục tiêu + % đạt +
 * cần bao nhiêu/ngày). Một dòng cho mỗi (job, tháng "YYYY-MM"); admin/QL đặt ngay trên
 * dashboard, sửa lại thì ghi đè (giữ người sửa + lúc sửa).
 */
export const mucTieuThang = pgTable(
  "muc_tieu_thang",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    /** "YYYY-MM" theo giờ VN. */
    thang: text("thang").notNull(),
    /** Mục tiêu doanh thu (VND). */
    doanhThu: bigint("doanh_thu", { mode: "number" }).notNull(),
    updatedBy: integer("updated_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("muc_tieu_thang_uniq").on(t.projectId, t.thang)],
);

// Nhịp tim của các cron — để bảng "Sức khỏe hệ thống" biết cron nào lâu chưa chạy.
// Mỗi cron ghi 1 dòng (upsert theo name) khi chạy xong; dashboard so mốc với chu kỳ
// mong đợi để báo xanh/đỏ. Không âm thầm hỏng mà không ai biết.
export const cronHeartbeat = pgTable("cron_heartbeat", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
  ok: boolean("ok").notNull().default(true),
  note: text("note"),
});

export const channelAccountsRelations = relations(
  channelAccounts,
  ({ one, many }) => ({
    project: one(projects, {
      fields: [channelAccounts.projectId],
      references: [projects.id],
    }),
    conversations: many(conversations),
  }),
);

export const conversationsRelations = relations(
  conversations,
  ({ one, many }) => ({
    project: one(projects, {
      fields: [conversations.projectId],
      references: [projects.id],
    }),
    channelAccount: one(channelAccounts, {
      fields: [conversations.channelAccountId],
      references: [channelAccounts.id],
    }),
    lead: one(leads, {
      fields: [conversations.leadId],
      references: [leads.id],
    }),
    assignee: one(users, {
      fields: [conversations.assignedTo],
      references: [users.id],
    }),
    messages: many(conversationMessages),
  }),
);

export const conversationMessagesRelations = relations(
  conversationMessages,
  ({ one }) => ({
    conversation: one(conversations, {
      fields: [conversationMessages.conversationId],
      references: [conversations.id],
    }),
  }),
);

/**
 * NHÂN SỰ BÁN HÀNG (25/09/2026, migration 0047) — nối một NGƯỜI với dấu vết của họ ở
 * từng hệ: thẻ tên trên hội thoại Pancake, tên NV trên đơn Nhanh, tài khoản CRM.
 * Đội Sale chat KHÔNG có tài khoản CRM, và thẻ/tên Nhanh viết khác nhau ("Nhu quynh" vs
 * "Quỳnh Như") — QL chốt ai là ai ở trang /sale. So khớp qua `chuanHoaTen` (không phân
 * biệt hoa/thường, khoảng trắng thừa). Xem lib/nhan-su-ban-hang.ts.
 */
export const nhanSuBanHang = pgTable("nhan_su_ban_hang", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id),
  ten: text("ten").notNull(),
  /** 'sale' = chat Pancake, lên đơn trên Nhanh · 'cskh' = nhận khách giao chăm trong CRM. */
  nhom: text("nhom").notNull().$type<"sale" | "cskh">(),
  userId: integer("user_id").references(() => users.id),
  thePancake: text("the_pancake").array().notNull().default(sql`'{}'::text[]`),
  tenNhanh: text("ten_nhanh").array().notNull().default(sql`'{}'::text[]`),
  /** Nhóm (team) admin chia — Doanh thu team (01/10/2026, migration 0065). */
  nhomBanHangId: integer("nhom_ban_hang_id"),
  dangLam: boolean("dang_lam").notNull().default(true),
  updatedBy: integer("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * SỔ CHI PHÍ theo job (25/09/2026, migration 0047). Ads Meta KHÔNG nhập ở đây — tự kéo
 * từ tài khoản quảng cáo đã nối (lib/chi-tieu-meta.ts); loại 'ads' chỉ để cộng THÊM.
 */
export const chiPhi = pgTable(
  "chi_phi",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    /** Ngày phát sinh (lịch VN) — cột `date` nên không dính múi giờ. */
    ngay: date("ngay").notNull(),
    loai: text("loai").notNull().$type<
      | "ads_meta" | "ads_shopee" | "ads_tiktok" | "ads_web"
      | "ads" | "kol" | "van_phong_pham" | "tien_nha" | "dien_nuoc" | "khac"
    >(),
    soTien: bigint("so_tien", { mode: "number" }).notNull(),
    ghiChu: text("ghi_chu"),
    /** Nguồn page (16/10/2026, migration 0083) — nhãn trong PAGE_CHI_PHI; null = chi chung. */
    nguonPage: text("nguon_page"),
    nguoiNhap: integer("nguoi_nhap")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chi_phi_job_ngay_idx").on(t.projectId, t.ngay)],
);

/** Nhiệm vụ thưởng (migration 0071, 04/10/2026) — lib/thuong.ts. */
export const nhiemVuThuong = pgTable(
  "nhiem_vu_thuong",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    ten: text("ten").notNull(),
    moTa: text("mo_ta"),
    diem: integer("diem").notNull(),
    chiTieu: text("chi_tieu").notNull().$type<"doanh_thu" | "so_don" | "khach_lam" | "san_pham" | "tay">(),
    mucTieu: bigint("muc_tieu", { mode: "number" }),
    /** Chỉ tiêu 'san_pham' (migration 0072): nhanh_id trong danh mục cửa hàng của job + tên lúc đặt. */
    sanPhamId: integer("san_pham_id"),
    sanPhamTen: text("san_pham_ten"),
    ky: text("ky").notNull().$type<"ngay" | "tuan" | "thang" | "khoang">(),
    tuNgay: date("tu_ngay"),
    denNgay: date("den_ngay"),
    apDung: text("ap_dung").notNull().default("tat_ca").$type<"tat_ca" | "sale" | "cham" | "chon">(),
    userIds: integer("user_ids").array().notNull().default(sql`'{}'`),
    dangChay: boolean("dang_chay").notNull().default(true),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("nhiem_vu_thuong_job_idx").on(t.projectId, t.dangChay)],
);

/** Điểm thưởng đã trao (1 điểm = 1.000₫) — migration 0071. */
export const diemThuong = pgTable(
  "diem_thuong",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    diem: integer("diem").notNull(),
    lyDo: text("ly_do").notNull(),
    nhiemVuId: integer("nhiem_vu_id").references(() => nhiemVuThuong.id, { onDelete: "set null" }),
    kyKey: text("ky_key"),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("diem_thuong_nguoi_idx").on(t.projectId, t.userId, t.createdAt.desc())],
);

/** % giá vốn trên doanh thu, theo job — cho "lợi nhuận tạm tính" (migration 0047). */
export const cauHinhTaiChinh = pgTable("cau_hinh_tai_chinh", {
  projectId: integer("project_id")
    .primaryKey()
    .references(() => projects.id),
  /** numeric(5,2) — drizzle trả CHUỖI ("35.00"), phải Number() khi đọc. */
  giaVonPhanTram: numeric("gia_von_phan_tram", { precision: 5, scale: 2 }),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
/**
 * TRỢ LÝ AI (28/09/2026, migration 0053) — xem lib/ai/*. Cấu hình 1 dòng (id = 1): API key
 * Anthropic MÃ HOÁ + giọng điệu shop đang dùng để gợi ý trả lời.
 */
export const aiCauHinh = pgTable("ai_cau_hinh", {
  id: integer("id").primaryKey().default(1),
  keyCipher: text("key_cipher"),
  giongDieu: text("giong_dieu"),
  /** Hỏi AI (05/11/2026): tài khoản trong thử nghiệm + model đang dùng. */
  hoiAiNguoi: integer("hoi_ai_nguoi").array().notNull().default(sql`'{}'`),
  hoiAiModel: text("hoi_ai_model"),
  /** Hết credit API (migration 0110): khác NULL = AI tạm tắt. Lib/ai/claude.ts ghi và tự thử lại. */
  hetCreditLuc: timestamp("het_credit_luc", { withTimezone: true }),
  thuLaiLuc: timestamp("thu_lai_luc", { withTimezone: true }),
  capNhatBoi: integer("cap_nhat_boi").references(() => users.id),
  capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }).notNull().defaultNow(),
});

/** Kho kiến thức cho Hỏi AI (05/11/2026): AI chỉ dùng nội dung trạng thái da_duyet. */
export const khoKienThuc = pgTable(
  "kho_kien_thuc",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id").notNull().references(() => projects.id),
    maWeb: text("ma_web"),
    ten: text("ten").notNull(),
    urlNguon: text("url_nguon"),
    noiDung: text("noi_dung").notNull().default(""),
    noiDungWeb: text("noi_dung_web"),
    /** Mã Nhanh của sản phẩm này, quản lý gắn tay (migration 0109). Ưu tiên hơn tự ghép theo tên. */
    maNhanh: text("ma_nhanh").array().notNull().default(sql`'{}'::text[]`),
    webDaDoi: boolean("web_da_doi").notNull().default(false),
    trangThai: text("trang_thai").notNull().default("nhap"),
    duyetBoi: integer("duyet_boi").references(() => users.id),
    duyetLuc: timestamp("duyet_luc", { withTimezone: true }),
    capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("kho_kien_thuc_web_uniq").on(t.projectId, t.maWeb), index("kho_kien_thuc_tt_idx").on(t.projectId, t.trangThai)],
);

/**
 * KIẾN THỨC SỨC KHOẺ TRẺ EM (migration 0116, 17/11/2026): bài AI soạn từ nguồn y tế uy tín (kèm link), CHỈ ADMIN duyệt;
 * SIMI chỉ dùng bài đã duyệt. Dùng chung mọi job. trang_thai: dang_soan | nhap | da_duyet | an | loi.
 */
export const kienThucSucKhoe = pgTable(
  "kien_thuc_suc_khoe",
  {
    id: serial("id").primaryKey(),
    chuDe: text("chu_de").notNull(),
    doTuoi: text("do_tuoi").notNull().default(""),
    tieuDe: text("tieu_de").notNull().default(""),
    yeuCau: text("yeu_cau").notNull().default(""),
    noiDung: text("noi_dung").notNull().default(""),
    nguon: jsonb("nguon").$type<{ url: string; tieuDe: string }[]>().notNull().default(sql`'[]'::jsonb`),
    trangThai: text("trang_thai").notNull().default("dang_soan"),
    loi: text("loi"),
    model: text("model"),
    soLanTim: integer("so_lan_tim").notNull().default(0),
    chiPhiUsd: numeric("chi_phi_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    taoBoi: integer("tao_boi").references(() => users.id),
    taoLuc: timestamp("tao_luc", { withTimezone: true }).notNull().defaultNow(),
    duyetBoi: integer("duyet_boi").references(() => users.id),
    duyetLuc: timestamp("duyet_luc", { withTimezone: true }),
    capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("kien_thuc_suc_khoe_tt_idx").on(t.trangThai)],
);

/** Nhật ký Hỏi AI: để tính chi phí, giới hạn lượt và xem câu trả lời bị đánh dấu sai. */
export const hoiAiNhatKy = pgTable(
  "hoi_ai_nhat_ky",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id").notNull().references(() => projects.id),
    userId: integer("user_id").notNull().references(() => users.id),
    cauHoi: text("cau_hoi").notNull(),
    traLoi: text("tra_loi").notNull().default(""),
    model: text("model").notNull(),
    tokenVao: bigint("token_vao", { mode: "number" }).notNull().default(0),
    tokenRa: bigint("token_ra", { mode: "number" }).notNull().default(0),
    chiPhiUsd: numeric("chi_phi_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    danhGia: integer("danh_gia"),
    taoLuc: timestamp("tao_luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("hoi_ai_nhat_ky_nguoi_idx").on(t.userId, t.taoLuc), index("hoi_ai_nhat_ky_job_idx").on(t.projectId, t.taoLuc)],
);

/** Một đợt phân tích hội thoại (Batches API) — trạng thái: cho → dang_chay → tong_hop → xong | loi. */
export const aiPhanTich = pgTable(
  "ai_phan_tich",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    trangThai: text("trang_thai").notNull().default("cho"),
    tuNgay: timestamp("tu_ngay", { withTimezone: true }).notNull(),
    denNgay: timestamp("den_ngay", { withTimezone: true }).notNull(),
    batchId: text("batch_id"),
    soHoiThoai: integer("so_hoi_thoai").notNull().default(0),
    soYeuCau: integer("so_yeu_cau").notNull().default(0),
    tokenVao: bigint("token_vao", { mode: "number" }).notNull().default(0),
    tokenRa: bigint("token_ra", { mode: "number" }).notNull().default(0),
    chiPhiUsd: numeric("chi_phi_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    ketQua: jsonb("ket_qua"),
    loi: text("loi"),
    taoBoi: integer("tao_boi").references(() => users.id),
    taoLuc: timestamp("tao_luc", { withTimezone: true }).notNull().defaultNow(),
    xongLuc: timestamp("xong_luc", { withTimezone: true }),
  },
  (t) => [index("ai_phan_tich_job_idx").on(t.projectId, t.taoLuc.desc())],
);

/** Kết quả đọc từng hội thoại trong một đợt (bước map). */
export const aiPhanTichHoiThoai = pgTable(
  "ai_phan_tich_hoi_thoai",
  {
    phanTichId: integer("phan_tich_id")
      .notNull()
      .references(() => aiPhanTich.id, { onDelete: "cascade" }),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    ketQua: jsonb("ket_qua").notNull(),
  },
  (t) => [primaryKey({ columns: [t.phanTichId, t.conversationId] })],
);

/**
 * KỊCH BẢN CHĂM SAU GIAO theo nhóm sản phẩm × mốc (28/09/2026, 0054). `tuKhoa` khớp tên
 * sản phẩm trên đơn; `theoMoc` = {"3": {cauHoi: string[], tinNhan: string}, …}. Chỉ bản
 * ĐÃ DUYỆT hiện cho nhân viên.
 */
export const kichBanCham = pgTable(
  "kich_ban_cham",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    ten: text("ten").notNull(),
    tuKhoa: text("tu_khoa").array().notNull().default(sql`'{}'::text[]`),
    macDinh: boolean("mac_dinh").notNull().default(false),
    thuTu: integer("thu_tu").notNull().default(100),
    theoMoc: jsonb("theo_moc").notNull().default(sql`'{}'::jsonb`),
    daDuyet: boolean("da_duyet").notNull().default(false),
    duyetBoi: integer("duyet_boi").references(() => users.id),
    duyetLuc: timestamp("duyet_luc", { withTimezone: true }),
    capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("kich_ban_cham_job_idx").on(t.projectId, t.thuTu)],
);

/**
 * THÔNG BÁO ĐẨY (28/09/2026, migration 0057) — lib/thong-bao/*. Mỗi thiết bị bật thông
 * báo một dòng `push_dang_ky`; cài đặt từng loại ở `thong_bao_cai_dat` (không có dòng =
 * bật hết); cron quét theo mốc `thong_bao_moc`, chống gửi trùng bằng `thong_bao_da_gui`.
 */
export const pushDangKy = pgTable(
  "push_dang_ky",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    thietBi: text("thiet_bi"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    guiOkLuc: timestamp("gui_ok_luc", { withTimezone: true }),
    loiLienTiep: integer("loi_lien_tiep").notNull().default(0),
  },
  (t) => [index("push_dang_ky_user_idx").on(t.userId)],
);

export const thongBaoCaiDat = pgTable("thong_bao_cai_dat", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  tinMoi: boolean("tin_moi").notNull().default(true),
  chiaKhach: boolean("chia_khach").notNull().default(true),
  viecHomNay: boolean("viec_hom_nay").notNull().default(true),
  henGoi: boolean("hen_goi").notNull().default(true),
  donHoan: boolean("don_hoan").notNull().default(true),
  /** Đơn mới lên CRM — chỉ admin nhận (migration 0119). */
  donMoi: boolean("don_moi").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const thongBaoMoc = pgTable("thong_bao_moc", {
  khoa: text("khoa").primaryKey(),
  luc: timestamp("luc", { withTimezone: true }).notNull(),
});

export const thongBaoDaGui = pgTable(
  "thong_bao_da_gui",
  {
    khoa: text("khoa").primaryKey(),
    luc: timestamp("luc", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("thong_bao_da_gui_luc_idx").on(t.luc)],
);

/**
 * HẠNG THÀNH VIÊN DO ADMIN CHỈNH (30/09/2026, migration 0062) — 1 dòng (id = 1). `ds` =
 * mảng HangTv (lib/hang-thanh-vien.ts), đọc qua layDsHangTv(). Chưa có dòng = mặc định.
 */
export const hangThanhVienCauHinh = pgTable("hang_thanh_vien_cau_hinh", {
  id: integer("id").primaryKey().default(1),
  ds: jsonb("ds").notNull(),
  capNhatBoi: integer("cap_nhat_boi").references(() => users.id),
  capNhatLuc: timestamp("cap_nhat_luc", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * TEAM BÁN HÀNG (01/10/2026, migration 0065) — admin chia người trong bảng nhân sự
 * (nhan_su_ban_hang.nhom_ban_hang_id) thành từng nhóm; trang Doanh thu team.
 */
export const nhomBanHang = pgTable("nhom_ban_hang", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id),
  ten: text("ten").notNull(),
  thuTu: integer("thu_tu").notNull().default(0),
  updatedBy: integer("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** MỤC TIÊU DOANH THU THÁNG TỪNG NGƯỜI (01/10/2026, migration 0065) — "YYYY-MM". */
export const mucTieuCaNhan = pgTable(
  "muc_tieu_ca_nhan",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
    nhanSuId: integer("nhan_su_id")
      .notNull()
      .references(() => nhanSuBanHang.id, { onDelete: "cascade" }),
    thang: text("thang").notNull(),
    doanhThu: bigint("doanh_thu", { mode: "number" }).notNull(),
    updatedBy: integer("updated_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("muc_tieu_ca_nhan_uniq").on(t.nhanSuId, t.thang)],
);

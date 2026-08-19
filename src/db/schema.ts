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
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// admin = toàn quyền; ql = leader quản lý job được phân;
// sale = gọi lead mới (assigned_to); resale = chăm khách sau bán + up đơn tái mua
// (được QL chia tay qua resale_user_id). Tách lại resale khỏi sale theo quy trình công ty.
export const userRole = pgEnum("user_role", ["admin", "ql", "sale", "resale"]);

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
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  role: userRole("role").notNull().default("sale"),
  active: boolean("active").notNull().default(true),
  // THU HỒI PHIÊN: token mang theo epoch lúc đăng nhập; đổi mật khẩu → tăng số này →
  // mọi phiên cũ (cookie 30 ngày trên máy khác, người nghỉ việc, máy dùng chung) hết
  // hiệu lực NGAY. Trước đây đổi mật khẩu không đuổi được ai đang đăng nhập sẵn.
  sessionEpoch: integer("session_epoch").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const projectMembers = pgTable(
  "project_members",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.projectId] })],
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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("leads_project_status_idx").on(t.projectId, t.status),
    index("leads_assigned_status_idx").on(t.assignedTo, t.status),
    index("leads_resale_next_idx").on(t.resaleUserId, t.resaleNextAt),
    index("leads_project_created_idx").on(t.projectId, t.createdAt.desc()),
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

// VIỆC CHĂM SAU GIAO HÀNG — sinh tự động ở mốc 3/5/7/15/30 ngày kể từ ngày giao.
// Vì sao cần bảng riêng thay vì dùng lại `leads.resale_next_at`: cột đó chỉ giữ được
// MỘT hẹn, chăm xong phải nhớ gõ hẹn kế tiếp — đo ngày 13/08/2026 thì 4.412 khách đã
// giao chỉ có 13 hẹn, cả 13 đều quá hạn. Mỗi mốc là một dòng riêng mới theo dõi được
// mốc nào đã gọi, mốc nào bỏ, và không đè mất nhau.
export const viecChamTrangThai = pgEnum("viec_cham_trang_thai", [
  "cho",
  "xong",
  "bo_qua",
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
    // 3 | 5 | 7 | 15 | 30 — xem MOC_CHAM trong lib/viec-cham.ts
    moc: integer("moc").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: viecChamTrangThai("status").notNull().default("cho"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: integer("done_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Cron chạy lại nhiều lần vẫn KHÔNG đẻ trùng: insert dựa vào ràng buộc này
    // (onConflictDoNothing) thay vì đọc-rồi-ghi, nên chạy song song cũng an toàn.
    uniqueIndex("care_tasks_lead_moc_uniq").on(t.leadId, t.moc),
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
  sourceFacebook: text("source_facebook").notNull().default("Facebook Ads"),
  sourceDefault: text("source_default").notNull().default("Website"),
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
    code: text("code"),
    name: text("name").notNull(),
    weight: integer("weight"), // gram (shipping.weight) — cần tính phí ship v3
    price: bigint("price", { mode: "number" }), // prices.retail (VND)
    remain: integer("remain"), // tồn kho HC (inventory.depots[216221].remain)
    active: boolean("active").notNull().default(true),
    raw: jsonb("raw"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("nhanh_products_nhanh_id_uniq").on(t.nhanhId),
    index("nhanh_products_code_idx").on(t.code),
  ],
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
  (t) => [
    primaryKey({ columns: [t.cityId, t.districtId, t.wardId] }),
  ],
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

import {
  pgTable,
  pgEnum,
  serial,
  text,
  boolean,
  integer,
  bigint,
  timestamp,
  jsonb,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["admin", "telesale"]);

export const leadStatus = pgEnum("lead_status", [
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
  "sua",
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
  role: userRole("role").notNull().default("telesale"),
  active: boolean("active").notNull().default(true),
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
    inRotation: boolean("in_rotation").notNull().default(true),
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
    status: leadStatus("status").notNull().default("moi"),
    assignedTo: integer("assigned_to").references(() => users.id),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    henLaiAt: timestamp("hen_lai_at", { withTimezone: true }),
    realValue: bigint("real_value", { mode: "number" }),
    note: text("note"),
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
    index("leads_project_created_idx").on(t.projectId, t.createdAt.desc()),
    index("leads_phone_idx").on(t.phone),
  ],
);

export const leadActivities = pgTable(
  "lead_activities",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id),
    // null = hệ thống tự động (webhook tạo, auto chia)
    userId: integer("user_id").references(() => users.id),
    type: activityType("type").notNull(),
    content: text("content"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("lead_activities_lead_idx").on(t.leadId, t.createdAt.desc())],
);

export type User = typeof users.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type LeadActivity = typeof leadActivities.$inferSelect;

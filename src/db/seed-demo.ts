// Seed 18 lead giả đủ trạng thái cho project hck — chạy sau seed.ts.
// Idempotent: bỏ qua nếu đã có lead demo (source_meta.demo = true).
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db } from "./index";
import { leadActivities, leads, projects } from "./schema";

const DAY = 86400_000;
const now = Date.now();

type DemoLead = {
  name: string;
  phone: string;
  address?: string;
  product: string;
  qty: number;
  value: number;
  daysAgo: number;
  status:
    | "cho_chia"
    | "moi"
    | "dang_goi"
    | "hen_lai"
    | "chot"
    | "len_don"
    | "bo";
  ts?: "sale1" | "sale2" | "sale3"; // sale phụ trách (gọi + tự chăm khi chốt)
  realValue?: number;
  henLaiInHours?: number;
  resale?: boolean;
  deliveredDaysAgo?: number;
  nextCareInDays?: number;
  returningOf?: string;
  utm?: string;
};

const DEMO: DemoLead[] = [
  { name: "Nguyễn Thị Hoa", phone: "0901111001", product: "Combo sữa HC 3 hộp", qty: 3, value: 850000, daysAgo: 0.05, status: "cho_chia", utm: "facebook" },
  { name: "Trần Văn Bình", phone: "0901111002", product: "Sữa bột HC1", qty: 1, value: 320000, daysAgo: 0.12, status: "cho_chia", utm: "facebook" },
  { name: "Lê Thị Cúc", phone: "0901111003", product: "Combo quà tặng bé", qty: 1, value: 990000, daysAgo: 0.3, status: "cho_chia", utm: "tiktok" },
  { name: "Phạm Văn Dũng", phone: "0901111004", product: "Sữa bột HC2", qty: 2, value: 640000, daysAgo: 0.6, status: "moi", ts: "sale1", utm: "facebook" },
  { name: "Hoàng Thị Én", phone: "0901111005", product: "Combo sữa HC 3 hộp", qty: 3, value: 850000, daysAgo: 1.2, status: "moi", ts: "sale2" },
  { name: "Vũ Văn Phúc", phone: "0901111006", product: "Sữa bột HC1", qty: 1, value: 320000, daysAgo: 1.5, status: "moi", ts: "sale3", utm: "google" },
  { name: "Đặng Thị Giang", phone: "0901111007", address: "Q. Hà Đông, Hà Nội", product: "Combo sữa HC 6 hộp", qty: 6, value: 1650000, daysAgo: 2.1, status: "dang_goi", ts: "sale1", utm: "facebook" },
  { name: "Bùi Văn Hải", phone: "0901111008", product: "Sữa bột HC2", qty: 1, value: 320000, daysAgo: 2.8, status: "dang_goi", ts: "sale2" },
  { name: "Ngô Thị Lan", phone: "0901111009", product: "Combo quà tặng bé", qty: 1, value: 990000, daysAgo: 3.5, status: "hen_lai", ts: "sale1", henLaiInHours: -2, utm: "facebook" },
  { name: "Dương Văn Minh", phone: "0901111010", product: "Sữa bột HC1", qty: 2, value: 640000, daysAgo: 4, status: "hen_lai", ts: "sale3", henLaiInHours: 26 },
  { name: "Đỗ Thị Nga", phone: "0901111011", address: "TP. Thủ Đức, TP.HCM", product: "Combo sữa HC 3 hộp", qty: 3, value: 850000, daysAgo: 5, status: "chot", ts: "sale1", realValue: 920000, resale: true, deliveredDaysAgo: 2, nextCareInDays: 0, utm: "facebook" },
  { name: "Hồ Văn Oanh", phone: "0901111012", product: "Sữa bột HC2", qty: 4, value: 1280000, daysAgo: 8, status: "chot", ts: "sale2", realValue: 1280000, resale: true, deliveredDaysAgo: 5, nextCareInDays: 10 },
  { name: "Lý Thị Phượng", phone: "0901111013", product: "Combo sữa HC 6 hộp", qty: 6, value: 1650000, daysAgo: 12, status: "chot", ts: "sale3", realValue: 1650000, utm: "tiktok" },
  { name: "Mai Văn Quý", phone: "0901111014", product: "Combo quà tặng bé", qty: 2, value: 1980000, daysAgo: 18, status: "len_don", ts: "sale1", realValue: 2100000, resale: true, deliveredDaysAgo: 12, nextCareInDays: 3, utm: "facebook" },
  { name: "Phan Thị Rồng", phone: "0901111015", product: "Sữa bột HC1", qty: 1, value: 320000, daysAgo: 25, status: "len_don", ts: "sale2", realValue: 320000 },
  { name: "Tạ Văn Sơn", phone: "0901111016", product: "Sữa bột HC2", qty: 1, value: 320000, daysAgo: 6, status: "bo", ts: "sale2", utm: "facebook" },
  { name: "Chu Thị Tuyết", phone: "0901111017", product: "Combo sữa HC 3 hộp", qty: 3, value: 850000, daysAgo: 32, status: "bo", ts: "sale3" },
  { name: "Đỗ Thị Nga", phone: "0901111011", product: "Sữa bột HC1", qty: 1, value: 320000, daysAgo: 0.02, status: "cho_chia", returningOf: "0901111011", utm: "facebook" },
];

async function main() {
  const project = await db.query.projects.findFirst({
    where: eq(projects.slug, "hck"),
  });
  if (!project) throw new Error("Chưa có project hck — chạy db:seed trước.");

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .where(sql`${leads.projectId} = ${project.id} and ${leads.sourceMeta}->>'demo' = 'true'`);
  if (n > 0) {
    console.log(`- đã có ${n} lead demo, bỏ qua`);
    process.exit(0);
  }

  const allUsers = await db.query.users.findMany();
  const uid = (username: string) => {
    const u = allUsers.find((x) => x.username === username);
    if (!u) throw new Error(`thiếu user ${username}`);
    return u.id;
  };
  const ql = uid("ql1");

  let created = 0;
  for (const d of DEMO) {
    const createdAt = new Date(now - d.daysAgo * DAY);
    const assignedAt = d.ts ? new Date(createdAt.getTime() + 3600_000) : null;
    const closed = d.status === "chot" || d.status === "len_don";
    const closedAt = closed ? new Date(createdAt.getTime() + 2 * DAY) : null;

    const [lead] = await db
      .insert(leads)
      .values({
        projectId: project.id,
        name: d.name,
        phone: d.phone,
        address: d.address ?? null,
        product: d.product,
        qty: d.qty,
        value: d.value,
        sourceMeta: {
          demo: "true",
          ...(d.utm ? { utm_source: d.utm, ad_id: `ad_demo_${d.phone.slice(-3)}` } : {}),
          ...(d.returningOf ? { returning: true } : {}),
        },
        status: d.status,
        assignedTo: d.ts ? uid(d.ts) : null,
        assignedAt,
        henLaiAt:
          d.henLaiInHours !== undefined
            ? new Date(now + d.henLaiInHours * 3600_000)
            : null,
        realValue: d.realValue ?? null,
        closedAt,
        resaleUserId: d.resale && d.ts ? uid(d.ts) : null,
        resaleNote: d.resale ? "Khách dễ chịu, đã tư vấn thêm HC2" : null,
        deliveredAt:
          d.deliveredDaysAgo !== undefined
            ? new Date(now - d.deliveredDaysAgo * DAY)
            : null,
        resaleNextAt:
          d.nextCareInDays !== undefined
            ? new Date(now + d.nextCareInDays * DAY)
            : null,
        createdAt,
        updatedAt: closedAt ?? assignedAt ?? createdAt,
      })
      .returning();

    const acts: (typeof leadActivities.$inferInsert)[] = [
      { leadId: lead.id, userId: null, type: "tao", content: "Tạo từ webhook (demo)", createdAt },
    ];
    if (d.returningOf) {
      acts.push({ leadId: lead.id, userId: null, type: "note", content: "Khách cũ — từng có lead cùng SĐT", createdAt });
    }
    if (d.ts) {
      acts.push({ leadId: lead.id, userId: ql, type: "chia", content: `Chia cho ${d.ts}`, createdAt: assignedAt! });
    }
    if (d.status !== "cho_chia" && d.status !== "moi" && d.ts) {
      acts.push({
        leadId: lead.id,
        userId: uid(d.ts),
        type: "doi_trang_thai",
        content: `moi → ${d.status}`,
        createdAt: new Date(createdAt.getTime() + 5400_000),
      });
    }
    if (d.resale && d.ts) {
      const saleId = uid(d.ts);
      acts.push({ leadId: lead.id, userId: ql, type: "giao_resale", content: `Giao chăm sóc cho ${d.ts}`, createdAt: closedAt! });
      acts.push({ leadId: lead.id, userId: saleId, type: "cham_soc", content: "Cập nhật ngày giao + hẹn chăm sóc", createdAt: new Date(closedAt!.getTime() + DAY) });
    }
    await db.insert(leadActivities).values(acts);
    created++;
  }

  console.log(`+ đã tạo ${created} lead demo cho project hck`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

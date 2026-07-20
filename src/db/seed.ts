import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./index";
import { projectMembers, projects, users } from "./schema";
import { hashPassword } from "../lib/auth-hash";

type Role = "admin" | "ql" | "telesale" | "resale";

async function upsertUser(
  username: string,
  password: string,
  displayName: string,
  role: Role,
) {
  const existing = await db.query.users.findFirst({
    where: eq(users.username, username),
  });
  if (existing) {
    console.log(`- user "${username}" đã tồn tại, bỏ qua`);
    return existing;
  }
  const [created] = await db
    .insert(users)
    .values({ username, passwordHash: hashPassword(password), displayName, role })
    .returning();
  console.log(`+ tạo user "${username}" (${role})`);
  return created;
}

async function main() {
  await upsertUser("admin", "admin123", "Quản trị viên", "admin");

  const members = [];
  members.push(await upsertUser("ql1", "123456", "Quản lý 1", "ql"));
  for (const [username, displayName] of [
    ["ts1", "Telesale 1"],
    ["ts2", "Telesale 2"],
    ["ts3", "Telesale 3"],
  ] as const) {
    members.push(await upsertUser(username, "123456", displayName, "telesale"));
  }
  members.push(await upsertUser("rs1", "123456", "Resale 1", "resale"));

  let project = await db.query.projects.findFirst({
    where: eq(projects.slug, "hck"),
  });
  if (!project) {
    [project] = await db
      .insert(projects)
      .values({
        name: "HC Kids",
        slug: "hck",
        webhookSecret: randomBytes(24).toString("hex"),
      })
      .returning();
    console.log(`+ tạo project "hck"`);
  } else {
    console.log(`- project "hck" đã tồn tại, bỏ qua`);
  }

  for (const m of members) {
    await db
      .insert(projectMembers)
      .values({ userId: m.id, projectId: project.id })
      .onConflictDoNothing();
  }
  console.log(`+ gắn ${members.length} thành viên (ql1, ts1-3, rs1) vào project hck`);

  console.log("\n=== SEED XONG ===");
  console.log(`admin   : admin / admin123  (ĐỔI MẬT KHẨU SAU)`);
  console.log(`ql      : ql1 / 123456`);
  console.log(`telesale: ts1, ts2, ts3 / 123456`);
  console.log(`resale  : rs1 / 123456`);
  console.log(`project : hck (id=${project.id})`);
  console.log(`webhook_secret: ${project.webhookSecret}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

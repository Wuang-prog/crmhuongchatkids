import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./index";
import { projectMembers, projects, users } from "./schema";
import { hashPassword } from "../lib/auth-hash";

async function upsertUser(
  username: string,
  password: string,
  displayName: string,
  role: "admin" | "telesale",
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
  const admin = await upsertUser("admin", "admin123", "Quản trị viên", "admin");

  const telesales = [];
  for (const [username, displayName] of [
    ["ts1", "Telesale 1"],
    ["ts2", "Telesale 2"],
    ["ts3", "Telesale 3"],
  ] as const) {
    telesales.push(await upsertUser(username, "123456", displayName, "telesale"));
  }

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

  for (const ts of telesales) {
    await db
      .insert(projectMembers)
      .values({ userId: ts.id, projectId: project.id, inRotation: true })
      .onConflictDoNothing();
  }
  console.log(`+ gắn ${telesales.length} telesale vào project hck (in_rotation=true)`);

  console.log("\n=== SEED XONG ===");
  console.log(`admin      : admin / admin123  (ĐỔI MẬT KHẨU SAU)`);
  console.log(`telesale   : ts1, ts2, ts3 / 123456`);
  console.log(`project    : hck (id=${project.id})`);
  console.log(`webhook_secret: ${project.webhookSecret}`);
  console.log(`admin id=${admin.id}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

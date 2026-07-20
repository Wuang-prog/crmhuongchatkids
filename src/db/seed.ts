import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./index";
import { projectMembers, projects, users } from "./schema";
import { hashPassword } from "../lib/auth-hash";

type Role = "admin" | "ql" | "telesale" | "resale";

// SEED_RANDOM_PW=1 → mật khẩu random cho môi trường public (in ra console 1 lần)
const RANDOM_PW = process.env.SEED_RANDOM_PW === "1";
const issued: Record<string, string> = {};

function passwordFor(username: string, fallback: string): string {
  const pw = RANDOM_PW ? randomBytes(6).toString("base64url") : fallback;
  issued[username] = pw;
  return pw;
}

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
    console.log(`- user "${username}" đã tồn tại, bỏ qua (giữ mật khẩu cũ)`);
    delete issued[username];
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
  await upsertUser("admin", passwordFor("admin", "admin123"), "Quản trị viên", "admin");

  const members = [];
  members.push(
    await upsertUser("ql1", passwordFor("ql1", "123456"), "Quản lý 1", "ql"),
  );
  for (const [username, displayName] of [
    ["ts1", "Telesale 1"],
    ["ts2", "Telesale 2"],
    ["ts3", "Telesale 3"],
  ] as const) {
    members.push(
      await upsertUser(
        username,
        passwordFor(username, "123456"),
        displayName,
        "telesale",
      ),
    );
  }
  members.push(
    await upsertUser("rs1", passwordFor("rs1", "123456"), "Resale 1", "resale"),
  );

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
  for (const [u, pw] of Object.entries(issued)) {
    console.log(`${u.padEnd(8)}: ${pw}`);
  }
  if (!RANDOM_PW) console.log("(mật khẩu mặc định dev — deploy public phải SEED_RANDOM_PW=1)");
  console.log(`project : hck (id=${project.id})`);
  console.log(`webhook_secret: ${project.webhookSecret}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

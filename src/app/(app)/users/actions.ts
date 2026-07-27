"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, projectMembers, users } from "@/db/schema";
import { hashPassword, requireUser } from "@/lib/auth";
import { getProjectsForUser } from "@/lib/scope";

type Result = { ok: true } | { ok: false; error: string };

const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;

/** ql chỉ được tạo/sửa telesale + resale trong project của mình; admin toàn quyền. */
async function getActorScope() {
  const actor = await requireUser();
  if (actor.role !== "admin" && actor.role !== "ql") {
    return { actor, error: "Không có quyền." };
  }
  const allowedProjects = (await getProjectsForUser(actor)).map((p) => p.id);
  return { actor, allowedProjects };
}

export async function createUser(input: {
  username: string;
  displayName: string;
  password: string;
  role: "ql" | "sale" | "resale";
  projectIds: number[];
}): Promise<Result> {
  const { actor, allowedProjects, error } = await getActorScope();
  if (error || !allowedProjects) return { ok: false, error: error! };

  const username = input.username.trim().toLowerCase();
  if (!USERNAME_RE.test(username)) {
    return { ok: false, error: "Username 3-30 ký tự: a-z, 0-9, _ hoặc dấu chấm." };
  }
  if (input.password.length < 6) {
    return { ok: false, error: "Mật khẩu tối thiểu 6 ký tự." };
  }
  if (!input.displayName.trim()) {
    return { ok: false, error: "Nhập tên hiển thị." };
  }
  // Whitelist role theo actor (server action gọi thẳng được — KHÔNG tin type client).
  // admin: tạo admin/ql/sale/resale; ql: CHỈ tạo sale/resale (nhân sự trong project,
  // không leo thang được lên admin/ql).
  const allowedRoles: string[] =
    actor.role === "admin"
      ? ["admin", "ql", "sale", "resale"]
      : ["sale", "resale"];
  if (!allowedRoles.includes(input.role)) {
    return { ok: false, error: "Vai trò không hợp lệ hoặc vượt quyền." };
  }
  const projectIds = [...new Set(input.projectIds)].filter((id) =>
    allowedProjects.includes(id),
  );

  const existing = await db.query.users.findFirst({
    where: eq(users.username, username),
  });
  if (existing) return { ok: false, error: "Username đã tồn tại." };

  await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        username,
        displayName: input.displayName.trim(),
        passwordHash: hashPassword(input.password),
        role: input.role,
      })
      .returning();
    if (projectIds.length > 0) {
      await tx
        .insert(projectMembers)
        .values(projectIds.map((projectId) => ({ userId: created.id, projectId })));
    }
  });

  revalidatePath("/users");
  return { ok: true };
}

export async function updateUser(input: {
  userId: number;
  displayName?: string;
  password?: string;
  active?: boolean;
  /** NÂNG/GIẢM QUYỀN (chốt 24/07/2026) — trước đây không đổi được quyền sau khi tạo. */
  role?: "admin" | "ql" | "sale" | "resale";
  projectIds?: number[];
}): Promise<Result> {
  const { actor, allowedProjects, error } = await getActorScope();
  if (error || !allowedProjects) return { ok: false, error: error! };

  const target = await db.query.users.findFirst({
    where: eq(users.id, input.userId),
  });
  if (!target) return { ok: false, error: "Không tìm thấy user." };
  if (actor.role === "ql" && (target.role === "admin" || target.role === "ql")) {
    return { ok: false, error: "QL không được sửa tài khoản admin/QL." };
  }
  // QL chỉ sửa được user có chung ít nhất 1 project với mình — không tin UI
  if (actor.role === "ql") {
    const targetMemberships = await db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(eq(projectMembers.userId, target.id));
    if (
      !targetMemberships.some((m) => allowedProjects.includes(m.projectId))
    ) {
      return { ok: false, error: "User ngoài phạm vi project của bạn." };
    }
  }
  if (target.id === actor.id && input.active === false) {
    return { ok: false, error: "Không thể tự khóa chính mình." };
  }
  // ĐỔI QUYỀN — cùng whitelist với createUser (server tự kiểm, KHÔNG tin client):
  // admin đặt được mọi vai; ql CHỈ đặt sale/resale (không tự nâng ai lên ql/admin).
  if (input.role !== undefined && input.role !== target.role) {
    const allowedRoles: string[] =
      actor.role === "admin"
        ? ["admin", "ql", "sale", "resale"]
        : ["sale", "resale"];
    if (!allowedRoles.includes(input.role)) {
      return { ok: false, error: "Vai trò không hợp lệ hoặc vượt quyền." };
    }
    // Tự đổi quyền chính mình → dễ tự khóa mình ra khỏi hệ (vd admin hạ xuống sale rồi
    // không còn ai quản trị). Muốn đổi thì nhờ admin khác.
    if (target.id === actor.id) {
      return { ok: false, error: "Không thể tự đổi vai trò của chính mình." };
    }
  }
  if (input.password !== undefined && input.password.length < 6) {
    return { ok: false, error: "Mật khẩu tối thiểu 6 ký tự." };
  }
  if (input.displayName !== undefined && !input.displayName.trim()) {
    return { ok: false, error: "Tên hiển thị không được rỗng." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        ...(input.displayName !== undefined && {
          displayName: input.displayName.trim(),
        }),
        // Đặt lại mật khẩu → tăng session_epoch để ĐUỔI mọi phiên đang mở của người đó
        // (nhân viên nghỉ việc / máy dùng chung vẫn còn cookie 30 ngày).
        ...(input.password !== undefined && {
          passwordHash: hashPassword(input.password),
          sessionEpoch: sql`${users.sessionEpoch} + 1`,
        }),
        ...(input.active !== undefined && { active: input.active }),
        ...(input.role !== undefined && { role: input.role }),
      })
      .where(eq(users.id, target.id));

    if (input.projectIds !== undefined) {
      // Chỉ đụng membership trong phạm vi project actor thấy được
      const chosen = [...new Set(input.projectIds)].filter((id) =>
        allowedProjects.includes(id),
      );
      await tx
        .delete(projectMembers)
        .where(
          and(
            eq(projectMembers.userId, target.id),
            inArray(projectMembers.projectId, allowedProjects),
            chosen.length > 0
              ? notInArray(projectMembers.projectId, chosen)
              : undefined,
          ),
        );
      if (chosen.length > 0) {
        await tx
          .insert(projectMembers)
          .values(chosen.map((projectId) => ({ userId: target.id, projectId })))
          .onConflictDoNothing();
      }
    }
  });

  revalidatePath("/users");
  return { ok: true };
}

/**
 * Xóa CỨNG user. Chỉ cho phép khi user CHƯA có lịch sử (không lead nào gán
 * assigned_to/resale_user_id, không hoạt động nào user_id trỏ tới) — để giữ
 * nhật ký append-only. User đã có lịch sử → dùng Khóa (active=false) thay vì xóa.
 */
export async function deleteUser(input: { userId: number }): Promise<Result> {
  const { actor, allowedProjects, error } = await getActorScope();
  if (error || !allowedProjects) return { ok: false, error: error! };

  const target = await db.query.users.findFirst({
    where: eq(users.id, input.userId),
  });
  if (!target) return { ok: false, error: "Không tìm thấy user." };
  if (target.id === actor.id) return { ok: false, error: "Không thể tự xóa mình." };
  if (target.role === "admin") {
    return { ok: false, error: "Không xóa được tài khoản admin." };
  }
  if (actor.role === "ql" && target.role === "ql") {
    return { ok: false, error: "QL không xóa được tài khoản QL." };
  }
  if (actor.role === "ql") {
    const targetMemberships = await db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(eq(projectMembers.userId, target.id));
    if (!targetMemberships.some((m) => allowedProjects.includes(m.projectId))) {
      return { ok: false, error: "User ngoài phạm vi project của bạn." };
    }
  }

  // Chặn xóa nếu đã có lịch sử (giữ toàn vẹn nhật ký)
  const [{ n: leadRefs }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .where(
      or(eq(leads.assignedTo, target.id), eq(leads.resaleUserId, target.id)),
    );
  const [{ n: actRefs }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leadActivities)
    .where(eq(leadActivities.userId, target.id));
  if (Number(leadRefs) > 0 || Number(actRefs) > 0) {
    return {
      ok: false,
      error:
        "User đã có lịch sử (lead/hoạt động) — không xóa được. Hãy Khóa (tắt active) để giữ nhật ký.",
    };
  }

  await db.transaction(async (tx) => {
    await tx.delete(projectMembers).where(eq(projectMembers.userId, target.id));
    await tx.delete(users).where(eq(users.id, target.id));
  });

  revalidatePath("/users");
  return { ok: true };
}

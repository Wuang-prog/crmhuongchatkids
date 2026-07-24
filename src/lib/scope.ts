import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  projectMembers,
  projects,
  users,
  type Project,
  type User,
} from "@/db/schema";

export const PROJECT_COOKIE = "hc_project";

/** Danh sách project user được thấy: admin = tất cả; còn lại = project mình là member. */
export async function getProjectsForUser(user: User): Promise<Project[]> {
  if (user.role === "admin") {
    return db.query.projects.findMany({ orderBy: asc(projects.id) });
  }
  const memberRows = await db
    .select({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(eq(projectMembers.userId, user.id));
  const ids = memberRows.map((r) => r.projectId);
  if (ids.length === 0) return [];
  return db.query.projects.findMany({
    where: inArray(projects.id, ids),
    orderBy: asc(projects.id),
  });
}

/** Project đang chọn (cookie hc_project), fallback project đầu tiên. */
export async function getSelectedProject(
  user: User,
): Promise<{ projects: Project[]; project: Project | null }> {
  const list = await getProjectsForUser(user);
  if (list.length === 0) return { projects: [], project: null };
  const cookieStore = await cookies();
  const raw = cookieStore.get(PROJECT_COOKIE)?.value;
  const selected = list.find((p) => p.id === Number(raw)) ?? list[0];
  return { projects: list, project: selected };
}

/** Chặn page theo role — sai role đá về trang chủ (tự redirect tiếp theo role). */
export function requireRolePage(user: User, roles: User["role"][]): void {
  if (!roles.includes(user.role)) redirect("/");
}

export function homePathForRole(role: User["role"]): string {
  if (role === "sale" || role === "resale") return "/my";
  return "/dashboard";
}

/** Nhân sự sale active của project — dropdown gán lead GỌI (chia tay + reassign). */
export async function getProjectStaff(
  projectId: number,
): Promise<Pick<User, "id" | "displayName" | "username">[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      username: users.username,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(users.role, "sale"),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(users.id));
}

/** Toàn đội active của project (sale + resale + ql) kèm role — cho khối "Đội ngũ". */
export async function getProjectTeam(
  projectId: number,
): Promise<Pick<User, "id" | "displayName" | "role">[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      role: users.role,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        inArray(users.role, ["sale", "resale", "ql"]),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(users.id));
}

/**
 * Nhân sự nhận CHĂM SÓC SAU BÁN của project — dropdown chia hàng chờ resale.
 *
 * KIÊM NHIỆM (chốt 24/07/2026): 1 tài khoản làm được NHIỀU việc — vd vừa telesale vừa
 * resale. Vì thế dropdown nhận cả `sale` và `ql`, không chỉ `resale`. Tài khoản sale đã
 * sẵn có tab "Chăm sóc" ở /my (lọc theo resale_user_id) nên giao cho họ là chạy được ngay.
 * Trả kèm `role` để UI ghi rõ ai là sale / resale, tránh giao nhầm.
 */
export async function getProjectResaleStaff(
  projectId: number,
): Promise<Pick<User, "id" | "displayName" | "username" | "role">[]> {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      username: users.username,
      role: users.role,
    })
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        inArray(users.role, ["resale", "sale", "ql"]),
        eq(users.active, true),
      ),
    )
    .orderBy(asc(users.id));
}

/** User được xem lead này không (đọc chi tiết). */
export function canViewLead(
  user: User,
  lead: {
    projectId: number;
    assignedTo: number | null;
    resaleUserId: number | null;
    wholesale?: boolean;
  },
  memberProjectIds: number[],
): boolean {
  if (user.role === "admin") return true;
  // KHÁCH SỈ: sếp giữ riêng, telesale không được gọi → chặn kể cả khi lead đang được gán
  // cho chính họ (số cũ có thể đã gán trước khi đưa vào danh sách khách sỉ).
  if (lead.wholesale) return false;
  if (!memberProjectIds.includes(lead.projectId)) return false;
  if (user.role === "ql") return true;
  // resale: CHỈ thấy lead được giao chăm (resale_user_id) — không thấy lead gọi
  if (user.role === "resale") return lead.resaleUserId === user.id;
  // sale: thấy lead mình gọi (assigned_to) HOẶC lead mình chăm (resale_user_id legacy)
  return lead.assignedTo === user.id || lead.resaleUserId === user.id;
}

import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "./session";
import { duocVaoDuongDan, laVanPhong, TRANG_CHU_VAN_PHONG } from "./vai-tro";

/**
 * Vai trò VĂN PHÒNG (kế toán / kho / marketing) chỉ vào trang trong danh sách của mình
 * (lib/vai-tro.ts). Đường dẫn lấy từ header proxy gắn — không tin trình duyệt.
 */
export async function vanPhongBiChan(user: Pick<User, "role">): Promise<boolean> {
  if (!laVanPhong(user.role)) return false;
  const h = await headers();
  return !duocVaoDuongDan(user.role, h.get("x-duong-dan"));
}

export { hashPassword, verifyPassword } from "./auth-hash";

/**
 * Đọc session cookie + đối chiếu DB (bắt user bị khóa active=false
 * hoặc bị đổi role sau khi cookie đã phát hành).
 */
export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await verifySession(token);
  if (!session) return null;

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
  });
  if (!user || !user.active) return null;
  // THU HỒI PHIÊN: đổi mật khẩu (tự đổi hoặc admin/QL đặt lại) tăng session_epoch →
  // token ký trước đó có epoch cũ hơn → hết hiệu lực NGAY, kể cả cookie 30 ngày trên
  // máy khác. Token cũ chưa mang epoch được coi là 0, khớp mặc định nên không ai bị
  // đăng xuất oan khi triển khai.
  if ((session.epoch ?? 0) !== user.sessionEpoch) return null;
  return user;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (laVanPhong(user.role) && (await vanPhongBiChan(user))) redirect(TRANG_CHU_VAN_PHONG[user.role]);
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

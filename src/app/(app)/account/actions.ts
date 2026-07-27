"use server";

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { clearFails, isRateLimited, recordFail } from "@/lib/rate-limit";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  signSession,
} from "@/lib/session";

type Result = { ok: true } | { ok: false; error: string };

/** Người đang đăng nhập tự đổi mật khẩu của chính mình (mọi role). */
export async function changeMyPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<Result> {
  const user = await requireUser();

  // Type-guard runtime: server action có thể bị gọi với arg dị dạng
  const currentPassword =
    typeof input?.currentPassword === "string" ? input.currentPassword : "";
  const newPassword =
    typeof input?.newPassword === "string" ? input.newPassword : "";

  if (!currentPassword || !newPassword) {
    return { ok: false, error: "Nhập đủ mật khẩu cũ và mới." };
  }
  if (newPassword.length < 6 || newPassword.length > 200) {
    return { ok: false, error: "Mật khẩu mới cần 6–200 ký tự." };
  }
  if (newPassword === currentPassword) {
    return { ok: false, error: "Mật khẩu mới phải khác mật khẩu cũ." };
  }

  // Chống dò mật khẩu cũ (dù đã đăng nhập): 5 lần sai / 15 phút theo user.id
  const rateKey = `pw:${user.id}`;
  if (isRateLimited(rateKey)) {
    return { ok: false, error: "Thử sai quá nhiều lần. Đợi 15 phút." };
  }

  // requireUser() đã đọc tươi từ DB (getCurrentUser) nên user.passwordHash là mới nhất
  if (!verifyPassword(currentPassword, user.passwordHash)) {
    recordFail(rateKey);
    return { ok: false, error: "Mật khẩu cũ không đúng." };
  }
  clearFails(rateKey);

  // Tăng session_epoch → MỌI phiên cũ (máy khác, cookie 30 ngày) hết hiệu lực ngay.
  const [updated] = await db
    .update(users)
    .set({
      passwordHash: hashPassword(newPassword),
      sessionEpoch: sql`${users.sessionEpoch} + 1`,
    })
    .where(eq(users.id, user.id))
    .returning({ epoch: users.sessionEpoch });

  // Cấp lại cookie cho CHÍNH máy đang đổi — người vừa đổi mật khẩu không bị đá ra.
  const token = await signSession({
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    epoch: updated.epoch,
  });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions());

  return { ok: true };
}

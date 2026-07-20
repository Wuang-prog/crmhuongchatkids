"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";

type Result = { ok: true } | { ok: false; error: string };

/** Người đang đăng nhập tự đổi mật khẩu của chính mình (mọi role). */
export async function changeMyPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<Result> {
  const user = await requireUser();

  if (!input.currentPassword || !input.newPassword) {
    return { ok: false, error: "Nhập đủ mật khẩu cũ và mới." };
  }
  if (input.newPassword.length < 6) {
    return { ok: false, error: "Mật khẩu mới tối thiểu 6 ký tự." };
  }
  if (input.newPassword === input.currentPassword) {
    return { ok: false, error: "Mật khẩu mới phải khác mật khẩu cũ." };
  }

  // Đối chiếu mật khẩu cũ với hash trong DB (đọc lại tươi, không tin session)
  const fresh = await db.query.users.findFirst({ where: eq(users.id, user.id) });
  if (!fresh || !verifyPassword(input.currentPassword, fresh.passwordHash)) {
    return { ok: false, error: "Mật khẩu cũ không đúng." };
  }

  await db
    .update(users)
    .set({ passwordHash: hashPassword(input.newPassword) })
    .where(eq(users.id, user.id));

  return { ok: true };
}

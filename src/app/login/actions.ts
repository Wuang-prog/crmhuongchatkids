"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifyPassword } from "@/lib/auth";
import {
  clearFails,
  isRateLimited,
  MAX_FAILS_PER_USERNAME,
  recordFail,
} from "@/lib/rate-limit";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  signSession,
} from "@/lib/session";

export type LoginState = { error?: string };

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const username = String(formData.get("username") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    return { error: "Nhập đủ tên đăng nhập và mật khẩu." };
  }

  const headerStore = await headers();
  const ip =
    headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rateKey = `${username}|${ip}`;
  const userKey = `u:${username}`;
  if (
    isRateLimited(rateKey) ||
    isRateLimited(userKey, MAX_FAILS_PER_USERNAME)
  ) {
    return { error: "Sai quá nhiều lần. Thử lại sau 15 phút." };
  }

  const user = await db.query.users.findFirst({
    where: eq(users.username, username),
  });

  if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
    recordFail(rateKey);
    recordFail(userKey);
    return { error: "Sai tên đăng nhập hoặc mật khẩu." };
  }

  clearFails(rateKey);
  clearFails(userKey);

  const token = await signSession({
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, sessionCookieOptions());

  redirect("/");
}

export async function logout() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  redirect("/login");
}

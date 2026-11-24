"use server";

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { clearFails, isRateLimited, recordFail } from "@/lib/rate-limit";
import { decryptSecret, encryptSecret, isAdsCryptoReady } from "@/lib/crypto";
import { kiemHoSo } from "@/lib/ho-so-ca-nhan";
import { linkAnhNv } from "@/lib/anh-dai-dien-nv";
import { GIAO_DIEN_MAC_DINH, laGiaoDien } from "@/lib/giao-dien";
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

// ════════════════════════════════════════════════════════════════════════════
// HỒ SƠ CÁ NHÂN (23/10/2026, migration 0086 — chủ: "tạo cho các tài khoản sale profile ghi ngày tháng
// năm sinh, địa chỉ, số cccd nhé (để sale điền vào)"). Mọi tài khoản tự điền của CHÍNH MÌNH; admin
// xem ở /users (users/actions.ts docHoSoNhanVien). Số CCCD mã hoá trước khi lưu.
// ════════════════════════════════════════════════════════════════════════════

export type HoSoCuaToi = { ngaySinh: string; diaChi: string; cccd: string; capNhat: string | null; ten: string; anh: string | null };

function giaiCccd(cipher: string | null): string {
  if (!cipher) return "";
  try {
    return decryptSecret(cipher);
  } catch {
    return "";
  }
}

export async function docHoSoCuaToi(): Promise<HoSoCuaToi> {
  const u = await requireUser();
  return {
    ngaySinh: u.ngaySinh ?? "",
    diaChi: u.diaChi ?? "",
    cccd: giaiCccd(u.cccdCipher),
    capNhat: u.hoSoLuc ? u.hoSoLuc.toISOString() : null,
    ten: u.displayName,
    anh: linkAnhNv(u.id, u.anhDaiDienLuc),
  };
}

export async function luuHoSoCuaToi(input: { ngaySinh: string; diaChi: string; cccd: string }): Promise<Result> {
  const u = await requireUser();
  const kq = kiemHoSo(input);
  if (!kq.ok) return { ok: false, error: kq.loi };
  if (kq.hoSo.cccd && !isAdsCryptoReady()) return { ok: false, error: "Máy chủ chưa cấu hình khoá mã hoá — báo admin." };
  await db
    .update(users)
    .set({
      ngaySinh: kq.hoSo.ngaySinh || null,
      diaChi: kq.hoSo.diaChi || null,
      cccdCipher: kq.hoSo.cccd ? encryptSecret(kq.hoSo.cccd) : null,
      hoSoLuc: new Date(),
    })
    .where(eq(users.id, u.id));
  return { ok: true };
}

/** Lưu giao diện cá nhân (05/11/2026) — chỉ của chính mình; mọi vai trò đều đổi được. */
export async function luuGiaoDien(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await requireUser();
  if (!laGiaoDien(id)) return { ok: false, error: "Giao diện không hợp lệ." };
  await db
    .update(users)
    .set({ giaoDien: id === GIAO_DIEN_MAC_DINH ? null : id })
    .where(eq(users.id, u.id));
  return { ok: true };
}

/**
 * SỬA MENU (24/11/2026): lưu các tab thanh bên mà CHÍNH người đang đăng nhập muốn ẩn.
 * Chỉ là giao diện — trang ẩn vẫn vào được bằng link / Ctrl+K, quyền không đổi.
 */
export async function luuMenuAn(hrefs: unknown): Promise<Result> {
  const user = await requireUser();
  if (!Array.isArray(hrefs)) return { ok: false, error: "Dữ liệu không hợp lệ." };
  const ds = [
    ...new Set(
      hrefs.filter((h): h is string => typeof h === "string" && h.startsWith("/") && h.length <= 120),
    ),
  ].slice(0, 200);
  await db.update(users).set({ menuAn: ds.length ? ds : null }).where(eq(users.id, user.id));
  return { ok: true };
}

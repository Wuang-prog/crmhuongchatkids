import "server-only";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projectMembers, type User } from "@/db/schema";
import { getCurrentUser, vanPhongBiChan } from "./auth";

/**
 * Lỗi API. `error` là MÃ máy đọc (giữ nguyên, client cũ vẫn chạy); `message` là câu
 * tiếng Việt cho người dùng — UI ưu tiên hiện `message`, không có thì rơi về mã.
 * Chỗ nào người dùng cần biết PHẢI LÀM GÌ (thiếu giờ hẹn, giá trị đơn sai…) thì bắt
 * buộc truyền `message`; mã trần kiểu "invalid_status" không giúp sale sửa được.
 */
export function jsonError(status: number, error: string, message?: string) {
  return NextResponse.json(
    { ok: false, error, ...(message && { message }) },
    { status },
  );
}

type Role = User["role"];

/** Lấy user từ session cho route handler; giới hạn role nếu truyền vào. */
export async function requireApiUser(
  ...roles: Role[]
): Promise<{ user: User; error?: never } | { user?: never; error: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) return { error: jsonError(401, "unauthorized") };
  if (await vanPhongBiChan(user)) return { error: jsonError(403, "forbidden") };
  if (roles.length > 0 && !roles.includes(user.role)) {
    return { error: jsonError(403, "forbidden") };
  }
  return { user };
}

export async function getMemberProjectIds(userId: number): Promise<number[]> {
  const rows = await db
    .select({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(eq(projectMembers.userId, userId));
  return rows.map((r) => r.projectId);
}

/** Parse ISO date từ body; trả undefined nếu không gửi, null nếu gửi rỗng, Date nếu hợp lệ, "invalid" nếu sai. */
export function parseDateField(
  value: unknown,
): Date | null | undefined | "invalid" {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return "invalid";
  const d = new Date(value);
  return isNaN(d.getTime()) ? "invalid" : d;
}

/**
 * Trần tiền 1 đơn (VND). Đơn to nhất công ty từng ghi ~ vài chục triệu; 2 tỷ là dư sức
 * mà vẫn chặn được gõ thừa số 0 (55.000.000 → 550.000.000) và MAX_SAFE_INTEGER trước
 * đây (9 triệu tỷ ₫ lọt thẳng vào báo cáo tháng, không cảnh báo gì).
 */
export const MAX_MONEY_VND = 2_000_000_000;

// Sàn tiền: định nghĩa ở `money.ts` (thuần, KHÔNG server-only) để form client dùng
// chung đúng một con số với API — re-export ở đây cho route handler tiện import.
export { MIN_MONEY_VND } from "./money";

/**
 * Parse số nguyên tùy chọn từ body (qty/value/realValue).
 * ""/null/undefined → null (bỏ trống ≠ số 0 — tránh lưu đơn 0 ₫);
 * chỉ nhận số NGUYÊN KHÔNG ÂM (tiền/số lượng) trong giới hạn; sai → "invalid".
 * Mặc định lấy trần TIỀN — chỗ nào không phải tiền (qty) tự truyền max riêng.
 */
export function parseOptionalInt(
  value: unknown,
  max = MAX_MONEY_VND,
): number | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return "invalid";
  const s = String(value).trim();
  if (s === "") return null;
  if (typeof value === "string" && !/^\d+$/.test(s)) return "invalid";
  const n = Number(s);
  if (!Number.isInteger(n) || n < 0 || n > max) return "invalid";
  return n;
}

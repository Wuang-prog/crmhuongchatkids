import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts, conversations, users } from "@/db/schema";
import { xemHopThu } from "@/lib/pham-vi-don";

/**
 * QUYỀN XEM ZALO OA (02/12/2026 — chủ: "đưa hội thoại Zalo OA thành 1 tab riêng, không ở trong hộp thư; admin set
 * quyền cho ai có thể xem"). Hội thoại kênh `zalo_oa` chỉ hiện ở /zalo-oa, KHÔNG ở /hop-thu. Ai được vào: admin luôn
 * được; người khác khi admin bật `users.xem_zalo_oa` ở /zalo-oa/quyen. Vai trò văn phòng kế toán / kho không được bật.
 * Mọi API thao tác trên một hội thoại kiểm bằng `vaoHoiThoai` (theo kênh của hội thoại đó).
 */
export const VAI_TRO_KHONG_ZALO = ["ke_toan", "kho"] as const;
export const DUONG_ZALO = "/zalo-oa";

type NguoiXem = Parameters<typeof xemHopThu>[0];

export async function xemZaloOA(user: NguoiXem): Promise<boolean> {
  if (user.role === "admin") return true;
  if ((VAI_TRO_KHONG_ZALO as readonly string[]).includes(user.role)) return false;
  const u = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { xemZaloOa: true } });
  return Boolean(u?.xemZaloOa);
}

/** Vào được ít nhất một trong hai hộp (page hoặc Zalo OA) — cho API không gắn với hội thoại cụ thể. */
export async function vaoHopThuNaoDo(user: NguoiXem): Promise<boolean> {
  return (await xemHopThu(user)) || (await xemZaloOA(user));
}

/** Hội thoại này là Zalo OA? (null = không có hội thoại). */
export async function laHoiThoaiZalo(conversationId: number): Promise<boolean | null> {
  const [r] = await db
    .select({ kenh: channelAccounts.kenh })
    .from(conversations)
    .leftJoin(channelAccounts, eq(channelAccounts.id, conversations.channelAccountId))
    .where(eq(conversations.id, conversationId))
    .limit(1);
  if (!r) return null;
  return r.kenh === "zalo_oa";
}

/** Được thao tác trên hội thoại này không: Zalo → quyền Zalo OA; còn lại → quyền hộp thư page. */
export async function vaoHoiThoai(user: NguoiXem, conversationId: number): Promise<boolean> {
  const zalo = await laHoiThoaiZalo(conversationId);
  if (zalo === null) return vaoHopThuNaoDo(user); // không có — để route tự trả 404 như cũ
  return zalo ? xemZaloOA(user) : xemHopThu(user);
}

import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "hc_session";
const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 ngày

export type SessionPayload = {
  userId: number;
  username: string;
  displayName: string;
  role: "admin" | "ql" | "sale" | "resale" | "cskh";
  /** Mốc thu hồi phiên — khớp users.session_epoch lúc đăng nhập (xem requireUser). */
  epoch?: number;
};

let warnedWeakSecret = false;
function getSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Thiếu biến môi trường SESSION_SECRET");
  // JWT HS256: secret yếu → brute-force được chữ ký → giả token {userId:1} = chiếm
  // admin. Cảnh báo TO (không throw per-request để không rủi ro sập cả app đang chạy nếu
  // secret hiện tại ngắn). Siết chặt = ĐẶT SESSION_SECRET ≥32 ký tự ngẫu nhiên ở env
  // (openssl rand -base64 48) — khuyến nghị bắt buộc cho production.
  if (secret.length < 32 && !warnedWeakSecret) {
    warnedWeakSecret = true;
    console.error(
      `[session] ⚠️ SESSION_SECRET chỉ ${secret.length} ký tự — YẾU, dễ brute-force chữ ký JWT. ` +
        `Đặt ngay ≥32 ký tự ngẫu nhiên (openssl rand -base64 48) trong biến môi trường.`,
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_S}s`)
    .sign(getSecret());
}

export async function verifySession(
  token: string,
): Promise<SessionPayload | null> {
  try {
    // Pin thuật toán HS256 (defense-in-depth chống alg-confusion).
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ["HS256"],
    });
    return {
      userId: payload.userId as number,
      username: payload.username as string,
      displayName: payload.displayName as string,
      role: payload.role as SessionPayload["role"],
      // Token cũ (ký trước khi có epoch) → undefined, coi như epoch 0.
      epoch: typeof payload.epoch === "number" ? payload.epoch : 0,
    };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  };
}

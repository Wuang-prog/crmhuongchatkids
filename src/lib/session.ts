import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "hc_session";
const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 ngày

export type SessionPayload = {
  userId: number;
  username: string;
  displayName: string;
  role: "admin" | "ql" | "sale" | "resale";
};

let warnedWeakSecret = false;
function getSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Thiếu biến môi trường SESSION_SECRET");
  // JWT HS256: secret yếu → dễ brute-force chữ ký. Cảnh báo (KHÔNG throw — tránh
  // sập prod nếu secret hiện tại ngắn); khuyến nghị random 32+ byte.
  if (secret.length < 32 && !warnedWeakSecret) {
    warnedWeakSecret = true;
    console.error(
      `[session] SESSION_SECRET chỉ ${secret.length} ký tự — YẾU. Nên đặt ≥32 ký tự ngẫu nhiên (openssl rand -base64 48).`,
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
    const { payload } = await jwtVerify(token, getSecret());
    return {
      userId: payload.userId as number,
      username: payload.username as string,
      displayName: payload.displayName as string,
      role: payload.role as SessionPayload["role"],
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

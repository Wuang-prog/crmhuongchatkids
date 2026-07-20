import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import "server-only";

// Mã hóa/giải mã secret (token ads Meta) bằng AES-256-GCM.
// Key = SHA-256 của env ADS_TOKEN_SECRET (cho phép chuỗi bí mật độ dài bất kỳ,
// luôn ra đúng 32 byte). Định dạng lưu: "ivB64.tagB64.ciphertextB64".
//
// GCM cho cả bảo mật + toàn vẹn (authTag) — nếu ciphertext bị sửa/hỏng thì
// decrypt ném lỗi thay vì trả rác. IV ngẫu nhiên 12 byte mỗi lần mã hóa.

function getKey(): Buffer {
  const secret = process.env.ADS_TOKEN_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "ADS_TOKEN_SECRET chưa cấu hình (hoặc quá ngắn) — không thể mã hóa token ads.",
    );
  }
  return createHash("sha256").update(secret).digest(); // 32 byte
}

/** true nếu đã cấu hình ADS_TOKEN_SECRET (đủ để mã hóa). */
export function isAdsCryptoReady(): boolean {
  const s = process.env.ADS_TOKEN_SECRET;
  return Boolean(s && s.length >= 16);
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${ct.toString("base64")}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) throw new Error("Ciphertext không đúng định dạng.");
  const [ivB64, tagB64, ctB64] = parts;
  const decipher = createDecipheriv(
    "aes-256-gcm",
    getKey(),
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const pt = Buffer.concat([
    decipher.update(Buffer.from(ctB64, "base64")),
    decipher.final(),
  ]);
  return pt.toString("utf8");
}

/** Che token để hiển thị: giữ 4 ký tự cuối. */
export function maskToken(plain: string | null | undefined): string {
  if (!plain) return "";
  if (plain.length <= 4) return "••••";
  return "••••••••" + plain.slice(-4);
}

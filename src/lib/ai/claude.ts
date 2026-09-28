import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";

/**
 * TRỢ LÝ AI — cửa nối Claude (Anthropic) duy nhất của CRM (28/09/2026).
 *
 * API key: admin dán ở trang Trợ lý AI → lưu MÃ HOÁ trong `ai_cau_hinh.key_cipher` (cùng
 * cách giữ token ads). Không có thì rơi về biến môi trường ANTHROPIC_API_KEY trên máy chủ.
 * Không bao giờ trả key ra trình duyệt.
 */

/** Model dùng cho mọi việc của trợ lý. */
export const MODEL_AI = "claude-opus-5";

/**
 * Đơn giá (USD / 1 triệu token) của Claude Opus 5 — để ghi chi phí từng đợt. Batches API
 * tính 50%. (Bảng giá Anthropic 06/2026.)
 */
export const GIA_USD = { vao: 5, ra: 25, batchVao: 2.5, batchRa: 12.5 } as const;

export class ChuaCoKeyAi extends Error {
  readonly maLoi = "chua_co_key_ai";
  constructor() {
    super("Chưa cài API key Anthropic — admin vào Trợ lý AI để dán key.");
  }
}

async function layKey(): Promise<string | null> {
  const r = await db.query.aiCauHinh.findFirst({ where: eq(aiCauHinh.id, 1) });
  if (r?.keyCipher) {
    try {
      return decryptSecret(r.keyCipher);
    } catch {
      return null;
    }
  }
  return process.env.ANTHROPIC_API_KEY?.trim() || null;
}

/** Client Claude; ném `ChuaCoKeyAi` khi chưa cài key. */
export async function clientClaude(): Promise<Anthropic> {
  const apiKey = await layKey();
  if (!apiKey) throw new ChuaCoKeyAi();
  return new Anthropic({ apiKey });
}

export async function daCoKeyAi(): Promise<boolean> {
  return Boolean(await layKey());
}

/** 4 ký tự cuối của key để admin nhận ra key nào đang dùng — không lộ cả key. */
export async function duoiKeyAi(): Promise<string | null> {
  const k = await layKey();
  return k ? k.slice(-4) : null;
}

/** Ghép chữ trong các khối text của một phản hồi. */
export function chuCua(content: Anthropic.ContentBlock[] | Anthropic.Beta.BetaContentBlock[]): string {
  let s = "";
  for (const b of content) if (b.type === "text") s += b.text;
  return s;
}

/** Chi phí USD từ usage (thường hoặc batch). */
export function chiPhiUsd(
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null },
  batch: boolean,
): number {
  const vao = batch ? GIA_USD.batchVao : GIA_USD.vao;
  const ra = batch ? GIA_USD.batchRa : GIA_USD.ra;
  const docCache = usage.cache_read_input_tokens ?? 0;
  const ghiCache = usage.cache_creation_input_tokens ?? 0;
  return (
    (usage.input_tokens * vao + docCache * vao * 0.1 + ghiCache * vao * 1.25 + usage.output_tokens * ra) /
    1_000_000
  );
}

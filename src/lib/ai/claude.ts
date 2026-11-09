import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh } from "@/db/schema";
import { laChuHetCredit, PHUT_THU_LAI } from "@/lib/ai/credit-thuan";
import { decryptSecret } from "@/lib/crypto";
import { guiThongBao } from "@/lib/thong-bao/gui";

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

/**
 * Đang hết credit (09/11/2026 — chủ: "hết credit API tự động tắt sử dụng AI"). Là con của ChuaCoKeyAi để mọi chỗ đang
 * bắt lỗi thiếu key hiện đúng lời báo này mà không phải sửa từng nơi.
 */
export class HetCreditAi extends ChuaCoKeyAi {
  constructor() {
    super();
    this.message = "Đã hết credit API Anthropic nên AI đang tạm tắt. Nạp thêm credit xong hệ thống tự bật lại trong khoảng 30 phút.";
  }
}

async function baoAdmin(tieuDe: string, noiDung: string) {
  try {
    const r = await db.execute<{ id: number }>(sql`select id from users where role = 'admin' and active`);
    await guiThongBao(r.rows.map((u) => ({ userId: u.id, noiDung: { tieuDe, noiDung, url: "/ai-tro-ly", tag: "ai-credit" } })), null);
  } catch (e) {
    console.error("[ai] báo admin lỗi:", (e as Error).message);
  }
}

/** Chỉ lần chuyển từ có credit sang hết credit mới báo, các yêu cầu sau bị từ chối tiếp thì không báo lại. */
async function ghiHetCredit() {
  const r = await db.execute<{ id: number }>(sql`
    update ai_cau_hinh set het_credit_luc = now(), thu_lai_luc = now()
    where id = 1 and het_credit_luc is null returning id`);
  if (r.rows.length > 0) {
    console.error("[ai] Anthropic báo hết credit, tạm tắt AI.");
    await baoAdmin("AI đã tạm tắt: hết credit API", "SIMI chuyển sang tìm trong kho. Các tính năng AI khác dừng. Nạp credit xong AI tự bật lại trong khoảng 30 phút.");
  }
}

async function ghiCoCreditLai() {
  const r = await db.execute<{ id: number }>(sql`
    update ai_cau_hinh set het_credit_luc = null, thu_lai_luc = null
    where id = 1 and het_credit_luc is not null returning id`);
  if (r.rows.length > 0) await baoAdmin("AI đã bật lại", "Anthropic đã nhận yêu cầu trở lại, các tính năng AI chạy bình thường.");
}

/** Mỗi 30 phút chỉ MỘT yêu cầu được thử; cột thu_lai_luc giữ chỗ để các yêu cầu cùng lúc không thử trùng. */
async function gianhLuotThu(): Promise<boolean> {
  const r = await db.execute<{ id: number }>(sql`
    update ai_cau_hinh set thu_lai_luc = now()
    where id = 1 and het_credit_luc is not null
      and (thu_lai_luc is null or thu_lai_luc <= now() - make_interval(mins => ${PHUT_THU_LAI}))
    returning id`);
  return r.rows.length > 0;
}

/** Đang trong thời gian chờ, chưa tới lượt thử lại: cron bỏ qua lượt này để đợt đang dở giữ nguyên. */
export async function aiTamTat(): Promise<boolean> {
  const r = await db.execute<{ tat: boolean }>(sql`
    select het_credit_luc is not null and thu_lai_luc > now() - make_interval(mins => ${PHUT_THU_LAI}) as tat
    from ai_cau_hinh where id = 1`);
  return Boolean(r.rows[0]?.tat);
}

export async function trangThaiCreditAi(): Promise<{ hetCreditLuc: Date | null }> {
  const r = await db.query.aiCauHinh.findFirst({ where: eq(aiCauHinh.id, 1), columns: { hetCreditLuc: true } });
  return { hetCreditLuc: r?.hetCreditLuc ?? null };
}

/** Lỗi do hết credit, dù là lần đầu API từ chối (lỗi SDK) hay các lần sau (HetCreditAi). */
export function laLoiHetCredit(e: unknown): boolean {
  return e instanceof HetCreditAi || (e instanceof Anthropic.APIError && laChuHetCredit(e.message));
}

/** Theo dõi ngay ở fetch nên mọi lệnh gọi (kể cả Batches) đều được nhận biết, không phải sửa từng tính năng. */
function fetchTheoDoiCredit(laLuotThu: boolean): typeof fetch {
  return async (dau, tuyChon) => {
    const res = await fetch(dau, tuyChon);
    if (res.ok) {
      if (laLuotThu) await ghiCoCreditLai().catch((e) => console.error("[ai] ghi có credit lại lỗi:", e));
    } else if (res.status >= 400 && res.status < 500) {
      const chu = await res.clone().text().catch(() => "");
      if (laChuHetCredit(chu)) await ghiHetCredit().catch((e) => console.error("[ai] ghi hết credit lỗi:", e));
    }
    return res;
  };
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

/** Client Claude; ném `ChuaCoKeyAi` khi chưa cài key, `HetCreditAi` khi đang hết credit và chưa tới lượt thử lại. */
export async function clientClaude(): Promise<Anthropic> {
  const apiKey = await layKey();
  if (!apiKey) throw new ChuaCoKeyAi();
  const { hetCreditLuc } = await trangThaiCreditAi();
  const laLuotThu = hetCreditLuc ? await gianhLuotThu() : false;
  if (hetCreditLuc && !laLuotThu) throw new HetCreditAi();
  return new Anthropic({ apiKey, fetch: fetchTheoDoiCredit(laLuotThu) });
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

import "server-only";
import type { DeXuat } from "@/lib/ai/de-xuat-thuan";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh, hoiAiNhatKy, type User } from "@/db/schema";
import { ChuaCoKeyAi, HetCreditAi } from "@/lib/ai/claude";
import { chonModel } from "@/lib/ai/hoi-ai-thuan";
import { traLoiCoAi, type KetQuaCoAi, type LuotHoi } from "@/lib/ai/simi-ai";
import { traLoiKhongAi, type KetQuaSimi } from "@/lib/ai/simi-tim";

// ════════════════════════════════════════════════════════════════════════════
// SIMI (09/11/2026 — chủ: "back up chức năng AI, hết credit API tự động tắt"). Điều phối hai chế độ:
// · có AI (lib/ai/simi-ai.ts): mặc định;
// · tìm trong kho (lib/ai/simi-tim.ts): khi hết credit, hết lượt trong ngày hoặc AI lỗi. Sale luôn tra được.
// Nhận biết hết credit và tự thử lại nằm ở cửa nối duy nhất lib/ai/claude.ts.
// ════════════════════════════════════════════════════════════════════════════

export const GIOI_HAN_NGAY = 60;
export type { LuotHoi };

/** "ai" hoặc lý do đang chạy dự phòng; khung chat hiện nhắc nhỏ dưới câu trả lời. */
export type CheDoSimi = "ai" | "het_credit" | "chua_co_key" | "het_luot" | "ai_loi";

const NGUON_NHAT_KY = "tim-kiem-noi-bo";

export async function cauHinhHoiAi() {
  const r = await db.query.aiCauHinh.findFirst({ where: eq(aiCauHinh.id, 1) });
  return {
    coKey: Boolean(r?.keyCipher || process.env.ANTHROPIC_API_KEY?.trim()),
    nguoi: r?.hoiAiNguoi ?? [],
    model: chonModel(r?.hoiAiModel),
    hetCreditLuc: r?.hetCreditLuc ?? null,
  };
}

/** Admin luôn được dùng để kiểm tra; còn lại theo danh sách chủ / quản lý chọn. */
export function duocHoiAi(user: Pick<User, "id" | "role">, nguoi: number[]): boolean {
  return user.role === "admin" || nguoi.includes(user.id);
}

/** Chỉ đếm câu thật sự dùng AI: tra kho không tốn tiền nên không bị giới hạn. */
export async function soCauAiHomNay(userId: number): Promise<number> {
  const r = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(hoiAiNhatKy)
    .where(
      and(
        eq(hoiAiNhatKy.userId, userId),
        sql`${hoiAiNhatKy.model} <> ${NGUON_NHAT_KY}`,
        gte(hoiAiNhatKy.taoLuc, sql`date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'`),
      ),
    );
  return Number(r[0]?.n ?? 0);
}

export async function traLoiSimi(v: {
  user: Pick<User, "id" | "role">;
  projectId: number;
  tenJob: string;
  cauHoi: string;
  /** JPEG base64 đã qua loiAnh. Không lưu. */
  anh?: string;
  lichSu: LuotHoi[];
  model: string;
  /** Sản phẩm của câu trước, để câu chỉ hỏi "công dụng" biết đang nói về hàng nào khi chạy dự phòng. */
  truoc?: string;
}): Promise<KetQuaSimi & { id: number; cheDo: CheDoSimi; deXuat: DeXuat[] }> {
  let coAi: KetQuaCoAi | null = null;
  let cheDo: CheDoSimi = "ai";
  if ((await soCauAiHomNay(v.user.id)) >= GIOI_HAN_NGAY) cheDo = "het_luot";
  else {
    try {
      coAi = await traLoiCoAi(v);
    } catch (e) {
      if (e instanceof HetCreditAi) cheDo = "het_credit";
      else if (e instanceof ChuaCoKeyAi) cheDo = "chua_co_key";
      else {
        // Lỗi hết credit lần đầu đã được claude.ts ghi nhận, các câu sau vào nhánh HetCreditAi.
        cheDo = "ai_loi";
        console.error("simi: AI lỗi, chuyển sang tìm trong kho:", e instanceof Error ? e.message.slice(0, 300) : e);
      }
    }
  }
  const kq: KetQuaSimi = coAi ?? (await traLoiKhongAi(v));
  const [dong] = await db
    .insert(hoiAiNhatKy)
    .values({
      projectId: v.projectId,
      userId: v.user.id,
      // Không lưu ảnh: chỉ ghi là câu này có ảnh.
      cauHoi: v.anh ? `[Có ảnh] ${v.cauHoi || "Đây là sản phẩm gì?"}` : v.cauHoi,
      traLoi: kq.traLoi,
      model: coAi ? v.model : NGUON_NHAT_KY,
      tokenVao: coAi?.tokenVao ?? 0,
      tokenRa: coAi?.tokenRa ?? 0,
      chiPhiUsd: coAi?.chiPhiUsd ?? "0",
    })
    .returning({ id: hoiAiNhatKy.id });
  return { id: dong.id, traLoi: kq.traLoi, sanPham: kq.sanPham, tiepTheo: kq.tiepTheo, cheDo, deXuat: coAi?.deXuat ?? [] };
}

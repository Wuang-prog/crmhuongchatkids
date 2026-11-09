"use server";

import { revalidatePath } from "next/cache";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh, aiPhanTich, tinNhanNhanh } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { MODEL_AI } from "@/lib/ai/claude";
import { taoDotPhanTich, uocTinhPhanTich } from "@/lib/ai/phan-tich";
import { NOI_DUNG_TOI_DA, TIEU_DE_TOI_DA } from "@/lib/tin-nhan-nhanh";

/**
 * TRANG TRỢ LÝ AI — chỉ admin hệ thống (28/09/2026). Báo cáo có nhận xét + tỉ lệ chốt của
 * TỪNG nhân viên (cùng phạm vi với báo cáo doanh số — lib/pham-vi-don.ts), và key API là
 * chi phí của công ty.
 */
async function chiAdmin() {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "ql") throw new Error("Chỉ admin / quản lý dùng được Trợ lý AI.");
  return user;
}

type KetQua = { ok: true; tinNhan?: string } | { ok: false; error: string };

/** Lưu API key Anthropic (mã hoá). Thử gọi Models API trước — key sai thì không lưu. */
export async function luuKeyAi(key: string): Promise<KetQua> {
  const user = await chiAdmin();
  const k = key.trim();
  if (!k.startsWith("sk-ant-")) return { ok: false, error: "Key Anthropic bắt đầu bằng sk-ant-…" };
  try {
    await new Anthropic({ apiKey: k }).models.retrieve(MODEL_AI);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) {
      return { ok: false, error: "Anthropic báo key không đúng hoặc đã bị thu hồi." };
    }
    if (e instanceof Anthropic.PermissionDeniedError) {
      return { ok: false, error: "Key đúng nhưng chưa có quyền dùng model — kiểm tra gói / nạp tiền." };
    }
    return { ok: false, error: `Chưa kiểm tra được key: ${e instanceof Error ? e.message : String(e)}` };
  }
  await db
    .insert(aiCauHinh)
    .values({ id: 1, keyCipher: encryptSecret(k), capNhatBoi: user.id })
    .onConflictDoUpdate({
      target: aiCauHinh.id,
      // Key mới có thể thuộc tài khoản còn credit: bỏ trạng thái tạm tắt, lần gọi tới tự xác nhận lại.
      set: { keyCipher: encryptSecret(k), capNhatBoi: user.id, capNhatLuc: new Date(), hetCreditLuc: null, thuLaiLuc: null },
    });
  revalidatePath("/ai-tro-ly");
  return { ok: true, tinNhan: "Đã lưu key — Trợ lý AI sẵn sàng." };
}

/** Sửa giọng điệu mà gợi ý trả lời dùng. */
export async function luuGiongDieu(giongDieu: string): Promise<KetQua> {
  const user = await chiAdmin();
  const g = giongDieu.trim().slice(0, 6000);
  await db
    .insert(aiCauHinh)
    .values({ id: 1, giongDieu: g || null, capNhatBoi: user.id })
    .onConflictDoUpdate({
      target: aiCauHinh.id,
      set: { giongDieu: g || null, capNhatBoi: user.id, capNhatLuc: new Date() },
    });
  revalidatePath("/ai-tro-ly");
  return { ok: true, tinNhan: "Đã lưu giọng điệu — gợi ý trả lời dùng bản này từ giờ." };
}

export async function uocTinh(projectId: number) {
  await chiAdmin();
  return uocTinhPhanTich(projectId);
}

/** Bắt đầu đợt phân tích mới (chặn khi đang có đợt dở). */
export async function batDauPhanTich(projectId: number): Promise<KetQua> {
  const user = await chiAdmin();
  const dangDo = await db.query.aiPhanTich.findFirst({
    where: and(
      eq(aiPhanTich.projectId, projectId),
      inArray(aiPhanTich.trangThai, ["cho", "dang_chay", "tong_hop"]),
    ),
  });
  if (dangDo) return { ok: false, error: "Đang có một đợt phân tích chưa xong — chờ đợt đó xong đã." };
  await taoDotPhanTich(projectId, user.id);
  revalidatePath("/ai-tro-ly");
  return {
    ok: true,
    tinNhan: "Đã xếp lịch. Hệ thống gửi cho AI trong ~5 phút; thường xong trong 1–2 giờ.",
  };
}

/** Thêm một câu hỏi thường gặp (câu trả lời mẫu) vào tin nhắn nhanh của job. */
export async function themVaoTinNhanh(input: {
  projectId: number;
  tieuDe: string;
  noiDung: string;
}): Promise<KetQua> {
  const user = await chiAdmin();
  const tieuDe = input.tieuDe.trim().slice(0, TIEU_DE_TOI_DA);
  const noiDung = input.noiDung.trim().slice(0, NOI_DUNG_TOI_DA);
  if (!tieuDe || !noiDung) return { ok: false, error: "Thiếu tiêu đề hoặc nội dung." };
  await db.insert(tinNhanNhanh).values({
    projectId: input.projectId,
    tieuDe,
    noiDung,
    nguoiTao: user.id,
  });
  revalidatePath("/ai-tro-ly");
  revalidatePath("/hop-thu");
  return { ok: true, tinNhan: `Đã thêm "${tieuDe}" vào tin nhắn nhanh.` };
}

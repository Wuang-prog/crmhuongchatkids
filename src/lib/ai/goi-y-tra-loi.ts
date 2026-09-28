import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiCauHinh, conversationMessages, conversations, leads, users } from "@/db/schema";
import { chiPhiUsd, clientClaude, MODEL_AI } from "@/lib/ai/claude";
import { dungBanGhi } from "@/lib/ai/ban-ghi";

/**
 * GỢI Ý CÂU TRẢ LỜI (28/09/2026) — sale bấm ✨ ở ô soạn tin → AI đọc 40 tin gần nhất +
 * giọng điệu shop (rút từ đợt phân tích, admin sửa được) + mẫu tin nhắn nhanh (nguồn giá
 * và chính sách DUY NHẤT được phép dùng) → 2–3 câu trả lời. KHÔNG tự gửi: sale chọn, sửa,
 * rồi mới gửi.
 */

const SO_TIN = 40;

const GIONG_MAC_DINH = `- Xưng "em", gọi khách là "mẹ"/"chị"; lễ phép, ấm áp, câu ngắn.
- Hỏi thông tin bé (tuổi, cân nặng, chiều cao, tình trạng) trước khi tư vấn sản phẩm.
- Trả lời đúng câu khách hỏi trước, rồi mới gợi ý thêm.
- Chốt nhẹ nhàng: hỏi địa chỉ/SĐT khi khách đã đồng ý.`;

const SCHEMA = {
  type: "object",
  properties: {
    goiY: {
      type: "array",
      items: {
        type: "object",
        properties: {
          noiDung: { type: "string" },
          ghiChu: { type: "string" },
        },
        required: ["noiDung", "ghiChu"],
        additionalProperties: false,
      },
    },
  },
  required: ["goiY"],
  additionalProperties: false,
} as const;

export type GoiYTraLoi = { noiDung: string; ghiChu: string };

export async function goiYTraLoi(
  conversationId: number,
): Promise<{ goiY: GoiYTraLoi[]; usd: number } | { loi: string }> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return { loi: "khong_thay" };

  const [tin, cauHinh, lead, mau] = await Promise.all([
    db
      .select({
        conversationId: conversationMessages.conversationId,
        tuKhach: conversationMessages.tuKhach,
        noiDung: conversationMessages.noiDung,
        coDinhKem: sql<boolean>`${conversationMessages.dinhKem} is not null`,
        guiLuc: conversationMessages.guiLuc,
        nhanVien: users.displayName,
      })
      .from(conversationMessages)
      .leftJoin(users, eq(users.id, conversationMessages.guiBoi))
      .where(eq(conversationMessages.conversationId, conversationId))
      .orderBy(desc(conversationMessages.guiLuc))
      .limit(SO_TIN),
    db.query.aiCauHinh.findFirst({ where: eq(aiCauHinh.id, 1) }),
    ht.leadId
      ? db.query.leads.findFirst({
          where: eq(leads.id, ht.leadId),
          columns: { name: true, product: true },
        })
      : Promise.resolve(null),
    db.execute<{ tieu_de: string; noi_dung: string }>(sql`
      select tieu_de, noi_dung from tin_nhan_nhanh where project_id = ${ht.projectId}
      order by so_lan_dung desc limit 40`),
  ]);
  if (tin.length === 0) return { loi: "chua_co_tin" };

  const heThong = `Bạn là trợ lý soạn tin cho nhân viên bán hàng của một shop Việt Nam bán sản phẩm dinh dưỡng cho mẹ và bé qua Facebook Messenger. Nhân viên sẽ đọc gợi ý của bạn, sửa nếu cần, rồi tự gửi.

GIỌNG ĐIỆU CỦA SHOP (bắt buộc theo):
${cauHinh?.giongDieu?.trim() || GIONG_MAC_DINH}

MẪU TIN NHẮN NHANH CỦA SHOP (nguồn DUY NHẤT về giá, khuyến mãi, chính sách, số tài khoản):
${mau.rows.map((m) => `- [${m.tieu_de}] ${m.noi_dung.replace(/\s+/g, " ").slice(0, 400)}`).join("\n") || "(chưa có mẫu)"}

QUY TẮC:
- Soạn 2–3 phương án trả lời cho TIN CUỐI của khách (hoặc câu chăm sóc tiếp nếu shop nói câu cuối), mỗi phương án một hướng khác nhau (ví dụ: trả lời thẳng / hỏi thêm thông tin bé / chốt đơn).
- TUYỆT ĐỐI không bịa giá, khuyến mãi, thời gian giao, công dụng y khoa. Chỉ dùng thông tin có trong hội thoại hoặc mẫu tin nhắn nhanh; không có thì viết [giá] / [thông tin] để nhân viên tự điền.
- Viết như người thật nhắn tin: ngắn, tự nhiên, có dấu, đúng giọng shop. Không dùng markdown.
- ghiChu: một câu ngắn cho nhân viên biết phương án này nhằm gì.`;

  const khach = lead ? `Khách: ${lead.name}${lead.product ? ` · quan tâm: ${lead.product}` : ""}\n` : "";
  const client = await clientClaude();
  const m = await client.beta.messages.create({
    model: MODEL_AI,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // Lời dặn (giọng điệu + mẫu) giống nhau giữa các lần bấm trong cùng job → cache.
    system: [{ type: "text", text: heThong, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: `${khach}HỘI THOẠI (cũ → mới):\n${dungBanGhi(tin, new Set())}`,
      },
    ],
    // Soạn tin nhắn ngắn: suy nghĩ ít, trả nhanh.
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
  });
  if (m.stop_reason === "refusal") return { loi: "ai_tu_choi" };
  let text = "";
  for (const b of m.content) if (b.type === "text") text += b.text;
  try {
    const j = JSON.parse(text) as { goiY: GoiYTraLoi[] };
    const goiY = (j.goiY ?? []).filter((g) => g && typeof g.noiDung === "string" && g.noiDung.trim());
    return { goiY: goiY.slice(0, 3), usd: chiPhiUsd(m.usage, false) };
  } catch {
    return { loi: "ai_tra_sai_dinh_dang" };
  }
}

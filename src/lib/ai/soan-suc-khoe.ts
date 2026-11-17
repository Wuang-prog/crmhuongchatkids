import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { kienThucSucKhoe } from "@/db/schema";
import { ChuaCoKeyAi, clientClaude, laLoiHetCredit } from "@/lib/ai/claude";
import { chiPhiSoan, loiDanSoan, MODEL_SOAN, NGUON_UY_TIN, SO_LAN_TIM_TOI_DA, tachBai, yeuCauSoan } from "@/lib/ai/suc-khoe-thuan";

/** Số lần nối tiếp tối đa khi máy chủ Anthropic tạm dừng lượt tìm dài (stop_reason "pause_turn"). */
const NOI_TIEP_TOI_DA = 6;

/**
 * SOẠN MỘT BÀI KIẾN THỨC SỨC KHOẺ (17/11/2026): Fable 5.2 tìm web CHỈ trong NGUON_UY_TIN rồi viết bài kèm trích dẫn.
 * Chạy nền (after() trong action) vì mất 1–5 phút. Kết quả là NHÁP — admin đọc, sửa, duyệt thì SIMI mới dùng.
 * Mọi lỗi được ghi vào dòng (trang_thai "loi") để admin thấy và bấm soạn lại; không ném ra ngoài.
 */
export async function chaySoanBai(id: number): Promise<void> {
  const bai = await db.query.kienThucSucKhoe.findFirst({ where: eq(kienThucSucKhoe.id, id) });
  if (!bai || bai.trangThai !== "dang_soan") return;
  const dem = { vao: 0, ra: 0, docCache: 0, ghiCache: 0, soLanTim: 0 };
  try {
    const client = await clientClaude();
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: yeuCauSoan(bai.chuDe, bai.doTuoi, bai.yeuCau) }];
    const tools: Anthropic.Beta.BetaToolUnion[] = [
      // allowed_callers "direct": tìm TRỰC TIẾP để bài có trích dẫn kèm link (đo 17/11/2026: chế độ lọc bằng code mặc định
      // trả bài KHÔNG có link nguồn và tốn 3,8 USD / bài).
      { type: "web_search_20260209", name: "web_search", max_uses: SO_LAN_TIM_TOI_DA, allowed_domains: [...NGUON_UY_TIN], allowed_callers: ["direct"] },
    ];
    let m: Anthropic.Beta.BetaMessage | null = null;
    for (let lan = 0; lan <= NOI_TIEP_TOI_DA; lan++) {
      m = await client.beta.messages
        .stream(
          { model: MODEL_SOAN, max_tokens: 32000, system: loiDanSoan(), tools, messages, output_config: { effort: "medium" } },
          { timeout: 15 * 60 * 1000 },
        )
        .finalMessage();
      dem.vao += m.usage.input_tokens;
      dem.ra += m.usage.output_tokens;
      dem.docCache += m.usage.cache_read_input_tokens ?? 0;
      dem.ghiCache += m.usage.cache_creation_input_tokens ?? 0;
      dem.soLanTim += m.usage.server_tool_use?.web_search_requests ?? 0;
      if (m.stop_reason !== "pause_turn") break;
      // Lượt tìm dài bị tạm dừng: gửi lại nguyên văn phần đã có để máy chủ chạy tiếp.
      messages.push({ role: "assistant", content: m.content as Anthropic.Beta.BetaContentBlockParam[] });
    }
    console.log("[suc-khoe] bài", id, "token", JSON.stringify(dem), "stop", m?.stop_reason);
    if (!m) throw new Error("Không nhận được trả lời.");
    if (m.stop_reason === "refusal") throw new Error("AI từ chối soạn bài này. Hãy đổi yêu cầu cụ thể hơn.");
    if (m.stop_reason === "pause_turn") throw new Error("Tìm quá lâu chưa xong. Hãy soạn lại hoặc thu hẹp yêu cầu.");
    const kq = tachBai(m.content as { type: string; text?: string; citations?: unknown[] | null }[]);
    if (!kq.noiDung) throw new Error("AI không trả về nội dung bài. Hãy soạn lại.");
    if (m.stop_reason === "max_tokens") kq.noiDung += "\n\n(Bài bị cắt vì quá dài — đọc kỹ phần cuối trước khi duyệt.)";
    await db
      .update(kienThucSucKhoe)
      .set({
        tieuDe: kq.tieuDe,
        noiDung: kq.noiDung,
        nguon: kq.nguon,
        trangThai: "nhap",
        loi: kq.nguon.length === 0 ? "Bài không có nguồn trích dẫn nào — kiểm tra kỹ hoặc soạn lại." : null,
        model: MODEL_SOAN,
        soLanTim: dem.soLanTim,
        chiPhiUsd: chiPhiSoan(dem).toFixed(4),
        capNhatLuc: new Date(),
      })
      .where(eq(kienThucSucKhoe.id, id));
  } catch (e) {
    const loi =
      laLoiHetCredit(e) || e instanceof ChuaCoKeyAi
        ? (e as Error).message
        : `Soạn bài lỗi: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`;
    console.error("[suc-khoe] soạn bài", id, e);
    await db
      .update(kienThucSucKhoe)
      .set({ trangThai: "loi", loi, model: MODEL_SOAN, soLanTim: dem.soLanTim, chiPhiUsd: chiPhiSoan(dem).toFixed(4), capNhatLuc: new Date() })
      .where(eq(kienThucSucKhoe.id, id))
      .catch((x) => console.error("[suc-khoe] ghi lỗi", x));
  }
}

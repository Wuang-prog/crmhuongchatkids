// CẬP NHẬT NHÃN + ĐÁNH GIÁ của một hội thoại (kiểu Pancake).
import { after, NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";
import { dayThePancake } from "@/lib/hop-thu-pancake";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page (28/09/2026).
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");

  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  if (!Number.isInteger(conversationId)) return jsonError(400, "thieu_id");

  // Hội thoại Zalo OA → quyền Zalo OA; page → quyền hộp thư (lib/quyen-zalo-oa.ts).
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  const vaiTro = await getProjectRole(user, ht.projectId);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  const capNhat: { nhan?: string[]; danhGia?: number | null } = {};

  if (Array.isArray(body.nhan)) {
    // Gọn nhãn: bỏ trùng, cắt độ dài, tối đa 12 nhãn để không phình.
    const sach = [
      ...new Set(
        body.nhan
          .filter((x: unknown): x is string => typeof x === "string")
          .map((x: string) => x.trim().slice(0, 40))
          .filter(Boolean),
      ),
    ].slice(0, 12) as string[];
    capNhat.nhan = sach;
  }

  if ("danhGia" in body) {
    const d = body.danhGia;
    if (d === null) capNhat.danhGia = null;
    else if (Number.isInteger(d) && d >= 1 && d <= 5) capNhat.danhGia = d;
    else return jsonError(400, "danh_gia_khong_hop_le");
  }

  if (Object.keys(capNhat).length === 0) return jsonError(400, "khong_co_gi_de_cap_nhat");

  await db.update(conversations).set(capNhat).where(eq(conversations.id, conversationId));

  // Thẻ đổi → đẩy sang Pancake CHẠY NỀN sau khi đã trả lời (28/09/2026 — chủ: "gắn thẻ
  // chưa mượt"). Trước đây chờ Pancake gắn/gỡ từng thẻ (1–3 giây) rồi mới trả, bấm thẻ nào
  // cũng khựng. CRM đã lưu xong là đủ để màn hình đi tiếp; lỗi Pancake ghi log (chiều về
  // mỗi phút sẽ kéo lại đúng thẻ trên Pancake).
  if (capNhat.nhan) {
    const cu = ht.nhan ?? [];
    const moi = capNhat.nhan;
    after(async () => {
      try {
        const r = await dayThePancake(conversationId, cu, moi);
        if (r.loi) console.warn(`[the-pancake ht=${conversationId}] ${r.loi}`);
      } catch (e) {
        console.warn(`[the-pancake ht=${conversationId}]`, e);
      }
    });
  }
  return NextResponse.json({ ok: true });
}

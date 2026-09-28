// CẬP NHẬT NHÃN + ĐÁNH GIÁ của một hội thoại (kiểu Pancake).
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { dayThePancake } from "@/lib/hop-thu-pancake";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale", "cskh");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  if (!Number.isInteger(conversationId)) return jsonError(400, "thieu_id");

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

  // Thẻ đổi → đẩy sang Pancake (28/09/2026). CRM đã lưu xong; Pancake lỗi thì báo để
  // người dùng biết Pancake chưa khớp, không trả lỗi cả lượt.
  let pancake: Awaited<ReturnType<typeof dayThePancake>> | null = null;
  if (capNhat.nhan) {
    try {
      pancake = await dayThePancake(conversationId, ht.nhan ?? [], capNhat.nhan);
    } catch (e) {
      pancake = { doi: 0, boQua: [], loi: e instanceof Error ? e.message : "lỗi" };
    }
  }
  return NextResponse.json({ ok: true, pancake });
}

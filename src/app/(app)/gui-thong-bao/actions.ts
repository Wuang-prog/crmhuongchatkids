"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { adminAudit } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { guiThongBaoAdmin } from "@/lib/thong-bao-admin";
import { kiemThongBao } from "@/lib/thong-bao-admin-thuan";

type KetQua = { ok: true; tinNhan: string } | { ok: false; loi: string };

/** Gửi thông báo cho nhân viên — CHỈ admin hệ thống. */
export async function guiThongBaoNhanVien(input: { tieuDe: string; noiDung: string; phut: number; userIds: number[] }): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được gửi thông báo." };
  const k = kiemThongBao(input ?? {});
  if (!k.ok) return k;
  const r = await guiThongBaoAdmin({ ...k, nguoiGui: u.id });
  if (!r.so) return { ok: false, loi: "Không có người nhận nào đang hoạt động." };
  await db.insert(adminAudit).values({
    actorUserId: u.id,
    action: "gui_thong_bao_nhan_vien",
    targetType: "users",
    targetId: 0,
    detail: { tieuDe: k.tieuDe, soNguoi: r.so, soMay: r.soMay },
  });
  revalidatePath("/gui-thong-bao");
  return {
    ok: true,
    tinNhan: `Đã gửi ${r.so} người (${r.soMay} máy nhận thông báo đẩy). Ai mở CRM sẽ thấy dải thông báo trên đầu trong ${k.phut} phút.`,
  };
}

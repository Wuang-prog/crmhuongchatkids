"use server";

import { requireUser } from "@/lib/auth";
import { dongThongBaoAdmin, thongBaoDangHien, type ThongBaoDangHien } from "@/lib/thong-bao-admin";

/** Dải thông báo admin ở đầu CRM (components/thong-bao-admin-dai.tsx) — mọi tài khoản đã đăng nhập. */
export async function layThongBaoAdmin(): Promise<ThongBaoDangHien[]> {
  const u = await requireUser();
  return thongBaoDangHien(u.id);
}

export async function dongThongBao(id: number): Promise<void> {
  const u = await requireUser();
  if (Number.isInteger(Number(id))) await dongThongBaoAdmin(u.id, Number(id));
}

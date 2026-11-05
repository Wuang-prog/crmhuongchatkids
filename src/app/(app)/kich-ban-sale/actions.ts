"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { GIOI_HAN_USD } from "@/lib/ai/kich-ban-sale-thuan";

type KetQua = { ok: true } | { ok: false; loi: string };

async function quanLy(projectId: number) {
  const u = await requireUser();
  const vt = await getProjectRole(u, projectId);
  if (vt !== "admin" && vt !== "ql" && vt !== "project_admin") return null;
  return u;
}

/** Tạo đợt đọc: chạy thử 1.000 hội thoại hoặc toàn bộ phần còn lại. Tốn tiền API nên chỉ admin. */
export async function taoDotKichBan(projectId: number, phamVi: "thu" | "tat_ca"): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được chạy phân tích." };
  const dang = await db.execute(sql`select 1 from kich_ban_dot where project_id = ${projectId} and trang_thai in ('cho', 'dang_chon', 'dang_doc', 'gom') limit 1`);
  if (dang.rows.length) return { ok: false, loi: "Đang có một đợt chạy." };
  const chi = await db.execute<{ s: string | null }>(sql`select sum(chi_phi_usd) as s from kich_ban_dot where project_id = ${projectId}`);
  if (Number(chi.rows[0]?.s ?? 0) >= GIOI_HAN_USD) return { ok: false, loi: `Đã chạm hạn mức ${GIOI_HAN_USD} USD.` };
  await db.execute(sql`insert into kich_ban_dot (project_id, pham_vi, tao_boi) values (${projectId}, ${phamVi === "thu" ? "thu" : "tat_ca"}, ${u.id})`);
  await db.insert(adminAudit).values({ actorUserId: u.id, action: "tao_dot_kich_ban", targetType: "project", targetId: projectId, detail: { phamVi } });
  revalidatePath("/kich-ban-sale");
  return { ok: true };
}

export async function luuKichBan(projectId: number, id: number, noiDung: string, trangThai: string): Promise<KetQua> {
  const u = await quanLy(projectId);
  if (!u) return { ok: false, loi: "Chỉ admin / quản lý job dùng được." };
  if (!["nhap", "da_duyet", "an"].includes(trangThai)) return { ok: false, loi: "Trạng thái không hợp lệ." };
  const nd = String(noiDung ?? "").trim();
  if (!nd || nd.length > 20_000) return { ok: false, loi: "Nội dung trống hoặc quá dài." };
  await db.execute(sql`
    update kich_ban_sale set noi_dung = ${nd}, trang_thai = ${trangThai}, cap_nhat_luc = now()
      ${trangThai === "da_duyet" ? sql`, duyet_boi = ${u.id}, duyet_luc = now()` : sql``}
    where id = ${id} and project_id = ${projectId}`);
  revalidatePath("/kich-ban-sale");
  return { ok: true };
}

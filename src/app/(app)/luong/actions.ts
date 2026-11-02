"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { chiSoCuaThanhPhan, docCongThuc } from "@/lib/luong-thuan";

// ════════════════════════════════════════════════════════════════════════════
// BẢNG LƯƠNG (02/11/2026). Sửa công thức / thêm / xoá nhân sự: CHỈ admin. Nhập số tháng (số bài, lợi nhuận TLS,
// thưởng / trừ khác, sửa đè số tự động): admin + kế toán. Mọi thao tác ghi admin_audit.
// ════════════════════════════════════════════════════════════════════════════

type KetQua = { ok: true } | { ok: false; loi: string };

export async function luuNhanSuLuong(input: {
  id: number | null;
  ten: string;
  viTri: string;
  userId: number | null;
  projectIds: number[];
  congThuc: unknown;
  thuTu: number;
  active: boolean;
  ghiChu: string;
}): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được sửa công thức lương." };
  const ten = (input.ten ?? "").trim().slice(0, 80);
  if (!ten) return { ok: false, loi: "Nhập tên nhân sự." };
  const ct = docCongThuc(input.congThuc);
  if (!ct) return { ok: false, loi: "Công thức không hợp lệ (số âm, % > 100 hoặc thiếu nguồn)." };
  const jobs = [...new Set((input.projectIds ?? []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];
  const viTri = (input.viTri ?? "").trim().slice(0, 60);
  const ghiChu = (input.ghiChu ?? "").trim().slice(0, 300) || null;
  const userId = input.userId ? Math.trunc(Number(input.userId)) : null;
  const thuTu = Math.trunc(Number(input.thuTu)) || 0;
  const mang = sql.raw(`'{${jobs.join(",")}}'::int[]`);
  let id = input.id;
  if (id) {
    const r = await db.execute(sql`
      update luong_nhan_su set ten = ${ten}, vi_tri = ${viTri}, user_id = ${userId}, project_ids = ${mang}, cong_thuc = ${JSON.stringify(ct)}::jsonb,
        thu_tu = ${thuTu}, active = ${Boolean(input.active)}, ghi_chu = ${ghiChu}, updated_by = ${u.id}, updated_at = now()
      where id = ${id}`);
    if (!r.rowCount) return { ok: false, loi: "Không thấy nhân sự." };
  } else {
    const r = await db.execute<{ id: number }>(sql`
      insert into luong_nhan_su (ten, vi_tri, user_id, project_ids, cong_thuc, thu_tu, active, ghi_chu, updated_by)
      values (${ten}, ${viTri}, ${userId}, ${mang}, ${JSON.stringify(ct)}::jsonb, ${thuTu}, ${Boolean(input.active)}, ${ghiChu}, ${u.id})
      returning id`);
    id = Number(r.rows[0].id);
  }
  await db.insert(adminAudit).values({
    actorUserId: u.id,
    action: input.id ? "sua_luong_nhan_su" : "them_luong_nhan_su",
    targetType: "luong_nhan_su",
    targetId: id,
    detail: { ten, viTri, userId, projectIds: jobs, congThuc: ct, active: Boolean(input.active) },
  });
  revalidatePath("/luong");
  return { ok: true };
}

export async function xoaNhanSuLuong(id: number): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin") return { ok: false, loi: "Chỉ admin được xoá." };
  const r = await db.execute<{ ten: string }>(sql`delete from luong_nhan_su where id = ${Math.trunc(Number(id))} returning ten`);
  if (!r.rows.length) return { ok: false, loi: "Không thấy nhân sự." };
  await db.insert(adminAudit).values({ actorUserId: u.id, action: "xoa_luong_nhan_su", targetType: "luong_nhan_su", targetId: Number(id), detail: { ten: r.rows[0].ten } });
  revalidatePath("/luong");
  return { ok: true };
}

/** Số nhập tay của một người trong tháng. Ô bỏ trống = dùng lại số CRM tự tính. */
export async function luuNhapThang(input: { nhanSuId: number; thang: string; nhap: Record<string, string> }): Promise<KetQua> {
  const u = await requireUser();
  if (u.role !== "admin" && u.role !== "ke_toan") return { ok: false, loi: "Chỉ admin / kế toán được nhập số lương." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.thang)) return { ok: false, loi: "Tháng không hợp lệ." };
  const ns = await db.execute<{ cong_thuc: unknown; ten: string }>(sql`select cong_thuc, ten from luong_nhan_su where id = ${Math.trunc(Number(input.nhanSuId))}`);
  if (!ns.rows.length) return { ok: false, loi: "Không thấy nhân sự." };
  const ct = docCongThuc(ns.rows[0].cong_thuc) ?? [];
  const duoc = new Set(["thuongKhac", "truKhac", ...ct.flatMap((t) => chiSoCuaThanhPhan(t).map((c) => c.khoa))]);
  const nhap: Record<string, number | string> = {};
  for (const [k, v] of Object.entries(input.nhap ?? {})) {
    if (k === "ghiChu") {
      const g = String(v ?? "").trim().slice(0, 300);
      if (g) nhap.ghiChu = g;
      continue;
    }
    if (!duoc.has(k)) continue;
    const s = String(v ?? "").replace(/[.,\s]/g, "");
    if (!s) continue;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 100_000_000_000) return { ok: false, loi: "Số nhập không hợp lệ." };
    nhap[k] = n;
  }
  await db.execute(sql`
    insert into luong_thang (nhan_su_id, thang, nhap, updated_by) values (${Number(input.nhanSuId)}, ${input.thang}, ${JSON.stringify(nhap)}::jsonb, ${u.id})
    on conflict (nhan_su_id, thang) do update set nhap = excluded.nhap, updated_by = excluded.updated_by, updated_at = now()`);
  await db.insert(adminAudit).values({
    actorUserId: u.id,
    action: "nhap_luong_thang",
    targetType: "luong_nhan_su",
    targetId: Number(input.nhanSuId),
    detail: { ten: ns.rows[0].ten, thang: input.thang, nhap },
  });
  revalidatePath("/luong");
  return { ok: true };
}

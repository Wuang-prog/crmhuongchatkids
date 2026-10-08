"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import {
  docDongKhach,
  laQuanLyJob,
  taoChienDich,
  timKhach,
  type KhachChon,
  type LocChienDich,
} from "@/lib/chien-dich-resale";
import { laTrangThaiCd, TRANG_THAI_CD, type TrangThaiCd } from "@/lib/chien-dich-resale-thuan";
import { guiTinTraLoi } from "@/lib/hop-thu-meta";

// Server action của CHIẾN DỊCH RESALE (08/10/2026) — xem lib/chien-dich-resale.ts.

export async function xemTruocKhach(
  projectId: number,
  loc: Partial<LocChienDich>,
): Promise<{ ok: true; tong: number; mau: KhachChon[]; soLay: number } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!(await laQuanLyJob(user, projectId))) return { ok: false, error: "Chỉ quản lý job tạo được chiến dịch." };
  const { tong, ds } = await timKhach(projectId, loc);
  return { ok: true, tong, soLay: ds.length, mau: ds.slice(0, 15) };
}

export async function taoChienDichAction(input: {
  projectId: number;
  ten: string;
  mauTin: string;
  loc: Partial<LocChienDich>;
  nguoi: number[];
}): Promise<{ ok: true; id: number; soKhach: number } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!(await laQuanLyJob(user, input.projectId))) return { ok: false, error: "Chỉ quản lý job tạo được chiến dịch." };
  const ten = input.ten.trim();
  const mau = input.mauTin.trim();
  if (!ten) return { ok: false, error: "Đặt tên chiến dịch." };
  if (mau.length < 10) return { ok: false, error: "Soạn mẫu tin nhắn." };
  // Người được chia phải là thành viên job.
  const hopLe: number[] = [];
  for (const u of [...new Set(input.nguoi)]) {
    const r = await db.execute<{ c: number }>(
      sql`select count(*)::int as c from project_members where project_id = ${input.projectId} and user_id = ${u}`,
    );
    if (Number(r.rows[0]?.c) > 0) hopLe.push(u);
  }
  const kq = await taoChienDich({ projectId: input.projectId, ten, mauTin: mau, loc: input.loc, nguoi: hopLe, taoBoi: user.id });
  if (kq.soKhach === 0) {
    await db.execute(sql`delete from resale_chien_dich where id = ${kq.id}`);
    return { ok: false, error: "Không có khách nào khớp bộ lọc." };
  }
  revalidatePath("/chien-dich");
  return { ok: true, ...kq };
}

async function ghiNhatKy(leadId: number, userId: number, noiDung: string) {
  await db.insert(leadActivities).values({ leadId, userId, type: "cham_soc", content: noiDung });
}

export async function capNhatKetQua(input: {
  dongId: number;
  trangThai: string;
  ghiChu?: string;
  kenh?: "zalo" | "goi" | "page";
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const d = await docDongKhach(input.dongId, user);
  if (!d) return { ok: false, error: "Không có quyền với khách này." };
  if (!laTrangThaiCd(input.trangThai)) return { ok: false, error: "Trạng thái không hợp lệ." };
  const tt: TrangThaiCd = input.trangThai;
  const ghiChu = input.ghiChu?.trim().slice(0, 500) || null;
  await db.execute(sql`
    update resale_chien_dich_khach set trang_thai = ${tt},
      kenh = coalesce(${input.kenh ?? null}, kenh),
      ghi_chu = coalesce(${ghiChu}, ghi_chu),
      lien_he_luc = case when ${tt} = 'chua_lien_he' then lien_he_luc else now() end,
      lien_he_boi = case when ${tt} = 'chua_lien_he' then lien_he_boi else ${user.id} end
    where id = ${d.id}`);
  if (tt === "tu_choi") {
    await db.execute(sql`
      insert into khach_tu_choi_tin (project_id, sdt9, ly_do, boi)
      values (${d.project_id}, ${d.sdt9}, ${ghiChu ?? `Chiến dịch «${d.ten_cd}»`}, ${user.id})
      on conflict (project_id, sdt9) do nothing`);
  }
  if (tt !== "chua_lien_he") {
    await ghiNhatKy(
      Number(d.lead_id),
      user.id,
      `Chiến dịch resale «${d.ten_cd}»: ${TRANG_THAI_CD[tt].nhan}${input.kenh ? ` (${input.kenh === "goi" ? "gọi" : input.kenh})` : ""}${ghiChu ? ` · ${ghiChu}` : ""}`,
    );
  }
  revalidatePath(`/chien-dich/${d.chien_dich_id}`);
  return { ok: true };
}

const LOI_PAGE: Record<string, string> = {
  qua_24h: "Khách nhắn page đã quá 24 giờ — Facebook không cho page nhắn chủ động. Dùng Zalo hoặc gọi.",
  page_chua_co_token: "Page chưa nối token gửi tin.",
  khong_thay_hoi_thoai: "Không thấy hội thoại page của khách.",
};

/** Nhắn qua page (chỉ khi khách còn trong cửa sổ 24h — Facebook chặn ngoài cửa sổ). */
export async function nhanQuaPage(input: {
  dongId: number;
  hoiThoaiId: number;
  noiDung: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const d = await docDongKhach(input.dongId, user);
  if (!d) return { ok: false, error: "Không có quyền với khách này." };
  // Hội thoại phải đúng của khách này (cùng SĐT, cùng job).
  const ok = await db.execute<{ c: number }>(sql`
    select count(*)::int as c from conversations cv join leads o on o.id = cv.lead_id
    where cv.id = ${input.hoiThoaiId} and o.project_id = ${d.project_id}
      and right(regexp_replace(coalesce(o.phone, ''), '[^0-9]', '', 'g'), 9) = ${d.sdt9}`);
  if (!Number(ok.rows[0]?.c)) return { ok: false, error: "Hội thoại không thuộc khách này." };
  if (!(await getProjectRole(user, Number(d.project_id)))) return { ok: false, error: "Bạn không thuộc job này." };
  const kq = await guiTinTraLoi(input.hoiThoaiId, input.noiDung, user.id);
  if (!kq.ok) return { ok: false, error: LOI_PAGE[kq.loi] ?? `Không gửi được (${kq.loi}).` };
  return capNhatKetQua({ dongId: d.id, trangThai: "da_nhan", kenh: "page" });
}

export async function doiPhuTrach(input: { dongIds: number[]; userId: number | null }): Promise<{ ok: true; n: number } | { ok: false; error: string }> {
  const user = await requireUser();
  let n = 0;
  for (const id of input.dongIds.slice(0, 2000)) {
    const d = await docDongKhach(id, user);
    if (!d?.laQuanLy) continue;
    if (input.userId != null) {
      const r = await db.execute<{ c: number }>(
        sql`select count(*)::int as c from project_members where project_id = ${d.project_id} and user_id = ${input.userId}`,
      );
      if (!Number(r.rows[0]?.c)) return { ok: false, error: "Người nhận không thuộc job." };
    }
    await db.execute(sql`update resale_chien_dich_khach set phu_trach = ${input.userId} where id = ${id}`);
    n++;
  }
  revalidatePath("/chien-dich");
  return { ok: true, n };
}

export async function dongChienDich(id: number, mo = false): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const c = (await db.execute<{ project_id: number }>(sql`select project_id from resale_chien_dich where id = ${id}`)).rows[0];
  if (!c || !(await laQuanLyJob(user, Number(c.project_id)))) return { ok: false, error: "Chỉ quản lý job." };
  await db.execute(sql`
    update resale_chien_dich set trang_thai = ${mo ? "dang_chay" : "da_dong"}, dong_luc = ${mo ? null : sql`now()`}
    where id = ${id}`);
  revalidatePath("/chien-dich");
  revalidatePath(`/chien-dich/${id}`);
  return { ok: true };
}

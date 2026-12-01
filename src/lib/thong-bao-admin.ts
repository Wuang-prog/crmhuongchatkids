import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { conHienMs, NGAY_CON_HAN } from "@/lib/thong-bao-admin-thuan";

// Xem lib/thong-bao-admin-thuan.ts. Đẩy về máy (guiThongBao loai null = không tắt được, như thông báo thưởng) +
// dải ghim đầu CRM: hiện từ lần đầu người nhận mở CRM (xem_luc) trong phut_hien phút, hoặc tới khi bấm đóng.

export async function guiThongBaoAdmin(v: { tieuDe: string; noiDung: string; phut: number; userIds: number[]; nguoiGui: number }) {
  const ids = await db.execute<{ id: number }>(sql`
    select id from users where active and id in (${sql.join(v.userIds.map((x) => sql`${x}`), sql`, `)})`);
  const nhan = ids.rows.map((x) => Number(x.id));
  if (!nhan.length) return { so: 0, soMay: 0 };
  const r = await db.execute<{ id: number }>(sql`
    insert into thong_bao_admin (tieu_de, noi_dung, phut_hien, nguoi_gui, het_han)
    values (${v.tieuDe}, ${v.noiDung}, ${v.phut}, ${v.nguoiGui}, now() + ${`${NGAY_CON_HAN} days`}::interval)
    returning id`);
  const id = Number(r.rows[0].id);
  await db.execute(sql`
    insert into thong_bao_admin_nhan (thong_bao_id, user_id)
    select ${id}, unnest(${sql.raw(`'{${nhan.join(",")}}'::int[]`)})`);
  const soMay = await guiThongBao(
    nhan.map((u) => ({
      userId: u,
      noiDung: { tieuDe: `📢 ${v.tieuDe}`, noiDung: v.noiDung.slice(0, 300), url: "/", tag: `tb-admin-${id}` },
    })),
    null,
  );
  await db.execute(sql`update thong_bao_admin set so_may = ${soMay} where id = ${id}`);
  return { so: nhan.length, soMay };
}

export type ThongBaoDangHien = { id: number; tieuDe: string; noiDung: string; nguoiGui: string; taoLuc: string; conMs: number };

/** Thông báo đang hiện cho người này; lần đầu thấy thì ghi xem_luc (bắt đầu đếm phút hiện). */
export async function thongBaoDangHien(userId: number): Promise<ThongBaoDangHien[]> {
  await db.execute(sql`
    update thong_bao_admin_nhan n set xem_luc = now()
    from thong_bao_admin t
    where t.id = n.thong_bao_id and n.user_id = ${userId} and n.xem_luc is null and n.dong_luc is null and t.het_han > now()`);
  const r = await db.execute<{ id: number; tieu_de: string; noi_dung: string; phut_hien: number; ten: string; tao_luc: string; xem_luc: string }>(sql`
    select t.id, t.tieu_de, t.noi_dung, t.phut_hien, u.display_name as ten, t.tao_luc, n.xem_luc
    from thong_bao_admin_nhan n join thong_bao_admin t on t.id = n.thong_bao_id join users u on u.id = t.nguoi_gui
    where n.user_id = ${userId} and n.dong_luc is null and n.xem_luc > now() - make_interval(mins => t.phut_hien)
    order by t.id desc limit 5`);
  const bayGio = new Date();
  return r.rows
    .map((x) => ({
      id: Number(x.id),
      tieuDe: x.tieu_de,
      noiDung: x.noi_dung,
      nguoiGui: x.ten,
      taoLuc: new Date(x.tao_luc).toISOString(),
      conMs: conHienMs(new Date(x.xem_luc), Number(x.phut_hien), bayGio),
    }))
    .filter((x) => x.conMs > 0);
}

export async function dongThongBaoAdmin(userId: number, id: number) {
  await db.execute(sql`
    update thong_bao_admin_nhan set dong_luc = now(), xem_luc = coalesce(xem_luc, now())
    where thong_bao_id = ${id} and user_id = ${userId}`);
}

export async function lichSuThongBaoAdmin(limit = 50) {
  const r = await db.execute<{
    id: number;
    tieu_de: string;
    noi_dung: string;
    phut_hien: number;
    ten: string;
    tao_luc: string;
    so_may: number;
    so_nhan: number;
    so_xem: number;
    chua_xem: string[] | null;
  }>(sql`
    select t.id, t.tieu_de, t.noi_dung, t.phut_hien, u.display_name as ten, t.tao_luc, t.so_may,
           count(n.user_id)::int as so_nhan, count(n.xem_luc)::int as so_xem,
           (array_agg(nu.display_name order by nu.display_name) filter (where n.user_id is not null and n.xem_luc is null))[1:30] as chua_xem
    from thong_bao_admin t join users u on u.id = t.nguoi_gui
    left join thong_bao_admin_nhan n on n.thong_bao_id = t.id left join users nu on nu.id = n.user_id
    group by t.id, u.display_name order by t.id desc limit ${limit}`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    tieuDe: x.tieu_de,
    noiDung: x.noi_dung,
    phut: Number(x.phut_hien),
    nguoiGui: x.ten,
    taoLuc: new Date(x.tao_luc).toISOString(),
    soMay: Number(x.so_may),
    soNhan: Number(x.so_nhan),
    soXem: Number(x.so_xem),
    chuaXem: x.chua_xem ?? [],
  }));
}

export type NguoiNhanTb = { id: number; ten: string; role: string; jobs: string[]; coMay: boolean };

/** Người nhận có thể chọn: tài khoản đang hoạt động (trừ admin), kèm job + có máy bật thông báo chưa. */
export async function nguoiNhanCoThe(): Promise<NguoiNhanTb[]> {
  const r = await db.execute<{ id: number; ten: string; role: string; jobs: string[] | null; co_may: boolean }>(sql`
    select u.id, u.display_name as ten, u.role::text as role,
           (select array_agg(p.name order by p.name) from project_members pm join projects p on p.id = pm.project_id where pm.user_id = u.id) as jobs,
           exists (select 1 from push_dang_ky d where d.user_id = u.id) as co_may
    from users u where u.active and u.role::text <> 'admin' order by u.display_name`);
  return r.rows.map((x) => ({ id: Number(x.id), ten: x.ten, role: x.role, jobs: x.jobs ?? [], coMay: Boolean(x.co_may) }));
}

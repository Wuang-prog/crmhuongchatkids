import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { cteMapThe, THE_CHUAN } from "@/lib/the-pancake-nguoi";

/**
 * KHÁCH ĐANG CHỜ TRẢ LỜI (01/12/2026 — chủ: "cảnh báo hội thoại chưa có người nhận hoặc khách chờ quá lâu").
 * Hội thoại có TIN CUỐI LÀ CỦA KHÁCH (`tin_cuoi_tu_khach`) = đang chờ shop. Người phụ trách:
 * giao trong CRM (`conversations.assigned_to`) trước, không có thì thẻ tên Pancake → bảng nhân sự.
 * Chỉ có thẻ trạng thái ("đã lên đơn"…) hoặc không thẻ = CHƯA AI NHẬN.
 * Lưu ý: khách nhắn câu chốt ("ok cảm ơn") cũng là tin cuối của khách — nhân viên thả tim / trả
 * một câu là ra khỏi danh sách.
 */
export type HoiThoaiCho = {
  id: number;
  projectId: number;
  khach: string;
  page: string | null;
  tinCuoi: string;
  tinCuoiAt: string;
  phutCho: number;
  /** Tài khoản CRM phụ trách (giao hoặc theo thẻ) — null khi chưa ai nhận hoặc người theo thẻ chưa có tài khoản. */
  chuUid: number | null;
  chuTen: string | null;
  chuaAiNhan: boolean;
};

export async function dsKhachDangCho(
  projectId: number,
  opt: { tuPhut: number; toiDaGio: number; gioiHan?: number },
): Promise<HoiThoaiCho[]> {
  // Người đã nghỉ (dang_lam = false) không còn nhận khách → hội thoại mang thẻ của họ tính "chưa ai nhận".
  const ds = (await docNhanSuBanHang(projectId)).filter((d) => d.dangLam);
  const r = await db.execute<{
    id: number;
    project_id: number;
    khach_ten: string | null;
    tin_cuoi: string | null;
    tin_cuoi_at: string;
    page: string | null;
    giao_uid: number | null;
    giao_ten: string | null;
    the_uid: number | null;
    the_ten: string | null;
  }>(sql`
    with ${cteMapThe(ds)}
    select c.id, c.project_id, c.khach_ten, c.tin_cuoi, c.tin_cuoi_at, ca.ten as page,
           c.assigned_to as giao_uid, u.display_name as giao_ten,
           (select mt.uid from unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")} limit 1) as the_uid,
           (select mt.ten from unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")} limit 1) as the_ten
    from conversations c
    left join channel_accounts ca on ca.id = c.channel_account_id
    left join users u on u.id = c.assigned_to
    where c.project_id = ${projectId} and c.tin_cuoi_tu_khach and c.spam_luc is null
      and c.tin_cuoi_at <= now() - make_interval(mins => ${opt.tuPhut})
      and c.tin_cuoi_at >= now() - make_interval(hours => ${opt.toiDaGio})
    order by c.tin_cuoi_at asc
    limit ${opt.gioiHan ?? 300}`);
  const bayGio = Date.now();
  return r.rows.map((x) => {
    const chuTen = x.giao_ten ?? x.the_ten;
    return {
      id: Number(x.id),
      projectId: Number(x.project_id),
      khach: x.khach_ten?.trim() || "Khách",
      page: x.page,
      tinCuoi: (x.tin_cuoi ?? "").replace(/\s+/g, " ").slice(0, 160),
      tinCuoiAt: new Date(x.tin_cuoi_at).toISOString(),
      phutCho: Math.max(0, Math.floor((bayGio - new Date(x.tin_cuoi_at).getTime()) / 60_000)),
      chuUid: x.giao_uid != null ? Number(x.giao_uid) : x.the_uid != null ? Number(x.the_uid) : null,
      chuTen,
      chuaAiNhan: chuTen == null,
    };
  });
}

/** KHÁCH SPAM (04/12/2026, migration 0135) — danh sách đã loại, mới loại trước, để khôi phục khi bấm nhầm. */
export type KhachSpam = { id: number; khach: string; page: string | null; tinCuoi: string; spamLuc: string; boiTen: string | null };

export async function dsKhachSpam(projectId: number, gioiHan = 100): Promise<KhachSpam[]> {
  const r = await db.execute<{ id: number; khach_ten: string | null; page: string | null; tin_cuoi: string | null; spam_luc: string; boi_ten: string | null }>(sql`
    select c.id, c.khach_ten, ca.ten as page, c.tin_cuoi, c.spam_luc, u.display_name as boi_ten
    from conversations c
    left join channel_accounts ca on ca.id = c.channel_account_id
    left join users u on u.id = c.spam_boi
    where c.project_id = ${projectId} and c.spam_luc is not null
    order by c.spam_luc desc
    limit ${gioiHan}`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    khach: x.khach_ten?.trim() || "Khách",
    page: x.page,
    tinCuoi: (x.tin_cuoi ?? "").replace(/\s+/g, " ").slice(0, 160),
    spamLuc: new Date(x.spam_luc).toISOString(),
    boiTen: x.boi_ten,
  }));
}

/** Đánh dấu / bỏ đánh dấu spam. Trả projectId của hội thoại (null = không có). */
export async function datKhachSpam(conversationId: number, spam: boolean, userId: number): Promise<number | null> {
  const r = await db.execute<{ project_id: number }>(
    spam
      ? sql`update conversations set spam_luc = now(), spam_boi = ${userId} where id = ${conversationId} returning project_id`
      : sql`update conversations set spam_luc = null, spam_boi = null where id = ${conversationId} returning project_id`,
  );
  return r.rows[0] ? Number(r.rows[0].project_id) : null;
}

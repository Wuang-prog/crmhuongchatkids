import "server-only";
import webpush from "web-push";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { pushDangKy, thongBaoCaiDat } from "@/db/schema";
import type { LoaiThongBao, NoiDungThongBao } from "@/lib/thong-bao/noi-dung";

/**
 * GỬI THÔNG BÁO ĐẨY (28/09/2026) — Web Push chuẩn, khoá VAPID ở .env máy chủ
 * (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT). Thiếu khoá → không gửi, không lỗi.
 *
 * Thiết bị trả 404/410 = người dùng đã gỡ app / tắt quyền → xoá đăng ký. Lỗi khác cộng dồn,
 * 20 lần liên tiếp thì xoá (máy mất hẳn).
 */
let daCauHinh: boolean | null = null;
export function coKhoaVapid(): boolean {
  if (daCauHinh !== null) return daCauHinh;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (daCauHinh = false);
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "https://crm.huongchatkids.com",
    pub,
    priv,
  );
  return (daCauHinh = true);
}

const COT_CAI_DAT = {
  tin_moi: thongBaoCaiDat.tinMoi,
  chia_khach: thongBaoCaiDat.chiaKhach,
  viec_hom_nay: thongBaoCaiDat.viecHomNay,
  hen_goi: thongBaoCaiDat.henGoi,
  don_hoan: thongBaoCaiDat.donHoan,
  don_moi: thongBaoCaiDat.donMoi,
} as const;

type DangKy = typeof pushDangKy.$inferSelect;

async function guiMotMay(dk: DangKy, noiDung: NoiDungThongBao): Promise<boolean> {
  try {
    await webpush.sendNotification(
      { endpoint: dk.endpoint, keys: { p256dh: dk.p256dh, auth: dk.auth } },
      JSON.stringify(noiDung),
      { TTL: 6 * 3600, urgency: "high" },
    );
    if (dk.loiLienTiep > 0 || !dk.guiOkLuc || Date.now() - dk.guiOkLuc.getTime() > 3600_000)
      await db
        .update(pushDangKy)
        .set({ guiOkLuc: new Date(), loiLienTiep: 0 })
        .where(eq(pushDangKy.id, dk.id));
    return true;
  } catch (e) {
    const ma = (e as { statusCode?: number }).statusCode;
    if (ma === 404 || ma === 410 || dk.loiLienTiep >= 19) {
      await db.delete(pushDangKy).where(eq(pushDangKy.id, dk.id));
    } else {
      await db
        .update(pushDangKy)
        .set({ loiLienTiep: sql`${pushDangKy.loiLienTiep} + 1` })
        .where(eq(pushDangKy.id, dk.id));
      console.error("[thong-bao] gửi lỗi", ma, (e as Error).message?.slice(0, 200));
    }
    return false;
  }
}

/**
 * Gửi cho từng người một nội dung riêng. `loai` = null → bỏ qua cài đặt (gửi thử).
 * Trả số thiết bị nhận thành công.
 */
export async function guiThongBao(
  ds: { userId: number; noiDung: NoiDungThongBao }[],
  loai: LoaiThongBao | null,
): Promise<number> {
  if (ds.length === 0 || !coKhoaVapid()) return 0;
  const ids = [...new Set(ds.map((d) => d.userId))];
  const where = loai
    ? and(
        inArray(pushDangKy.userId, ids),
        sql`coalesce(${COT_CAI_DAT[loai]}, true)`,
      )
    : inArray(pushDangKy.userId, ids);
  const may = await db
    .select({ dk: pushDangKy })
    .from(pushDangKy)
    .leftJoin(thongBaoCaiDat, eq(thongBaoCaiDat.userId, pushDangKy.userId))
    .where(where);
  const theoNguoi = new Map<number, DangKy[]>();
  for (const { dk } of may) theoNguoi.set(dk.userId, [...(theoNguoi.get(dk.userId) ?? []), dk]);

  const viec: (() => Promise<boolean>)[] = [];
  for (const d of ds)
    for (const dk of theoNguoi.get(d.userId) ?? []) viec.push(() => guiMotMay(dk, d.noiDung));
  let ok = 0;
  // 20 yêu cầu song song — dịch vụ đẩy của Apple/Google trả nhanh, nhưng đừng dội một lúc.
  for (let i = 0; i < viec.length; i += 20) {
    const kq = await Promise.all(viec.slice(i, i + 20).map((f) => f()));
    ok += kq.filter(Boolean).length;
  }
  return ok;
}

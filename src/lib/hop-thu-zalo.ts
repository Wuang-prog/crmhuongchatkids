import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  channelAccounts,
  conversationMessages,
  conversations,
} from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  ANH_ZALO_TOI_DA,
  guiAnhZaloApi,
  guiTinZalo,
  lamMoiToken,
  layHoiThoaiGanDay,
  layTinCuaKhach,
  taiAnhLenZalo,
} from "@/lib/zalo-oa";

// ════════════════════════════════════════════════════════════════════════════
// KÉO HỘI THOẠI ZALO OA VỀ CÙNG MỘT HỘP THƯ VỚI FACEBOOK.
//
// Mục tiêu chủ đặt 08/09/2026: nhân viên chat page Facebook và Zalo trên MỘT giao diện.
// Bảng `conversations`/`conversation_messages` vốn không gắn với Facebook, `kenh_chat` đã
// có sẵn `zalo_oa` — nên phần hiển thị, chia người phụ trách, nhãn, ghi chú, gán lead
// dùng lại được nguyên vẹn. Tệp này chỉ lo phần nói chuyện với API Zalo.
//
// KHÁC BIỆT PHẢI NHỚ so với Facebook:
//   • Token sống 1 GIỜ → mọi lối vào đều đi qua `tokenConHan()` để tự làm mới.
//   • Mỗi lần làm mới đổi luôn refresh_token → phải ghi đè cả hai, xem `luuToken()`.
//   • `listrecentchat` tối đa 10 hội thoại/lần → kéo theo nhiều lượt, không xin 50 như FB.
//   • Không có id hội thoại riêng: dùng `user_id` của khách làm `external_id`.
// ════════════════════════════════════════════════════════════════════════════

export type KetQuaZalo = {
  ok: boolean;
  oa: string;
  hoiThoaiMoi: number;
  hoiThoaiCapNhat: number;
  tinMoi: number;
  loi?: string;
};

function rong(oa: string, loi?: string): KetQuaZalo {
  return { ok: !loi, oa, hoiThoaiMoi: 0, hoiThoaiCapNhat: 0, tinMoi: 0, loi };
}

async function luuToken(
  id: number,
  accessToken: string,
  refreshToken: string,
  hetHan: number,
): Promise<void> {
  await db
    .update(channelAccounts)
    .set({
      tokenCipher: encryptSecret(accessToken),
      // Ghi đè refresh_token MỚI — cái cũ Zalo đã huỷ ngay khi làm mới.
      refreshCipher: encryptSecret(refreshToken),
      tokenHetHan: new Date(hetHan),
    })
    .where(eq(channelAccounts.id, id));
}

/**
 * Trả access_token CÒN HẠN của một OA, tự làm mới nếu sắp hết.
 *
 * Đây là cửa duy nhất để lấy token Zalo. Gọi thẳng `decryptSecret(tokenCipher)` như bên
 * Facebook sẽ chạy đúng trong 60 phút đầu rồi hỏng lặng lẽ mãi mãi.
 */
export async function tokenConHan(
  tk: typeof channelAccounts.$inferSelect,
): Promise<{ token: string } | { loi: string }> {
  const conHan =
    tk.tokenHetHan != null && tk.tokenHetHan.getTime() > Date.now();
  if (conHan && tk.tokenCipher) {
    try {
      return { token: decryptSecret(tk.tokenCipher) };
    } catch {
      return { loi: "token_hong" };
    }
  }

  if (!tk.refreshCipher) return { loi: "chua_co_refresh_token" };
  let refresh: string;
  try {
    refresh = decryptSecret(tk.refreshCipher);
  } catch {
    return { loi: "refresh_token_hong" };
  }

  const kq = await lamMoiToken(refresh);
  if ("loi" in kq) return { loi: `lam_moi_that_bai: ${kq.loi}` };
  await luuToken(tk.id, kq.token.accessToken, kq.token.refreshToken, kq.token.hetHan);
  return { token: kq.token.accessToken };
}

/**
 * Kéo hội thoại của MỘT OA về CRM.
 *
 * `soHoiThoai` là tổng muốn lấy; hàm tự chia thành nhiều lượt 10 cái vì Zalo chặn cứng
 * ở đó. Chỉ lấy phần VỎ + tin cuối; nội dung đầy đủ nạp khi có người mở hội thoại ra
 * (`keoTinZaloCuaHoiThoai`) — cùng cách đã dùng cho 69.000 hội thoại Facebook.
 */
export async function keoZaloMotOA(
  channelAccountId: number,
  soHoiThoai = 30,
): Promise<KetQuaZalo> {
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, channelAccountId),
  });
  if (!tk) return rong("?", "khong_thay_tai_khoan");
  if (tk.kenh !== "zalo_oa") return rong(tk.ten, "khong_phai_zalo");

  const t = await tokenConHan(tk);
  if ("loi" in t) return rong(tk.ten, t.loi);

  const kq = rong(tk.ten);
  for (let offset = 0; offset < soHoiThoai; offset += 10) {
    const r = await layHoiThoaiGanDay(t.token, offset, 10, tk.externalId);
    if ("loi" in r) return { ...kq, ok: false, loi: r.loi };
    if (r.ds.length === 0) break;

    for (const c of r.ds) {
      if (!c.khachId || c.khachId === tk.externalId) continue;
      const capNhat = {
        khachExternalId: c.khachId,
        khachTen: c.khachTen,
        tinCuoi: c.tinCuoi,
        tinCuoiAt: c.tinCuoiAt,
        ...(c.tinCuoiTuKhach === null ? {} : { tinCuoiTuKhach: c.tinCuoiTuKhach }),
      };
      const [ht] = await db
        .insert(conversations)
        .values({
          projectId: tk.projectId,
          channelAccountId: tk.id,
          // Zalo không có id hội thoại riêng — id khách chính là khoá.
          externalId: c.khachId,
          ...capNhat,
        })
        .onConflictDoUpdate({
          target: [conversations.channelAccountId, conversations.externalId],
          set: capNhat,
        })
        .returning({ id: conversations.id, taoLuc: conversations.createdAt });

      if (Date.now() - new Date(ht.taoLuc).getTime() < 10_000) kq.hoiThoaiMoi++;
      else kq.hoiThoaiCapNhat++;
    }
    if (r.ds.length < 10) break;
  }

  // LƯỚI ĐỠ (04/12/2026): webhook là đường DUY NHẤT nạp tin — hụt một lần (CRM đang khởi động lại khi deploy, Zalo
  // không gửi lại) là tin nằm im tới khi có người mở hội thoại. Hội thoại có tin cuối MỚI HƠN tin đã lưu → kéo ngay.
  const thieu = await db.execute<{ id: number }>(sql`
    select c.id from conversations c
    where c.channel_account_id = ${tk.id} and c.tin_cuoi_at > now() - interval '3 days'
      and c.tin_cuoi_at > coalesce(
        (select max(m.gui_luc) from conversation_messages m where m.conversation_id = c.id),
        'epoch'::timestamptz
      ) + interval '1 second'
    order by c.tin_cuoi_at desc
    limit 5
  `);
  for (const h of thieu.rows) {
    try {
      kq.tinMoi += await keoTinZaloCuaHoiThoai(h.id, 10);
    } catch (e) {
      console.error(`[keo zalo] bù tin hội thoại ${h.id}:`, e instanceof Error ? e.message : e);
    }
  }

  await db
    .update(channelAccounts)
    .set({ syncedAt: new Date() })
    .where(eq(channelAccounts.id, tk.id));
  return kq;
}

/** Nạp tin của một hội thoại Zalo theo yêu cầu — gọi khi người dùng mở nó ra xem. */
export async function keoTinZaloCuaHoiThoai(
  conversationId: number,
  soTin = 10,
): Promise<number> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht?.khachExternalId) return 0;
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk || tk.kenh !== "zalo_oa") return 0;

  const t = await tokenConHan(tk);
  if ("loi" in t) return 0;

  const r = await layTinCuaKhach(t.token, ht.khachExternalId, soTin);
  if ("loi" in r || r.ds.length === 0) return 0;

  const them = await db
    .insert(conversationMessages)
    .values(
      r.ds.map((m) => ({
        conversationId,
        externalId: m.id,
        tuKhach: m.tuKhach,
        noiDung: m.noiDung,
        dinhKem: m.dinhKem,
        guiLuc: m.guiLuc,
      })),
    )
    .onConflictDoUpdate({
      target: conversationMessages.externalId,
      // Chỉ số UNIQUE là PARTIAL — phải khai đúng vị ngữ, nếu không Postgres từ chối
      // CẢ MẺ (đúng lỗi đã dính bên Facebook 26/08/2026).
      targetWhere: sql`${conversationMessages.externalId} is not null`,
      // Chiều tin theo Zalo là chuẩn — tự sửa tin đã lưu sai chiều (lỗi đọc `src` ngược, sửa 02/12/2026).
      // + đính kèm (ảnh khách gửi trước 02/12/2026 lưu thành tin trống — tự bù khi kéo lại).
      set: { tuKhach: sql`excluded.tu_khach`, dinhKem: sql`excluded.dinh_kem`, noiDung: sql`excluded.noi_dung` },
      setWhere: sql`${conversationMessages.tuKhach} is distinct from excluded.tu_khach or (${conversationMessages.dinhKem} is null and excluded.dinh_kem is not null)`,
    })
    .returning({ id: conversationMessages.id, moi: sql<boolean>`(xmax = 0)` });

  const moiNhat = r.ds[0];
  if (moiNhat) {
    await db
      .update(conversations)
      .set({
        tinCuoiTuKhach: moiNhat.tuKhach,
        ...(ht.tinCuoi ? {} : { tinCuoi: moiNhat.noiDung?.slice(0, 500) ?? null }),
      })
      .where(eq(conversations.id, conversationId));
  }
  return them.filter((x) => x.moi).length;
}

/** Kéo cho mọi OA Zalo đang bật — cron gọi cùng lượt với Facebook. */
export async function keoZaloTatCa(soHoiThoai = 30): Promise<KetQuaZalo[]> {
  const ds = await db.query.channelAccounts.findMany({
    where: and(
      eq(channelAccounts.active, true),
      eq(channelAccounts.kenh, "zalo_oa"),
      eq(channelAccounts.nhaCungCap, "truc_tiep"),
    ),
  });
  const ra: KetQuaZalo[] = [];
  for (const tk of ds) {
    try {
      ra.push(await keoZaloMotOA(tk.id, soHoiThoai));
    } catch (e) {
      ra.push(rong(tk.ten, e instanceof Error ? e.message : "loi_khong_ro"));
    }
  }
  return ra;
}

/** Gửi tin trả lời qua Zalo OA và lưu lại vào CRM để hiện ngay. */
export async function traLoiZalo(
  conversationId: number,
  vanBan: string,
  userId: number,
): Promise<{ ok: true } | { ok: false; loi: string }> {
  const text = vanBan.trim();
  if (!text) return { ok: false, loi: "tin_rong" };

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht?.khachExternalId) return { ok: false, loi: "khong_biet_nguoi_nhan" };
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk) return { ok: false, loi: "khong_thay_oa" };

  const t = await tokenConHan(tk);
  if ("loi" in t) return { ok: false, loi: t.loi };

  const kq = await guiTinZalo(t.token, ht.khachExternalId, text);
  if (!kq.ok) return { ok: false, loi: kq.loi };

  await db
    .insert(conversationMessages)
    .values({
      conversationId,
      externalId: kq.messageId || null,
      tuKhach: false,
      noiDung: text,
      guiBoi: userId,
      guiLuc: new Date(),
    })
    .onConflictDoNothing({
      target: conversationMessages.externalId,
      where: sql`${conversationMessages.externalId} is not null`,
    });
  await db
    .update(conversations)
    .set({
      tinCuoi: text.slice(0, 500),
      tinCuoiAt: new Date(),
      soTinChuaDoc: 0,
      tinCuoiTuKhach: false,
    })
    .where(eq(conversations.id, conversationId));

  return { ok: true };
}

/**
 * Gửi ảnh từ CRM cho khách Zalo (02/12/2026). Ảnh được nén về JPEG ≤ 1MB (giới hạn của Zalo), gửi lần lượt từng ảnh
 * đúng thứ tự, rồi kéo lại 10 tin gần nhất để ảnh vừa gửi hiện trong khung chat bằng link ảnh của Zalo.
 */
export async function guiAnhZalo(
  conversationId: number,
  tep: File[],
  userId: number,
): Promise<{ ok: true } | { ok: false; loi: string }> {
  const ht = await db.query.conversations.findFirst({ where: eq(conversations.id, conversationId) });
  if (!ht?.khachExternalId) return { ok: false, loi: "khong_biet_nguoi_nhan" };
  const tk = await db.query.channelAccounts.findFirst({ where: eq(channelAccounts.id, ht.channelAccountId) });
  if (!tk || tk.kenh !== "zalo_oa") return { ok: false, loi: "khong_thay_oa" };
  const t = await tokenConHan(tk);
  if ("loi" in t) return { ok: false, loi: t.loi };

  const sharp = (await import("sharp")).default;
  for (const [i, f] of tep.entries()) {
    let buf: Buffer | null = null;
    // Nén dần tới khi ≤ 1MB: cạnh dài 2048 → 1600 → 1280, chất lượng 85 → 70.
    for (const [canh, cl] of [[2048, 85], [1600, 80], [1280, 75], [1024, 70]] as const) {
      buf = await sharp(Buffer.from(await f.arrayBuffer()))
        .rotate()
        .resize({ width: canh, height: canh, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: cl, mozjpeg: true })
        .toBuffer();
      if (buf.length <= ANH_ZALO_TOI_DA) break;
    }
    if (!buf || buf.length > ANH_ZALO_TOI_DA) return { ok: false, loi: "anh_qua_lon" };
    const len = await taiAnhLenZalo(t.token, new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer), `anh-${i + 1}.jpg`);
    if (!len.ok) return { ok: false, loi: len.loi };
    const kq = await guiAnhZaloApi(t.token, ht.khachExternalId, len.id);
    if (!kq.ok) return { ok: false, loi: kq.loi };
    await db
      .insert(conversationMessages)
      .values({
        conversationId,
        externalId: kq.messageId || null,
        tuKhach: false,
        noiDung: null,
        guiBoi: userId,
        guiLuc: new Date(),
      })
      .onConflictDoNothing({
        target: conversationMessages.externalId,
        where: sql`${conversationMessages.externalId} is not null`,
      });
  }
  await db
    .update(conversations)
    .set({ tinCuoi: tep.length > 1 ? `[${tep.length} Photos]` : "[Photo]", tinCuoiAt: new Date(), soTinChuaDoc: 0, tinCuoiTuKhach: false })
    .where(eq(conversations.id, conversationId));
  // Lấy link ảnh Zalo cho tin vừa gửi (upsert bù dinh_kem theo message_id).
  await keoTinZaloCuaHoiThoai(conversationId, 10).catch(() => 0);
  return { ok: true };
}

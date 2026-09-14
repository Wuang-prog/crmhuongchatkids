import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  channelAccounts,
  conversationMessages,
  conversations,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { guiTin, layHoiThoai, layTin } from "@/lib/pancake";
import { leads } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import { inArray } from "drizzle-orm";

// ════════════════════════════════════════════════════════════════════════════
// KÉO HỘI THOẠI TỪ PANCAKE VỀ CÙNG MỘT HỘP THƯ.
//
// Sếp quyết 14/09/2026: tạm không dùng API Facebook, nối page qua Pancake. Bảng
// `conversations`/`conversation_messages` vốn không gắn nền tảng, nên chia người phụ
// trách, "khách đang chờ", nhãn, ghi chú, gán lead dùng lại nguyên vẹn.
//
// GHÉP VỚI LỊCH SỬ CŨ — điểm mấu chốt để không mất 69.347 hội thoại đã có:
//   API Facebook đặt id hội thoại là `t_xxx`, còn Pancake dùng CHÍNH PSID của khách. Hai
//   id khác nhau cho cùng một cuộc trò chuyện. Nhưng CRM đã lưu PSID vào
//   `khach_external_id` từ trước — nên khi Pancake trả về một hội thoại, tìm theo
//   (channel, khach_external_id) trước; thấy thì ĐỔI `external_id` sang id Pancake và
//   cập nhật, không thấy mới tạo. Nhãn, ghi chú, người phụ trách bám theo id nội bộ, nên
//   giữ nguyên hết.
// ════════════════════════════════════════════════════════════════════════════

export type KetQuaPancake = {
  ok: boolean;
  page: string;
  hoiThoaiMoi: number;
  hoiThoaiGhep: number;
  hoiThoaiCapNhat: number;
  loi?: string;
};

function rong(page: string, loi?: string): KetQuaPancake {
  return { ok: !loi, page, hoiThoaiMoi: 0, hoiThoaiGhep: 0, hoiThoaiCapNhat: 0, loi };
}

function tokenCua(tk: typeof channelAccounts.$inferSelect): string | null {
  if (!tk.tokenCipher) return null;
  try {
    return decryptSecret(tk.tokenCipher);
  } catch {
    return null;
  }
}

/**
 * Kéo hội thoại của MỘT page Pancake. `soTrang` × 60 hội thoại mỗi lượt.
 * Lấy phần vỏ + tin cuối + ai nói câu cuối; nội dung đầy đủ nạp khi có người mở ra.
 */
export async function keoPancakeMotPage(
  channelAccountId: number,
  soTrang = 1,
): Promise<KetQuaPancake> {
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, channelAccountId),
  });
  if (!tk) return rong("?", "khong_thay_tai_khoan");
  if (tk.nhaCungCap !== "pancake") return rong(tk.ten, "khong_phai_pancake");
  const token = tokenCua(tk);
  if (!token) return rong(tk.ten, "chua_co_token");

  const kq = rong(tk.ten);
  let cuoi: string | undefined;

  for (let trang = 0; trang < soTrang; trang++) {
    const r = await layHoiThoai(token, tk.externalId, { lastConversationId: cuoi });
    if ("loi" in r) return { ...kq, ok: false, loi: r.loi };
    if (r.ds.length === 0) break;

    for (const c of r.ds) {
      if (!c.id) continue;
      // GẮN LEAD THEO SĐT PANCAKE ĐÃ BẮT — không cần đọc nội dung tin. Đo 14/09: kéo
      // bằng API Facebook chỉ gắn được 13/69.384 hội thoại vì phải dò số trong tin.
      const leadId = await doLeadTheoSdt(tk.projectId, c.soDienThoai);
      const capNhat = {
        ...(leadId ? { leadId } : {}),
        ...(c.quangCaoIds.length ? { quangCaoIds: c.quangCaoIds } : {}),
        khachExternalId: c.khachId,
        khachTen: c.khachTen,
        tinCuoi: c.tinCuoi,
        tinCuoiAt: c.tinCuoiAt,
        soTinChuaDoc: c.chuaDoc ? 1 : 0,
        soTinNenTang: c.soTin,
        ...(c.tinCuoiTuKhach === null ? {} : { tinCuoiTuKhach: c.tinCuoiTuKhach }),
        // Nhãn bên Pancake ghi đè nhãn CRM? KHÔNG — chỉ điền khi CRM chưa có, để công
        // sale đã dán nhãn trong CRM không bị Pancake xoá.
      };

      // 1) Đã có đúng id Pancake này → cập nhật.
      const daCo = await db.query.conversations.findFirst({
        where: and(
          eq(conversations.channelAccountId, tk.id),
          eq(conversations.externalId, c.id),
        ),
        columns: { id: true, nhan: true },
      });
      if (daCo) {
        await db
          .update(conversations)
          .set({
            ...capNhat,
            ...(!daCo.nhan?.length && c.nhan.length ? { nhan: c.nhan } : {}),
          })
          .where(eq(conversations.id, daCo.id));
        kq.hoiThoaiCapNhat++;
        continue;
      }

      // 2) Chưa có id Pancake, nhưng có hội thoại CŨ (kéo bằng API Facebook) của đúng
      //    khách này → GHÉP: đổi external_id, giữ nguyên mọi thứ khác.
      if (c.khachId) {
        const cu = await db.query.conversations.findFirst({
          where: and(
            eq(conversations.channelAccountId, tk.id),
            eq(conversations.khachExternalId, c.khachId),
          ),
          columns: { id: true, nhan: true },
        });
        if (cu) {
          await db
            .update(conversations)
            .set({
              externalId: c.id,
              ...capNhat,
              ...(!cu.nhan?.length && c.nhan.length ? { nhan: c.nhan } : {}),
            })
            .where(eq(conversations.id, cu.id));
          kq.hoiThoaiGhep++;
          continue;
        }
      }

      // 3) Khách hoàn toàn mới.
      await db.insert(conversations).values({
        projectId: tk.projectId,
        channelAccountId: tk.id,
        externalId: c.id,
        ...capNhat,
        ...(c.nhan.length ? { nhan: c.nhan } : {}),
      });
      kq.hoiThoaiMoi++;
    }

    cuoi = r.ds[r.ds.length - 1].id;
    if (r.ds.length < 60) break;
  }

  await db
    .update(channelAccounts)
    .set({ syncedAt: new Date() })
    .where(eq(channelAccounts.id, tk.id));
  return kq;
}

/** Nạp tin của một hội thoại Pancake theo yêu cầu — khi người dùng mở nó ra. */
export async function keoTinPancakeCuaHoiThoai(
  conversationId: number,
): Promise<number> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return 0;
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk || tk.nhaCungCap !== "pancake") return 0;
  const token = tokenCua(tk);
  if (!token) return 0;

  const r = await layTin(token, tk.externalId, ht.externalId);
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
    .onConflictDoNothing({
      target: conversationMessages.externalId,
      // Chỉ số UNIQUE là PARTIAL — phải khai đúng vị ngữ (bài học 26/08/2026).
      where: sql`${conversationMessages.externalId} is not null`,
    })
    .returning({ id: conversationMessages.id });

  const moiNhat = r.ds[0];
  await db
    .update(conversations)
    .set({
      tinCuoiTuKhach: moiNhat.tuKhach,
      ...(ht.tinCuoi ? {} : { tinCuoi: moiNhat.noiDung?.slice(0, 500) ?? null }),
      ...(ht.khachTen || !r.khachTen ? {} : { khachTen: r.khachTen }),
    })
    .where(eq(conversations.id, conversationId));
  return them.length;
}

/**
 * KÉO ĐỦ TIN của một hội thoại — lật từng trang 30 tin về quá khứ cho tới khi gặp tin
 * CRM đã có (hoặc hết). Trả số tin mới lưu.
 *
 * Vì sao không dừng ở "nạp khi mở": Pancake chỉ giữ tin 7 NGÀY. Hội thoại không ai mở
 * trong 7 ngày là mất cả hai đầu. CRM phải là nơi giữ lâu dài, nên tin phải về TRƯỚC
 * khi Pancake xoá — cron gọi hàm này cho mọi hội thoại có hoạt động mới.
 *
 * `tranTrang` chặn một hội thoại khách quen vài nghìn tin không ngốn cả lượt cron; phần
 * còn thiếu để lượt sau (mốc `tin_dong_bo_luc` chưa cập nhật nên nó vẫn được ưu tiên).
 */
export async function dongBoDuTinPancake(
  conversationId: number,
  tranTrang = 5,
): Promise<{ tinMoi: number; du: boolean }> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return { tinMoi: 0, du: true };
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk || tk.nhaCungCap !== "pancake") return { tinMoi: 0, du: true };
  const token = tokenCua(tk);
  if (!token) return { tinMoi: 0, du: false };

  // Hội thoại ghép từ API Facebook cũ nhưng chưa được Pancake kéo lại: id còn là `t_xxx`.
  const idPancake = ht.externalId.startsWith("t_")
    ? (ht.khachExternalId ?? ht.externalId)
    : ht.externalId;

  let tinMoi = 0;
  let du = false;
  let currentCount: number | undefined;
  for (let trang = 0; trang < tranTrang; trang++) {
    const r = await layTin(token, tk.externalId, idPancake, currentCount);
    if ("loi" in r) break;
    if (r.ds.length === 0) {
      du = true;
      break;
    }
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
      .onConflictDoNothing({
        target: conversationMessages.externalId,
        where: sql`${conversationMessages.externalId} is not null`,
      })
      .returning({ id: conversationMessages.id });
    tinMoi += them.length;
    // Trang này có tin đã lưu từ trước → phần cũ hơn chắc chắn đã có. Dừng.
    if (them.length < r.ds.length || r.ds.length < 30) {
      du = true;
      break;
    }
    currentCount = (currentCount ?? 0) + r.ds.length;
  }

  if (du) {
    await db
      .update(conversations)
      .set({ tinDongBoLuc: ht.tinCuoiAt ?? new Date() })
      .where(eq(conversations.id, conversationId));
  }
  return { tinMoi, du };
}

/**
 * Mỗi lượt cron: chọn những hội thoại Pancake CÒN THIẾU TIN (có hoạt động mới hơn mốc
 * đã đồng bộ). Xếp CŨ NHẤT trước — cái đó gần hạn xoá 7 ngày nhất, phải cứu trước.
 */
export async function dongBoTinConThieu(soHoiThoai = 20): Promise<{
  hoiThoai: number;
  tinMoi: number;
}> {
  const ds = await db
    .select({ id: conversations.id })
    .from(conversations)
    .innerJoin(channelAccounts, eq(channelAccounts.id, conversations.channelAccountId))
    .where(
      and(
        eq(channelAccounts.active, true),
        eq(channelAccounts.nhaCungCap, "pancake"),
        sql`${conversations.tinCuoiAt} is not null`,
        sql`(${conversations.tinDongBoLuc} is null or ${conversations.tinCuoiAt} > ${conversations.tinDongBoLuc})`,
        // Quá 7 ngày thì Pancake đã xoá — gọi nữa chỉ tốn lượt, bỏ qua.
        sql`${conversations.tinCuoiAt} > now() - interval '7 days'`,
      ),
    )
    // Cũ nhất trước: gần hạn xoá nhất.
    .orderBy(conversations.tinCuoiAt)
    .limit(soHoiThoai);

  let tinMoi = 0;
  // 4 hội thoại cùng lúc — mỗi cái tới 5 trang; đủ nhanh mà không dồn Pancake.
  let i = 0;
  const worker = async () => {
    for (;;) {
      const k = i++;
      if (k >= ds.length) return;
      try {
        tinMoi += (await dongBoDuTinPancake(ds[k].id)).tinMoi;
      } catch {
        // một hội thoại lỗi không được chặn các hội thoại khác
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, ds.length) }, worker));
  return { hoiThoai: ds.length, tinMoi };
}

/** Lead cùng job khớp một trong các SĐT Pancake đưa về. Không có thì null. */
async function doLeadTheoSdt(
  projectId: number,
  sdt: string[],
): Promise<number | null> {
  const chuan = [...new Set(sdt.map((p) => normalizePhone(p)).filter((p) => p.length >= 9))];
  if (chuan.length === 0) return null;
  const r = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.projectId, projectId), inArray(leads.phone, chuan)))
    .limit(1);
  return r[0]?.id ?? null;
}

/** Kéo cho mọi page nối qua Pancake — cron gọi cùng lượt với Facebook/Zalo. */
export async function keoPancakeTatCa(soTrang = 1): Promise<KetQuaPancake[]> {
  const ds = await db.query.channelAccounts.findMany({
    where: and(
      eq(channelAccounts.active, true),
      eq(channelAccounts.nhaCungCap, "pancake"),
    ),
    orderBy: (t, { sql: s }) => s`${t.syncedAt} asc nulls first`,
    limit: 40,
  });
  // Song song có trần — cùng lý do với Facebook: 100 job chạy tuần tự là quá giờ cron.
  const ra: KetQuaPancake[] = new Array(ds.length);
  let i = 0;
  const worker = async () => {
    for (;;) {
      const k = i++;
      if (k >= ds.length) return;
      try {
        ra[k] = await keoPancakeMotPage(ds[k].id, soTrang);
      } catch (e) {
        ra[k] = rong(ds[k].ten, e instanceof Error ? e.message : "loi_khong_ro");
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, ds.length) }, worker));
  return ra;
}

/** Trả lời khách qua Pancake và lưu vào CRM để hiện ngay. */
export async function traLoiPancake(
  conversationId: number,
  vanBan: string,
  userId: number,
): Promise<{ ok: true } | { ok: false; loi: string }> {
  const text = vanBan.trim();
  if (!text) return { ok: false, loi: "tin_rong" };

  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return { ok: false, loi: "khong_thay_hoi_thoai" };
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk) return { ok: false, loi: "khong_thay_page" };
  const token = tokenCua(tk);
  if (!token) return { ok: false, loi: "page_chua_co_token" };

  // Hội thoại ghép từ API Facebook cũ nhưng CHƯA được Pancake kéo lại lần nào thì
  // external_id còn là `t_xxx` — Pancake không hiểu. Dùng PSID của khách thay thế (với
  // inbox, Pancake dùng đúng PSID làm id hội thoại).
  const idPancake = ht.externalId.startsWith("t_")
    ? (ht.khachExternalId ?? ht.externalId)
    : ht.externalId;

  const kq = await guiTin(token, tk.externalId, idPancake, text);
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

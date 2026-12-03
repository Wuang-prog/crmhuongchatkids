import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  channelAccounts,
  conversationMessages,
  conversations,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import {
  doiThePancake,
  guiAnh,
  guiTin,
  taiAnhPancake,
  layHoiThoai,
  layThePage,
  layTin,
  pancakeDangBiHan,
  type HoiThoaiPancake,
  type TinPancake,
} from "@/lib/pancake";
import { leadActivities, leads } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";
import { isValidVnPhone } from "@/lib/lead-quality";
import { isWholesalePhone } from "@/lib/wholesale";
import { khoaThe } from "@/lib/mau-the";
import { timHoSoChinh } from "@/lib/mot-sdt";
import { raKhoLoaiNeuCo } from "@/lib/kho-loai";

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

/**
 * Id hội thoại theo cách Pancake gọi. Đo thật 15/09/2026: inbox = `"<page_id>_<PSID>"`,
 * PSID trần bị "conversation_id not found". Hội thoại cũ ghép từ API Facebook còn id
 * `t_xxx` thì dựng theo dạng này từ PSID đã lưu (`khach_external_id`); hội thoại đã được
 * Pancake kéo qua thì `external_id` đã là id Pancake, dùng nguyên.
 */
export function idPancakeCua(
  externalId: string,
  khachExternalId: string | null,
  pageId: string,
): string {
  if (!externalId.startsWith("t_")) return externalId;
  if (khachExternalId && !khachExternalId.includes("_"))
    return `${pageId}_${khachExternalId}`;
  return khachExternalId ?? externalId;
}

export type KetQuaPancake = {
  ok: boolean;
  page: string;
  hoiThoaiMoi: number;
  hoiThoaiGhep: number;
  hoiThoaiCapNhat: number;
  loi?: string;
};

function rong(page: string, loi?: string): KetQuaPancake {
  return {
    ok: !loi,
    page,
    hoiThoaiMoi: 0,
    hoiThoaiGhep: 0,
    hoiThoaiCapNhat: 0,
    loi,
  };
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
 * Lưu MỘT hội thoại Pancake vào CRM: cập nhật nếu đã có id, GHÉP nếu trùng PSID khách
 * (lịch sử kéo bằng API Facebook), còn không thì tạo mới. Dùng chung cho kéo nóng và
 * kéo lịch sử.
 */
async function luuHoiThoaiPancake(
  tk: typeof channelAccounts.$inferSelect,
  c: HoiThoaiPancake,
  kq: KetQuaPancake,
): Promise<void> {
  if (!c.id) return;
  // GẮN LEAD THEO SĐT PANCAKE ĐÃ BẮT — không cần đọc nội dung tin. Đo 14/09: kéo
  // bằng API Facebook chỉ gắn được 13/69.384 hội thoại vì phải dò số trong tin.
  const leadId =
    (await doLeadTheoSdt(tk.projectId, c.soDienThoai)) ??
    (await taoLeadTuPage(tk, c));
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
  };
  // THẺ HAI CHIỀU (28/09/2026). Trước đây thẻ Pancake chỉ được điền khi CRM còn trống —
  // gắn/gỡ trên Pancake sau đó không bao giờ về CRM. Nay thẻ CRM gắn cũng đẩy sang Pancake
  // (dayThePancake), nên Pancake là nơi giữ ĐÚNG bộ thẻ-Pancake: phần thẻ có trên Pancake
  // lấy theo Pancake, phần nhãn chỉ CRM có (Quan tâm, Boom hàng…) giữ nguyên.
  const bangThe = await napThePancake(tk.projectId);
  const gopThe = (crm: string[] | null): string[] | undefined => {
    if (!c.coThe) return undefined;
    // Không đọc được danh sách thẻ của page → không biết thẻ nào là của Pancake, giữ
    // cách cũ: chỉ điền khi CRM trống.
    if (!bangThe.idThe[tk.externalId]) {
      return !crm?.length && c.nhan.length ? c.nhan : undefined;
    }
    const cuaPage = bangThe.idThe[tk.externalId];
    const giu = (crm ?? []).filter((t) => !(khoaThe(t) in cuaPage));
    const moi = [...giu];
    const da = new Set(moi.map(khoaThe));
    for (const t of c.nhan) {
      if (!da.has(khoaThe(t))) {
        da.add(khoaThe(t));
        moi.push(t);
      }
    }
    const cu = crm ?? [];
    const giongNhau =
      cu.length === moi.length && cu.every((t, i) => khoaThe(t) === khoaThe(moi[i]));
    return giongNhau ? undefined : moi.slice(0, 12);
  };

  // 1) Đã có đúng id Pancake này → cập nhật.
  const daCo = await db.query.conversations.findFirst({
    where: and(
      eq(conversations.channelAccountId, tk.id),
      eq(conversations.externalId, c.id),
    ),
    columns: {
      id: true,
      nhan: true,
      leadId: true,
      quangCaoIds: true,
      khachExternalId: true,
      khachTen: true,
      tinCuoi: true,
      tinCuoiAt: true,
      soTinChuaDoc: true,
      soTinNenTang: true,
      tinCuoiTuKhach: true,
    },
  });
  if (daCo) {
    const theMoi = gopThe(daCo.nhan);
    // 02/10/2026 — CHỈ GHI KHI CÓ ĐỔI. Mỗi lượt kéo đọc lại hội thoại cả ngày (gối 24h cho
    // chắc) → trước đây ~100 dòng bị ghi lại y nguyên mỗi 2 phút (~72.000 lần/ngày): bảng
    // phình, autovacuum không kịp, đếm hộp thư chậm (đo 01/10: 109 ms, 172k heap fetch).
    const ngay = (d: Date | null | undefined) => (d ? new Date(d).getTime() : null);
    const khongDoi =
      !theMoi &&
      (capNhat.leadId == null || capNhat.leadId === daCo.leadId) &&
      (capNhat.quangCaoIds == null ||
        JSON.stringify(capNhat.quangCaoIds) === JSON.stringify(daCo.quangCaoIds ?? [])) &&
      capNhat.khachExternalId === daCo.khachExternalId &&
      capNhat.khachTen === daCo.khachTen &&
      capNhat.tinCuoi === daCo.tinCuoi &&
      ngay(capNhat.tinCuoiAt) === ngay(daCo.tinCuoiAt) &&
      capNhat.soTinChuaDoc === daCo.soTinChuaDoc &&
      capNhat.soTinNenTang === daCo.soTinNenTang &&
      (capNhat.tinCuoiTuKhach === undefined || capNhat.tinCuoiTuKhach === daCo.tinCuoiTuKhach);
    if (khongDoi) return;
    // Khách nhắn lại SAU lúc bị chuyển kho loại → tự ra khỏi kho (lib/kho-loai.ts).
    if (capNhat.tinCuoiTuKhach === true && (capNhat.leadId ?? daCo.leadId))
      await raKhoLoaiNeuCo((capNhat.leadId ?? daCo.leadId)!, capNhat.tinCuoiAt, `khách nhắn page "${tk.ten}"`);
    await db
      .update(conversations)
      .set({
        ...capNhat,
        ...(theMoi ? { nhan: theMoi } : {}),
      })
      .where(eq(conversations.id, daCo.id));
    kq.hoiThoaiCapNhat++;
    return;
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
          ...(gopThe(cu.nhan) ? { nhan: gopThe(cu.nhan) } : {}),
        })
        .where(eq(conversations.id, cu.id));
      kq.hoiThoaiGhep++;
      return;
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

/**
 * LỖI KÉO GẦN NHẤT của từng page (28/09/2026) — trong bộ nhớ tiến trình (app chạy một
 * tiến trình, cron gọi vào đúng nó). Màn Kênh chat đọc để nói ĐÚNG lý do + cách sửa thay
 * vì chỉ "132 phút chưa kéo được" (sự cố 28/09: Pancake làm mới khoá page Kids 15:08,
 * CRM im lặng 2 tiếng). Kéo được lại thì xoá.
 */
// Đặt trên globalThis: Next đóng gói route cron và trang thành HAI bản module riêng —
// Map thường thì cron ghi một nơi, trang đọc một nơi (đo 28/09: trang không thấy lỗi).
const g = globalThis as { __loiKeoPage?: Map<number, { loi: string; luc: Date }> };
export const loiKeoPage = (g.__loiKeoPage ??= new Map<number, { loi: string; luc: Date }>());

/** Lỗi này nghĩa là KHOÁ PAGE hỏng → phải nối lại (không phải Pancake chập chờn). */
export function laLoiKhoaPage(loi: string | null | undefined): boolean {
  return /access_token|token|unauthori[sz]ed|invalid|expired|renewed|permission|403|401/i.test(loi ?? "");
}

/**
 * KÉO NÓNG hội thoại của MỘT page Pancake — phần vừa có hoạt động. `soTrang` × 60.
 * Cửa sổ: từ (lần kéo trước − 1 ngày) tới giờ; page mới nối thì 7 ngày. Phần cũ hơn do
 * `keoLichSuPancake` lấp dần. Nội dung tin đầy đủ: `dongBoTinConThieu` kéo về sau.
 */
export async function keoPancakeMotPage(
  channelAccountId: number,
  soTrang = 3,
): Promise<KetQuaPancake> {
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, channelAccountId),
  });
  if (!tk) return rong("?", "khong_thay_tai_khoan");
  if (tk.nhaCungCap !== "pancake") return rong(tk.ten, "khong_phai_pancake");
  const token = tokenCua(tk);
  if (!token) return rong(tk.ten, "chua_co_token");

  const kq = rong(tk.ten);
  const bayGio = Math.floor(Date.now() / 1000);
  const since = tk.syncedAt
    ? Math.floor(tk.syncedAt.getTime() / 1000) - 86400
    : bayGio - 7 * 86400;
  let cuoi: string | undefined;

  for (let trang = 0; trang < soTrang; trang++) {
    const r = await layHoiThoai(token, tk.externalId, {
      since,
      until: bayGio,
      lastConversationId: cuoi,
    });
    if ("loi" in r) {
      loiKeoPage.set(tk.id, { loi: r.loi, luc: new Date() });
      return { ...kq, ok: false, loi: r.loi };
    }
    for (const c of r.ds) await luuHoiThoaiPancake(tk, c, kq);
    if (!r.conNua || !r.cuoiId) break;
    cuoi = r.cuoiId;
  }

  await db
    .update(channelAccounts)
    .set({ syncedAt: new Date() })
    .where(eq(channelAccounts.id, tk.id));
  loiKeoPage.delete(tk.id);
  return kq;
}

/**
 * KÉO LỊCH SỬ TOÀN BỘ hộp thư Pancake về CRM (sếp 15/09/2026: "nạp toàn bộ tin nhắn vào
 * dự án và phải lưu lại, không được hạn chế 7 ngày như Pancake").
 *
 * Pancake chỉ cho cửa sổ ≤ 90 ngày mỗi lần hỏi, nên lật NGƯỢC về quá khứ từng cửa sổ
 * 90 ngày, trong cửa sổ lật từng trang 60 bằng `last_conversation_id`. Con trỏ lưu ở
 * `backfill_cursor` (JSON {until, last, trong}) để cron mỗi phút làm tiếp vài trang, không
 * cần nhớ trong bộ nhớ. Xong khi chạm mốc sàn hoặc 4 cửa sổ liền (1 năm) không có gì.
 * Vỏ hội thoại về trước; tin đầy đủ do `dongBoTinConThieu` kéo theo sau (mới nhất trước).
 */
const PANCAKE_LICH_SU_SAN = Math.floor(Date.UTC(2018, 0, 1) / 1000);
type ConTroLichSu = { until: number; last: string | null; trong: number };

export async function keoLichSuPancake(
  soPage = 10,
  soTrangMoiPage = 3,
  nganSachMs = 60_000,
): Promise<(KetQuaPancake & { quet: number; xong: boolean })[]> {
  const hetHan = Date.now() + nganSachMs;
  const ds = await db.query.channelAccounts.findMany({
    where: and(
      eq(channelAccounts.active, true),
      eq(channelAccounts.nhaCungCap, "pancake"),
      eq(channelAccounts.backfillXong, false),
    ),
    orderBy: (t, { asc }) => asc(t.backfillDaQuet),
    limit: soPage,
  });
  const ra: (KetQuaPancake & { quet: number; xong: boolean })[] = [];
  for (const tk of ds) {
    const token = tokenCua(tk);
    if (!token) {
      ra.push({ ...rong(tk.ten, "chua_co_token"), quet: 0, xong: false });
      continue;
    }
    let conTro: ConTroLichSu;
    try {
      conTro = tk.backfillCursor
        ? (JSON.parse(tk.backfillCursor) as ConTroLichSu)
        : { until: Math.floor(Date.now() / 1000), last: null, trong: 0 };
    } catch {
      conTro = { until: Math.floor(Date.now() / 1000), last: null, trong: 0 };
    }
    const kq = { ...rong(tk.ten), quet: 0, xong: false };
    for (let trang = 0; trang < soTrangMoiPage; trang++) {
      if (Date.now() > hetHan || pancakeDangBiHan() > 0) break;
      const since = conTro.until - 90 * 86400;
      const r = await layHoiThoai(token, tk.externalId, {
        since,
        until: conTro.until,
        lastConversationId: conTro.last ?? undefined,
      });
      if ("loi" in r) {
        kq.ok = false;
        kq.loi = r.loi;
        break;
      }
      for (const c of r.ds) await luuHoiThoaiPancake(tk, c, kq);
      kq.quet += r.ds.length;
      if (!r.conNua || !r.cuoiId) {
        // Hết cửa sổ này (tính theo danh sách THÔ, không phải sau lọc INBOX) → lùi 90
        // ngày. Đếm cửa sổ trống liên tiếp để biết khi nào dừng.
        conTro = {
          until: since,
          last: null,
          trong: !r.cuoiId && conTro.last === null ? conTro.trong + 1 : 0,
        };
        if (conTro.until < PANCAKE_LICH_SU_SAN || conTro.trong >= 4) {
          kq.xong = true;
          break;
        }
      } else {
        conTro = { ...conTro, last: r.cuoiId, trong: 0 };
      }
    }
    await db
      .update(channelAccounts)
      .set({
        backfillCursor: JSON.stringify(conTro),
        backfillDaQuet: tk.backfillDaQuet + kq.quet,
        ...(kq.xong ? { backfillXong: true } : {}),
      })
      .where(eq(channelAccounts.id, tk.id));
    ra.push(kq);
  }
  return ra;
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

  const r = await layTin(
    token,
    tk.externalId,
    idPancakeCua(ht.externalId, ht.khachExternalId, tk.externalId),
  );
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
      ...(ht.tinCuoi
        ? {}
        : { tinCuoi: moiNhat.noiDung?.slice(0, 500) ?? null }),
      ...(ht.khachTen || !r.khachTen ? {} : { khachTen: r.khachTen }),
    })
    .where(eq(conversations.id, conversationId));
  return them.length;
}

/**
 * KÉO ĐỦ TIN của một hội thoại về CRM. Trả số tin mới lưu.
 *
 * CRM là nơi giữ lâu dài (sếp 15/09/2026); Pancake chỉ là nguồn. Hai pha:
 *  • Pha 1 — TIN MỚI: lật từ tin mới nhất về cho tới khi gặp tin CRM đã có (tối đa 3
 *    trang). Đây là đường đi thường ngày khi khách nhắn thêm.
 *  • Pha 2 — LỊCH SỬ (chỉ khi hội thoại CHƯA từng kéo đủ, `tin_dong_bo_luc` null): tiếp
 *    tục từ vị trí = số tin CRM đã có (`current_count` của Pancake là "đã lấy bao nhiêu
 *    tính từ tin mới nhất"), lật tới hết hoặc tới trần `tranTrang`. Chưa hết thì để
 *    `tin_dong_bo_luc` null → lượt sau làm tiếp từ đúng chỗ dừng, không lật lại từ đầu.
 *
 * Đo 15/09/2026: mỗi trang 30 tin, response không có current_count, xếp cũ→mới trong
 * trang; tin 16 ngày trước vẫn lấy được (không phải "chỉ 7 ngày").
 */
export async function dongBoDuTinPancake(
  conversationId: number,
  tranTrang = 10,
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

  const idPancake = idPancakeCua(
    ht.externalId,
    ht.khachExternalId,
    tk.externalId,
  );
  const luu = async (ds: TinPancake[]) => {
    if (ds.length === 0) return 0;
    const them = await db
      .insert(conversationMessages)
      .values(
        ds.map((m) => ({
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
    return them.length;
  };

  let tinMoi = 0;
  let trang = 0;
  let hetTin = false; // Pancake không còn trang nào nữa

  // Pha 1: tin mới, từ đầu.
  let currentCount = 0;
  for (; trang < Math.min(3, tranTrang); trang++) {
    const r = await layTin(
      token,
      tk.externalId,
      idPancake,
      currentCount || undefined,
    );
    if ("loi" in r) return { tinMoi, du: false };
    if (r.ds.length === 0) {
      hetTin = true;
      break;
    }
    const them = await luu(r.ds);
    tinMoi += them;
    currentCount += r.ds.length;
    if (r.ds.length < 30) {
      hetTin = true;
      break;
    }
    if (them < r.ds.length) break; // đã chạm phần CRM có sẵn
  }

  // Có tin mới → cập nhật "TIN CUỐI" của hội thoại NGAY (28/09/2026 — chủ: "không muốn bị
  // delay"). Trước đây chỉ lượt kéo danh sách mới cập nhật, nên tin về qua webhook nằm im:
  // hộp thư không đẩy khách lên, thông báo không gửi, tới lượt kéo sau (~2 phút).
  if (tinMoi > 0) await capNhatTinCuoi(conversationId);

  // Pha 2: lịch sử, chỉ khi chưa từng kéo đủ.
  let du = hetTin;
  if (!hetTin && ht.tinDongBoLuc === null) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId));
    let viTri = Math.max(Number(n), currentCount);
    if (ht.soTinNenTang != null && viTri >= ht.soTinNenTang) {
      du = true;
    } else {
      for (; trang < tranTrang; trang++) {
        const r = await layTin(token, tk.externalId, idPancake, viTri);
        if ("loi" in r) break;
        if (r.ds.length === 0) {
          du = true;
          break;
        }
        tinMoi += await luu(r.ds);
        viTri += r.ds.length;
        if (
          r.ds.length < 30 ||
          (ht.soTinNenTang != null && viTri >= ht.soTinNenTang)
        ) {
          du = true;
          break;
        }
      }
    }
  } else if (!hetTin && ht.tinDongBoLuc !== null) {
    // Đã kéo đủ từ trước; pha 1 đã gom tin mới → coi là đủ.
    du = true;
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
 * Đặt tin cuối / giờ tin cuối / ai nhắn cuối / số tin khách chưa được trả lời của hội thoại
 * theo TIN MỚI NHẤT đã lưu — chỉ khi tin đó không cũ hơn cái đang có (lượt kéo danh sách
 * có thể đã ghi mới hơn). Tin chỉ có đính kèm → "[Attachment]" (thông báo nói "Đã gửi…").
 */
export async function capNhatTinCuoi(conversationId: number): Promise<void> {
  await db.execute(sql`
    with m as (
      select noi_dung, dinh_kem, tu_khach, gui_luc
      from conversation_messages
      where conversation_id = ${conversationId} and gui_luc is not null
      order by gui_luc desc, id desc
      limit 1
    ),
    k as (
      select count(*)::int as n
      from conversation_messages
      where conversation_id = ${conversationId} and tu_khach
        and gui_luc > coalesce((select max(gui_luc) from conversation_messages
                                where conversation_id = ${conversationId} and not tu_khach),
                               'epoch'::timestamptz)
    )
    update conversations c set
      tin_cuoi = coalesce(nullif(left(btrim(m.noi_dung), 500), ''),
                          case when m.dinh_kem is not null then '[Attachment]' else c.tin_cuoi end),
      tin_cuoi_at = m.gui_luc,
      tin_cuoi_tu_khach = m.tu_khach,
      so_tin_chua_doc = case when m.tu_khach then greatest(c.so_tin_chua_doc, k.n) else 0 end
    from m, k
    where c.id = ${conversationId}
      and m.gui_luc >= coalesce(c.tin_cuoi_at, 'epoch'::timestamptz)`);
}

/**
 * Hội thoại VÔ DANH (chưa gắn lead) chỉ được kéo đủ tin khi còn trong ngần này ngày —
 * đúng cửa sổ Pancake giữ tin, tức là cứu phần sắp mất. Cũ hơn thì chờ có người mở ra
 * xem mới nạp (trang hộp thư tự nạp khi mở, xem `keoTinCuaHoiThoai`).
 */
const NGAY_CUU_TIN_VO_DANH = 7;

/**
 * Mỗi lượt cron: chọn những hội thoại Pancake CÒN THIẾU TIN (chưa kéo đủ lần nào, hoặc
 * có hoạt động mới hơn mốc đã đồng bộ). MỚI NHẤT trước — đó là khách sale đang cần.
 *
 * ⚠️ 21/09/2026 — THÊM ĐIỀU KIỆN LỌC, TRƯỚC ĐÂY KÉO TẤT.
 * Luật cũ ("sếp muốn lưu toàn bộ") kéo đủ tin cho MỌI hội thoại, kể cả người nhắn một
 * câu năm 2018 rồi thôi. Hậu quả đo ngày 21/09: `conversation_messages` phình từ 9 MB
 * (14/09) lên 3,1 GB trong một tuần — 3,97 triệu tin, trong đó 2,59 triệu (65%) thuộc
 * hội thoại KHÔNG gắn lead. Ổ đĩa 20 GB còn 6,5 GB, tiêu ~1,1 GB/ngày → đầy trong ~6
 * ngày, và đĩa đầy thì Postgres ngừng ghi, CRM chết, lead không lưu được.
 *
 * Luật mới giữ đúng phần có giá trị:
 *   • hội thoại ĐÃ GẮN LEAD  → kéo đủ, không giới hạn thời gian (đây là khách thật,
 *     lịch sử chat của họ là tài sản);
 *   • hội thoại vô danh CÒN NÓNG (≤ 7 ngày) → kéo đủ, vì Pancake sắp xoá;
 *   • hội thoại vô danh CŨ → bỏ qua ở cron, nạp khi có người mở ra xem.
 * Không xoá gì đã có; chỉ ngừng nạp thêm thứ chưa ai cần.
 */
export async function dongBoTinConThieu(
  soHoiThoai = 40,
  nganSachMs = 60_000,
): Promise<{
  hoiThoai: number;
  tinMoi: number;
}> {
  const hetHan = Date.now() + nganSachMs;
  const nguongNong = new Date(
    Date.now() - NGAY_CUU_TIN_VO_DANH * 86_400_000,
  );
  const ds = await db
    .select({ id: conversations.id })
    .from(conversations)
    .innerJoin(
      channelAccounts,
      eq(channelAccounts.id, conversations.channelAccountId),
    )
    .where(
      and(
        eq(channelAccounts.active, true),
        eq(channelAccounts.nhaCungCap, "pancake"),
        sql`${conversations.tinCuoiAt} is not null`,
        sql`(${conversations.tinDongBoLuc} is null or ${conversations.tinCuoiAt} > ${conversations.tinDongBoLuc})`,
        sql`(${conversations.leadId} is not null or ${conversations.tinCuoiAt} > ${nguongNong})`,
      ),
    )
    .orderBy(sql`${conversations.tinCuoiAt} desc`)
    .limit(soHoiThoai);

  let tinMoi = 0;
  // 2 hội thoại cùng lúc — Pancake trả 500 / "try again later" khi dồn nhiều hơn (đo 15/09).
  let i = 0;
  let daLam = 0;
  const worker = async () => {
    for (;;) {
      const k = i++;
      if (k >= ds.length) return;
      if (Date.now() > hetHan || pancakeDangBiHan() > 0) return;
      daLam++;
      try {
        tinMoi += (await dongBoDuTinPancake(ds[k].id)).tinMoi;
      } catch {
        // một hội thoại lỗi không được chặn các hội thoại khác
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, ds.length) }, worker));
  return { hoiThoai: daLam, tinMoi };
}

/** Lead cùng job khớp một trong các SĐT Pancake đưa về. Không có thì null. */
async function doLeadTheoSdt(
  projectId: number,
  sdt: string[],
): Promise<number | null> {
  const chuan = [
    ...new Set(sdt.map((p) => normalizePhone(p)).filter((p) => p.length >= 9)),
  ];
  // 08/11/2026 — MỘT SĐT MỘT HỒ SƠ: khớp theo 9 số cuối và về đúng hồ sơ CHÍNH (lib/mot-sdt.ts).
  // Trước so nguyên chuỗi SĐT → số web "0981…" và số page "84981…" thành hai hồ sơ, hai người chăm.
  for (const p of chuan.slice(0, 3)) {
    const h = await timHoSoChinh(db, projectId, p);
    if (h) return h.id;
  }
  return null;
}

/**
 * SỐ TỪ PAGE CHƯA CÓ TRONG CRM → TẠO LEAD (sếp 15/09/2026: "số điện thoại từ page nếu
 * chưa có trong danh sách lead cũng lưu vào CRM, kèm nhãn số đó tới từ page nào, để còn
 * resale"). Pancake đã bắt số trong hội thoại (`recent_phone_numbers`); CRM biến nó thành
 * lead `cho_chia` để QL chia cho sale gọi, thẻ "Từ page: <tên page>", ngày tạo = lúc khách
 * nhắn câu cuối (để hàng chờ xếp đúng thứ tự thời gian, không dồn lên đầu).
 *
 * Sếp 15/09 (lần 2): "kéo TOÀN BỘ SĐT trên page về" → không giới hạn ngày nữa. Hàng chờ
 * tách tab "Số từ page chat" riêng (lib/nguon-inbox.ts) để số cũ không đè lead quảng cáo.
 * Chỉ nhận số di động VN hợp lệ.
 */
async function taoLeadTuPage(
  tk: typeof channelAccounts.$inferSelect,
  c: HoiThoaiPancake,
): Promise<number | null> {
  const phone = c.soDienThoai
    .map((p) => normalizePhone(p))
    .find((p) => isValidVnPhone(p));
  if (!phone) return null;
  // Kiểm lại ngay trước khi ghi — hai hội thoại cùng khách trong một lượt kéo.
  const daCo = await timHoSoChinh(db, tk.projectId, phone);
  if (daCo) return daCo.id;
  const the = `Từ page: ${tk.ten}`.slice(0, 40);
  // KHÁCH SỈ / KHÁCH RIÊNG (22/09/2026): số nằm trong danh sách admin giữ riêng thì lead
  // tạo ra phải ẨN ngay — trước đây đường này không kiểm, khách riêng nhắn page là số
  // hiện lại ở tab "Số từ page" cho telesale chia nhau gọi.
  const laKhachSi = await isWholesalePhone(phone);
  const [moi] = await db
    .insert(leads)
    .values({
      projectId: tk.projectId,
      name: c.khachTen?.trim() || "Khách inbox",
      phone,
      status: "cho_chia",
      wholesale: laKhachSi,
      nhan: [the],
      createdAt: c.tinCuoiAt ?? new Date(),
      sourceMeta: {
        tu_hop_thu: true,
        page_id: tk.externalId,
        page_ten: tk.ten,
        psid: c.khachId,
        nen_tang: tk.nenTang ?? tk.kenh,
        ...(c.quangCaoIds.length ? { ad_ids: c.quangCaoIds } : {}),
      },
    })
    .returning({ id: leads.id });
  await db.insert(leadActivities).values({
    leadId: moi.id,
    userId: null,
    type: "tao",
    content: `Số khách lấy từ hộp thư page "${tk.ten}" (Pancake bắt được trong hội thoại) — chờ chia.`,
  });
  return moi.id;
}

/** Kéo cho mọi page nối qua Pancake — cron gọi cùng lượt với Facebook/Zalo. */
export async function keoPancakeTatCa(
  soTrang = 1,
  nganSachMs = 60_000,
): Promise<KetQuaPancake[]> {
  const hetHan = Date.now() + nganSachMs;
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
      if (Date.now() > hetHan || pancakeDangBiHan() > 0) {
        ra[k] = rong(ds[k].ten, "het_gio_hoac_bi_han_cho_luot_sau");
        continue;
      }
      try {
        ra[k] = await keoPancakeMotPage(ds[k].id, soTrang);
      } catch (e) {
        ra[k] = rong(
          ds[k].ten,
          e instanceof Error ? e.message : "loi_khong_ro",
        );
      }
    }
  };
  // TUẦN TỰ từng page — 10:19 15/09 vẫn bị chặn/treo khi 2 page gọi cùng lúc. Chậm mà đều.
  await Promise.all(Array.from({ length: Math.min(1, ds.length) }, worker));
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
  // external_id còn là `t_xxx` — Pancake không hiểu. Dựng id theo dạng Pancake.
  const idPancake = idPancakeCua(
    ht.externalId,
    ht.khachExternalId,
    tk.externalId,
  );

  const kq = await guiTin(token, tk.externalId, idPancake, text);
  if (!kq.ok) {
    // 03/12/2026 — mở khung nhắn lại 7 ngày (thẻ nhân viên của Pancake): ghi lỗi KÈM số giờ khách đã im để biết
    // Pancake / Facebook từ chối ở mốc nào. Không ghi nội dung tin.
    const r = await db.execute<{ gio: number | null }>(sql`
      select round(extract(epoch from now() - max(gui_luc)) / 3600)::int as gio
      from conversation_messages where conversation_id = ${conversationId} and tu_khach`);
    console.error(`[pancake-gui] hội thoại ${conversationId} lỗi sau ${r.rows[0]?.gio ?? "?"} giờ khách im: ${kq.loi.slice(0, 200)}`);
    return { ok: false, loi: kq.loi };
  }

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

// ── MÀU THẺ PANCAKE (25/09/2026 — chủ: "chia màu sắc tên sale giống như bên pancake") ──
// Đọc thẳng màu thẻ của từng page Pancake trong job, gộp lại theo tên thẻ đã chuẩn hoá.
// Cache 1 giờ trong tiến trình: màu thẻ gần như không đổi, còn Pancake thì hay chặn tần
// suất — không được gọi mỗi lần mở hộp thư. Lỗi → trả map rỗng, giao diện dùng màu mặc định.
export type ThePancake = { ten: string; mau: string };
const mauCache = new Map<
  number,
  {
    luc: number;
    mau: Record<string, string>;
    ds: ThePancake[];
    /** id page Pancake → (khoá tên thẻ → id thẻ) — để đẩy thẻ CRM sang Pancake. */
    idThe: Record<string, Record<string, number>>;
    /** id page Pancake → thẻ của RIÊNG page đó, đúng thứ tự trên Pancake. */
    dsTheoPage: Record<string, ThePancake[]>;
  }
>();
const MAU_TTL_MS = 60 * 60_000;

export async function layMauThePancake(projectId: number): Promise<Record<string, string>> {
  return (await napThePancake(projectId)).mau;
}

/**
 * TOÀN BỘ THẺ PANCAKE của job, đúng thứ tự trên Pancake (28/09/2026 — bảng "Gắn thẻ hội
 * thoại" giống Pancake). Cùng bộ nhớ đệm với màu thẻ.
 */
export async function layDsThePancake(
  projectId: number,
  /** id page Pancake của hội thoại — có thì chỉ trả thẻ của page đó (mỗi page một bộ). */
  pageId?: string | null,
): Promise<ThePancake[]> {
  const b = await napThePancake(projectId);
  return (pageId && b.dsTheoPage[pageId]) || b.ds;
}

async function napThePancake(projectId: number) {
  const hit = mauCache.get(projectId);
  if (hit && Date.now() - hit.luc < MAU_TTL_MS) return hit;
  const mau: Record<string, string> = {};
  const ds: ThePancake[] = [];
  const idThe: Record<string, Record<string, number>> = {};
  const dsTheoPage: Record<string, ThePancake[]> = {};
  try {
    const tks = await db.query.channelAccounts.findMany({
      where: and(eq(channelAccounts.projectId, projectId), eq(channelAccounts.nhaCungCap, "pancake")),
    });
    for (const tk of tks) {
      const token = tokenCua(tk);
      if (!token || !tk.externalId) continue;
      const r = await layThePage(token, tk.externalId);
      if ("loi" in r) continue;
      const cuaPage: Record<string, number> = {};
      const dsPage: ThePancake[] = [];
      for (const t of r.the) {
        const k = khoaThe(t.ten);
        if (!(k in cuaPage)) {
          cuaPage[k] = t.id;
          dsPage.push({ ten: t.ten.trim(), mau: /^#[0-9a-f]{6}$/i.test(t.mau) ? t.mau : "" });
        }
        if (k in mau) continue; // page đầu giữ màu khi 2 page đặt khác nhau
        mau[k] = /^#[0-9a-f]{6}$/i.test(t.mau) ? t.mau : "";
        ds.push({ ten: t.ten.trim(), mau: mau[k] });
      }
      idThe[tk.externalId] = cuaPage;
      dsTheoPage[tk.externalId] = dsPage;
    }
  } catch {
    // không có màu thì thôi — không được làm sập hộp thư
  }
  // Lấy được rỗng (Pancake đang chặn) thì chỉ giữ 5 phút rồi thử lại, không khoá 1 giờ.
  const kq = {
    luc: ds.length ? Date.now() : Date.now() - MAU_TTL_MS + 5 * 60_000,
    mau,
    ds,
    idThe,
    dsTheoPage,
  };
  mauCache.set(projectId, kq);
  return kq;
}

/**
 * ĐẨY THẺ CRM SANG PANCAKE (28/09/2026 — chủ: "thẻ gắn trong CRM chưa tự cập nhật ngược
 * sang Pancake"). So bộ thẻ cũ/mới của một hội thoại, gắn/gỡ từng thẻ có trên page
 * Pancake. Nhãn chỉ CRM có (Quan tâm, Boom hàng…) không có trên Pancake → bỏ qua.
 * Hội thoại không đi qua Pancake (nối API Facebook/Zalo) → không làm gì.
 */
export async function dayThePancake(
  conversationId: number,
  cu: string[],
  moi: string[],
): Promise<{ doi: number; boQua: string[]; loi?: string }> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht?.channelAccountId) return { doi: 0, boQua: [] };
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk || tk.nhaCungCap !== "pancake" || !tk.externalId) return { doi: 0, boQua: [] };
  const token = tokenCua(tk);
  if (!token) return { doi: 0, boQua: [], loi: "page chưa có token Pancake" };

  const kCu = new Set(cu.map(khoaThe));
  const kMoi = new Set(moi.map(khoaThe));
  const them = moi.filter((t) => !kCu.has(khoaThe(t)));
  const bo = cu.filter((t) => !kMoi.has(khoaThe(t)));
  if (them.length + bo.length === 0) return { doi: 0, boQua: [] };

  let bang = (await napThePancake(tk.projectId)).idThe[tk.externalId];
  // Thẻ vừa tạo trên Pancake sau lần nạp bộ nhớ đệm → nạp lại một lần.
  if (!bang || [...them, ...bo].some((t) => !(khoaThe(t) in (bang ?? {})))) {
    mauCache.delete(tk.projectId);
    bang = (await napThePancake(tk.projectId)).idThe[tk.externalId];
  }
  if (!bang) return { doi: 0, boQua: [], loi: "không đọc được danh sách thẻ Pancake" };

  const idPancake = idPancakeCua(ht.externalId, ht.khachExternalId, tk.externalId);
  const boQua: string[] = [];
  let doi = 0;
  for (const [ds, action] of [
    [them, "add"],
    [bo, "remove"],
  ] as const) {
    for (const t of ds) {
      const id = bang[khoaThe(t)];
      if (id === undefined) {
        boQua.push(t);
        continue;
      }
      const r = await doiThePancake(token, tk.externalId, idPancake, id, action);
      if (!r.ok) return { doi, boQua, loi: r.loi };
      doi++;
    }
  }
  return { doi, boQua };
}

/**
 * GỬI ẢNH CHO KHÁCH qua Pancake (28/09/2026 — chủ: "thêm tính năng gửi ảnh"). Tải từng
 * ảnh lên rồi gửi MỘT tin chứa cả loạt. Không tự chèn tin vào CRM: Pancake không trả
 * đường dẫn ảnh lúc tải lên, chèn trước thì bản ghi thiếu ảnh và webhook (5–7 giây sau)
 * bị chặn vì trùng id — để webhook mang tin về đủ ảnh, "tự làm mới" hiện nó ra.
 */
export async function guiAnhPancake(
  conversationId: number,
  tep: File[],
): Promise<{ ok: true } | { ok: false; loi: string }> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return { ok: false, loi: "khong_thay_hoi_thoai" };
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  if (!tk || tk.nhaCungCap !== "pancake") return { ok: false, loi: "kenh_chua_gui_duoc_anh" };
  const token = tokenCua(tk);
  if (!token) return { ok: false, loi: "page_chua_co_token" };

  // Tải lên Pancake SONG SONG, giữ đúng thứ tự ảnh.
  const taiLen = await Promise.all(
    tep.map((f) => taiAnhPancake(token, tk.externalId, f, f.name || "anh.jpg")),
  );
  const loi = taiLen.find((r) => !r.ok);
  if (loi && !loi.ok) return { ok: false, loi: loi.loi };
  const ids = taiLen.map((r) => (r.ok ? r.id : ""));
  const idPancake = idPancakeCua(ht.externalId, ht.khachExternalId, tk.externalId);
  const kq = await guiAnh(token, tk.externalId, idPancake, ids);
  if (!kq.ok) return { ok: false, loi: kq.loi };
  await db
    .update(conversations)
    .set({
      tinCuoi: tep.length > 1 ? `[${tep.length} ảnh]` : "[Ảnh]",
      tinCuoiAt: new Date(),
      tinCuoiTuKhach: false,
    })
    .where(eq(conversations.id, conversationId));
  return { ok: true };
}

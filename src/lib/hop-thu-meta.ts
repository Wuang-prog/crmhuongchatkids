import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  channelAccounts,
  conversationMessages,
  conversations,
  leads,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { normalizePhone } from "@/lib/phone";

// ════════════════════════════════════════════════════════════════════════════
// KÉO HỘI THOẠI FACEBOOK PAGE VỀ CRM.
//
// Đo 21/08/2026 trên hộp thư thật: 8.157 hội thoại chưa đọc, riêng 7 ngày gần nhất
// là 800 — khách nhắn tin mà không ai trả lời, trong khi quảng cáo tin nhắn tốn
// 42.452đ/cuộc (KJM) tới 197.672đ/cuộc (HCMAB). Tiền đã trả để khách nhắn rồi tin
// nằm im.
//
// Mỗi page thuộc ĐÚNG MỘT job (ràng buộc duy nhất trên channel_accounts), và token
// lấy từ chính bản ghi của job đó — không có token dùng chung ở đây.
// ════════════════════════════════════════════════════════════════════════════

const GRAPH = "https://graph.facebook.com/v21.0";
const HAN_CHO_MS = 30_000;

async function goiGraph(
  duongDan: string,
  token: string,
  tham: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const q = new URLSearchParams({ ...tham, access_token: token });
  const res = await fetch(`${GRAPH}/${duongDan}?${q}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(HAN_CHO_MS),
  });
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

/**
 * CHẠY SONG SONG CÓ TRẦN.
 *
 * 08/09/2026 — mục tiêu công ty là 100 job. Đo thật: kéo MỘT page mất ~2,2 giây, mà
 * cron chỉ có 110 giây. Vòng lặp tuần tự cũ xử lý được ~50 page là hết giờ — job thứ
 * 51 trở đi KHÔNG BAO GIỜ được kéo, và không có lỗi nào báo ra vì mỗi page vẫn chạy
 * đúng. Chạy 8 page một lúc kéo 100 page xuống còn ~28 giây.
 *
 * Không dùng Promise.all trần: 100 yêu cầu đồng thời sang Facebook là tự chuốc lấy
 * giới hạn tần suất, và 100 kết nối CSDL cùng lúc thì Postgres từ chối.
 */
async function chayTheoLo<T, R>(
  ds: T[],
  soCungLuc: number,
  viec: (x: T) => Promise<R>,
): Promise<R[]> {
  const ra: R[] = new Array(ds.length);
  let i = 0;
  const worker = async () => {
    for (;;) {
      const k = i++;
      if (k >= ds.length) return;
      ra[k] = await viec(ds[k]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(soCungLuc, ds.length) }, worker),
  );
  return ra;
}

export type KetQuaKeo = {
  ok: boolean;
  page: string;
  hoiThoaiMoi: number;
  hoiThoaiCapNhat: number;
  tinMoi: number;
  noiDuocLead: number;
  loi?: string;
};

/** Tìm lead khớp theo số điện thoại xuất hiện trong tin nhắn. */
async function doLead(
  projectId: number,
  vanBan: string[],
): Promise<number | null> {
  // Số VN trong tin nhắn: 09xxxxxxxx / 84xxxxxxxxx / +84...
  const ung = new Set<string>();
  for (const t of vanBan) {
    for (const m of t.matchAll(/(?:\+?84|0)\d{8,10}/g)) {
      const p = normalizePhone(m[0]);
      if (p.length >= 9) ung.add(p);
    }
  }
  if (ung.size === 0) return null;
  const r = await db
    .select({ id: leads.id })
    .from(leads)
    .where(
      and(
        eq(leads.projectId, projectId),
        sql`${leads.phone} in (${sql.join(
          [...ung].map((p) => sql`${p}`),
          sql`, `,
        )})`,
      ),
    )
    .limit(1);
  return r[0]?.id ?? null;
}

/**
 * Kéo hội thoại + tin nhắn của MỘT page về CRM.
 *
 * `soHoiThoai` giới hạn mỗi lượt để không treo: hộp thư có hơn 10.000 hội thoại,
 * kéo hết trong một lần là chắc chắn quá hạn chờ.
 */
export async function keoHoiThoai(
  channelAccountId: number,
  soHoiThoai = 50,
): Promise<KetQuaKeo> {
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, channelAccountId),
  });
  if (!tk)
    return {
      ok: false,
      page: "?",
      hoiThoaiMoi: 0,
      hoiThoaiCapNhat: 0,
      tinMoi: 0,
      noiDuocLead: 0,
      loi: "khong_thay_tai_khoan",
    };
  if (!tk.tokenCipher) {
    return {
      ok: false,
      page: tk.ten,
      hoiThoaiMoi: 0,
      hoiThoaiCapNhat: 0,
      tinMoi: 0,
      noiDuocLead: 0,
      loi: "chua_co_token",
    };
  }

  let token: string;
  try {
    token = decryptSecret(tk.tokenCipher);
  } catch {
    return {
      ok: false,
      page: tk.ten,
      hoiThoaiMoi: 0,
      hoiThoaiCapNhat: 0,
      tinMoi: 0,
      noiDuocLead: 0,
      loi: "token_hong",
    };
  }

  const kq: KetQuaKeo = {
    ok: true,
    page: tk.ten,
    hoiThoaiMoi: 0,
    hoiThoaiCapNhat: 0,
    tinMoi: 0,
    noiDuocLead: 0,
  };

  const j = await goiGraph(`${tk.externalId}/conversations`, token, {
    fields:
      "id,updated_time,unread_count,participants,messages.limit(20){id,message,from,created_time,attachments}",
    limit: String(soHoiThoai),
  });
  const ds = (j.data as Record<string, unknown>[] | undefined) ?? [];
  if (j.error) {
    return {
      ...kq,
      ok: false,
      loi: String((j.error as Record<string, unknown>).message ?? "loi_graph"),
    };
  }

  for (const c of ds) {
    const extId = String(c.id ?? "");
    if (!extId) continue;

    // Người tham gia KHÁC page = khách.
    const bên =
      ((c.participants as Record<string, unknown> | undefined)?.data as
        Record<string, unknown>[] | undefined) ?? [];
    const khach = bên.find((p) => String(p.id) !== tk.externalId);

    const tin =
      ((c.messages as Record<string, unknown> | undefined)?.data as
        Record<string, unknown>[] | undefined) ?? [];
    const vanBan = tin
      .map((m) => String(m.message ?? ""))
      .filter((t) => t.length > 0);

    const leadId = await doLead(tk.projectId, vanBan);
    if (leadId) kq.noiDuocLead++;

    // AI NÓI CÂU CUỐI — thước đo thật của "khách đang chờ" (xem chú thích cột
    // `tin_cuoi_tu_khach` trong schema). Facebook trả tin theo thứ tự MỚI→CŨ nên
    // tin[0] là tin cuối cùng của hội thoại.
    const tinMoiNhat = tin[0];
    const tuKhachCuoi = tinMoiNhat
      ? String(
          (tinMoiNhat.from as Record<string, unknown> | undefined)?.id ?? "",
        ) !== tk.externalId
      : null;

    const capNhat = {
      khachExternalId: khach ? String(khach.id) : null,
      khachTen: khach ? String(khach.name ?? "") : null,
      soTinChuaDoc: Number(c.unread_count ?? 0),
      tinCuoi: vanBan[0]?.slice(0, 500) ?? null,
      tinCuoiAt: c.updated_time ? new Date(String(c.updated_time)) : null,
      ...(tuKhachCuoi === null ? {} : { tinCuoiTuKhach: tuKhachCuoi }),
      ...(leadId ? { leadId } : {}),
    };

    // GHÉP HAI CHIỀU (15/09/2026): hội thoại do Pancake kéo có id "<page>_<PSID>", API
    // Facebook gọi cùng cuộc đó là "t_xxx". Trước khi upsert theo id FB, đổi id của bản
    // Pancake (cùng page, cùng PSID) sang id FB — không thì một khách hai dòng, nhãn và
    // người phụ trách nằm ở dòng cũ.
    if (khach?.id) {
      await db
        .update(conversations)
        .set({ externalId: extId })
        .where(
          and(
            eq(conversations.channelAccountId, tk.id),
            eq(conversations.khachExternalId, String(khach.id)),
            ne(conversations.externalId, extId),
          ),
        );
    }
    const [hoiThoai] = await db
      .insert(conversations)
      .values({
        projectId: tk.projectId,
        channelAccountId: tk.id,
        externalId: extId,
        ...capNhat,
      })
      .onConflictDoUpdate({
        target: [conversations.channelAccountId, conversations.externalId],
        set: capNhat,
      })
      .returning({ id: conversations.id, createdAt: conversations.createdAt });

    // Phân biệt mới/cập nhật bằng mốc tạo — đủ dùng cho báo cáo cron.
    if (Date.now() - new Date(hoiThoai.createdAt).getTime() < 10_000) {
      kq.hoiThoaiMoi++;
    } else {
      kq.hoiThoaiCapNhat++;
    }

    if (tin.length > 0) {
      const dong = tin
        .filter((m) => m.id)
        .map((m) => ({
          conversationId: hoiThoai.id,
          externalId: String(m.id),
          tuKhach:
            String(
              (m.from as Record<string, unknown> | undefined)?.id ?? "",
            ) !== tk.externalId,
          noiDung: String(m.message ?? "") || null,
          dinhKem: (m.attachments as unknown) ?? null,
          guiLuc: new Date(String(m.created_time ?? Date.now())),
        }));
      if (dong.length > 0) {
        const them = await db
          .insert(conversationMessages)
          .values(dong)
          .onConflictDoNothing({
            target: conversationMessages.externalId,
            // Chỉ số UNIQUE là PARTIAL (where external_id is not null). ON CONFLICT
            // PHẢI khai đúng vị ngữ đó, không thì Postgres từ chối CẢ mẻ insert với
            // "no unique constraint matching the ON CONFLICT specification" — nuốt
            // trọn nội dung tin, chỉ còn lại vỏ hội thoại (đúng lỗi 26/08/2026).
            where: sql`${conversationMessages.externalId} is not null`,
          })
          .returning({ id: conversationMessages.id });
        kq.tinMoi += them.length;
      }
    }
  }

  await db
    .update(channelAccounts)
    .set({ syncedAt: new Date() })
    .where(eq(channelAccounts.id, tk.id));

  return kq;
}

/** Số page kéo cùng lúc. 8 là mức cân giữa tốc độ và hạn ngạch Facebook. */
const SO_PAGE_CUNG_LUC = 8;
/** Trần page mỗi lượt cron — phần còn lại để lượt sau, theo thứ tự lâu chưa kéo nhất. */
const SO_PAGE_MOI_LUOT = 40;

/**
 * Kéo cho các page đang bật — dùng cho cron.
 *
 * XOAY VÒNG THEO `synced_at`: mỗi lượt chỉ nhận những page LÂU CHƯA KÉO NHẤT. Với 100
 * job thì một lượt không thể ôm hết, và nếu cứ lấy theo thứ tự id thì các page cuối
 * danh sách bị bỏ đói vĩnh viễn — im lặng, không lỗi, không ai biết. Sắp theo mốc kéo
 * cuối thì mọi page đều đến lượt, chậm nhất là sau `tổng page / 40` phút.
 */
export async function keoTatCa(
  soHoiThoai = 50,
  soPage = SO_PAGE_MOI_LUOT,
): Promise<KetQuaKeo[]> {
  const ds = await db.query.channelAccounts.findMany({
    // Zalo có vòng kéo riêng (lib/hop-thu-zalo) vì cách xác thực khác hẳn.
    where: and(
      eq(channelAccounts.active, true),
      ne(channelAccounts.kenh, "zalo_oa"),
      // Page nối qua Pancake có vòng kéo riêng (lib/hop-thu-pancake).
      eq(channelAccounts.nhaCungCap, "truc_tiep"),
    ),
    // `nulls first` — page mới nối chưa kéo lần nào phải được ưu tiên trước hết.
    orderBy: (t, { sql: s }) => s`${t.syncedAt} asc nulls first`,
    limit: soPage,
  });

  // Một page lỗi KHÔNG được làm chết cả vòng: các job khác vẫn phải được kéo.
  return chayTheoLo(ds, SO_PAGE_CUNG_LUC, async (tk) => {
    try {
      return await keoHoiThoai(tk.id, soHoiThoai);
    } catch (e) {
      return {
        ok: false,
        page: tk.ten,
        hoiThoaiMoi: 0,
        hoiThoaiCapNhat: 0,
        tinMoi: 0,
        noiDuocLead: 0,
        loi: e instanceof Error ? e.message : "loi_khong_ro",
      } satisfies KetQuaKeo;
    }
  });
}

/**
 * GỬI TIN TRẢ LỜI khách qua page.
 *
 * Dùng token của ĐÚNG page (đã mã hoá trong channel_accounts). Gửi kiểu RESPONSE — hợp
 * lệ trong cửa sổ 24h kể từ tin cuối của khách; ngoài 24h Facebook chặn (trả lỗi rõ).
 * Gửi xong lưu lại tin vào CRM để hiển thị ngay, kèm người gửi (gui_boi) để truy ai trả.
 */
export async function guiTinTraLoi(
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
  if (!ht.khachExternalId) return { ok: false, loi: "khong_biet_nguoi_nhan" };

  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
  });
  // MỘT Ô TRẢ LỜI CHO MỌI KÊNH (08/09/2026). Màn hộp thư không cần biết hội thoại
  // này là Facebook hay Zalo — rẽ nhánh gọn ở đây, vì cách xác thực và cửa sổ cho
  // phép nhắn của hai bên khác hẳn nhau (Zalo: token 1 giờ, cửa sổ 7 ngày).
  // Đường nối quyết định API — Pancake xử lý MỌI nền tảng nó gom, kể cả Facebook.
  if (tk?.nhaCungCap === "pancake") {
    const { traLoiPancake } = await import("@/lib/hop-thu-pancake");
    return traLoiPancake(conversationId, vanBan, userId);
  }
  if (tk?.kenh === "zalo_oa") {
    const { traLoiZalo } = await import("@/lib/hop-thu-zalo");
    return traLoiZalo(conversationId, vanBan, userId);
  }
  if (!tk?.tokenCipher) return { ok: false, loi: "page_chua_co_token" };

  let token: string;
  try {
    token = decryptSecret(tk.tokenCipher);
  } catch {
    return { ok: false, loi: "token_hong" };
  }

  const body = new URLSearchParams({
    recipient: JSON.stringify({ id: ht.khachExternalId }),
    message: JSON.stringify({ text }),
    messaging_type: "RESPONSE",
    access_token: token,
  });
  const res = await fetch(`${GRAPH}/${tk.externalId}/messages`, {
    method: "POST",
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(HAN_CHO_MS),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (j.error) {
    const e = j.error as Record<string, unknown>;
    // Lỗi hay gặp: ngoài cửa sổ 24h (code 10, subcode 2018278) — nói cho người dùng biết.
    const sub = Number(e.error_subcode ?? 0);
    if (sub === 2018278) return { ok: false, loi: "qua_24h" };
    return { ok: false, loi: String(e.message ?? "loi_gui") };
  }

  const mid = String(j.message_id ?? "");
  await db
    .insert(conversationMessages)
    .values({
      conversationId,
      externalId: mid || null,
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
      // Shop vừa nói câu cuối → hội thoại rời khỏi danh sách "khách đang chờ".
      tinCuoiTuKhach: false,
    })
    .where(eq(conversations.id, conversationId));

  return { ok: true };
}

/* ════════════════════════════════════════════════════════════════════════════
 * KÉO LỊCH SỬ HỘP THƯ + NẠP TIN THEO YÊU CẦU (04/09/2026)
 *
 * Vì sao phải có: cron `keo-hoi-thoai` chỉ hỏi Facebook N hội thoại MỚI NHẤT mỗi phút.
 * Hội thoại cũ hơn N cái đó không bao giờ được hỏi tới, nên CRM mãi mãi chỉ giữ phần
 * ngọn. Đo thật ngày 04/09/2026 trên page "Hương Chất - Mommy And Baby": lật trang API
 * đếm được HƠN 100.000 hội thoại (dừng ở mốc đếm 1.000 trang), trong khi CSDL có 306 —
 * và màn hình còn chặn cứng ở 150. Sale mở hộp thư ra tưởng shop chỉ có ngần ấy khách.
 *
 * Cách làm, chia hai việc để không phải tải cả triệu tin về:
 *   1. LỊCH SỬ (hàm dưới): lật trang bằng con trỏ `after`, mỗi hội thoại chỉ lấy phần
 *      VỎ — tên khách, mốc thời gian, số tin chưa đọc, và ĐÚNG MỘT tin cuối làm dòng
 *      xem trước. Đo: limit=100 mất ~2,3s và 196KB mỗi trang.
 *   2. NỘI DUNG (keoTinCuaHoiThoai): chỉ nạp khi có người MỞ hội thoại đó ra xem.
 *
 * Con trỏ nằm ở `channel_accounts.backfill_cursor` nên chạy bao nhiêu lượt cũng tiếp
 * được chỗ cũ, và một lượt lỗi không mất phần đã quét.
 * ════════════════════════════════════════════════════════════════════════════ */

export type KetQuaLichSu = {
  ok: boolean;
  page: string;
  quet: number;
  them: number;
  xong: boolean;
  tongDaQuet: number;
  loi?: string;
};

/** Lấy token của một page, đã giải mã. */
async function tokenCuaPage(
  channelAccountId: number,
): Promise<
  | { ok: true; token: string; tk: typeof channelAccounts.$inferSelect }
  | { ok: false; loi: string; ten: string }
> {
  const tk = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, channelAccountId),
  });
  if (!tk) return { ok: false, loi: "khong_thay_tai_khoan", ten: "?" };
  if (!tk.tokenCipher) return { ok: false, loi: "chua_co_token", ten: tk.ten };
  try {
    return { ok: true, token: decryptSecret(tk.tokenCipher), tk };
  } catch {
    return { ok: false, loi: "token_hong", ten: tk.ten };
  }
}

/** Người tham gia KHÁC page = khách. */
function khachTrongHoiThoai(
  c: Record<string, unknown>,
  pageExternalId: string,
): { id: string; ten: string } | null {
  const ben =
    ((c.participants as Record<string, unknown> | undefined)?.data as
      Record<string, unknown>[] | undefined) ?? [];
  const k = ben.find((p) => String(p.id) !== pageExternalId);
  return k ? { id: String(k.id), ten: String(k.name ?? "") } : null;
}

/**
 * Lật thêm vài trang lịch sử cho MỘT page.
 *
 * `soTrang` giữ nhỏ để một lượt cron không chạy quá lâu; cron gọi lại mỗi phút nên
 * tốc độ thực tế là `soTrang × moiTrang` hội thoại mỗi phút.
 * `soNgay` chặn đáy: hội thoại cũ hơn ngần ấy ngày thì dừng — hộp thư có hàng trăm
 * nghìn cái từ nhiều năm trước, kéo hết vừa lâu vừa không ai đọc.
 */
export async function keoLichSu(
  channelAccountId: number,
  soTrang = 8,
  moiTrang = 100,
  soNgay = 180,
): Promise<KetQuaLichSu> {
  const c = await tokenCuaPage(channelAccountId);
  if (!c.ok) {
    return {
      ok: false,
      page: c.ten,
      quet: 0,
      them: 0,
      xong: false,
      tongDaQuet: 0,
      loi: c.loi,
    };
  }
  const { token, tk } = c;
  const kq: KetQuaLichSu = {
    ok: true,
    page: tk.ten,
    quet: 0,
    them: 0,
    xong: Boolean(tk.backfillXong),
    tongDaQuet: tk.backfillDaQuet ?? 0,
  };
  if (kq.xong) return kq;

  const motNgay = 86_400_000;
  const moc = Date.now() - soNgay * motNgay;
  const truong =
    "id,updated_time,unread_count,participants,messages.limit(1){id,message,from,created_time}";

  let sau = tk.backfillCursor;
  let dungVìCu = false;

  for (let trang = 0; trang < soTrang; trang++) {
    const tham: Record<string, string> = {
      fields: truong,
      limit: String(moiTrang),
    };
    if (sau) tham.after = sau;
    const j = await goiGraph(`${tk.externalId}/conversations`, token, tham);
    if (j.error) {
      // Lưu lại phần đã lật được rồi mới báo lỗi — lượt sau chạy tiếp, không mất công.
      await luuConTro(tk.id, sau, false, kq.tongDaQuet);
      return {
        ...kq,
        ok: false,
        loi: String(
          (j.error as Record<string, unknown>).message ?? "loi_graph",
        ),
      };
    }
    const ds = (j.data as Record<string, unknown>[] | undefined) ?? [];
    if (ds.length === 0) {
      kq.xong = true;
      break;
    }

    const dong = ds.map((h) => {
      const khach = khachTrongHoiThoai(h, tk.externalId);
      const tinCuoi =
        (
          (h.messages as Record<string, unknown> | undefined)?.data as
            Record<string, unknown>[] | undefined
        )?.[0] ?? null;
      return {
        projectId: tk.projectId,
        channelAccountId: tk.id,
        externalId: String(h.id ?? ""),
        khachExternalId: khach?.id ?? null,
        khachTen: khach?.ten ?? null,
        soTinChuaDoc: Number(h.unread_count ?? 0),
        tinCuoi: tinCuoi
          ? String(tinCuoi.message ?? "").slice(0, 500) || null
          : null,
        tinCuoiAt: h.updated_time ? new Date(String(h.updated_time)) : null,
        // Một tin duy nhất lấy về CHÍNH LÀ tin cuối — đủ để biết ai đang chờ ai.
        tinCuoiTuKhach: tinCuoi
          ? String(
              (tinCuoi.from as Record<string, unknown> | undefined)?.id ?? "",
            ) !== tk.externalId
          : null,
      };
    });
    const hopLe = dong.filter((d) => d.externalId);
    kq.quet += hopLe.length;
    kq.tongDaQuet += hopLe.length;

    if (hopLe.length > 0) {
      // Ghép hai chiều với bản Pancake cùng PSID (xem chú thích ở luồng kéo nóng) — một
      // lệnh UPDATE cho cả mẻ.
      const coPsid = hopLe.filter((d) => d.khachExternalId);
      if (coPsid.length > 0) {
        const psids = coPsid.map((d) => String(d.khachExternalId));
        const exts = coPsid.map((d) => d.externalId);
        await db.execute(sql`
          update conversations c set external_id = v.ext
          from (select unnest(${psids}::text[]) as psid, unnest(${exts}::text[]) as ext) v
          where c.channel_account_id = ${tk.id} and c.khach_external_id = v.psid and c.external_id <> v.ext`);
      }
      // Ghi CẢ MẺ một lệnh: 100 lệnh insert lẻ mỗi trang thì cron không kịp một phút.
      // Chỉ đụng vào những cột lịch sử BIẾT CHẮC; `lead_id`, nhãn, đánh giá, ghi chú do
      // người dùng và luồng kéo nóng giữ — ghi đè ở đây là xoá công của sale.
      const them = await db
        .insert(conversations)
        .values(hopLe)
        .onConflictDoUpdate({
          target: [conversations.channelAccountId, conversations.externalId],
          set: {
            khachExternalId: sql`excluded.khach_external_id`,
            khachTen: sql`excluded.khach_ten`,
            soTinChuaDoc: sql`excluded.so_tin_chua_doc`,
            // Không hạ tin cuối xuống rỗng nếu luồng nóng đã có nội dung tốt hơn.
            tinCuoi: sql`coalesce(excluded.tin_cuoi, ${conversations.tinCuoi})`,
            tinCuoiAt: sql`coalesce(excluded.tin_cuoi_at, ${conversations.tinCuoiAt})`,
            tinCuoiTuKhach: sql`coalesce(excluded.tin_cuoi_tu_khach, ${conversations.tinCuoiTuKhach})`,
          },
        })
        .returning({ id: conversations.id, taoLuc: conversations.createdAt });
      kq.them += them.filter(
        (r) => Date.now() - new Date(r.taoLuc).getTime() < 30_000,
      ).length;
    }

    sau =
      (
        (j.paging as Record<string, unknown> | undefined)?.cursors as
          Record<string, unknown> | undefined
      )?.after != null
        ? String(
            (
              (j.paging as Record<string, unknown>).cursors as Record<
                string,
                unknown
              >
            ).after,
          )
        : null;

    // Trang cuối cùng của page, hoặc đã lùi quá mốc thời gian cần giữ.
    const cuNhat = hopLe[hopLe.length - 1]?.tinCuoiAt;
    if (cuNhat && cuNhat.getTime() < moc) dungVìCu = true;
    if (!sau || !(j.paging as Record<string, unknown> | undefined)?.next) {
      kq.xong = true;
      break;
    }
    if (dungVìCu) {
      kq.xong = true;
      break;
    }
  }

  await luuConTro(tk.id, sau, kq.xong, kq.tongDaQuet);
  return kq;
}

async function luuConTro(
  id: number,
  cursor: string | null | undefined,
  xong: boolean,
  daQuet: number,
): Promise<void> {
  await db
    .update(channelAccounts)
    .set({
      backfillCursor: cursor ?? null,
      backfillXong: xong,
      backfillDaQuet: daQuet,
    })
    .where(eq(channelAccounts.id, id));
}

/** Kéo lịch sử cho mọi page đang bật — dùng cho cron. */
export async function keoLichSuTatCa(
  soTrang = 8,
  moiTrang = 100,
  soNgay = 180,
): Promise<KetQuaLichSu[]> {
  const ds = await db.query.channelAccounts.findMany({
    // Lịch sử theo Graph API chỉ cho page gọi Facebook trực tiếp.
    where: and(
      eq(channelAccounts.active, true),
      eq(channelAccounts.kenh, "facebook"),
      eq(channelAccounts.nhaCungCap, "truc_tiep"),
    ),
  });
  // Song song có trần, cùng lý do như keoTatCa: 100 job chạy tuần tự là quá giờ cron.
  // Lấy 4 thôi — mỗi lượt lịch sử đã nặng hơn nhiều so với kéo phần ngọn.
  return chayTheoLo(ds, 4, async (tk) => {
    try {
      return await keoLichSu(tk.id, soTrang, moiTrang, soNgay);
    } catch (e) {
      return {
        ok: false,
        page: tk.ten,
        quet: 0,
        them: 0,
        xong: false,
        tongDaQuet: tk.backfillDaQuet ?? 0,
        loi: e instanceof Error ? e.message : "loi_khong_ro",
      } satisfies KetQuaLichSu;
    }
  });
}

/**
 * NẠP TIN CỦA MỘT HỘI THOẠI theo yêu cầu — gọi khi người dùng mở một hội thoại mà CRM
 * mới chỉ có phần vỏ (do kéo theo diện lịch sử). Nạp một lần rồi nằm luôn trong CSDL.
 */
export async function keoTinCuaHoiThoai(
  conversationId: number,
  soTin = 25,
): Promise<number> {
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return 0;
  // Hội thoại Zalo dùng API khác hẳn — nhường cho lớp riêng của nó.
  const kenhCua = await db.query.channelAccounts.findFirst({
    where: eq(channelAccounts.id, ht.channelAccountId),
    columns: { kenh: true, nhaCungCap: true },
  });
  if (kenhCua?.nhaCungCap === "pancake") {
    const { keoTinPancakeCuaHoiThoai } = await import("@/lib/hop-thu-pancake");
    return keoTinPancakeCuaHoiThoai(conversationId);
  }
  if (kenhCua?.kenh === "zalo_oa") {
    const { keoTinZaloCuaHoiThoai } = await import("@/lib/hop-thu-zalo");
    return keoTinZaloCuaHoiThoai(conversationId, soTin);
  }
  const c = await tokenCuaPage(ht.channelAccountId);
  if (!c.ok) return 0;

  const j = await goiGraph(`${ht.externalId}/messages`, c.token, {
    fields: "id,message,from,created_time,attachments",
    limit: String(soTin),
  });
  if (j.error) return 0;
  const tin = (j.data as Record<string, unknown>[] | undefined) ?? [];
  const dong = tin
    .filter((m) => m.id)
    .map((m) => ({
      conversationId,
      externalId: String(m.id),
      tuKhach:
        String((m.from as Record<string, unknown> | undefined)?.id ?? "") !==
        c.tk.externalId,
      noiDung: String(m.message ?? "") || null,
      dinhKem: (m.attachments as unknown) ?? null,
      guiLuc: new Date(String(m.created_time ?? Date.now())),
    }));
  if (dong.length === 0) return 0;

  const them = await db
    .insert(conversationMessages)
    .values(dong)
    .onConflictDoNothing({
      target: conversationMessages.externalId,
      // Chỉ số UNIQUE là PARTIAL — phải khai đúng vị ngữ, xem ghi chú ở keoHoiThoai.
      where: sql`${conversationMessages.externalId} is not null`,
    })
    .returning({ id: conversationMessages.id });

  // Dòng xem trước trong danh sách: lấy tin mới nhất CÓ CHỮ.
  const moiNhat = dong.find((d) => d.noiDung);
  // Nạp đủ 25 tin thì biết CHẮC ai nói câu cuối — ghi đè phán đoán cũ (nếu có),
  // vì đây là dữ liệu đầy đủ hơn hẳn một tin lẻ lấy lúc kéo lịch sử.
  const capNhat: { tinCuoi?: string; tinCuoiTuKhach?: boolean } = {};
  if (moiNhat && !ht.tinCuoi) capNhat.tinCuoi = moiNhat.noiDung!.slice(0, 500);
  if (dong[0]) capNhat.tinCuoiTuKhach = dong[0].tuKhach;
  if (Object.keys(capNhat).length > 0) {
    await db
      .update(conversations)
      .set(capNhat)
      .where(eq(conversations.id, conversationId));
  }
  return them.length;
}

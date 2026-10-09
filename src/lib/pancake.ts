import "server-only";

// ════════════════════════════════════════════════════════════════════════════
// PANCAKE — nối page qua Pancake thay vì gọi API Facebook/Zalo trực tiếp.
//
// Sếp quyết 14/09/2026: tạm KHÔNG dùng API Facebook nữa (app đang ở chế độ Phát triển,
// sale không tự nối được page nếu không được thêm làm tester). Pancake đã gom sẵn
// Facebook / Instagram / Zalo / TikTok…, và mọi người trong công ty đều có tài khoản
// Pancake — nên cho user tự dán token, tự chọn page, nối vào job.
//
// Viết theo spec OpenAPI chính thức tải ngày 14/09/2026:
//   https://developer.pancake.biz/openapi/openapi.yaml
//
// HAI LOẠI TOKEN — nhầm là hỏng:
//   • `access_token` (cá nhân): Pancake → Account → Personal Settings. Hạn 90 ngày hoặc tới
//     khi user đăng xuất. CHỈ dùng để liệt kê page và sinh page_access_token. KHÔNG LƯU.
//   • `page_access_token`: KHÔNG hết hạn (trừ khi bị xoá/tạo lại). Đây là thứ CRM lưu.
//
// Hai máy chủ khác nhau tuỳ endpoint — spec ghi rõ, không phải lỗi gõ:
//   • pages.fm/api/v1            → list pages, generate page token (dùng access_token)
//   • pages.fm/api/public_api/v1 → tin nhắn (GET/POST)
//   • pages.fm/api/public_api/v2 → danh sách hội thoại
// ════════════════════════════════════════════════════════════════════════════

const USER_API = "https://pages.fm/api/v1";
const PUBLIC_V1 = "https://pages.fm/api/public_api/v1";
const PUBLIC_V2 = "https://pages.fm/api/public_api/v2";
const HAN_CHO_MS = 15_000;

/**
 * MỐC THỜI GIAN PANCAKE TRẢ VỀ LÀ **UTC NHƯNG KHÔNG CÓ HẬU TỐ Z** (đo 21/09/2026).
 *
 * `new Date("2026-09-21T03:27:00")` — chuỗi không nhãn múi giờ — được JS hiểu theo múi
 * giờ CỦA MÁY. Máy chủ đặt Asia/Ho_Chi_Minh (setup-base.sh) nên 03:27 UTC bị hiểu thành
 * 03:27 giờ VN, tức LƯU SỚM HƠN SỰ THẬT ĐÚNG 7 TIẾNG. Hậu quả nhìn thấy trên hộp thư:
 * tin khách gửi lúc 10:27 hiện "03:27", còn tin do CRM tự gửi (dùng `new Date()`) lại
 * đúng giờ — hai loại tin trong cùng một khung chat lệch nhau 7 tiếng.
 *
 * Việt Nam không có giờ mùa hè nên chênh lệch luôn là +07:00, không cần bảng múi giờ.
 * Chuỗi CÓ nhãn (Z hoặc ±hh:mm) thì để nguyên; số thì coi là epoch giây/mili-giây.
 */
export function docThoiGianPancake(v: unknown): Date | null {
  if (v == null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "number") {
    // epoch giây (10 chữ số) hay mili-giây (13 chữ số)
    const ms = v > 1e11 ? v : v * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return docThoiGianPancake(Number(s));
  // Đã có nhãn múi giờ → tin theo nhãn.
  const coNhan = /(?:Z|z|[+-]\d{2}:?\d{2})$/.test(s);
  const chuan = coNhan ? s : `${s.replace(" ", "T")}Z`;
  const d = new Date(chuan);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * HẠN CHẾ TẦN SUẤT (đo 10:05 15/09/2026): sau vài chục lời gọi dồn, Pancake trả
 * "An error occurred. Please try again later." cho MỌI lời gọi trong nhiều phút. Gọi
 * tiếp chỉ kéo dài thời gian bị chặn. Ghi mốc "được gọi lại từ" ở cấp tiến trình; thời
 * gian chờ tăng dần 2' → 4' → 8' → tối đa 30', về 0 khi có một lời gọi thành công.
 */
let hanDenMs = 0;
let lanBiHan = 0;
let lyDoHan: string | null = null;
let hanTuLuc: number | null = null;
export function pancakeDangBiHan(): number {
  return Math.max(0, hanDenMs - Date.now());
}
/** Cho màn Kênh chat / sức khoẻ nói đúng chuyện: Pancake lỗi phía họ từ lúc nào, vì sao. */
export function pancakeTinhTrang(): {
  biHan: boolean;
  lyDo: string | null;
  tuLuc: Date | null;
  thuLaiSau: number;
} {
  const conLai = pancakeDangBiHan();
  return {
    biHan: conLai > 0,
    lyDo: conLai > 0 ? lyDoHan : null,
    tuLuc: conLai > 0 && hanTuLuc ? new Date(hanTuLuc) : null,
    thuLaiSau: conLai,
  };
}
function ghiBiHan(lyDo: string): void {
  lanBiHan = Math.min(lanBiHan + 1, 3);
  // 2' → 4' → 8' → trần 10'. Pancake sập 502 nửa tiếng (10:24 15/09) mà mình lùi 30' thì
  // họ dậy rồi mình vẫn đứng chờ.
  hanDenMs = Date.now() + Math.min(10, 2 ** lanBiHan) * 60_000;
  lyDoHan = lyDo;
  hanTuLuc ??= Date.now();
}
function ghiThanhCong(): void {
  lanBiHan = 0;
  hanDenMs = 0;
  lyDoHan = null;
  hanTuLuc = null;
}
const LOI_HAN = /Please try again later/i;

/**
 * ĐO THẬT 15/09/2026 (token page thật, page 100612456135977):
 *  • Pancake hay trả HTTP 500 body `"Server internal error"` (một CHUỖI JSON) rồi vài giây
 *    sau lại 200 — là quá tải/giới hạn tần suất, không phải lỗi mình. Thử lại 1 lần sau
 *    2 giây; vẫn 5xx thì báo lỗi (cron phút sau kéo tiếp).
 *  • Body là chuỗi JSON ("Server internal error") → JSON.parse KHÔNG nổ, ra string; code cũ
 *    coi là object rỗng → `conversations` undefined → "kéo được 0" mà ok:true. Phải bắt.
 */
async function goi(
  url: string,
  init?: RequestInit,
  lanThu = 0,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(HAN_CHO_MS),
  });
  const text = await res.text();
  // Đo 09:53 15/09: CÙNG một URL trả 500 / "try again later" / 200 xen kẽ trong vài giây.
  // Thử lại ĐÚNG MỘT lần sau 3 giây; vẫn hỏng → ghi mốc bị hạn (cả tiến trình ngừng gọi
  // vài phút) và báo lỗi. Thử nhiều hơn chỉ làm Pancake chặn lâu hơn.
  const bi5xx = res.status >= 500;
  const biHan = LOI_HAN.test(text);
  if (bi5xx || biHan) {
    if (lanThu < 1) {
      await new Promise((r) => setTimeout(r, 3000));
      return goi(url, init, lanThu + 1);
    }
    // Body 502 là trang HTML của nginx — không nhét vào thông báo cho người dùng đọc.
    const tomTat = text
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    const message = bi5xx
      ? `pancake_http_${res.status}: ${tomTat}`
      : "pancake_han_che_tan_suat: Please try again later";
    ghiBiHan(message);
    return { success: false, message };
  }
  ghiThanhCong();
  // Pancake trả HTML khi đường dẫn sai — .json() nổ. Bọc lại để trả lỗi đọc được.
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return { success: false, message: `khong_phai_json (HTTP ${res.status})` };
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) {
    return {
      success: false,
      message: `pancake_body_la (HTTP ${res.status}): ${text.slice(0, 80)}`,
    };
  }
  return j as Record<string, unknown>;
}

/**
 * ẢNH ĐẠI DIỆN một khách (09/10/2026 — đo thật): `pages.fm/api/v1/pages/<page>/avatar/<psid>`
 * trả 301 sang ảnh JPEG công khai trên content.pancake.vn (~3KB, cache 29 ngày). Không theo
 * chuyển tiếp — chỉ lấy LINK. 200 / không có `location` = khách không có ảnh.
 */
export async function layAnhDaiDien(
  pageToken: string,
  pageId: string,
  psid: string,
): Promise<{ url: string | null } | { loi: string }> {
  let res: Response;
  try {
    res = await fetch(
      `${USER_API}/pages/${encodeURIComponent(pageId)}/avatar/${encodeURIComponent(psid)}?page_access_token=${encodeURIComponent(pageToken)}`,
      { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(HAN_CHO_MS) },
    );
  } catch (e) {
    return { loi: e instanceof Error ? e.message : "loi_mang" };
  }
  if (res.status === 429 || res.status >= 500) {
    ghiBiHan(`pancake_avatar_http_${res.status}`);
    return { loi: `http_${res.status}` };
  }
  const loc = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && loc && /^https:\/\//.test(loc)) {
    ghiThanhCong();
    return { url: loc };
  }
  return { url: null };
}

/** Pancake báo lỗi bằng `success:false` + `message`, không phải mã HTTP. */
function loiCua(j: Record<string, unknown>): string | null {
  if (j.success === false) {
    return String(j.message ?? j.error ?? `pancake_loi_${j.error_code ?? "?"}`);
  }
  return null;
}

export type PagePancake = {
  id: string;
  ten: string;
  /** `facebook`, `instagram`, `zalo`, `tiktok`, `whatsapp`… theo Pancake. */
  nenTang: string;
  avatar: string | null;
};

/** Danh sách page mà TÀI KHOẢN này có quyền — dùng access_token cá nhân. */
export async function layPagesCuaNguoi(
  accessToken: string,
): Promise<{ ds: PagePancake[] } | { loi: string }> {
  const q = new URLSearchParams({ access_token: accessToken });
  const j = await goi(`${USER_API}/pages?${q}`);
  const loi = loiCua(j);
  if (loi) return { loi };
  // Spec: `{ pages: Page[] }`. Có bản trả `categorized` lồng — lấy cả hai cho chắc.
  const raw =
    (j.pages as Record<string, unknown>[] | undefined) ??
    ((j.categorized as Record<string, unknown> | undefined)?.activated as
      Record<string, unknown>[] | undefined) ??
    [];
  return {
    ds: raw
      .filter((p) => p.id)
      .map((p) => ({
        id: String(p.id),
        ten: String(p.name ?? "Page"),
        nenTang: String(p.platform ?? "facebook").toLowerCase(),
        avatar: p.avatar_url ? String(p.avatar_url) : null,
      })),
  };
}

/**
 * Sinh (hoặc làm mới) page_access_token cho một page — cần access_token của ADMIN page.
 *
 * ⚠️ Spec chỉ ghi "Token generated successfully", KHÔNG khai tên field trả về. Đọc mềm
 * ba tên hay gặp; không thấy cái nào thì trả lỗi kèm khoá thật để sửa nhanh, không đoán.
 */
export async function sinhPageToken(
  accessToken: string,
  pageId: string,
): Promise<{ token: string } | { loi: string }> {
  const q = new URLSearchParams({ access_token: accessToken, page_id: pageId });
  const j = await goi(
    `${USER_API}/pages/${encodeURIComponent(pageId)}/generate_page_access_token?${q}`,
    { method: "POST" },
  );
  const loi = loiCua(j);
  if (loi) return { loi };
  const ung =
    (j.page_access_token as string | undefined) ??
    ((j.data as Record<string, unknown> | undefined)?.page_access_token as
      string | undefined) ??
    (j.access_token as string | undefined);
  if (!ung) {
    return {
      loi: `khong_thay_token_trong_phan_hoi (khoa: ${Object.keys(j).join(",")})`,
    };
  }
  return { token: String(ung) };
}

export type HoiThoaiPancake = {
  /** Với inbox, Pancake dùng luôn PSID của khách làm id hội thoại. */
  id: string;
  loai: "INBOX" | "COMMENT" | "LIVESTREAM" | string;
  khachId: string | null;
  khachTen: string | null;
  tinCuoi: string | null;
  tinCuoiAt: Date | null;
  /** Người nói câu cuối là khách (true) hay page/nhân viên (false); null = không rõ. */
  tinCuoiTuKhach: boolean | null;
  chuaDoc: boolean;
  soTin: number;
  /** Nhãn bên Pancake — để sau này đồng bộ sang `conversations.nhan`. */
  nhan: string[];
  /** Pancake CÓ trả trường `tags` — không có thì đừng coi là "hội thoại không còn thẻ". */
  coThe: boolean;
  /** SĐT Pancake đã bắt được từ khách (`recent_phone_numbers`) — để gắn lead không cần đọc tin. */
  soDienThoai: string[];
  /** Quảng cáo dẫn tới hội thoại (`ad_ids`) — mắt xích phễu ads → chat. */
  quangCaoIds: string[];
};

/** Cửa sổ xa nhất Pancake chịu (đo 15/09/2026: 90 ngày OK, 400 ngày → HTTP 500). */
export const PANCAKE_CUA_SO_NGAY_TOI_DA = 90;

/**
 * 60 hội thoại mới nhất của page; truyền `lastConversationId` để lấy 60 cái cũ hơn.
 *
 * ĐO THẬT 15/09/2026 — khác spec ở ba chỗ, spec sai thì tin thực tế:
 *  • `since` + `until` (epoch giây) BẮT BUỘC; thiếu → HTTP 500 không lời giải thích.
 *    Cửa sổ tối đa ~90 ngày. Mặc định: 90 ngày tới giờ.
 *  • `type[]=INBOX` → HTTP 500 luôn. Bỏ tham số, lọc `type === "INBOX"` ở đây.
 *  • id hội thoại là `"<page_id>_<PSID>"` (có khi tiền tố là id page khác, page gộp),
 *    KHÔNG phải PSID trần. PSID khách nằm ở `from.id` → dùng để GHÉP lịch sử cũ.
 *  • `last_conversation_id` phân trang đúng (60 cái tiếp, không trùng).
 *
 * `last_sent_by` cho biết ai nói câu cuối — CHÍNH là thứ cột `tin_cuoi_tu_khach` cần.
 * Tin do page gửi có `admin_id`/`admin_name`/`uid` hoặc `id === page_id`.
 */
export async function layHoiThoai(
  pageToken: string,
  pageId: string,
  tuy: {
    lastConversationId?: string;
    chiInbox?: boolean;
    since?: number;
    until?: number;
  } = {},
): Promise<
  | {
      ds: HoiThoaiPancake[];
      /**
       * PHÂN TRANG THEO DANH SÁCH THÔ. Pancake trả 60 hội thoại/trang GỒM cả bình luận;
       * sau khi lọc INBOX có thể còn 14 — đếm theo danh sách đã lọc thì tưởng "hết
       * trang" và bỏ dở cửa sổ (đo 10:21 15/09: cửa sổ 90 ngày của page 69k hội thoại
       * "hết" sau 74 cái). `conNua` và `cuoiId` tính trên danh sách thô.
       */
      conNua: boolean;
      cuoiId: string | null;
    }
  | { loi: string }
> {
  const bayGio = Math.floor(Date.now() / 1000);
  const until = tuy.until ?? bayGio;
  const since = Math.max(
    tuy.since ?? until - PANCAKE_CUA_SO_NGAY_TOI_DA * 86400,
    until - PANCAKE_CUA_SO_NGAY_TOI_DA * 86400,
  );
  const q = new URLSearchParams({
    page_access_token: pageToken,
    order_by: "updated_at",
    since: String(since),
    until: String(until),
  });
  if (tuy.lastConversationId)
    q.set("last_conversation_id", tuy.lastConversationId);

  const j = await goi(
    `${PUBLIC_V2}/pages/${encodeURIComponent(pageId)}/conversations?${q}`,
  );
  const loi = loiCua(j);
  if (loi) return { loi };
  const tho = (j.conversations as Record<string, unknown>[] | undefined) ?? [];
  const conNua = tho.length >= 60;
  const cuoiId = tho.length
    ? String(tho[tho.length - 1].id ?? "") || null
    : null;
  let raw = tho;
  // Chỉ hộp thư riêng — bình luận công khai là chuyện khác, không trộn vào đây.
  if (tuy.chiInbox !== false)
    raw = raw.filter((c) => String(c.type ?? "INBOX") === "INBOX");
  return {
    conNua,
    cuoiId,
    ds: raw.map((c) => {
      const from = (c.from ?? {}) as Record<string, unknown>;
      const cuoi = (c.last_sent_by ?? null) as Record<string, unknown> | null;
      let tuKhach: boolean | null = null;
      if (cuoi) {
        const laPage =
          String(cuoi.id ?? "") === pageId ||
          Boolean(cuoi.admin_id) ||
          Boolean(cuoi.uid) ||
          cuoi.is_automated === true;
        tuKhach = !laPage;
      }
      const tags = ((c.tags as Record<string, unknown>[] | undefined) ?? [])
        .filter((t) => t && t.text && !t.is_deactive)
        .map((t) => String(t.text).trim());
      // `recent_phone_numbers` là mảng object {phone_number, order_id} theo spec; có bản
      // trả mảng chuỗi — nhận cả hai.
      const sdt = ((c.recent_phone_numbers as unknown[] | undefined) ?? [])
        .map((p) =>
          typeof p === "string"
            ? p
            : String((p as Record<string, unknown>)?.phone_number ?? ""),
        )
        .filter((p) => p.length >= 9);
      // Lọc null/undefined TRƯỚC khi ép chuỗi — `String(null)` là "null", một id ma.
      const ads = ((c.ad_ids as unknown[] | null | undefined) ?? [])
        .filter((a) => a != null && a !== "")
        .map((a) => String(a));
      return {
        id: String(c.id ?? ""),
        loai: String(c.type ?? "INBOX"),
        khachId: from.id ? String(from.id) : null,
        khachTen: from.name ? String(from.name) : null,
        tinCuoi: c.snippet ? String(c.snippet).slice(0, 500) : null,
        tinCuoiAt: docThoiGianPancake(c.updated_at),
        tinCuoiTuKhach: tuKhach,
        chuaDoc: c.seen === false,
        soTin: Number(c.message_count ?? 0),
        nhan: tags,
        coThe: Array.isArray(c.tags),
        soDienThoai: sdt,
        quangCaoIds: ads,
      };
    }),
  };
}

export type TinPancake = {
  id: string;
  tuKhach: boolean;
  noiDung: string | null;
  guiLuc: Date;
  dinhKem: unknown;
};

/** Bỏ vỏ HTML Pancake bọc quanh tin (`<div>…</div>`, `<br>`) để lưu chữ sạch. */
function boHtml(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/**
 * 30 tin gần nhất của một hội thoại; `currentCount` = SỐ TIN ĐÃ LẤY để lật về trước
 * (đo 15/09/2026: response KHÔNG có trường current_count, phía gọi tự cộng dồn; trang
 * trả về xếp CŨ → MỚI trong trang). Id hội thoại phải là id đầy đủ Pancake
 * (`<page_id>_<PSID>`) — PSID trần → "conversation_id not found".
 */
export async function layTin(
  pageToken: string,
  pageId: string,
  conversationId: string,
  currentCount?: number,
): Promise<
  | { ds: TinPancake[]; khachId: string | null; khachTen: string | null }
  | { loi: string }
> {
  const q = new URLSearchParams({ page_access_token: pageToken });
  if (currentCount) q.set("current_count", String(currentCount));
  const j = await goi(
    `${PUBLIC_V1}/pages/${encodeURIComponent(pageId)}/conversations/${encodeURIComponent(conversationId)}/messages?${q}`,
  );
  const loi = loiCua(j);
  if (loi) return { loi };
  const from = (j.conv_from ?? {}) as Record<string, unknown>;
  const raw = (j.messages as Record<string, unknown>[] | undefined) ?? [];
  return {
    khachId: from.id ? String(from.id) : null,
    khachTen: from.name ? String(from.name) : null,
    ds: raw
      .filter((m) => m.id)
      .map((m) => {
        const nguoi = (m.from ?? {}) as Record<string, unknown>;
        const goc =
          (m.original_message as string | undefined) ??
          (m.message as string | undefined);
        return {
          id: String(m.id),
          tuKhach: String(nguoi.id ?? "") !== pageId,
          noiDung: goc ? boHtml(String(goc)) || null : null,
          guiLuc: docThoiGianPancake(m.inserted_at) ?? new Date(),
          dinhKem: m.attachments ?? null,
        };
      }),
  };
}

/** Gửi tin nhắn văn bản vào hộp thư. */
export async function guiTin(
  pageToken: string,
  pageId: string,
  conversationId: string,
  vanBan: string,
): Promise<{ ok: true; messageId: string } | { ok: false; loi: string }> {
  const q = new URLSearchParams({ page_access_token: pageToken });
  const j = await goi(
    `${PUBLIC_V1}/pages/${encodeURIComponent(pageId)}/conversations/${encodeURIComponent(conversationId)}/messages?${q}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // `message` và `content_ids` LOẠI TRỪ nhau — gửi cả hai là 500. Chỉ gửi chữ.
      body: JSON.stringify({ action: "reply_inbox", message: vanBan }),
    },
  );
  const loi = loiCua(j);
  if (loi) return { ok: false, loi };
  return { ok: true, messageId: String(j.id ?? "") };
}

/** Nền tảng Pancake báo → kênh trong CRM. Không khớp tên nào thì `khac`. */
export function kenhTuNenTang(
  nenTang: string,
): "facebook" | "instagram" | "zalo_oa" | "khac" {
  const s = nenTang.toLowerCase();
  if (s.includes("instagram")) return "instagram";
  if (s.includes("zalo")) return "zalo_oa";
  if (s.includes("facebook") || s === "fb") return "facebook";
  return "khac";
}

/**
 * THẺ CỦA PAGE kèm MÀU (`GET public_api/v1/pages/{id}/tags`) — đo thật 25/09/2026:
 * `{tags:[{id, text, color:"#d21190", lighten_color, is_deactive}]}`. Chữ thẻ có khi dính
 * khoảng trắng cuối ("Thu Huyền ", "CLy ") — so khớp phải chuẩn hoá. Dùng để tô tên sale
 * trong CRM đúng màu đội đã quen trên Pancake.
 */
export async function layThePage(
  pageToken: string,
  pageId: string,
): Promise<{ the: { id: number; ten: string; mau: string }[] } | { loi: string }> {
  const j = await goi(
    `${PUBLIC_V1}/pages/${encodeURIComponent(pageId)}/tags?page_access_token=${encodeURIComponent(pageToken)}`,
  );
  const loi = loiCua(j);
  if (loi) return { loi };
  const ds = ((j.tags as Record<string, unknown>[] | undefined) ?? [])
    .filter((t) => t && t.text && !t.is_deactive)
    .map((t) => ({ id: Number(t.id), ten: String(t.text), mau: String(t.color ?? "") }));
  return { the: ds };
}

/**
 * GẮN / GỠ MỘT THẺ của hội thoại trên Pancake (28/09/2026 — thẻ gắn trong CRM đẩy ngược
 * sang Pancake). Đo thật 28/09: POST .../conversations/{id}/tags {action, tag_id} →
 * `{"data":[133],"success":true}` — `data` là danh sách id thẻ SAU khi đổi.
 */
export async function doiThePancake(
  pageToken: string,
  pageId: string,
  conversationId: string,
  tagId: number,
  action: "add" | "remove",
): Promise<{ ok: true } | { ok: false; loi: string }> {
  const q = new URLSearchParams({ page_access_token: pageToken });
  const j = await goi(
    `${PUBLIC_V1}/pages/${encodeURIComponent(pageId)}/conversations/${encodeURIComponent(conversationId)}/tags?${q}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, tag_id: String(tagId) }),
    },
  );
  const loi = loiCua(j);
  return loi ? { ok: false, loi } : { ok: true };
}

export type MauCauPancake = {
  tieuDe: string;
  noiDung: string;
  soAnh: number;
  /** Link ảnh content.pancake.vn gửi kèm mẫu (28/09/2026 — tin nhanh có ảnh như Pancake). */
  anh: string[];
  chuDe: string | null;
};

const KHOA_CHU_DE = ["topic", "category", "group", "folder", "tag", "label"];

/** Mọi link ảnh content.pancake.vn nằm đâu đó trong một mẫu (khoá url/src/…). */
function layAnhMau(v: unknown, ra: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) layAnhMau(x, ra);
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === "string" && /url|src/i.test(k) && x.startsWith("https://content.pancake.vn/")) {
        if (!ra.includes(x)) ra.push(x);
      } else layAnhMau(x, ra);
    }
  }
  return ra;
}

function chuDeMau(o: Record<string, unknown>): string | null {
  for (const k of KHOA_CHU_DE) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string") {
      return String((v as { name: string }).name).trim() || null;
    }
  }
  return null;
}

/**
 * MẪU CÂU TRẢ LỜI NHANH của một page (28/09/2026). API công khai (token page) KHÔNG có
 * mẫu câu — đo 28/09 mọi đường /quick_replies đều trả trang HTML. Mẫu câu nằm trong cài
 * đặt page ở API người dùng: GET /api/v1/pages/{id}/settings?access_token=<token cá nhân>.
 * Hình dạng dữ liệu không có tài liệu nên dò mềm: tìm mảng đối tượng có "phím tắt" và
 * "nội dung" lớn nhất trong cây JSON.
 */
export async function layMauCauPancake(
  userToken: string,
  pageId: string,
): Promise<{ ds: MauCauPancake[] } | { loi: string }> {
  const q = new URLSearchParams({ access_token: userToken });
  const j = await goi(`${USER_API}/pages/${encodeURIComponent(pageId)}/settings?${q}`);
  const loi = loiCua(j);
  if (loi) return { loi };
  const ds = timMauCau(j);
  if (ds === null) {
    return { loi: `khong_thay_mau_cau (khoá: ${Object.keys(j).slice(0, 12).join(",")})` };
  }
  return { ds };
}

const KHOA_TIEU_DE = ["shortcut", "short_cut", "keyword", "name", "title"];
const KHOA_NOI_DUNG = ["messages", "message", "text", "content", "replies"];

function chuoiCua(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(chuoiCua).filter(Boolean).join("\n");
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["message", "text", "content", "body"]) {
      if (typeof o[k] === "string") return o[k] as string;
    }
  }
  return "";
}

function demAnh(v: unknown): number {
  if (!v || typeof v !== "object") return 0;
  let n = 0;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (/photo|image|attachment|media/i.test(k) && Array.isArray(x)) n += x.length;
    else if (x && typeof x === "object") n += demAnh(x);
  }
  return n;
}

/** Tìm mảng mẫu câu lớn nhất trong cây JSON; null = không thấy. Xuất ra để test. */
export function timMauCau(goc: unknown): MauCauPancake[] | null {
  let tot: Record<string, unknown>[] | null = null;
  const duyet = (v: unknown, sau: number) => {
    if (sau > 6 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      const obj = v.filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Record<
        string,
        unknown
      >[];
      const hop =
        obj.length > 0 &&
        obj.every(
          (o) =>
            KHOA_TIEU_DE.some((k) => typeof o[k] === "string") &&
            KHOA_NOI_DUNG.some((k) => k in o),
        );
      if (hop && (!tot || obj.length > tot.length)) tot = obj;
      for (const x of v) duyet(x, sau + 1);
      return;
    }
    for (const x of Object.values(v as Record<string, unknown>)) duyet(x, sau + 1);
  };
  duyet(goc, 0);
  if (!tot) return null;
  return (tot as Record<string, unknown>[]).map((o) => {
    const tieuDe = String(KHOA_TIEU_DE.map((k) => o[k]).find((x) => typeof x === "string") ?? "");
    const k = KHOA_NOI_DUNG.find((x) => x in o)!;
    return {
      tieuDe: tieuDe.trim(),
      noiDung: chuoiCua(o[k]).trim(),
      soAnh: demAnh(o),
      anh: layAnhMau(o).slice(0, 10),
      chuDe: chuDeMau(o),
    };
  });
}

/**
 * TẢI ẢNH LÊN PANCAKE để gửi cho khách (28/09/2026). Đo thật: POST
 * public_api/v1/pages/{page}/upload_contents (multipart `file`) →
 * `{"id":"9OZ…","type":"PHOTO","success":true}`. Gửi bằng `guiAnh` với `content_ids`.
 */
export async function taiAnhPancake(
  pageToken: string,
  pageId: string,
  tep: Blob,
  tenTep: string,
): Promise<{ ok: true; id: string } | { ok: false; loi: string }> {
  const q = new URLSearchParams({ page_access_token: pageToken });
  const fd = new FormData();
  fd.append("file", tep, tenTep);
  const j = await goi(`${PUBLIC_V1}/pages/${encodeURIComponent(pageId)}/upload_contents?${q}`, {
    method: "POST",
    body: fd,
  });
  const loi = loiCua(j);
  if (loi) return { ok: false, loi };
  if (!j.id) return { ok: false, loi: "pancake_khong_tra_id_anh" };
  return { ok: true, id: String(j.id) };
}

/** Gửi ảnh đã tải lên (`content_ids` — KHÔNG kèm `message`, hai trường loại trừ nhau). */
export async function guiAnh(
  pageToken: string,
  pageId: string,
  conversationId: string,
  contentIds: string[],
): Promise<{ ok: true; messageId: string } | { ok: false; loi: string }> {
  const q = new URLSearchParams({ page_access_token: pageToken });
  const j = await goi(
    `${PUBLIC_V1}/pages/${encodeURIComponent(pageId)}/conversations/${encodeURIComponent(conversationId)}/messages?${q}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reply_inbox", content_ids: contentIds }),
    },
  );
  const loi = loiCua(j);
  if (loi) return { ok: false, loi };
  return { ok: true, messageId: String(j.id ?? "") };
}

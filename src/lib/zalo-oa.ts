import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { dinhKemZalo, noiDungZalo, tinCuoiZalo } from "@/lib/zalo-tin";

// ════════════════════════════════════════════════════════════════════════════
// ZALO OFFICIAL ACCOUNT — nối OA vào job, đọc và trả lời tin khách NGAY TRONG CRM.
//
// Mục tiêu chủ đặt 08/09/2026: nhân viên chat cả page Facebook lẫn Zalo trên MỘT giao
// diện. Nền đã sẵn: `kenh_chat` có `zalo_oa`, bảng `conversations`/`conversation_messages`
// không gắn với Facebook. Thiếu đúng lớp gọi API Zalo — chính là tệp này.
//
// BA CHỖ ZALO KHÁC HẲN FACEBOOK, sai một cái là hỏng âm thầm:
//
//  1. TOKEN SỐNG 1 GIỜ. Facebook cho token page 60 ngày, Zalo chỉ 1 giờ, kèm một
//     `refresh_token` sống 3 tháng. Không tự làm mới thì OA rụng sau đúng 60 phút và
//     mọi thứ im lặng dừng. Vì thế phải LƯU CẢ HAI token và làm mới trước mỗi lần dùng.
//  2. REFRESH TOKEN CHỈ DÙNG ĐƯỢC MỘT LẦN. Mỗi lần làm mới, Zalo trả về refresh_token
//     MỚI và huỷ cái cũ. Quên ghi đè cái mới là lần sau mất quyền, phải nối lại tay.
//  3. CỬA SỔ TRẢ LỜI 7 NGÀY (Facebook là 24 giờ). Quá hạn thì phải dùng tin ZNS trả
//     phí — API trả lỗi rõ, đừng nuốt.
//
// CẦN CẤU HÌNH: `ZALO_APP_ID` + `ZALO_APP_SECRET` (tạo ứng dụng ở developers.zalo.me),
// và khai đúng URL gọi lại trong phần Đăng nhập của ứng dụng đó.
// ════════════════════════════════════════════════════════════════════════════

const OAUTH = "https://oauth.zaloapp.com/v4/oa";
const API = "https://openapi.zalo.me";

export function zaloDaCauHinh(): boolean {
  return Boolean(process.env.ZALO_APP_ID && process.env.ZALO_APP_SECRET);
}

export function thieuCauHinhZalo(): { appId: boolean; appSecret: boolean } {
  return {
    appId: !process.env.ZALO_APP_ID,
    appSecret: !process.env.ZALO_APP_SECRET,
  };
}

export function maUngDungZalo(): string | null {
  return process.env.ZALO_APP_ID ?? null;
}

/** URL gọi lại phải TRÙNG y hệt cái khai trong ứng dụng Zalo. */
export function urlChuyenHuongZalo(): string {
  const goc = process.env.APP_URL || "https://crm.huongchatkids.com";
  return `${goc.replace(/\/$/, "")}/api/zalo/callback`;
}

/** `state` mang theo job đang nối + chống giả mạo — cùng cách làm với Facebook. */
export function taoStateZalo(projectId: number, userId: number): string {
  const nonce = randomBytes(9).toString("base64url");
  const than = `${projectId}.${userId}.${Date.now()}.${nonce}`;
  const ky = createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(than)
    .digest("base64url");
  return `${than}.${ky}`;
}

export function docStateZalo(
  state: string,
): { projectId: number; userId: number } | null {
  const phan = state.split(".");
  if (phan.length !== 5) return null;
  const than = phan.slice(0, 4).join(".");
  const mong = createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(than)
    .digest("base64url");
  const a = Buffer.from(phan[4]);
  const b = Buffer.from(mong);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const luc = Number(phan[2]);
  if (!Number.isFinite(luc) || Date.now() - luc > 60 * 60_000) return null;
  const projectId = Number(phan[0]);
  const userId = Number(phan[1]);
  if (!Number.isInteger(projectId) || !Number.isInteger(userId)) return null;
  return { projectId, userId };
}

export function urlDangNhapZalo(state: string): string {
  const q = new URLSearchParams({
    app_id: process.env.ZALO_APP_ID!,
    redirect_uri: urlChuyenHuongZalo(),
    state,
  });
  return `${OAUTH}/permission?${q}`;
}

export type BoToken = {
  accessToken: string;
  refreshToken: string;
  /** Mốc hết hạn (ms). Trừ hao 5 phút để không dùng đúng token vừa chết. */
  hetHan: number;
};

/**
 * Zalo nhận thân yêu cầu dạng form, khoá bí mật đi ở HEADER `secret_key` — KHÔNG phải
 * trong thân như Facebook. Gửi sai chỗ thì trả lỗi -201 rất khó đoán.
 */
async function goiOauth(
  than: Record<string, string>,
): Promise<Record<string, unknown>> {
  const res = await fetch(`${OAUTH}/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      secret_key: process.env.ZALO_APP_SECRET ?? "",
    },
    body: new URLSearchParams({ app_id: process.env.ZALO_APP_ID!, ...than }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

function docBoToken(j: Record<string, unknown>): BoToken | null {
  const at = j.access_token as string | undefined;
  const rt = j.refresh_token as string | undefined;
  if (!at || !rt) return null;
  // `expires_in` là SỐ GIÂY dạng CHUỖI. Trừ hao 5 phút.
  const giay = Number(j.expires_in ?? 3600) || 3600;
  return {
    accessToken: at,
    refreshToken: rt,
    hetHan: Date.now() + Math.max(60, giay - 300) * 1000,
  };
}

/** Đổi `code` sau khi người dùng đồng ý → bộ token đầu tiên. */
export async function doiCodeLayToken(
  code: string,
  codeVerifier?: string,
): Promise<{ token: BoToken } | { loi: string }> {
  const j = await goiOauth({
    code,
    grant_type: "authorization_code",
    ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
  });
  const bo = docBoToken(j);
  if (!bo) {
    return {
      loi: String(j.error_description ?? j.message ?? "khong_doi_duoc_code"),
    };
  }
  return { token: bo };
}

/**
 * Làm mới token.
 *
 * ⚠️ Kết quả CHỨA `refresh_token` MỚI và Zalo huỷ cái cũ ngay. Nơi gọi BẮT BUỘC ghi đè
 * cả hai token xuống CSDL — giữ lại cái cũ là lần sau mất quyền, phải nối lại tay.
 */
export async function lamMoiToken(
  refreshToken: string,
): Promise<{ token: BoToken } | { loi: string }> {
  const j = await goiOauth({
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const bo = docBoToken(j);
  if (!bo) {
    return {
      loi: String(j.error_description ?? j.message ?? "khong_lam_moi_duoc"),
    };
  }
  return { token: bo };
}

async function goiApi(
  duongDan: string,
  accessToken: string,
  data?: Record<string, unknown>,
  method: "GET" | "POST" = "GET",
): Promise<Record<string, unknown>> {
  const url =
    method === "GET"
      ? `${API}${duongDan}?data=${encodeURIComponent(JSON.stringify(data ?? {}))}`
      : `${API}${duongDan}`;
  const res = await fetch(url, {
    method,
    headers: {
      access_token: accessToken,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(data ?? {}) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

/** Thông tin OA vừa nối — để lưu tên và id thật thay vì bắt người dùng gõ. */
export async function layThongTinOA(
  accessToken: string,
): Promise<{ id: string; ten: string } | null> {
  const j = await goiApi("/v2.0/oa/getoa", accessToken);
  const d = (j.data ?? {}) as Record<string, unknown>;
  const id = d.oa_id ?? d.oaid;
  if (!id) return null;
  return { id: String(id), ten: String(d.name ?? "Zalo OA") };
}

export type HoiThoaiZalo = {
  /** user_id của khách — Zalo không có id hội thoại riêng, dùng luôn id người. */
  khachId: string;
  khachTen: string;
  tinCuoi: string | null;
  tinCuoiAt: Date | null;
  /** Tin cuối do khách gửi (true) hay OA gửi (false). */
  tinCuoiTuKhach: boolean | null;
};

/**
 * Danh sách hội thoại gần nhất của OA.
 *
 * Zalo trả `src`: 1 = tin do NGƯỜI DÙNG (khách) gửi, 0 = tin do OA gửi. (Sửa 02/12/2026: bản đầu đọc ngược — tin
 * khách "Test" hiện thành tin shop và không báo ai; đo trên OA thật.) Đây chính là thứ cần để
 * biết ai đang chờ ai (xem cột `tin_cuoi_tu_khach`).
 */
export async function layHoiThoaiGanDay(
  accessToken: string,
  offset = 0,
  count = 10,
  oaId?: string | null,
): Promise<{ ds: HoiThoaiZalo[] } | { loi: string }> {
  const j = await goiApi("/v2.0/oa/listrecentchat", accessToken, {
    offset,
    // Zalo chặn cứng tối đa 10 mỗi lần — xin nhiều hơn là trả lỗi, không phải cắt bớt.
    count: Math.min(10, Math.max(1, count)),
  });
  if (Number(j.error ?? 0) !== 0) {
    return { loi: String(j.message ?? `zalo_loi_${j.error}`) };
  }
  const raw = (j.data as Record<string, unknown>[] | undefined) ?? [];
  return {
    ds: raw.map((c) => {
      const src = c.src;
      return {
        // Tin do OA gửi thì "from" là CHÍNH OA → khách nằm ở "to" (04/12/2026: có hội thoại rác mang mã OA).
        khachId: laOA(c.from_id, oaId) ? String(c.to_id ?? "") : String(c.from_id ?? c.user_id ?? ""),
        khachTen: String(
          (laOA(c.from_id, oaId) ? c.to_display_name : c.from_display_name) ?? c.display_name ?? "Khách Zalo",
        ),
        tinCuoi: tinCuoiZalo(c)?.slice(0, 500) ?? null,
        tinCuoiAt: c.time ? new Date(Number(c.time)) : null,
        tinCuoiTuKhach: src == null ? null : Number(src) === 1,
      };
    }),
  };
}

const laOA = (id: unknown, oaId?: string | null) => !!oaId && id != null && String(id) === oaId;

export type TinZalo = {
  id: string;
  tuKhach: boolean;
  noiDung: string | null;
  /** Ảnh / sticker / tệp… dạng mảng kiểu Pancake (lib/zalo-tin.ts) — null nếu tin chữ. */
  dinhKem: Record<string, unknown>[] | null;
  guiLuc: Date;
};

/** Tin nhắn của MỘT khách. */
export async function layTinCuaKhach(
  accessToken: string,
  khachId: string,
  count = 10,
): Promise<{ ds: TinZalo[] } | { loi: string }> {
  const j = await goiApi("/v2.0/oa/conversation", accessToken, {
    user_id: khachId,
    offset: 0,
    count: Math.min(10, Math.max(1, count)),
  });
  if (Number(j.error ?? 0) !== 0) {
    return { loi: String(j.message ?? `zalo_loi_${j.error}`) };
  }
  const raw = (j.data as Record<string, unknown>[] | undefined) ?? [];
  return {
    ds: raw
      .filter((m) => m.message_id)
      .map((m) => ({
        id: String(m.message_id),
        tuKhach: Number(m.src) === 1,
        noiDung: noiDungZalo(m),
        dinhKem: dinhKemZalo(m),
        guiLuc: new Date(Number(m.time ?? Date.now())),
      })),
  };
}

/**
 * Gửi tin trả lời cho khách.
 *
 * Dùng loại tin CHĂM SÓC KHÁCH HÀNG — hợp lệ trong 7 ngày kể từ tin cuối của khách.
 * Quá hạn Zalo từ chối; lúc đó phải dùng tin ZNS trả phí, KHÔNG lặng lẽ bỏ qua.
 */
export async function guiTinZalo(
  accessToken: string,
  khachId: string,
  vanBan: string,
): Promise<{ ok: true; messageId: string } | { ok: false; loi: string }> {
  const j = await goiApi(
    "/v3.0/oa/message/cs",
    accessToken,
    { recipient: { user_id: khachId }, message: { text: vanBan } },
    "POST",
  );
  const ma = Number(j.error ?? 0);
  if (ma !== 0) {
    // -32 / -213: ngoài cửa sổ cho phép nhắn. Nói đúng nguyên nhân cho người dùng.
    if (ma === -32 || ma === -213) return { ok: false, loi: "qua_han_7_ngay" };
    return { ok: false, loi: String(j.message ?? `zalo_loi_${ma}`) };
  }
  const d = (j.data ?? {}) as Record<string, unknown>;
  return { ok: true, messageId: String(d.message_id ?? "") };
}

/**
 * GỬI ẢNH CHO KHÁCH QUA ZALO OA (02/12/2026 — chủ: "mình có thể gửi video hoặc ảnh cho khách").
 * Hai bước: tải ảnh lên `/v2.0/oa/upload/image` (multipart trường `file`, JPG/PNG ≤ 1MB) → `attachment_id`, rồi gửi
 * tin tư vấn dạng template "media". Video: API tin tư vấn của Zalo KHÔNG cho gửi (chỉ nhận) — xem CLAUDE.md.
 */
export const ANH_ZALO_TOI_DA = 1024 * 1024;

export async function taiAnhLenZalo(
  accessToken: string,
  anh: Uint8Array<ArrayBuffer>,
  ten: string,
): Promise<{ ok: true; id: string } | { ok: false; loi: string }> {
  const fd = new FormData();
  fd.append("file", new Blob([anh], { type: "image/jpeg" }), ten);
  const res = await fetch(`${API}/v2.0/oa/upload/image`, {
    method: "POST",
    headers: { access_token: accessToken },
    body: fd,
    cache: "no-store",
    signal: AbortSignal.timeout(60_000),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const d = (j.data ?? {}) as Record<string, unknown>;
  const id = d.attachment_id ?? d.token;
  if (Number(j.error ?? 0) !== 0 || !id) {
    return { ok: false, loi: String(j.message ?? `zalo_loi_${j.error ?? "tai_anh"}`) };
  }
  return { ok: true, id: String(id) };
}

export async function guiAnhZaloApi(
  accessToken: string,
  khachId: string,
  attachmentId: string,
): Promise<{ ok: true; messageId: string } | { ok: false; loi: string }> {
  const j = await goiApi(
    "/v3.0/oa/message/cs",
    accessToken,
    {
      recipient: { user_id: khachId },
      message: {
        attachment: {
          type: "template",
          payload: { template_type: "media", elements: [{ media_type: "image", attachment_id: attachmentId }] },
        },
      },
    },
    "POST",
  );
  const ma = Number(j.error ?? 0);
  if (ma !== 0) {
    if (ma === -32 || ma === -213) return { ok: false, loi: "qua_han_7_ngay" };
    return { ok: false, loi: String(j.message ?? `zalo_loi_${ma}`) };
  }
  const d = (j.data ?? {}) as Record<string, unknown>;
  return { ok: true, messageId: String(d.message_id ?? "") };
}

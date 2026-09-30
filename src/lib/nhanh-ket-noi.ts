import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { nhanhSettings } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { postV3, type NhanhCred } from "@/lib/nhanh";

// ════════════════════════════════════════════════════════════════════════════
// KẾT NỐI CỬA HÀNG NHANH RIÊNG CHO MỘT JOB (30/09/2026 — chủ: "tích hợp phần mềm
// Nhanh riêng biệt cho dự án HC COS").
//
// Dùng lại app Nhanh sẵn có (NHANH_APP_ID + NHANH_SECRET): admin bấm "Kết nối" →
// nhanh.vn/oauth → chủ cửa hàng đăng nhập, chọn quyền → Nhanh gửi accessCode về
// /api/nhanh/ket-noi/callback → đổi lấy accessToken (hạn 1 năm, không refresh).
//
// ⚠️ CHẶN KẾT NỐI LẠI CỬA HÀNG CHUNG (HCMAB): Nhanh v3 chỉ giữ MỘT token cho mỗi cặp
// app + cửa hàng — token mới sinh ra thì token cũ chết sau 15 phút. Nếu ai lỡ đăng
// nhập tài khoản HCMAB ở bước này, token trong biến môi trường chết → HCMAB + HC3DO
// đứng lên đơn. Nên từ chối TRƯỚC khi lưu (token mới vẫn đã sinh — xem thông báo lỗi).
// ════════════════════════════════════════════════════════════════════════════

export const COOKIE_KET_NOI = "nhanh_ket_noi";
const OAUTH_URL = "https://nhanh.vn/oauth";
const DOI_TOKEN_URL = "https://pos.open.nhanh.vn/v3.0/app/getaccesstoken";

export function duongCallback(goc: string): string {
  return `${goc.replace(/\/$/, "")}/api/nhanh/ket-noi/callback`;
}

/**
 * APP NHANH DÙNG ĐỂ NỐI JOB NÀY (01/10/2026 — HC COS có tài khoản Nhanh + app riêng): job
 * đã khai App ID + khoá bí mật riêng → dùng app đó; chưa khai → app chung (biến môi trường).
 * null = không có app nào dùng được (hoặc khoá hỏng).
 */
export async function appCuaJob(projectId: number): Promise<{ appId: string; secret: string; rieng: boolean } | null> {
  const row = await db.query.nhanhSettings.findFirst({ where: eq(nhanhSettings.projectId, projectId) });
  if (row?.nhanhAppId && row.nhanhAppSecretCipher) {
    try {
      return { appId: row.nhanhAppId, secret: decryptSecret(row.nhanhAppSecretCipher), rieng: true };
    } catch {
      return null;
    }
  }
  const appId = process.env.NHANH_APP_ID;
  const secret = process.env.NHANH_SECRET;
  return appId && secret ? { appId, secret, rieng: false } : null;
}

export async function linkDangNhapNhanh(goc: string, projectId: number): Promise<string | null> {
  const app = await appCuaJob(projectId);
  if (!app) return null;
  const appId = app.appId;
  const u = new URL(OAUTH_URL);
  u.searchParams.set("appId", appId);
  u.searchParams.set("returnLink", duongCallback(goc));
  return u.toString();
}

type KetQua = { ok: true; businessId: string } | { ok: false; loi: string };

/** Đổi accessCode → token rồi lưu vào job. Mọi lỗi trả chữ tiếng Việt cho admin đọc. */
export async function hoanTatKetNoi(
  projectId: number,
  accessCode: string,
  actorId: number,
): Promise<KetQua> {
  const app = await appCuaJob(projectId);
  if (!app) return { ok: false, loi: "Job chưa có app Nhanh dùng được (khai App ID + Secret key, hoặc máy chủ thiếu NHANH_APP_ID / NHANH_SECRET)." };
  const appId = app.appId;
  const secretKey = app.secret;

  let j: {
    code?: number;
    messages?: unknown;
    data?: { accessToken?: string; businessId?: number | string; expiredAt?: number | string; depotIds?: unknown };
  };
  try {
    const r = await fetch(`${DOI_TOKEN_URL}?appId=${encodeURIComponent(appId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessCode, secretKey }),
      signal: AbortSignal.timeout(20_000),
    });
    j = await r.json();
  } catch (e) {
    return { ok: false, loi: `Không gọi được Nhanh: ${(e as Error).message}` };
  }
  const d = j?.data;
  if (j?.code !== 1 || !d?.accessToken || !d.businessId) {
    return { ok: false, loi: `Nhanh từ chối mã truy cập: ${JSON.stringify(j?.messages ?? j).slice(0, 200)}` };
  }
  const businessId = String(d.businessId);

  if (businessId === process.env.NHANH_BUSINESS_ID) {
    return {
      ok: false,
      loi:
        `Tài khoản vừa đăng nhập là cửa hàng CHUNG (${businessId} — HCMAB). Không lưu. ` +
        "Nhanh vừa cấp token mới cho cửa hàng này nên token đang chạy sẽ hết hiệu lực sau 15 phút — báo kỹ thuật cập nhật NHANH_ACCESS_TOKEN_V3 ngay.",
    };
  }
  const trung = await db.query.nhanhSettings.findFirst({
    where: and(eq(nhanhSettings.nhanhBusinessId, businessId), ne(nhanhSettings.projectId, projectId)),
  });
  if (trung) {
    return { ok: false, loi: `Cửa hàng Nhanh ${businessId} đang gắn với job khác (#${trung.projectId}).` };
  }

  const hetHan = hanToken(d.expiredAt);
  const khoDau = Array.isArray(d.depotIds) ? Number(d.depotIds[0]) : NaN;
  const truoc = await db.query.nhanhSettings.findFirst({ where: eq(nhanhSettings.projectId, projectId) });
  // Đổi sang cửa hàng khác thì bỏ kho/nguồn/NV cũ — ID đó thuộc cửa hàng cũ.
  const doiCuaHang = !!truoc?.nhanhBusinessId && truoc.nhanhBusinessId !== businessId;
  const giuCu = truoc && !doiCuaHang;
  const giaTri = {
    nhanhAppId: appId,
    nhanhBusinessId: businessId,
    nhanhTokenCipher: encryptSecret(d.accessToken),
    nhanhTokenHetHan: hetHan,
    nhanhDepotId: giuCu && truoc.nhanhDepotId ? truoc.nhanhDepotId : Number.isInteger(khoDau) && khoDau > 0 ? khoDau : null,
    nhanhDungChung: false,
    ...(giuCu ? {} : { sourceDefaultId: null, nhanhStaffId: null, sourceInbox: null, sourceInboxId: null }),
    updatedBy: actorId,
    updatedAt: new Date(),
  };
  if (truoc) {
    await db.update(nhanhSettings).set(giaTri).where(eq(nhanhSettings.projectId, projectId));
  } else {
    await db.insert(nhanhSettings).values({ projectId, ...giaTri, sourceDefault: "", nhanhStaffName: "" });
  }
  return { ok: true, businessId };
}

function hanToken(v: unknown): Date | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return new Date(n < 1e12 ? n * 1000 : n);
  const t = new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t;
}

export type MucNhanh = { id: number; ten: string };

/** Danh sách kho / nguồn / nhân viên của cửa hàng riêng — để admin chọn thay vì gõ ID. */
export async function danhMucCuaHang(cred: NhanhCred): Promise<{
  kho: MucNhanh[];
  nguon: MucNhanh[];
  nhanVien: MucNhanh[];
  loi?: string;
}> {
  const lay = async (path: string, tenCua: (x: Record<string, unknown>) => unknown) => {
    const ra: MucNhanh[] = [];
    let next: unknown;
    for (let i = 0; i < 5; i++) {
      const j = (await postV3(path, { paginator: { size: 100, ...(next ? { next } : {}) } }, cred)) as {
        code?: number;
        messages?: unknown;
        data?: unknown;
        paginator?: { next?: unknown };
      };
      if (j?.code !== 1) throw new Error(`${path}: ${JSON.stringify(j?.messages ?? j).slice(0, 160)}`);
      const ds = Array.isArray(j.data) ? j.data : Object.values((j.data ?? {}) as object);
      for (const x of ds as Record<string, unknown>[]) {
        if (x?.status != null && Number(x.status) !== 1) continue;
        const id = Number(x?.id);
        if (Number.isInteger(id) && id > 0) ra.push({ id, ten: String(tenCua(x) ?? id) });
      }
      next = j.paginator?.next;
      if (!next) break;
    }
    return ra;
  };
  const loi: string[] = [];
  const an = <T,>(p: Promise<T[]>) =>
    p.catch((e: Error) => {
      loi.push(e.message);
      return [] as T[];
    });
  const [kho, nguon, nhanVien] = await Promise.all([
    an(lay("/business/depot", (x) => x.name)),
    an(lay("/order/source", (x) => x.name)),
    an(lay("/business/user", (x) => x.fullName ?? x.name ?? x.username)),
  ]);
  return { kho, nguon, nhanVien, ...(loi.length ? { loi: loi.join(" | ") } : {}) };
}

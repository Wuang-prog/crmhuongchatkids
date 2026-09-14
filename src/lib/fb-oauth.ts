import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// ════════════════════════════════════════════════════════════════════════════
// ĐĂNG NHẬP FACEBOOK RIÊNG CHO TỪNG NGƯỜI — nối page vào job.
//
// Chủ chốt 26/08/2026: "mỗi nhân viên, mỗi quản lý tự login nick và tự chọn page họ
// có". Nghĩa là hệ thống KHÔNG dùng token cá nhân của chủ để thay mặt cả công ty —
// token đó là của riêng chủ, và dùng nó thì mọi job đều nhìn thấy mọi page của chủ.
//
// Mỗi người bấm nối sẽ tự đăng nhập Facebook của họ, tự chọn page họ có quyền, và
// CRM lưu TOKEN CỦA PAGE (không lưu token cá nhân) gắn với ĐÚNG job đó.
//
// CẦN CẤU HÌNH: FB_APP_ID + FB_APP_SECRET lấy trong trang quản trị ứng dụng Meta,
// và đăng ký URL chuyển hướng. Thiếu thì nút nối báo rõ là chưa cấu hình, không im lặng.
// ════════════════════════════════════════════════════════════════════════════

const GRAPH = "https://graph.facebook.com/v21.0";

/** Quyền tối thiểu để đọc và trả lời tin nhắn của page mà người dùng quản lý. */
export const QUYEN_FB = [
  "pages_show_list",
  "pages_messaging",
  "pages_manage_metadata",
  "pages_read_engagement",
].join(",");

export function fbDaCauHinh(): boolean {
  return Boolean(process.env.FB_APP_ID && process.env.FB_APP_SECRET);
}

/** Còn thiếu đúng những gì — để màn hình nói rõ thay vì bắt người dùng đoán. */
export function thieuCauHinh(): { appId: boolean; appSecret: boolean } {
  return {
    appId: !process.env.FB_APP_ID,
    appSecret: !process.env.FB_APP_SECRET,
  };
}

/** Mã ứng dụng đang dùng — hiện ra để đối chiếu với trang quản trị Meta. */
export function maUngDung(): string | null {
  return process.env.FB_APP_ID ?? null;
}

/** URL chuyển hướng phải TRÙNG y hệt cái đăng ký trong ứng dụng Meta. */
export function urlChuyenHuong(): string {
  const goc = process.env.APP_URL || "https://crm.huongchatkids.com";
  return `${goc.replace(/\/$/, "")}/api/fb/callback`;
}

/**
 * `state` mang theo job đang nối + chống giả mạo (CSRF).
 * Ký bằng SESSION_SECRET để callback biết chắc là do chính hệ thống phát ra.
 */
export function taoState(projectId: number, userId: number): string {
  const nonce = randomBytes(9).toString("base64url");
  const than = `${projectId}.${userId}.${Date.now()}.${nonce}`;
  const ky = createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(than)
    .digest("base64url");
  return `${than}.${ky}`;
}

export type StateDaGiaiMa = { projectId: number; userId: number } | null;

/**
 * Trả null khi chữ ký sai hoặc quá hạn.
 *
 * 26/08/2026 — nới từ 15 lên 60 phút. Lần nối đầu tiên hỏng đúng vì cái này: chủ bấm
 * nối, rồi mất hơn 15 phút vào trang quản trị Meta khai miền ứng dụng, quay lại thì
 * phiên đã chết và Facebook trả về `state_khong_hop_le`. Việc cấu hình bên Meta mất
 * thời gian là chuyện thường, 15 phút quá ngắn.
 */
export function docState(state: string): StateDaGiaiMa {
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

/**
 * Ứng dụng này là loại **Kinh doanh** nên Facebook chạy "Đăng nhập bằng Facebook cho
 * Doanh nghiệp" (thấy rõ ở `is_business_login=1` Facebook tự chèn vào URL đăng nhập,
 * và ở đường dẫn `/business-login/settings/` trong bảng điều khiển).
 *
 * Kiểu đăng nhập đó khai quyền trong một **Cấu hình** bên Meta rồi truyền `config_id`,
 * KHÔNG truyền `scope`. Truyền cả hai thì Meta bỏ qua `scope`, và lỗi báo về rất khó lần.
 *
 * Để `FB_CONFIG_ID` là tuỳ chọn: chưa có thì vẫn chạy kiểu cổ điển bằng `scope`. Nhờ vậy
 * lúc cần chuyển sang Business Login chỉ phải thêm một dòng biến môi trường, không phải
 * dựng lại và triển khai lại cả ứng dụng.
 */
export function maCauHinh(): string | null {
  return process.env.FB_CONFIG_ID || null;
}

export function urlDangNhap(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.FB_APP_ID!,
    redirect_uri: urlChuyenHuong(),
    state,
    response_type: "code",
  });
  const cauHinh = maCauHinh();
  if (cauHinh) q.set("config_id", cauHinh);
  else q.set("scope", QUYEN_FB);
  return `https://www.facebook.com/v21.0/dialog/oauth?${q}`;
}

async function goi(url: string): Promise<Record<string, unknown>> {
  const r = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  return (await r.json().catch(() => ({}))) as Record<string, unknown>;
}

/** Đổi `code` lấy token người dùng, rồi ĐỔI TIẾP sang token dài hạn (60 ngày). */
export async function doiCodeLayTokenDaiHan(
  code: string,
): Promise<{ token: string } | { loi: string }> {
  const q1 = new URLSearchParams({
    client_id: process.env.FB_APP_ID!,
    client_secret: process.env.FB_APP_SECRET!,
    redirect_uri: urlChuyenHuong(),
    code,
  });
  const j1 = await goi(`${GRAPH}/oauth/access_token?${q1}`);
  const ngan = j1.access_token as string | undefined;
  if (!ngan) {
    return {
      loi: String(
        (j1.error as Record<string, unknown> | undefined)?.message ??
          "khong_doi_duoc_code",
      ),
    };
  }

  // Token ngắn hạn chỉ sống ~1-2 giờ. Không đổi sang dài hạn thì hôm sau page rụng.
  const q2 = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: process.env.FB_APP_ID!,
    client_secret: process.env.FB_APP_SECRET!,
    fb_exchange_token: ngan,
  });
  const j2 = await goi(`${GRAPH}/oauth/access_token?${q2}`);
  const dai = (j2.access_token as string | undefined) ?? ngan;
  return { token: dai };
}

/**
 * Token này có đúng của ỨNG DỤNG MÌNH không.
 * Trình duyệt gửi token lên thì không được tin ngay — token của ứng dụng khác cũng là
 * chuỗi hợp lệ, nhận bừa là cho phép nhét page lạ vào job.
 */
export async function kiemTokenCuaUngDung(
  token: string,
): Promise<{ ok: true } | { ok: false; loi: string }> {
  const appId = process.env.FB_APP_ID;
  const secret = process.env.FB_APP_SECRET;
  if (!appId || !secret) return { ok: false, loi: "chua_cau_hinh" };
  const q = new URLSearchParams({
    input_token: token,
    access_token: `${appId}|${secret}`,
  });
  const j = await goi(`${GRAPH}/debug_token?${q}`);
  const d = (j.data ?? {}) as Record<string, unknown>;
  if (!d.is_valid) return { ok: false, loi: "token_het_han" };
  if (String(d.app_id ?? "") !== appId) return { ok: false, loi: "khac_ung_dung" };
  return { ok: true };
}

/** Đổi token ngắn hạn của trình duyệt sang token dài hạn (60 ngày). */
export async function doiTokenNganSangDaiHan(
  ngan: string,
): Promise<{ token: string } | { loi: string }> {
  const q = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: process.env.FB_APP_ID!,
    client_secret: process.env.FB_APP_SECRET!,
    fb_exchange_token: ngan,
  });
  const j = await goi(`${GRAPH}/oauth/access_token?${q}`);
  const dai = j.access_token as string | undefined;
  return dai ? { token: dai } : { loi: "khong_doi_duoc" };
}

export type PageCuaNguoi = {
  id: string;
  ten: string;
  token: string;
  /** Người này có quyền nhắn tin trên page không. */
  nhanTinDuoc: boolean;
};

/** Danh sách page mà CHÍNH người vừa đăng nhập có quyền quản lý. */
export async function layPageCuaNguoi(
  tokenNguoi: string,
): Promise<PageCuaNguoi[]> {
  const q = new URLSearchParams({
    fields: "id,name,access_token,tasks",
    limit: "100",
    access_token: tokenNguoi,
  });
  const j = await goi(`${GRAPH}/me/accounts?${q}`);
  const ds = (j.data as Record<string, unknown>[] | undefined) ?? [];
  return ds.map((p) => {
    const tasks = (p.tasks as string[] | undefined) ?? [];
    return {
      id: String(p.id),
      ten: String(p.name ?? ""),
      token: String(p.access_token ?? ""),
      // `MESSAGING` = được trả lời tin nhắn. Không có thì nối vào cũng chỉ đọc được.
      nhanTinDuoc: tasks.includes("MESSAGING"),
    };
  });
}

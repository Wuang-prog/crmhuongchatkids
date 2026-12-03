import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts, conversations, projectAdConfigs } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { linkHopThuFacebook } from "@/lib/lien-ket-hoi-thoai";

/**
 * NÚT "MỞ TRÊN FACEBOOK" — VÀO ĐÚNG KHÁCH (03/12/2026, chủ chọn "cách 2").
 *
 * Hộp thư Business (business.facebook.com/latest/inbox) cần MÃ CUỘC TRÒ CHUYỆN (số trần của
 * id Graph "t_123…") ở `selected_item_id` — đưa PSID (mã khách theo page, thứ CRM có) thì nó
 * chỉ mở hộp thư chung (chủ báo 03/12). Pancake KHÔNG trả mã này (đo 03/12: chỉ psid, global_id
 * thường null). Nên lúc bấm: token Facebook của job (project_ad_configs.fb_token_cipher — token
 * quảng cáo) → token page → `/{page}/conversations?user_id=PSID` → mã cuộc trò chuyện.
 * Facebook từ chối (token thiếu quyền page/tin nhắn) → mở hội thoại trên Pancake (vẫn đúng
 * khách) và ghi `[mo-facebook]` vào journal để biết cần cấp quyền gì.
 */
const GRAPH = "https://graph.facebook.com/v21.0";
const GIO = 3_600_000;

const tokenPage = new Map<string, { token: string; luc: number }>();
const daTim = new Map<number, { url: string; luc: number }>();
let loiGanNhat: { luc: number; loi: string } | null = null;

/** Lỗi gần nhất khi hỏi Facebook (để chẩn đoán, không chứa token). */
export function loiMoFacebookGanNhat() {
  return loiGanNhat;
}

async function goi(url: string): Promise<Record<string, unknown>> {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  return (await r.json().catch(() => ({}))) as Record<string, unknown>;
}

function loiCua(j: Record<string, unknown>): string | null {
  const e = j.error as { message?: string; code?: number; error_subcode?: number } | undefined;
  if (!e) return null;
  return `${e.code ?? "?"}/${e.error_subcode ?? "-"} ${String(e.message ?? "").replace(/EAA[A-Za-z0-9]+/g, "EAA…").slice(0, 200)}`;
}

/** Các token Facebook có thể dùng: job của hội thoại trước, rồi job khác (2 job chung tài khoản). */
async function dsTokenNguoiDung(projectId: number): Promise<string[]> {
  const rows = await db
    .select({ projectId: projectAdConfigs.projectId, cipher: projectAdConfigs.fbTokenCipher })
    .from(projectAdConfigs);
  const sap = rows
    .filter((r) => r.cipher)
    .sort((a, b) => Number(b.projectId === projectId) - Number(a.projectId === projectId));
  const ra: string[] = [];
  for (const r of sap) {
    try {
      const t = decryptSecret(r.cipher!);
      if (!ra.includes(t)) ra.push(t);
    } catch {
      /* token hỏng — bỏ qua */
    }
  }
  return ra;
}

async function layTokenPage(projectId: number, pageId: string): Promise<{ token: string } | { loi: string }> {
  const nho = tokenPage.get(pageId);
  if (nho && Date.now() - nho.luc < GIO) return { token: nho.token };
  const dsToken = await dsTokenNguoiDung(projectId);
  if (!dsToken.length) return { loi: "job chưa có token Facebook (Quảng cáo)" };
  let loi = "";
  for (const t of dsToken) {
    const j = await goi(`${GRAPH}/${encodeURIComponent(pageId)}?fields=access_token&access_token=${encodeURIComponent(t)}`);
    if (typeof j.access_token === "string") {
      tokenPage.set(pageId, { token: j.access_token, luc: Date.now() });
      return { token: j.access_token };
    }
    loi = loiCua(j) ?? "không có access_token của page (tài khoản token không quản trị page?)";
  }
  return { loi: `token page: ${loi}` };
}

/** Tìm mã cuộc trò chuyện Facebook (số trần) của khách PSID trên page. */
async function timMaCuocTroChuyen(projectId: number, pageId: string, psid: string): Promise<{ ma: string } | { loi: string }> {
  const tp = await layTokenPage(projectId, pageId);
  if ("loi" in tp) return tp;
  const j = await goi(
    `${GRAPH}/${encodeURIComponent(pageId)}/conversations?user_id=${encodeURIComponent(psid)}&fields=id,link&access_token=${encodeURIComponent(tp.token)}`,
  );
  const loi = loiCua(j);
  if (loi) {
    // Token page có thể đã bị làm mới — lần sau lấy lại.
    tokenPage.delete(pageId);
    return { loi: `conversations: ${loi}` };
  }
  const ds = (j.data as { id?: string; link?: string }[] | undefined) ?? [];
  const ma = String(ds[0]?.id ?? "").replace(/^t_/, "");
  if (!/^\d{5,}$/.test(ma)) return { loi: `không thấy cuộc trò chuyện (${ds.length} kết quả)` };
  return { ma };
}

/** Link để chuyển hướng khi bấm "Mở trên Facebook" cho hội thoại `conversationId` (null = không phải page Facebook). */
export async function linkMoFacebook(conversationId: number): Promise<{ url: string; cach: "facebook" | "pancake" | "psid" } | null> {
  const [h] = await db
    .select({
      projectId: conversations.projectId,
      externalId: conversations.externalId,
      psid: conversations.khachExternalId,
      kenh: channelAccounts.kenh,
      nhaCungCap: channelAccounts.nhaCungCap,
      pageId: channelAccounts.externalId,
    })
    .from(conversations)
    .innerJoin(channelAccounts, eq(channelAccounts.id, conversations.channelAccountId))
    .where(eq(conversations.id, conversationId))
    .limit(1);
  if (!h) return null;
  const linkPsid = linkHopThuFacebook(h.kenh, h.pageId, h.psid);
  if (!linkPsid || !h.psid) return null;

  const nho = daTim.get(conversationId);
  if (nho && Date.now() - nho.luc < 24 * GIO) return { url: nho.url, cach: "facebook" };

  const kq = await timMaCuocTroChuyen(h.projectId, h.pageId, h.psid).catch((e: unknown) => ({
    loi: `mạng: ${e instanceof Error ? e.message : String(e)}`,
  }));
  if ("ma" in kq) {
    const page = encodeURIComponent(h.pageId);
    const url = `https://business.facebook.com/latest/inbox/all/?asset_id=${page}&mailbox_id=${page}&selected_item_id=${kq.ma}&thread_type=FB_MESSAGE`;
    daTim.set(conversationId, { url, luc: Date.now() });
    if (daTim.size > 5000) daTim.clear();
    return { url, cach: "facebook" };
  }
  loiGanNhat = { luc: Date.now(), loi: kq.loi };
  console.error(`[mo-facebook] hội thoại ${conversationId}: ${kq.loi}`);
  if (h.nhaCungCap === "pancake" && h.externalId && /^[A-Za-z0-9_.-]{3,64}$/.test(h.externalId)) {
    return {
      url: `https://pancake.vn/${encodeURIComponent(h.pageId)}?c_id=${encodeURIComponent(h.externalId)}`,
      cach: "pancake",
    };
  }
  return { url: linkPsid, cach: "psid" };
}

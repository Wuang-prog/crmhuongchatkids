import "server-only";
import { docDanhMucWeb, docPhien, docTin, GOC_WEB, type PhienWeb, type SpWeb, type TinWeb } from "@/lib/web-chat-thuan";

// ════════════════════════════════════════════════════════════════════════════
// CHAT WEBSITE — GỌI API WEB huongchatkids.vn (28/10/2026, tài liệu shop "Gui nguoi code CRM - chat
// web"). GET https://huongchatkids.vn/api?action=chatApi&key=<CHAT_API_KEY>&viec=…
// Khoá CHỈ ở .env máy chủ (CHAT_API_KEY) — không bao giờ gửi xuống trình duyệt.
//   ds      → 200 cuộc chat mới nhất
//   xem     → tin của 1 phiên (ĐÁNH DẤU ĐÃ ĐỌC phía web); `sau` = chỉ tin mới hơn mốc (ms)
//   traLoi  → nhân viên trả lời (khách nhận trong khung chat web sau vài giây)
//   webhook → đăng ký địa chỉ CRM nhận tin (gọi 1 lần, gọi lại không sao)
// ════════════════════════════════════════════════════════════════════════════

const GOC_API = process.env.WEB_CHAT_API_URL || "https://huongchatkids.vn/api";

export function chatWebSanSang(): boolean {
  return Boolean(process.env.CHAT_API_KEY && process.env.CHAT_API_KEY.length >= 16);
}

async function goi(viec: string, thamSo: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const key = process.env.CHAT_API_KEY;
  if (!key) throw new Error("Chưa cấu hình CHAT_API_KEY");
  const q = new URLSearchParams({ action: "chatApi", key, viec, ...thamSo });
  const res = await fetch(`${GOC_API}?${q}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!j || j.ok !== true) throw new Error(`Web trả lỗi (${viec}): ${JSON.stringify(j?.error ?? j?.loi ?? res.status).slice(0, 160)}`);
  return j;
}

export async function dsPhienWeb(): Promise<PhienWeb[]> {
  const j = await goi("ds");
  return (Array.isArray(j.ds) ? j.ds : []).map(docPhien).filter((x): x is PhienWeb => x != null);
}

/** Tin của phiên — LƯU Ý: web đánh dấu đã đọc. Chỉ gọi khi nhân viên đang mở cuộc chat. */
export async function xemPhienWeb(phien: string, sau?: number): Promise<TinWeb[]> {
  const j = await goi("xem", { phien, ...(sau ? { sau: String(Math.trunc(sau)) } : {}) });
  return (Array.isArray(j.tin) ? j.tin : []).map(docTin).filter((x): x is TinWeb => x != null);
}

export async function traLoiWeb(phien: string, nv: string, noiDung: string, dinhKem?: Record<string, unknown>): Promise<TinWeb | null> {
  const j = await goi("traLoi", { phien, nv, noiDung, ...(dinhKem ? { dinhKem: JSON.stringify(dinhKem) } : {}) });
  return docTin(j.tin);
}

export async function dangKyWebhookWeb(url: string): Promise<void> {
  await goi("webhook", { url });
}

let danhMuc: { at: number; ds: SpWeb[] } | null = null;

/** Danh mục SP web (js/data.js công khai), nhớ 30 phút. Lỗi mạng → dùng bản cũ nếu có. */
export async function dsSanPhamWeb(): Promise<SpWeb[]> {
  if (danhMuc && Date.now() - danhMuc.at < 30 * 60_000) return danhMuc.ds;
  try {
    const res = await fetch(`${GOC_WEB}/js/data.js`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const ds = docDanhMucWeb(await res.text());
    if (ds.length) danhMuc = { at: Date.now(), ds };
  } catch (e) {
    console.error("[web-chat] tải danh mục SP web lỗi", (e as Error).message);
  }
  return danhMuc?.ds ?? [];
}

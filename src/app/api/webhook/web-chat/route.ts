// NHẬN TIN CHAT WEBSITE (28/10/2026) — web huongchatkids.vn POST JSON khi khách nhắn / nhân viên trả lời.
// Header x-hck-chat-key = CHAT_API_KEY (sai → bỏ qua). Trả 200 NHANH (< 3 giây), báo đẩy chạy nền.
// Tài liệu shop: su = tin_moi (khách gửi, kèm tinThem = tin tự trả lời) | tin_nv. Bỏ trùng theo tin.ma.
import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { docTin, laPhien, tomTatTin, type TinWeb } from "@/lib/web-chat-thuan";
import { capNhatSauTin, khoaCuaPhien, luuPhien, luuTin, nguoiNhanChatWeb } from "@/lib/web-chat-db";
import { guiThongBao } from "@/lib/thong-bao/gui";

const TOI_DA_BYTE = 256 * 1024;

function khoaDung(k: string): boolean {
  const e = process.env.CHAT_API_KEY;
  if (!e || e.length < 16 || !k) return false;
  const a = Buffer.from(k);
  const b = Buffer.from(e);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!khoaDung(req.headers.get("x-hck-chat-key") ?? "")) return NextResponse.json({ ok: false }, { status: 401 });
  const text = await req.text().catch(() => "");
  if (!text || text.length > TOI_DA_BYTE) return NextResponse.json({ ok: false, error: "rong_hoac_qua_lon" }, { status: 400 });
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "khong_phai_json" }, { status: 400 });
  }
  const phien = raw.phien;
  if (!laPhien(phien)) return NextResponse.json({ ok: true, boQua: "phien_sai" });
  const duAn = await duAnWeb();
  if (!duAn) return NextResponse.json({ ok: false, error: "chua_cau_hinh_job" }, { status: 500 });

  const ds: TinWeb[] = [docTin(raw.tin), ...(Array.isArray(raw.tinThem) ? raw.tinThem.map(docTin) : [])].filter((t): t is TinWeb => t != null);
  const khach = (raw.khach ?? {}) as Record<string, unknown>;
  // Gom theo SĐT (28/10/2026): tin_moi → khach.sdt; tin_nv → trường "sdt" ở gốc. Phiên mới cùng SĐT tự vào ô cũ.
  const sdtTho = typeof khach.sdt === "string" ? khach.sdt : typeof raw.sdt === "string" ? raw.sdt : "";
  await luuPhien(duAn.id, {
    phien,
    ten: typeof khach.ten === "string" ? khach.ten.trim().slice(0, 120) : "",
    sdt: sdtTho.replace(/[^\d+]/g, "").slice(0, 20),
    trang: typeof khach.trang === "string" ? khach.trang.slice(0, 500) : "",
  });
  const moi = await luuTin(phien, ds);
  const cuoi = [...ds].sort((a, b) => a.luc.getTime() - b.luc.getTime()).at(-1) ?? null;
  const tinKhach = raw.su === "tin_moi" && moi > 0 ? ds.filter((t) => t.tu === "khach").length : 0;
  await capNhatSauTin(phien, tinKhach, moi, cuoi ? { noiDung: tomTatTin(cuoi.noiDung, cuoi.dk).slice(0, 300), tu: cuoi.tu, luc: cuoi.luc } : null);
  await ghiNhipCron("webhook-web-chat", true, `${String(raw.su)} ${phien}`);

  if (tinKhach > 0) {
    const tin = ds.find((t) => t.tu === "khach")!;
    const ten = (typeof khach.ten === "string" && khach.ten.trim()) || "Khách web";
    const khoa = await khoaCuaPhien(phien);
    after(async () => {
      try {
        const ids = await nguoiNhanChatWeb(duAn.id);
        await guiThongBao(
          ids.map((userId) => ({
            userId,
            noiDung: { tieuDe: `💬 Chat web · ${ten}`, noiDung: tomTatTin(tin.noiDung, tin.dk).slice(0, 140) || "Tin mới", url: `/chat-web?p=${phien}`, tag: `web-chat-${khoa}` },
          })),
          "tin_moi",
        );
      } catch (e) {
        console.error("[web-chat] báo đẩy lỗi", (e as Error).message);
      }
    });
  }
  return NextResponse.json({ ok: true, moi });
}

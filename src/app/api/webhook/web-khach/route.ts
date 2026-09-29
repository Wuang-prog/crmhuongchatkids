// HỒ SƠ KHÁCH ĐẦY ĐỦ cho Apps Script của web (29/09/2026) — MÁY CHỦ ↔ MÁY CHỦ, có khoá bí
// mật WEB_API_KEY (không bao giờ đặt trong mã web). Apps Script chỉ gọi SAU KHI khách nhập
// đúng OTP → trả tổng chi tiêu THẬT (tính từ đơn Nhanh đã giao) + 10 đơn gần nhất, đúng
// khuôn web đang đọc (kh.tongChiTieu, donHang).
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { duAnWeb, hoSoChoWeb, quaGioiHan } from "@/lib/web-ket-noi-db";

function khoaDung(k: string): boolean {
  const e = process.env.WEB_API_KEY;
  if (!e || e.length < 24) return false;
  const a = Buffer.from(k);
  const b = Buffer.from(e);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  if (!khoaDung(sp.get("key") ?? "")) return new NextResponse("not found", { status: 404 });
  if (quaGioiHan("khach:gas", 600, 10 * 60_000)) {
    return NextResponse.json({ ok: false, error: "qua_nhieu" }, { status: 429 });
  }
  const sdt = (sp.get("sdt") ?? "").replace(/[^0-9+]/g, "").replace(/^\+84/, "0");
  if (!/^0\d{9,10}$/.test(sdt)) return NextResponse.json({ ok: false, error: "sdt_sai" }, { status: 400 });
  const duAn = await duAnWeb();
  if (!duAn) return NextResponse.json({ ok: false, error: "chua_cau_hinh" }, { status: 500 });
  return NextResponse.json(await hoSoChoWeb(duAn.id, sdt), { headers: { "Cache-Control": "no-store" } });
}

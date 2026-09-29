// Cron SINH VIỆC CHĂM SAU GIAO HÀNG — mốc D3/D7/D15/D30/D45/D60 (lib/viec-cham.ts).
//
// Vì sao có: đo 13/08/2026 — 4.412 khách đã nhận hàng, chỉ 13 khách có hẹn chăm và cả
// 13 đều quá hạn. Ô hẹn đặt tay chỉ giữ được một mốc nên gần như không ai được gọi lại;
// tỉ lệ tái mua chỉ 7,0%. Cron này thay việc "nhớ gõ hẹn" bằng danh sách tự nổi lên.
//
// Chỉ ĐỌC lead + GHI bảng care_tasks. Không gán người, không nhắn Zalo, không đụng đơn.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { demViecCho, sinhViecCham } from "@/lib/viec-cham-sinh";

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(auth, `Bearer ${expected}`)) {
    return jsonError(401, "unauthorized");
  }

  const kq = await sinhViecCham();
  const con = await demViecCho();

  await ghiNhipCron("sinh-viec-cham", true);
  return NextResponse.json({
    ts: new Date().toISOString(),
    ...kq,
    dangCho: con.tong,
    quaHan2Ngay: con.quaHan,
  });
}

// Cron KÉO HỘI THOẠI FACEBOOK về CRM — mỗi page dùng token của ĐÚNG job đó.
//
// Đo 21/08/2026: 8.157 hội thoại chưa đọc, riêng 7 ngày gần nhất 800 — khách nhắn mà
// không ai trả lời, trong khi quảng cáo tin nhắn tốn 42.452đ đến 197.672đ mỗi cuộc.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { keoTatCa } from "@/lib/hop-thu-meta";
import { keoZaloTatCa } from "@/lib/hop-thu-zalo";
import { dongBoTinConThieu, keoPancakeTatCa } from "@/lib/hop-thu-pancake";

export const maxDuration = 300;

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

  const soHoiThoai = Math.min(
    200,
    Math.max(10, Number(req.nextUrl.searchParams.get("so") ?? 50)),
  );
  // Facebook và Zalo chạy SONG SONG: hai nhà cung cấp khác nhau, không việc gì phải
  // xếp hàng chờ nhau trong khung 110 giây của cron.
  const [kq, kqZalo, kqPancake] = await Promise.all([
    keoTatCa(soHoiThoai),
    keoZaloTatCa(Math.min(30, soHoiThoai)),
    // Pancake trả 60 hội thoại/trang; 1 trang mỗi phút là đủ cho phần ngọn.
    keoPancakeTatCa(1),
  ]);

  // CỨU TIN TRƯỚC HẠN 7 NGÀY CỦA PANCAKE: sau khi biết hội thoại nào vừa có hoạt động,
  // kéo đủ nội dung của 20 cái còn thiếu, cũ nhất trước. Chạy SAU vòng kéo vỏ để thấy
  // được hoạt động mới nhất; mỗi phút 20 cái là ~1.200/giờ, dư cho ~800 hội thoại/ngày.
  const cuuTin = await dongBoTinConThieu(20);

  await ghiNhipCron("keo-hoi-thoai", true);
  return NextResponse.json({
    ts: new Date().toISOString(),
    soPage: kq.length,
    tongHoiThoaiMoi: kq.reduce((t, r) => t + r.hoiThoaiMoi, 0),
    tongTinMoi: kq.reduce((t, r) => t + r.tinMoi, 0),
    tongNoiDuocLead: kq.reduce((t, r) => t + r.noiDuocLead, 0),
    pancake: {
      soPage: kqPancake.length,
      cuuTin,
      hoiThoaiMoi: kqPancake.reduce((t, r) => t + r.hoiThoaiMoi, 0),
      hoiThoaiGhep: kqPancake.reduce((t, r) => t + r.hoiThoaiGhep, 0),
      chiTiet: kqPancake,
    },
    zalo: {
      soOA: kqZalo.length,
      hoiThoaiMoi: kqZalo.reduce((t, r) => t + r.hoiThoaiMoi, 0),
      chiTiet: kqZalo,
    },
    chiTiet: kq,
  });
}

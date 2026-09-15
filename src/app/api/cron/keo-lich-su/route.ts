// Cron KÉO LỊCH SỬ HỘP THƯ — lật dần về quá khứ, mỗi lượt vài trang, nhớ con trỏ.
//
// Khác với `keo-hoi-thoai` (chạy mỗi phút, chỉ lấy phần NGỌN cùng đầy đủ nội dung tin),
// việc này lấy phần VỎ của toàn bộ hộp thư: tên khách, mốc thời gian, số tin chưa đọc,
// một dòng tin cuối để xem trước. Nội dung đầy đủ nạp khi có người mở hội thoại ra.
//
// Đo 04/09/2026: page "Hương Chất - Mommy And Baby" có hơn 100.000 hội thoại bên
// Facebook, CSDL giữ 306 — đây là việc lấp phần thiếu đó.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { jsonError } from "@/lib/api";
import { keoLichSuTatCa } from "@/lib/hop-thu-meta";
import { keoLichSuPancake } from "@/lib/hop-thu-pancake";

export const maxDuration = 300;

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

function so(v: string | null, mac: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(v ?? mac) || mac));
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(auth, `Bearer ${expected}`)) {
    return jsonError(401, "unauthorized");
  }

  const sp = req.nextUrl.searchParams;
  const soTrang = so(sp.get("trang"), 8, 1, 40);
  const moiTrang = so(sp.get("moiTrang"), 100, 25, 100);
  const soNgay = so(sp.get("ngay"), 180, 7, 3650);

  // Pancake (từ 15/09/2026): lật ngược từng cửa sổ 90 ngày về quá khứ, `trang` trang/lượt.
  const [kq, pancake] = await Promise.all([
    keoLichSuTatCa(soTrang, moiTrang, soNgay),
    keoLichSuPancake(10, Math.min(soTrang, 6)),
  ]);

  await ghiNhipCron(
    "keo-lich-su",
    kq.every((r) => r.ok) && pancake.every((r) => r.ok),
  );
  return NextResponse.json({
    ts: new Date().toISOString(),
    soPage: kq.length,
    tongQuet: kq.reduce((t, r) => t + r.quet, 0),
    tongThem: kq.reduce((t, r) => t + r.them, 0),
    chiTiet: kq,
    pancake: {
      soPage: pancake.length,
      tongQuet: pancake.reduce((t, r) => t + r.quet, 0),
      chiTiet: pancake,
    },
  });
}

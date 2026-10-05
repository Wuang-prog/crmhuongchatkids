// Cron NHẬP ĐƠN LÊN THẲNG TRÊN NHANH ngay khi tạo (02/10/2026 — xem lib/don-nhanh-moi.ts).
//
// Người lên đơn bằng tài khoản Nhanh riêng (đã khai tên Nhanh ở bảng nhân sự /sale) có
// doanh số ngay, không đợi đơn giao thành công. CHỈ ĐỌC từ Nhanh. Bảo vệ bằng CRON_SECRET.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { cacJobDungNhanh } from "@/lib/nhanh-cred";
import { nhapDonNhanhMoi } from "@/lib/don-nhanh-moi";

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

  // Quét bù (05/10/2026): ?soNgay=30&job=hcc — chạy tay một lần khi job mới bật nhập đơn.
  // BẮT BUỘC kèm ?job= và tối đa 30 ngày: lần chạy 180 ngày không chỉ job đã kéo cả đơn kẹt
  // "đang giao" từ tháng 4 của HCMAB về (đội doanh thu tháng cũ) — đã phải gỡ tay.
  const jobBu = req.nextUrl.searchParams.get("job");
  const soNgay = jobBu ? Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get("soNgay")) || 3)) : 3;
  const ketQua: Array<{ projectId: number; quet?: number; nhap?: number; khachMoi?: number; boQua?: string; loi?: string }> = [];
  for (const j of await cacJobDungNhanh()) {
    if (jobBu && j.slug !== jobBu) continue;
    try {
      ketQua.push({ projectId: j.projectId, ...(await nhapDonNhanhMoi(j.projectId, j.cauHinh, soNgay)) });
    } catch (e) {
      // Một job lỗi không chặn job khác; trả 200 kèm lỗi (curl -f chỉ ghi "exit 22").
      console.error(`[cron nhap-don-nhanh-moi] job ${j.projectId} lỗi:`, e);
      ketQua.push({ projectId: j.projectId, loi: e instanceof Error ? e.message : String(e) });
    }
  }
  await ghiNhipCron("nhap-don-nhanh-moi", ketQua.every((k) => !k.loi));
  return NextResponse.json({ ts: new Date().toISOString(), jobs: ketQua });
}

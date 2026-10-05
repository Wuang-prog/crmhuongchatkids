// Cron NHẬP ĐƠN LÊN THẲNG TRÊN NHANH ngay khi tạo (02/10/2026 — xem lib/don-nhanh-moi.ts).
//
// Người lên đơn bằng tài khoản Nhanh riêng (đã khai tên Nhanh ở bảng nhân sự /sale) có
// doanh số ngay, không đợi đơn giao thành công. CHỈ ĐỌC từ Nhanh. Bảo vệ bằng CRON_SECRET.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { cacJobDungNhanh, laChuCuaHang } from "@/lib/nhanh-cred";
import { nhapDonNhanhMoi } from "@/lib/don-nhanh-moi";
import { dongBoDonSan } from "@/lib/don-san";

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
  // ĐƠN SÀN (Shopee) quét bù: ?san=1&soNgay=500&job=hcmab — CHỈ ghi bảng don_san (không
  // đụng đơn/khách CRM), ≤1500 ngày, bắt buộc job (05/10/2026, lib/don-san.ts).
  if (req.nextUrl.searchParams.get("san") === "1") {
    if (!jobBu) return jsonError(400, "thieu_job");
    const nSan = Math.min(1500, Math.max(1, Number(req.nextUrl.searchParams.get("soNgay")) || 30));
    const kq: Array<{ projectId: number; quet?: number; san?: number; boQua?: string; loi?: string }> = [];
    for (const j of await cacJobDungNhanh()) {
      if (j.slug !== jobBu) continue;
      if (!laChuCuaHang(j.slug, j.cauHinh)) {
        kq.push({ projectId: j.projectId, boQua: "khong_phai_chu_cua_hang" });
        continue;
      }
      try {
        kq.push({ projectId: j.projectId, ...(await dongBoDonSan(j.projectId, j.cauHinh, nSan)) });
      } catch (e) {
        kq.push({ projectId: j.projectId, loi: e instanceof Error ? e.message : String(e) });
      }
    }
    return NextResponse.json({ ts: new Date().toISOString(), san: kq });
  }

  const ketQua: Array<{ projectId: number; quet?: number; nhap?: number; khachMoi?: number; san?: number; boQua?: string; loi?: string }> = [];
  for (const j of await cacJobDungNhanh()) {
    if (jobBu && j.slug !== jobBu) continue;
    try {
      ketQua.push({ projectId: j.projectId, ...(await nhapDonNhanhMoi(j.projectId, j.cauHinh, soNgay, laChuCuaHang(j.slug, j.cauHinh))) });
    } catch (e) {
      // Một job lỗi không chặn job khác; trả 200 kèm lỗi (curl -f chỉ ghi "exit 22").
      console.error(`[cron nhap-don-nhanh-moi] job ${j.projectId} lỗi:`, e);
      ketQua.push({ projectId: j.projectId, loi: e instanceof Error ? e.message : String(e) });
    }
  }
  await ghiNhipCron("nhap-don-nhanh-moi", ketQua.every((k) => !k.loi));
  return NextResponse.json({ ts: new Date().toISOString(), jobs: ketQua });
}

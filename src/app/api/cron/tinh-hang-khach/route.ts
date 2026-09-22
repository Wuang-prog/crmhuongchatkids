// Cron TÍNH HẠNG KHÁCH — cache `leads.hang_khach` cho mọi job (18/09/2026).
//
// Vì sao: /leads và /resale cần LỌC "chỉ VIP" / "chỉ rủi ro" trên 23k lead — gom 7k đơn
// mỗi lần bấm lọc là quá tốn. Cột cache tính đêm (sau import Nhanh 2h) + tính lại ngay
// khi một đơn kết thúc (nhanh-order-status). Màn hình vẫn hiện hạng LIVE từ đơn.
//
// Chỉ ĐỌC đơn + GHI một cột trên leads. Không đụng trạng thái, không gán người.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { jsonError } from "@/lib/api";
import { capNhatHangKhach } from "@/lib/ho-so-khach";

export const maxDuration = 120;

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

  const ds = await db.select({ id: projects.id, slug: projects.slug }).from(projects);
  const chiTiet = [];
  let ok = true;
  for (const p of ds) {
    try {
      const kq = await capNhatHangKhach({ projectId: p.id });
      chiTiet.push({ job: p.slug, ...kq });
    } catch (e) {
      ok = false;
      chiTiet.push({ job: p.slug, loi: String((e as Error)?.message ?? e) });
    }
  }

  await ghiNhipCron("tinh-hang-khach", ok);
  return NextResponse.json({ ts: new Date().toISOString(), ok, chiTiet });
}

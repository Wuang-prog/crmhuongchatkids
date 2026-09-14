// Cron đồng bộ DANH MỤC SẢN PHẨM từ Nhanh về `nhanh_products`.
//
// Vì sao phải chạy đều: lúc lên đơn, Nhanh v3 bắt buộc id sản phẩm THẬT. Danh mục cũ
// đứng im từ 22/07 nên mã mới mở bán không có trong picker → sale không chọn được mã
// → đơn sang kho không mã, không khối lượng, kho phải sửa tay từng đơn.
// Chi tiết xem src/lib/nhanh-product-sync.ts.
//
// CHỈ ĐỌC từ Nhanh. Bảo vệ bằng CRON_SECRET giống các cron khác.
import { timingSafeEqual } from "node:crypto";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { dongBoSanPhamNhanh } from "@/lib/nhanh-product-sync";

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

  const kq = await dongBoSanPhamNhanh();
  // Lỗi phía Nhanh KHÔNG trả 500: cron nào cũng gọi bằng `curl -f`, 500 chỉ khiến log
  // đầy chữ "exit 22" mà không nói được lỗi gì. Trả 200 kèm ok:false + lý do nguyên văn.
  await ghiNhipCron("sync-nhanh-products", true);
  return NextResponse.json({ ts: new Date().toISOString(), ...kq });
}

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
import { after, NextRequest, NextResponse } from "next/server";
import { docVectorAnhKhoConThieu, docVectorAnhSanPhamMoi } from "@/lib/ai/anh-san-pham";
import { jsonError } from "@/lib/api";
import { dongBoSanPhamNgay } from "@/lib/nhanh-product-sync";
import { dongBoDiaGioiV2NeuCu } from "@/lib/dia-gioi-v2";
import { chupTonKhoMoiCuaHang, dongBoKhoMoiCuaHang } from "@/lib/kho";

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

  // 02/10/2026: chạy 15 phút/lần (trước 1 lần/ngày lúc 4h — mã mới tạo buổi sáng phải
  // chờ tới hôm sau). Dùng chung lượt với nút "Cập nhật mã mới" / webhook, không chạy chồng.
  const kq = await dongBoSanPhamNgay(0);
  // Địa chỉ 2 cấp (02/10/2026): làm mới danh mục khi cũ hơn 7 ngày. Lỗi không chặn cron SP.
  await dongBoDiaGioiV2NeuCu().catch((e) => console.error("[cron] đồng bộ địa giới v2 lỗi:", e));
  // Sổ tồn kho CRM (19/10/2026, lib/kho-crm.ts): ghi đơn mới giao thành công + phiếu Nhanh.
  await dongBoKhoMoiCuaHang().catch((e) => console.error("[cron] đồng bộ sổ kho lỗi:", e));
  // Ảnh tồn kho hằng ngày (28/10/2026, mục So sánh tháng): ghi đè dòng của ngày.
  await chupTonKhoMoiCuaHang().catch((e) => console.error("[cron] chụp tồn kho lỗi:", e));
  // Lỗi phía Nhanh KHÔNG trả 500: cron nào cũng gọi bằng `curl -f`, 500 chỉ khiến log
  // đầy chữ "exit 22" mà không nói được lỗi gì. Trả 200 kèm ok:false + lý do nguyên văn.
  await ghiNhipCron("sync-nhanh-products", true);
  // SIMI so hình (09/11/2026): tính vector ảnh mới trên VPS, không tốn token. Chạy sau khi trả lời cron.
  after(() =>
    docVectorAnhSanPhamMoi(100)
      .then((r) => console.log("[cron] SIMI đọc ảnh SP:", JSON.stringify(r)))
      .then(() => docVectorAnhKhoConThieu(20))
      .catch((e) => console.error("[cron] SIMI đọc ảnh SP lỗi:", e)),
  );
  return NextResponse.json({ ts: new Date().toISOString(), ...kq });
}

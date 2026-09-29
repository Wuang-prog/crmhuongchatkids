// NHANH GỬI accessCode VỀ SAU KHI CHỦ CỬA HÀNG ĐĂNG NHẬP (30/09/2026) — lib/nhanh-ket-noi.ts.
// Đường này phải khai trong "Redirect URL" của app ở open.nhanh.vn.
import { after, NextRequest, NextResponse } from "next/server";
import { dongBoSanPhamNhanh } from "@/lib/nhanh-product-sync";
import { requireApiUser } from "@/lib/api";
import { docState } from "@/lib/fb-oauth";
import { COOKIE_KET_NOI, hoanTatKetNoi } from "@/lib/nhanh-ket-noi";

const GOC = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(/\/$/, "");

function ve(q: string): NextResponse {
  const res = NextResponse.redirect(`${GOC}/projects?${q}`);
  res.cookies.set(COOKIE_KET_NOI, "", { path: "/api/nhanh/ket-noi", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin");
  if (error) return error;
  const st = docState(req.cookies.get(COOKIE_KET_NOI)?.value ?? "");
  if (!st || st.userId !== user.id) {
    return ve(`nhanh_loi=${encodeURIComponent("Phiên kết nối hết hạn — bấm “Kết nối Nhanh riêng” lại.")}`);
  }
  const code = req.nextUrl.searchParams.get("accessCode")?.trim();
  if (!code) {
    return ve(`nhanh_loi=${encodeURIComponent("Nhanh không trả mã truy cập (đã bấm huỷ?).")}`);
  }
  const kq = await hoanTatKetNoi(st.projectId, code, user.id);
  console.log("[nhanh-ket-noi]", user.id, st.projectId, kq.ok ? kq.businessId : kq.loi);
  // Kéo danh mục sản phẩm của cửa hàng mới ngay — khỏi chờ cron đêm mới lên được đơn.
  if (kq.ok) after(() => dongBoSanPhamNhanh().catch((e) => console.error("[nhanh-ket-noi] đồng bộ SP lỗi", e)));
  return kq.ok
    ? ve(`nhanh_ok=${encodeURIComponent(kq.businessId)}&job=${st.projectId}`)
    : ve(`nhanh_loi=${encodeURIComponent(kq.loi)}`);
}

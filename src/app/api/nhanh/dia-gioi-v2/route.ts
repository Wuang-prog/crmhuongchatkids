import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { docCayDiaGioiV2 } from "@/lib/dia-gioi-v2";

/**
 * CÂY ĐỊA CHỈ 2 CẤP (Tỉnh/TP → Phường/Xã, bộ mã Nhanh "v2") cho công tắc "Địa chỉ 2 cấp" trong
 * hộp lên đơn (02/10/2026). Dữ liệu tra cứu dùng chung, không chứa thông tin khách.
 */
export async function GET() {
  const { error } = await requireApiUser();
  if (error) return error;
  const cay = await docCayDiaGioiV2();
  return NextResponse.json({ ok: true, cay }, { headers: { "Cache-Control": "private, max-age=3600" } });
}

// GỬI THỬ một thông báo tới mọi máy của chính mình (bỏ qua cài đặt từng loại).
import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { coKhoaVapid, guiThongBao } from "@/lib/thong-bao/gui";

export async function POST() {
  const { user, error } = await requireApiUser();
  if (error) return error;
  if (!coKhoaVapid()) return jsonError(503, "chua_cau_hinh_thong_bao");
  const so = await guiThongBao(
    [
      {
        userId: user.id,
        noiDung: {
          tieuDe: "🔔 Hương Chất Kids - CRM — thông báo thử",
          noiDung: `Chào ${user.displayName}, máy này đã nhận được thông báo.`,
          url: "/thong-bao",
          tag: "thu",
        },
      },
    ],
    null,
  );
  return NextResponse.json({ ok: true, soMay: so });
}

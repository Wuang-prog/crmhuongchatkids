// TIN CỦA MỘT CUỘC CHAT WEBSITE (28/10/2026) — khung chat ở /chat-web hỏi 4 giây/lần khi đang mở.
// Kéo tin mới từ web (`viec=xem&sau=` — web đánh dấu đã đọc, đúng vì nhân viên đang xem), lưu bản sao,
// trả tin mới hơn `sau` từ CSDL. Webhook đã lưu sẵn thì kéo bù chỉ là lưới an toàn.
import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole, vaiTroDat } from "@/lib/scope";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { xemPhienWeb } from "@/lib/web-chat";
import { danhDauDaDoc, luuTin, phienCuaJob, tinCuaKhoa } from "@/lib/web-chat-db";
import { laPhien } from "@/lib/web-chat-thuan";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "cskh", "sale_page");
  if (error) return error;
  const phien = req.nextUrl.searchParams.get("p") ?? "";
  const sau = Number(req.nextUrl.searchParams.get("sau")) || 0;
  if (!laPhien(phien)) return jsonError(400, "phien_sai");
  const duAn = await duAnWeb();
  const o = duAn ? await phienCuaJob(duAn.id, phien) : null;
  if (!duAn || !o) return jsonError(404, "khong_thay");
  // Thuộc job web mới được xem tin (30/10/2026 — kiểm ở máy chủ, không chỉ vai trò chung).
  if (!vaiTroDat(await getProjectRole(user, duAn.id), ["project_admin", "ql", "cskh", "sale_page"])) return jsonError(403, "forbidden");
  let loi: string | null = null;
  try {
    // Gom theo SĐT (28/10/2026): xem bằng phiên nào cũng trả tin MỌI phiên cùng SĐT.
    await luuTin(o.phienMoiNhat, await xemPhienWeb(o.phienMoiNhat, sau || undefined));
    await danhDauDaDoc(duAn.id, o.khoa);
  } catch (e) {
    loi = (e as Error).message.slice(0, 160);
  }
  return NextResponse.json({ ok: true, tin: await tinCuaKhoa(duAn.id, o.khoa, sau), loi });
}

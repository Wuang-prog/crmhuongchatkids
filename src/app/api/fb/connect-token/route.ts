// NỐI PAGE BẰNG TOKEN LẤY TỪ CỬA SỔ BẬT LÊN (Facebook JS SDK).
//
// Vì sao có đường này: cách chuyển hướng (OAuth redirect) đòi khai "URI chuyển hướng
// OAuth hợp lệ" trong trang quản trị Meta — ô đó KHÔNG đặt được qua API (đã thử mọi
// tên trường: oauth_redirect_uris, valid_oauth_redirect_uris, redirect_uris,
// client_oauth_settings — Meta trả success rồi vứt đi, đọc lại không tồn tại).
// Facebook lại báo lỗi mập mờ là "Miền của URL này không được đưa vào miền ứng dụng"
// dù miền đã khai đúng, khiến người dùng đi sửa nhầm chỗ.
//
// Cửa sổ bật lên chỉ cần MIỀN ỨNG DỤNG — thứ đã đặt được qua API. Không cần ô kia.
//
// AN TOÀN: token do trình duyệt gửi lên KHÔNG được tin ngay. Phải hỏi Facebook xem nó
// có đúng của ứng dụng mình và của đúng người đang đăng nhập CRM hay không.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { encryptSecret } from "@/lib/crypto";
import {
  doiTokenNganSangDaiHan,
  kiemTokenCuaUngDung,
  layPageCuaNguoi,
} from "@/lib/fb-oauth";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const projectId = Number(body?.projectId);
  const tokenNguoi = typeof body?.token === "string" ? body.token : "";
  if (!Number.isInteger(projectId) || !tokenNguoi) {
    return jsonError(400, "thieu_du_lieu");
  }

  const vaiTro = await getProjectRole(user, projectId);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  // Token phải thuộc ĐÚNG ứng dụng của mình — nếu không, ai đó có thể gửi token của
  // ứng dụng khác vào để nhét page lạ.
  const kiem = await kiemTokenCuaUngDung(tokenNguoi);
  if (!kiem.ok) return jsonError(400, `token_khong_hop_le:${kiem.loi}`);

  const dai = await doiTokenNganSangDaiHan(tokenNguoi);
  const tokenDung = "token" in dai ? dai.token : tokenNguoi;

  const pages = await layPageCuaNguoi(tokenDung);
  if (pages.length === 0) return jsonError(400, "khong_co_page");

  let them = 0;
  let boQua = 0;
  for (const p of pages) {
    if (!p.token) continue;
    const daCo = await db.query.channelAccounts.findFirst({
      where: and(
        eq(channelAccounts.kenh, "facebook"),
        eq(channelAccounts.externalId, p.id),
      ),
    });
    // Page đã thuộc job khác thì bỏ qua — hai đội không được cùng trả lời một khách.
    if (daCo && daCo.projectId !== projectId) {
      boQua++;
      continue;
    }
    await db
      .insert(channelAccounts)
      .values({
        projectId,
        kenh: "facebook",
        externalId: p.id,
        ten: p.ten,
        tokenCipher: encryptSecret(p.token),
        connectedBy: user.id,
        active: true,
      })
      .onConflictDoUpdate({
        target: [channelAccounts.kenh, channelAccounts.externalId],
        set: {
          ten: p.ten,
          tokenCipher: encryptSecret(p.token),
          connectedBy: user.id,
          active: true,
          // 15/09/2026 — sếp: Pancake chỉ là tạm, sắp dùng token System User trong BM.
          // Dán token FB cho page đang nối Pancake = CHUYỂN về API trực tiếp; lịch sử,
          // nhãn, người phụ trách giữ nguyên (cùng dòng kênh). Ghép hội thoại theo PSID.
          nhaCungCap: "truc_tiep",
          nenTang: null,
          refreshCipher: null,
          tokenHetHan: null,
        },
      });
    them++;
  }

  return NextResponse.json({ ok: true, them, boQua, tong: pages.length });
}

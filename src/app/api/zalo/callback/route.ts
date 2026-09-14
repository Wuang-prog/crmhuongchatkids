// ZALO TRẢ NGƯỜI DÙNG VỀ ĐÂY sau khi họ đồng ý cấp quyền cho OA.
//
// Đổi `oa_code` lấy bộ token, đọc tên OA rồi lưu vào `channel_accounts` với kênh
// `zalo_oa` — từ đó hộp thư dùng chung mọi thứ với Facebook.
//
// ⚠️ LƯU CẢ HAI TOKEN. Zalo cho access_token sống 1 giờ và refresh_token 3 tháng; chỉ
// lưu mỗi access_token thì OA rụng sau đúng 60 phút mà không lỗi nào báo ra.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { docStateZalo, doiCodeLayToken, layThongTinOA } from "@/lib/zalo-oa";

function veKenh(tham: Record<string, string>): string {
  const goc = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(
    /\/$/,
    "",
  );
  return `${goc}/settings/channels?${new URLSearchParams(tham)}`;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;

  // Người dùng bấm Huỷ ở màn cấp quyền.
  if (sp.get("error") || sp.get("error_reason")) {
    return NextResponse.redirect(veKenh({ loi: "nguoi_dung_huy" }));
  }

  const state = docStateZalo(sp.get("state") ?? "");
  if (!state) return NextResponse.redirect(veKenh({ loi: "state_khong_hop_le" }));

  // Phiên CRM phải là CHÍNH người đã bấm nối — không thì ai cầm được link callback
  // cũng cắm OA của họ vào job người khác.
  const user = await getCurrentUser();
  if (!user || user.id !== state.userId) {
    return NextResponse.redirect(veKenh({ loi: "sai_phien" }));
  }

  // Zalo đặt tên tham số là `oa_code`, không phải `code` như Facebook.
  const code = sp.get("oa_code") ?? sp.get("code");
  if (!code) return NextResponse.redirect(veKenh({ loi: "thieu_code" }));

  const kq = await doiCodeLayToken(code);
  if ("loi" in kq) {
    return NextResponse.redirect(veKenh({ loi: `doi_token_that_bai_zalo` }));
  }

  const oa = await layThongTinOA(kq.token.accessToken);
  if (!oa) return NextResponse.redirect(veKenh({ loi: "khong_doc_duoc_oa" }));

  // Một OA chỉ thuộc MỘT job — nối hai nơi là hai đội cùng trả lời một khách.
  const daCo = await db.query.channelAccounts.findFirst({
    where: and(
      eq(channelAccounts.kenh, "zalo_oa"),
      eq(channelAccounts.externalId, oa.id),
    ),
  });
  if (daCo && daCo.projectId !== state.projectId) {
    return NextResponse.redirect(veKenh({ loi: "oa_thuoc_job_khac" }));
  }

  const giaTri = {
    ten: oa.ten,
    tokenCipher: encryptSecret(kq.token.accessToken),
    refreshCipher: encryptSecret(kq.token.refreshToken),
    tokenHetHan: new Date(kq.token.hetHan),
    connectedBy: user.id,
    active: true,
  };
  await db
    .insert(channelAccounts)
    .values({
      projectId: state.projectId,
      kenh: "zalo_oa",
      externalId: oa.id,
      ...giaTri,
    })
    .onConflictDoUpdate({
      target: [channelAccounts.kenh, channelAccounts.externalId],
      set: giaTri,
    });

  return NextResponse.redirect(veKenh({ ok: "1", them: "1" }));
}

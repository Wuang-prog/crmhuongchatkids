// FACEBOOK TRẢ VỀ SAU KHI ĐĂNG NHẬP — đổi code lấy token, lưu page vào đúng job.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getProjectRole } from "@/lib/scope";
import { encryptSecret } from "@/lib/crypto";
import {
  docState,
  doiCodeLayTokenDaiHan,
  fbDaCauHinh,
  layPageCuaNguoi,
} from "@/lib/fb-oauth";

/**
 * Quay về màn Kênh chat.
 *
 * 26/08/2026 — PHẢI dựng từ APP_URL, KHÔNG dùng `req.url`. Ứng dụng chạy sau Caddy nên
 * `req.url` bên trong là `http://localhost:3003/...`; dùng nó thì người dùng bị đá về
 * `https://localhost:3003/settings/channels` — trang chết trên máy họ. Đây đúng là thứ
 * đã xảy ra ở lần nối đầu tiên.
 */
function ve(_req: NextRequest, tham: Record<string, string>) {
  const goc = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(/\/$/, "");
  const u = new URL(`${goc}/settings/channels`);
  for (const [k, v] of Object.entries(tham)) u.searchParams.set(k, v);
  return NextResponse.redirect(u);
}

export async function GET(req: NextRequest) {
  if (!fbDaCauHinh()) return ve(req, { loi: "chua_cau_hinh_ung_dung" });

  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) {
    // Người dùng bấm Huỷ ở màn Facebook — không phải lỗi hệ thống.
    return ve(req, { loi: "nguoi_dung_huy" });
  }

  const state = docState(sp.get("state") ?? "");
  if (!state) return ve(req, { loi: "state_khong_hop_le" });

  // Người bấm nối phải LÀ người đang đăng nhập CRM — chống ghép nhầm phiên.
  const user = await getCurrentUser();
  if (!user || user.id !== state.userId) return ve(req, { loi: "sai_phien" });

  const vaiTro = await getProjectRole(user, state.projectId);
  if (!vaiTro) return ve(req, { loi: "khong_du_quyen" });

  const code = sp.get("code");
  if (!code) return ve(req, { loi: "thieu_code" });

  const kq = await doiCodeLayTokenDaiHan(code);
  if ("loi" in kq) return ve(req, { loi: "doi_token_that_bai" });

  const pages = await layPageCuaNguoi(kq.token);
  if (pages.length === 0) return ve(req, { loi: "khong_co_page" });

  // Lưu page vào ĐÚNG job. Page đã thuộc job khác thì BỎ QUA — ràng buộc duy nhất
  // (kenh, external_id) là để hai đội không cùng trả lời một khách.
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
    if (daCo && daCo.projectId !== state.projectId) {
      boQua++;
      continue;
    }
    await db
      .insert(channelAccounts)
      .values({
        projectId: state.projectId,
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
        },
      });
    them++;
  }

  return ve(req, {
    ok: "1",
    them: String(them),
    ...(boQua > 0 ? { boQua: String(boQua) } : {}),
  });
}

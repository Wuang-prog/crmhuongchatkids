"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getProjectRole } from "@/lib/scope";
import {
  kenhTuNenTang,
  layPagesCuaNguoi,
  sinhPageToken,
  type PagePancake,
  layHoiThoai,
} from "@/lib/pancake";
import { laLoiKhoaPage, loiKeoPage } from "@/lib/hop-thu-pancake";

/**
 * USER TỰ NỐI PANCAKE VÀO JOB — hai bước, không lưu token cá nhân.
 *
 * Sếp quyết 14/09/2026: tạm không dùng API Facebook (app ở chế độ Phát triển, sale không
 * tự nối được). Pancake thì ai cũng có tài khoản, nên:
 *   1. Dán access_token cá nhân (Pancake → Account → Personal Settings) → CRM liệt kê page
 *      người đó có quyền. Token này CHỈ dùng trong lượt gọi, KHÔNG ghi xuống CSDL.
 *   2. Tick page muốn nối → CRM sinh page_access_token (không hết hạn) cho từng page và
 *      lưu MÃ HOÁ — cùng cách giữ token page Facebook.
 *
 * Page đã nối bằng API Facebook trước đó (cùng id) → CHUYỂN sang Pancake, giữ nguyên bản
 * ghi và toàn bộ hội thoại, nhãn, ghi chú, người phụ trách bám theo nó.
 */

export type BuocLietKe =
  | {
      ok: true;
      pages: (PagePancake & { daNoi: "job_nay" | "job_khac" | null; hong?: boolean })[];
    }
  | { ok: false; error: string }
  /** Chuỗi dán vào là KHOÁ PAGE (không phải token cá nhân) và đã cập nhật cho page đó. */
  | { ok: "khoa_page"; ten: string[] };

/**
 * THỬ CHUỖI NHƯ KHOÁ PAGE (28/09/2026 — sự cố page Kids: chủ dán nhầm / token cá nhân
 * cũng vừa bị làm mới, Pancake trả "Invalid access_token"). Dán gì CRM cũng tự nhận: không
 * dùng được làm token cá nhân thì thử làm page_access_token cho từng page Pancake của job
 * (gọi nhẹ 1 trang hội thoại 1 phút gần nhất) — khớp page nào thì cập nhật khoá page đó,
 * giữ nguyên mọi dữ liệu.
 */
async function thuLamKhoaPage(projectId: number, token: string, userId: number) {
  const ds = await db.query.channelAccounts.findMany({
    where: and(
      eq(channelAccounts.projectId, projectId),
      eq(channelAccounts.nhaCungCap, "pancake"),
    ),
  });
  const bayGio = Math.floor(Date.now() / 1000);
  const khop: string[] = [];
  for (const c of ds) {
    const r = await layHoiThoai(token, c.externalId, { since: bayGio - 60, until: bayGio });
    if ("loi" in r) continue;
    await db
      .update(channelAccounts)
      .set({ tokenCipher: encryptSecret(token), connectedBy: userId, active: true })
      .where(eq(channelAccounts.id, c.id));
    loiKeoPage.delete(c.id);
    khop.push(c.ten);
  }
  return khop;
}

export async function lietKePagePancake(input: {
  projectId: number;
  accessToken: string;
}): Promise<BuocLietKe> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };

  const token = input.accessToken.trim();
  if (token.length < 10) return { ok: false, error: "Dán access token Pancake vào ô." };

  const r = await layPagesCuaNguoi(token);
  if ("loi" in r) {
    if (r.loi === "Invalid access_token") {
      const khop = await thuLamKhoaPage(input.projectId, token, user.id);
      if (khop.length > 0) {
        revalidatePath("/settings/channels");
        return { ok: "khoa_page", ten: khop };
      }
    }
    return {
      ok: false,
      error:
        r.loi === "Invalid access_token"
          ? "Pancake không nhận chuỗi này — không phải token cá nhân còn hiệu lực, cũng không khớp khoá page nào của job. Vào Pancake → Account → Personal Settings, bấm tạo lại / sao chép Access token MỚI rồi dán lại."
          : `Pancake báo: ${r.loi}`,
    };
  }
  if (r.ds.length === 0) {
    return { ok: false, error: "Tài khoản Pancake này không quản lý page nào." };
  }

  // Page nào đã nối rồi (bằng bất kỳ đường nào) — để hiện đúng trạng thái, tránh nối đè
  // sang job khác.
  const daNoi = await db.query.channelAccounts.findMany({
    columns: { id: true, externalId: true, projectId: true },
  });
  const theoId = new Map(daNoi.map((c) => [c.externalId, c.projectId]));
  // Page của job này đang HỎNG KHOÁ (28/09/2026) → tick sẵn để nối lại một cú bấm.
  const hongId = new Set(
    daNoi
      .filter((c) => {
        const l = loiKeoPage.get(c.id);
        return c.projectId === input.projectId && l && laLoiKhoaPage(l.loi);
      })
      .map((c) => c.externalId),
  );

  return {
    ok: true,
    pages: r.ds.map((p) => {
      const pid = theoId.get(p.id);
      return {
        ...p,
        daNoi: pid == null ? null : pid === input.projectId ? "job_nay" : "job_khac",
        hong: hongId.has(p.id),
      };
    }),
  };
}

export type BuocNoi =
  | { ok: true; them: number; chuyen: number; boQua: { ten: string; loi: string }[] }
  | { ok: false; error: string };

export async function noiPagePancake(input: {
  projectId: number;
  accessToken: string;
  pages: { id: string; ten: string; nenTang: string }[];
}): Promise<BuocNoi> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };
  const token = input.accessToken.trim();
  if (token.length < 10) return { ok: false, error: "Thiếu access token." };
  if (input.pages.length === 0) return { ok: false, error: "Chưa chọn page nào." };
  if (input.pages.length > 20) {
    return { ok: false, error: "Mỗi lần nối tối đa 20 page." };
  }

  let them = 0;
  let chuyen = 0;
  const boQua: { ten: string; loi: string }[] = [];

  for (const p of input.pages) {
    const kenh = kenhTuNenTang(p.nenTang);

    // Một page chỉ thuộc MỘT job.
    const cu = await db.query.channelAccounts.findFirst({
      where: and(
        eq(channelAccounts.kenh, kenh),
        eq(channelAccounts.externalId, p.id),
      ),
    });
    if (cu && cu.projectId !== input.projectId) {
      boQua.push({ ten: p.ten, loi: "đã thuộc job khác" });
      continue;
    }

    const t = await sinhPageToken(token, p.id);
    if ("loi" in t) {
      boQua.push({ ten: p.ten, loi: t.loi });
      continue;
    }

    const giaTri = {
      ten: p.ten,
      nhaCungCap: "pancake" as const,
      nenTang: p.nenTang,
      tokenCipher: encryptSecret(t.token),
      // Token Pancake không hết hạn → không cần refresh; xoá dấu vết Zalo/FB cũ nếu có.
      refreshCipher: null,
      tokenHetHan: null,
      connectedBy: user.id,
      active: true,
    };
    if (cu) {
      await db.update(channelAccounts).set(giaTri).where(eq(channelAccounts.id, cu.id));
      chuyen++;
    } else {
      await db.insert(channelAccounts).values({
        projectId: input.projectId,
        kenh,
        externalId: p.id,
        ...giaTri,
      });
      them++;
    }
  }

  revalidatePath("/settings/channels");
  return { ok: true, them, chuyen, boQua };
}

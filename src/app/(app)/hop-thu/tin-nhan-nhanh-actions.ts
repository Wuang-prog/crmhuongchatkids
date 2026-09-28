"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { channelAccounts, tinNhanNhanh } from "@/db/schema";
import { layMauCauPancake } from "@/lib/pancake";
import { loaiTokenPancake, loiTokenCaNhan } from "@/lib/loai-token-pancake";
import { requireUser } from "@/lib/auth";
import { getProjectRole, QUAN_LY_JOB, vaiTroDat } from "@/lib/scope";
import {
  ANH_TOI_DA,
  CHU_DE_TOI_DA,
  NOI_DUNG_TOI_DA,
  TIEU_DE_TOI_DA,
  laAnhHopLe,
} from "@/lib/tin-nhan-nhanh";

type KetQua = { ok: true } | { ok: false; error: string };

/**
 * Lưu một tin nhắn nhanh cho JOB (ai trong job cũng thêm được — đây là công cụ làm
 * việc hằng ngày của người trả lời tin, không phải quyền quản lý). `id` có = sửa.
 */
export async function luuTinNhanNhanh(input: {
  id?: number | null;
  projectId: number;
  tieuDe: string;
  noiDung: string;
  chuDe?: string | null;
  anh?: string[];
}): Promise<KetQua> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };

  const tieuDe = input.tieuDe.trim().slice(0, TIEU_DE_TOI_DA);
  const noiDung = input.noiDung.trim().slice(0, NOI_DUNG_TOI_DA);
  const chuDe = (input.chuDe ?? "").trim().slice(0, CHU_DE_TOI_DA) || null;
  const anh = [...new Set((input.anh ?? []).filter(laAnhHopLe))].slice(0, ANH_TOI_DA);
  if (!tieuDe) return { ok: false, error: "Nhập ký tự tắt để gõ /… gọi nhanh." };
  // Mẫu chỉ có ảnh (không chữ) cũng hợp lệ — như "Lottexanh" của shop trên Pancake.
  if (!noiDung && anh.length === 0) return { ok: false, error: "Nhập nội dung hoặc chọn ảnh." };

  if (input.id) {
    const cu = await db.query.tinNhanNhanh.findFirst({
      where: eq(tinNhanNhanh.id, input.id),
    });
    if (!cu || cu.projectId !== input.projectId) {
      return { ok: false, error: "Không thấy tin nhắn nhanh này." };
    }
    // Sửa: người tạo hoặc quản lý job. Người khác sửa được thì câu mẫu của cả đội
    // bị đổi sau lưng, không ai biết ai đổi.
    const laQuanLy = vaiTroDat(vaiTro, QUAN_LY_JOB);
    if (cu.nguoiTao !== user.id && !laQuanLy) {
      return { ok: false, error: "Chỉ người tạo hoặc quản lý mới sửa được." };
    }
    await db
      .update(tinNhanNhanh)
      .set({ tieuDe, noiDung, chuDe, anh, updatedAt: new Date() })
      .where(eq(tinNhanNhanh.id, input.id));
  } else {
    await db.insert(tinNhanNhanh).values({
      projectId: input.projectId,
      tieuDe,
      noiDung,
      chuDe,
      anh,
      nguoiTao: user.id,
    });
  }
  revalidatePath("/hop-thu");
  return { ok: true };
}

export async function xoaTinNhanNhanh(id: number): Promise<KetQua> {
  const user = await requireUser();
  const cu = await db.query.tinNhanNhanh.findFirst({
    where: eq(tinNhanNhanh.id, id),
  });
  if (!cu) return { ok: false, error: "Không thấy tin nhắn nhanh này." };
  const vaiTro = await getProjectRole(user, cu.projectId);
  if (!vaiTro) return { ok: false, error: "Bạn không thuộc job này." };
  const laQuanLy = vaiTroDat(vaiTro, QUAN_LY_JOB);
  if (cu.nguoiTao !== user.id && !laQuanLy) {
    return { ok: false, error: "Chỉ người tạo hoặc quản lý mới xoá được." };
  }
  await db.delete(tinNhanNhanh).where(eq(tinNhanNhanh.id, id));
  revalidatePath("/hop-thu");
  return { ok: true };
}

/**
 * Đếm lượt dùng — để câu hay dùng tự nổi lên đầu. Gọi kiểu "bắn rồi quên": đếm sai
 * một lượt không đáng để chặn người bán đang trả lời khách, nên nuốt lỗi.
 */
export async function demLuotDung(id: number): Promise<void> {
  try {
    const user = await requireUser();
    const cu = await db.query.tinNhanNhanh.findFirst({
      where: eq(tinNhanNhanh.id, id),
      columns: { id: true, projectId: true },
    });
    if (!cu) return;
    if (!(await getProjectRole(user, cu.projectId))) return;
    await db
      .update(tinNhanNhanh)
      .set({ soLanDung: sql`${tinNhanNhanh.soLanDung} + 1` })
      .where(eq(tinNhanNhanh.id, id));
  } catch {
    // không sao — chỉ là số thứ tự gợi ý
  }
}

export type KetQuaNhap =
  | { ok: true; them: number; trung: number; chiAnh: number; loiPage: string[] }
  | { ok: false; error: string };

/**
 * NHẬP MẪU CÂU TỪ PANCAKE (28/09/2026 — chủ: "kéo toàn bộ mẫu câu từ Pancake sang để dùng
 * luôn"). Mẫu câu Pancake chỉ đọc được bằng token CÁ NHÂN (Account → Personal Settings),
 * giống bước nối page — token chỉ dùng trong lượt này, KHÔNG lưu.
 * Chạy lại bao nhiêu lần cũng được: câu đã có (trùng tiêu đề + nội dung) thì bỏ qua.
 * Mẫu chỉ có ẢNH (không chữ) chưa nhập được — CRM mới gửi được chữ.
 */
export async function nhapMauTuPancake(input: {
  projectId: number;
  accessToken: string;
}): Promise<KetQuaNhap> {
  const user = await requireUser();
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTro || !vaiTroDat(vaiTro, QUAN_LY_JOB)) {
    return { ok: false, error: "Chỉ quản lý job mới nhập mẫu câu hàng loạt." };
  }
  const token = input.accessToken.trim();
  if (token.length < 10) return { ok: false, error: "Dán access token Pancake vào ô." };

  const pages = await db.query.channelAccounts.findMany({
    where: and(
      eq(channelAccounts.projectId, input.projectId),
      eq(channelAccounts.nhaCungCap, "pancake"),
      eq(channelAccounts.active, true),
    ),
  });
  if (pages.length === 0) return { ok: false, error: "Job chưa nối page Pancake nào." };
  // Dán nhầm KHOÁ PAGE (28/09/2026): mẫu câu Pancake chỉ trả cho token CÁ NHÂN (đo cùng
  // ngày: khoá page gọi settings → "Invalid access_token", quick_replies → trang HTML).
  const tenPage = (id: string) => pages.find((p) => p.externalId === id)?.ten ?? null;
  if (loaiTokenPancake(token).loai === "page") {
    return { ok: false, error: loiTokenCaNhan(token, tenPage) };
  }

  const daCo = await db.query.tinNhanNhanh.findMany({
    where: eq(tinNhanNhanh.projectId, input.projectId),
    columns: { tieuDe: true, noiDung: true },
  });
  const khoa = (t: string, n: string) =>
    `${t.trim().toLowerCase()}⁣${n.trim().replace(/\s+/g, " ").toLowerCase()}`;
  const da = new Set(daCo.map((m) => khoa(m.tieuDe, m.noiDung)));

  let them = 0;
  let trung = 0;
  let chiAnh = 0;
  const loiPage: string[] = [];
  for (const p of pages) {
    if (!p.externalId) continue;
    const r = await layMauCauPancake(token, p.externalId);
    if ("loi" in r) {
      if (r.loi === "Invalid access_token") {
        return {
          ok: false,
          error: loiTokenCaNhan(token, tenPage),
        };
      }
      loiPage.push(`${p.ten}: ${r.loi}`);
      continue;
    }
    for (const m of r.ds) {
      const noiDung = m.noiDung.slice(0, NOI_DUNG_TOI_DA);
      const anh = m.anh.filter(laAnhHopLe).slice(0, ANH_TOI_DA);
      // Mẫu có ẢNH nay nhập được (28/09/2026) — chỉ bỏ mẫu rỗng hoàn toàn.
      if (!noiDung && anh.length === 0) continue;
      if (anh.length) chiAnh++;
      const tieuDe = (m.tieuDe || noiDung.slice(0, 30)).slice(0, TIEU_DE_TOI_DA);
      const k = khoa(tieuDe, noiDung);
      if (da.has(k)) {
        trung++;
        continue;
      }
      da.add(k);
      await db.insert(tinNhanNhanh).values({
        projectId: input.projectId,
        tieuDe,
        noiDung,
        chuDe: m.chuDe?.slice(0, CHU_DE_TOI_DA) ?? null,
        anh,
        nguoiTao: user.id,
      });
      them++;
    }
  }
  if (them === 0 && trung === 0 && chiAnh === 0 && loiPage.length) {
    return { ok: false, error: `Chưa đọc được mẫu câu — ${loiPage.join("; ")}` };
  }
  revalidatePath("/hop-thu");
  return { ok: true, them, trung, chiAnh, loiPage };
}

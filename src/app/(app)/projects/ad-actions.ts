"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projectAdConfigs, projects } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import {
  decryptSecret,
  encryptSecret,
  isAdsCryptoReady,
} from "@/lib/crypto";
import { testAdAccount } from "@/lib/meta-ads";

type Res<T = unknown> = ({ ok: true } & T) | { ok: false; error: string };

async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") throw new Error("forbidden");
  return user;
}

/**
 * Lưu TỪ KHÓA / campaign theo dõi (field campaignIds) — để chip trên /ads KHÔNG mất khi
 * F5. Admin + QL (member project) sửa được (chỉ là bộ lọc báo cáo, không đụng token/account).
 * CHỈ cập nhật khi config đã tồn tại (ads đã bật) — /ads chỉ hiện khi ready nên chắc chắn có.
 */
export async function saveAdKeywords(input: {
  projectId: number;
  terms: string;
}): Promise<Res> {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "ql") {
    return { ok: false, error: "Không đủ quyền." };
  }
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(input.projectId)) {
      return { ok: false, error: "Không thuộc job này." };
    }
  }
  await db
    .update(projectAdConfigs)
    .set({
      campaignIds: input.terms.trim() || null,
      updatedBy: user.id,
      updatedAt: new Date(),
    })
    .where(eq(projectAdConfigs.projectId, input.projectId));
  return { ok: true };
}

/** Lưu cấu hình ads + CAPI cho project. Token rỗng -> giữ token cũ (không ghi đè). */
export async function saveAdConfig(input: {
  projectId: number;
  fbAdAccountId: string;
  token: string; // rỗng = giữ nguyên
  campaignIds: string;
  enabled: boolean;
  // Purchase CAPI (per-project)
  fbPixelId: string;
  capiToken: string; // rỗng = giữ nguyên
  capiEnabled: boolean;
  capiTestEventCode: string;
}): Promise<Res> {
  let user;
  try {
    user = await requireAdmin();
  } catch {
    return { ok: false, error: "Chỉ admin được cấu hình ads." };
  }

  const project = await db.query.projects.findFirst({
    where: eq(projects.id, input.projectId),
  });
  if (!project) return { ok: false, error: "Project không tồn tại." };

  const token = input.token.trim();
  const capiToken = input.capiToken.trim();
  if ((token || capiToken) && !isAdsCryptoReady()) {
    return {
      ok: false,
      error:
        "Server chưa cấu hình ADS_TOKEN_SECRET — không thể mã hóa token. Xem docs.",
    };
  }

  const cipher = token ? encryptSecret(token) : undefined;
  const capiCipher = capiToken ? encryptSecret(capiToken) : undefined;
  const now = new Date();
  const base = {
    fbAdAccountId: input.fbAdAccountId.trim() || null,
    campaignIds: input.campaignIds.trim() || null,
    enabled: input.enabled,
    fbPixelId: input.fbPixelId.trim() || null,
    capiEnabled: input.capiEnabled,
    capiTestEventCode: input.capiTestEventCode.trim() || null,
    updatedBy: user.id,
    updatedAt: now,
    ...(cipher ? { fbTokenCipher: cipher } : {}),
    ...(capiCipher ? { fbCapiTokenCipher: capiCipher } : {}),
  };

  await db
    .insert(projectAdConfigs)
    .values({ projectId: input.projectId, ...base })
    .onConflictDoUpdate({ target: projectAdConfigs.projectId, set: base });

  revalidatePath("/projects");
  return { ok: true };
}

/** Test kết nối read-only tới Meta bằng token đã lưu (giải mã server-side). */
export async function testAdConnection(input: {
  projectId: number;
}): Promise<Res<{ name: string; currency: string }>> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: "Chỉ admin được test kết nối." };
  }

  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, input.projectId),
  });
  if (!cfg?.fbAdAccountId || !cfg.fbTokenCipher) {
    return { ok: false, error: "Chưa nhập đủ ad account ID + token." };
  }

  let token: string;
  try {
    token = decryptSecret(cfg.fbTokenCipher);
  } catch {
    return { ok: false, error: "Không giải mã được token (sai ADS_TOKEN_SECRET?)." };
  }

  const result = await testAdAccount(cfg.fbAdAccountId, token);
  const now = new Date();
  await db
    .update(projectAdConfigs)
    .set({
      lastTestAt: now,
      lastTestOk: result.ok,
      lastTestNote: result.ok
        ? `${result.name} · ${result.currency}`
        : result.error.slice(0, 300),
      updatedAt: now,
    })
    .where(eq(projectAdConfigs.projectId, input.projectId));

  revalidatePath("/projects");
  if (!result.ok) return { ok: false, error: result.error };
  if (result.currency.toUpperCase() !== "VND") {
    return {
      ok: false,
      error: `Kết nối OK nhưng tài khoản dùng ${result.currency} (không phải VND) — số tiền sẽ hiển thị theo ${result.currency}.`,
    };
  }
  return { ok: true, name: result.name, currency: result.currency };
}

/** Lộ token thô cho admin bấm "hiện". which: 'ads' | 'capi'. Chỉ admin. */
export async function revealAdToken(input: {
  projectId: number;
  which?: "ads" | "capi";
}): Promise<Res<{ token: string }>> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: "Chỉ admin." };
  }
  const cfg = await db.query.projectAdConfigs.findFirst({
    where: eq(projectAdConfigs.projectId, input.projectId),
  });
  const cipher = input.which === "capi" ? cfg?.fbCapiTokenCipher : cfg?.fbTokenCipher;
  if (!cipher) return { ok: false, error: "Chưa có token." };
  try {
    return { ok: true, token: decryptSecret(cipher) };
  } catch {
    return { ok: false, error: "Không giải mã được token." };
  }
}

/** Gửi lại Purchase CAPI cho 1 lead (đơn từng lỗi). Chỉ admin. */
export async function resendPurchaseCapi(input: {
  leadId: number;
}): Promise<Res<{ status: string; reason?: string }>> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: "Chỉ admin." };
  }
  const { firePurchaseForLead } = await import("@/lib/purchase-capi");
  const r = await firePurchaseForLead(input.leadId);
  revalidatePath(`/lead/${input.leadId}`);
  if (r.status === "sent") return { ok: true, status: "sent" };
  if (r.status === "skipped") return { ok: false, error: `Bỏ qua: ${r.reason}` };
  return { ok: false, error: `Lỗi: ${r.reason}` };
}

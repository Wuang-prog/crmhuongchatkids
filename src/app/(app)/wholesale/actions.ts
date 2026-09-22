"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import {
  addWholesalePhones,
  parsePhoneList,
  removeWholesalePhone,
  suaThongTinKhachSi,
} from "@/lib/wholesale";

export type WholesaleActionState = {
  ok?: string;
  error?: string;
};

/**
 * Thêm SĐT khách sỉ (dán nhiều số 1 lần). CHỈ admin — quyền kiểm ở server, không tin
 * việc menu đã ẩn với role khác.
 */
export async function addWholesaleAction(
  _prev: WholesaleActionState,
  formData: FormData,
): Promise<WholesaleActionState> {
  await requireAdmin();

  const raw = String(formData.get("phones") ?? "");
  const name = String(formData.get("name") ?? "").trim() || null;
  const note = String(formData.get("note") ?? "").trim() || null;

  const phones = parsePhoneList(raw);
  if (phones.length === 0) {
    return { error: "Chưa nhận được số nào hợp lệ (SĐT Việt Nam 10–11 số)." };
  }

  const user = await requireAdmin();
  const r = await addWholesalePhones(phones, { name, note, userId: user.id });

  revalidatePath("/wholesale");
  const phanThua = r.skipped > 0 ? ` · ${r.skipped} số đã có sẵn` : "";
  return {
    ok: `Đã thêm ${r.added} số${phanThua}. Ẩn ${r.leadsFlagged} lead khỏi telesale.`,
  };
}

/** Bỏ 1 SĐT khỏi danh sách khách sỉ — lead trùng số hiện lại với telesale. */
export async function removeWholesaleAction(
  _prev: WholesaleActionState,
  formData: FormData,
): Promise<WholesaleActionState> {
  await requireAdmin();

  const phone = String(formData.get("phone") ?? "");
  const r = await removeWholesalePhone(phone);
  if (!r.removed) return { error: "Không tìm thấy số này trong danh sách." };

  revalidatePath("/wholesale");
  return {
    ok: `Đã bỏ ${phone} khỏi khách sỉ. ${r.leadsUnflagged} lead hiện lại với telesale.`,
  };
}

/** Sửa tên gọi / ghi chú của một khách sỉ. */
export async function suaKhachSiAction(
  _prev: WholesaleActionState,
  formData: FormData,
): Promise<WholesaleActionState> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "Thiếu mã khách." };
  const name =
    String(formData.get("name") ?? "")
      .trim()
      .slice(0, 120) || null;
  const note =
    String(formData.get("note") ?? "")
      .trim()
      .slice(0, 500) || null;
  const ok = await suaThongTinKhachSi(id, { name, note });
  if (!ok) return { error: "Không tìm thấy khách này (có thể vừa bị gỡ)." };
  revalidatePath("/wholesale");
  return { ok: "Đã lưu." };
}

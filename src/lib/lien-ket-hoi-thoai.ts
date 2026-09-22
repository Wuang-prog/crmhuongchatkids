/**
 * LINK MỞ HỘI THOẠI Ở NỀN TẢNG GỐC (18/09/2026 — chủ: "link facebook của khách").
 *
 * Meta KHÔNG cho suy ra trang cá nhân từ PSID (id khách theo từng page), nên "link
 * Facebook" thực tế = mở đúng cuộc trò chuyện trong Pancake / Hộp thư Business — nơi
 * nhân viên đang trả lời. Đủ để bấm một cái là thấy khách, không mò tay.
 *
 * Thuần — không phụ thuộc server, test được.
 */
export type NguonHoiThoai = {
  kenh: string;
  nhaCungCap: string | null;
  /** id page/OA phía nền tảng (channel_accounts.external_id). */
  pageExternalId: string | null;
  /** PSID khách (conversations.khach_external_id). */
  khachExternalId: string | null;
  /** id hội thoại phía nền tảng (conversations.external_id). */
  externalId: string | null;
};

export type LienKetNgoai = { label: string; href: string };

const hopLe = (s: string | null | undefined): s is string =>
  typeof s === "string" && /^[A-Za-z0-9_.-]{3,64}$/.test(s);

export function lienKetNgoai(h: NguonHoiThoai): LienKetNgoai[] {
  const ra: LienKetNgoai[] = [];
  if (!hopLe(h.pageExternalId)) return ra;
  const page = encodeURIComponent(h.pageExternalId);

  if (h.nhaCungCap === "pancake" && hopLe(h.externalId)) {
    ra.push({
      label: "Pancake",
      href: `https://pancake.vn/${page}?c_id=${encodeURIComponent(h.externalId)}`,
    });
  }
  if (
    (h.kenh === "facebook" || h.kenh === "instagram") &&
    hopLe(h.khachExternalId)
  ) {
    ra.push({
      label: "Hộp thư Facebook",
      href: `https://business.facebook.com/latest/inbox/all/?asset_id=${page}&selected_item_id=${encodeURIComponent(h.khachExternalId)}`,
    });
  }
  return ra;
}

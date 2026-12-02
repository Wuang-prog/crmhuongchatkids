// ════════════════════════════════════════════════════════════════════════════
// ĐỌC ĐÍNH KÈM TIN NHẮN (`conversation_messages.dinh_kem`) → khối hiển thị được.
//
// HAI DẠNG BAO NGOÀI (đo thật 21/09/2026 — đọc thiếu một dạng là mất sạch ảnh):
//  • PANCAKE — MẢNG, 4.005.265/4.008.748 bản ghi (99,9%)
//  • FACEBOOK trực tiếp — OBJECT `{ data: [...], paging: {...} }`, 3.483 bản ghi
//
// TRONG MẢNG PANCAKE CÓ NHIỀU LOẠI, mỗi loại một hình dạng riêng (số liệu 60 ngày):
//  • photo 1.484.027 · video 20.625 · sticker 19.283 → ảnh/video, link ở `url`
//    (content.pancake.vn — BỀN; `image_data.url` trỏ fbcdn có chữ ký, vài ngày là 403)
//  • ad_click 107.408 → khách bấm QUẢNG CÁO rồi nhắn. `post_attachments[0]` có ảnh
//    quảng cáo (CDN Pancake) + `description` là NGUYÊN VĂN bài quảng cáo, kèm `ad_id`.
//    Đây là thứ giá trị nhất: sale biết khách đến từ bài nào, đang hiểu sản phẩm ra sao.
//  • link 31.327 → bài viết được chia sẻ: `url`/`link`, `name`, `post_attachments`
//  • template 28.300 → thiệp/CTKM page gửi: `title`, `payload.elements[0]`
//    { title, subtitle, image_url, buttons }
//  • replied_message 12.417 → trích câu đang được trả lời: `message`, `from.name`
//  • reaction / address / request_customer_address_info → chỉ có nghĩa bằng chữ
//
// VÌ SAO VIẾT LẠI (21/09/2026): bản trước chỉ lấy ảnh, còn lại trả nhãn chết
// "[bài viết]" — chủ thấy ô trống trơn. Riêng ad_click là 107 nghìn tin bị vứt đi cả
// ảnh lẫn nội dung quảng cáo.
// ════════════════════════════════════════════════════════════════════════════

export type KhoiDinhKem =
  /** Ảnh hoặc video khách/shop gửi. */
  | { kieu: "anh"; url: string; video: boolean; /** Link video phát được ngay (Zalo OA, 02/12/2026) — `url` là ảnh bìa. */ phat?: string }
  /** Thẻ xem trước: bài quảng cáo, bài viết chia sẻ, thiệp CTKM. */
  | {
      kieu: "the";
      nhan: string;
      anh: string | null;
      tieuDe: string | null;
      mo: string | null;
      url: string | null;
    }
  /** Trích câu đang được trả lời. */
  | { kieu: "trich"; ai: string | null; noiDung: string }
  /** Thứ chỉ diễn đạt được bằng chữ (thả cảm xúc, gửi địa chỉ…). */
  | { kieu: "chu"; noiDung: string };

/** Cắt mô tả dài — thẻ xem trước chỉ cần vài dòng đầu, không phải cả bài. */
const DAI_TOI_DA = 220;

function chuoi(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function doc(o: unknown, ...duong: (string | number)[]): unknown {
  let cur: unknown = o;
  for (const k of duong) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string | number, unknown>)[k];
  }
  return cur;
}

function catNgan(s: string | null): string | null {
  if (!s) return null;
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > DAI_TOI_DA ? `${t.slice(0, DAI_TOI_DA)}…` : t;
}

/** Ảnh đại diện + mô tả lấy từ `post_attachments` (bài viết / quảng cáo). */
function tuPostAttachments(a: Record<string, unknown>): {
  anh: string | null;
  mo: string | null;
} {
  const ds = a.post_attachments;
  if (!Array.isArray(ds) || ds.length === 0) return { anh: null, mo: null };
  const p = ds[0] as Record<string, unknown>;
  return { anh: chuoi(p.url), mo: catNgan(chuoi(p.description)) };
}

function docPhanTu(a: Record<string, unknown>): KhoiDinhKem | null {
  const loai = (chuoi(a.type) ?? "").toLowerCase();

  // ── Ảnh / video / sticker ────────────────────────────────────────────────
  if (loai === "photo" || loai === "image" || loai === "sticker" || !loai) {
    const url =
      chuoi(a.url) ??
      chuoi(doc(a, "image_data", "url")) ??
      chuoi(doc(a, "image_data", "preview_url"));
    // Link facebook.com KHÔNG phải ảnh — đó là bài viết, để nhánh dưới lo.
    if (!url || url.includes("facebook.com/")) return null;
    return { kieu: "anh", url, video: false };
  }
  if (loai === "video" || loai === "video_direct_response") {
    const url = chuoi(a.url) ?? chuoi(doc(a, "video_data", "url"));
    // Zalo OA (lib/zalo-tin.ts) gửi kèm ảnh bìa `thumb` → phát video ngay trong khung chat.
    const bia = chuoi(a.thumb);
    if (bia && url) return { kieu: "anh", url: bia, video: true, phat: url };
    const u = url ?? bia;
    return u ? { kieu: "anh", url: u, video: true } : null;
  }

  // ── Khách bấm QUẢNG CÁO rồi nhắn ─────────────────────────────────────────
  if (loai === "ad_click") {
    const { anh, mo } = tuPostAttachments(a);
    return {
      kieu: "the",
      nhan: "Khách bấm từ quảng cáo",
      anh: anh ?? chuoi(a.ad_click_photo_url),
      tieuDe: chuoi(a.name),
      mo,
      url: chuoi(a.url),
    };
  }

  // ── Bài viết được chia sẻ ────────────────────────────────────────────────
  if (loai === "link" || loai === "share") {
    const { anh, mo } = tuPostAttachments(a);
    return {
      kieu: "the",
      nhan: "Bài viết",
      anh,
      tieuDe: chuoi(a.name),
      mo: mo ?? catNgan(chuoi(a.description)),
      url: chuoi(a.url) ?? chuoi(a.link),
    };
  }

  // ── Thiệp page gửi: BA hình dạng payload khác nhau (đo 90 ngày, 28.454 cái) ──
  //   • payload.elements[]          27.783 — thiệp thường
  //   • payload.product.elements[]      93 — THẺ SẢN PHẨM: tên + giá + ảnh + mã SP
  //   • payload.buttons / payload.text 215 — nút bấm, lead form
  //   • không có payload               440 — rỗng, không dựng thẻ (xem cuối hàm)
  if (loai === "template") {
    const sp = doc(a, "payload", "product", "elements", 0) as
      | Record<string, unknown>
      | undefined;
    if (sp) {
      // Shop gửi thẻ sản phẩm cho khách — giá nằm ở `subtitle`, mã SP ở `retailer_id`.
      const ma = chuoi(sp.retailer_id);
      const gia = chuoi(sp.subtitle);
      return {
        kieu: "the",
        nhan: "Sản phẩm",
        anh: chuoi(sp.image_url),
        tieuDe: chuoi(sp.title),
        mo: [gia, ma ? `mã ${ma}` : null].filter(Boolean).join(" · ") || null,
        url: chuoi(doc(sp, "default_action", "url")),
      };
    }
    const el = doc(a, "payload", "elements", 0) as Record<string, unknown> | undefined;
    const nut = doc(a, "payload", "buttons", 0) as Record<string, unknown> | undefined;
    return {
      kieu: "the",
      nhan: "Thiệp tin nhắn",
      anh: chuoi(doc(el, "image_url")),
      tieuDe:
        chuoi(a.title) ?? chuoi(doc(el, "title")) ?? chuoi(doc(a, "payload", "text")),
      mo:
        catNgan(chuoi(doc(el, "subtitle"))) ??
        catNgan(chuoi(doc(nut, "title"))),
      url:
        chuoi(a.url) ??
        chuoi(doc(el, "default_action", "url")) ??
        chuoi(doc(nut, "link")) ??
        chuoi(doc(nut, "url")),
    };
  }

  // ── Trích câu đang trả lời ───────────────────────────────────────────────
  if (loai === "replied_message") {
    const noiDung = chuoi(a.message);
    if (!noiDung) return null;
    return {
      kieu: "trich",
      ai: chuoi(doc(a, "from", "name")),
      noiDung: catNgan(noiDung)!,
    };
  }

  // ── Chỉ nói được bằng chữ ────────────────────────────────────────────────
  const NHAN_CHU: Record<string, string> = {
    reaction: "Đã thả cảm xúc",
    address: "Khách gửi địa chỉ",
    request_customer_address_info: "Đã hỏi địa chỉ khách",
    file: "Đã gửi tệp",
    audio: "Đã gửi ghi âm",
    location: "Khách gửi vị trí",
  };
  const nhan = NHAN_CHU[loai];
  return nhan ? { kieu: "chu", noiDung: nhan } : null;
}

/**
 * THẺ RỖNG THÌ ĐỪNG DỰNG (21/09/2026 — chủ hỏi "hiện thiệp tin nhắn là sao vậy").
 *
 * Đo thật: 629/28.454 `template` chỉ có đúng `{"type":"template"}`, 440 cái nữa không
 * có `payload`, và 57 `link` không có gì. Dựng ra một cái khung mang mỗi chữ "THIỆP TIN
 * NHẮN" thì người đọc chỉ thấy nhiễu — không biết nó là gì, cũng chẳng bấm được.
 */
function theCoNoiDung(k: KhoiDinhKem): boolean {
  if (k.kieu !== "the") return true;
  return Boolean(k.anh || k.tieuDe || k.mo);
}

/** Đọc mọi đính kèm của một tin → danh sách khối hiển thị được. */
export function docDinhKem(dinhKem: unknown): KhoiDinhKem[] {
  if (!dinhKem) return [];

  // Dạng PANCAKE: mảng.
  if (Array.isArray(dinhKem)) {
    const ra: KhoiDinhKem[] = [];
    for (const a of dinhKem) {
      if (!a || typeof a !== "object") continue;
      const k = docPhanTu(a as Record<string, unknown>);
      if (k && theCoNoiDung(k)) ra.push(k);
    }
    return ra;
  }

  // Dạng FACEBOOK: { data: [...] }
  const data = doc(dinhKem, "data");
  if (!Array.isArray(data)) return [];
  const ra: KhoiDinhKem[] = [];
  for (const a of data as Record<string, unknown>[]) {
    const img =
      chuoi(doc(a, "image_data", "preview_url")) ?? chuoi(doc(a, "image_data", "url"));
    const vid =
      chuoi(doc(a, "video_data", "preview_url")) ?? chuoi(doc(a, "video_data", "url"));
    const gen = chuoi(doc(a, "generic_template", "media_url"));
    if (img) ra.push({ kieu: "anh", url: img, video: false });
    // Video nặng + hết hạn nhanh → chỉ hiện ẢNH ĐẠI DIỆN (preview) kèm nhãn video.
    else if (vid) ra.push({ kieu: "anh", url: vid, video: true });
    else if (gen) ra.push({ kieu: "anh", url: gen, video: false });
  }
  return ra;
}

/**
 * ĐỌC TIN ZALO OA KHÔNG PHẢI CHỮ (02/12/2026 — chủ: "khách gửi ảnh nhưng CRM không hiện trong hội thoại Zalo OA").
 * API `/v2.0/oa/conversation` + `listrecentchat` trả mỗi tin `type` (text | photo | sticker | gif | link | file |
 * voice | video | location…) và với ảnh thì `url` + `thumb` + `description` (chú thích), `message` rỗng. Bản đầu chỉ đọc
 * `message` nên tin ảnh lưu thành tin trống. Ở đây đổi về dạng mảng đính kèm kiểu Pancake mà `docDinhKem`
 * (lib/media-tin.ts) đã hiển thị được. Thuần — có test.
 */
type Tin = Record<string, unknown>;

const chuoi = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const loaiCua = (m: Tin) => (chuoi(m.type) ?? "text").toLowerCase();

/** Mảng đính kèm (dạng Pancake) cho cột `conversation_messages.dinh_kem`; null nếu là tin chữ. */
export function dinhKemZalo(m: Tin): Record<string, unknown>[] | null {
  const loai = loaiCua(m);
  const url = chuoi(m.url);
  const thumb = chuoi(m.thumb);
  switch (loai) {
    case "text":
      return null;
    case "photo":
    case "image":
    case "gif":
      return url || thumb ? [{ type: "photo", url: url ?? thumb }] : null;
    case "sticker":
      return url || thumb ? [{ type: "sticker", url: url ?? thumb }] : null;
    case "video": {
      // Link video + ảnh bìa → khung chat phát được ngay (lib/media-tin.ts `phat`).
      const bia = thumb ?? chuoi(m.thumbnail);
      return url || bia ? [{ type: "video", url: url ?? bia, ...(url && bia ? { thumb: bia } : {}) }] : null;
    }
    case "link":
      return [{ type: "link", name: chuoi(m.description) ?? chuoi(m.message), url: url ?? chuoi(m.links), description: null }];
    case "voice":
    case "audio":
      return [{ type: "audio" }];
    case "file":
      return [{ type: "file" }];
    case "location":
      return [{ type: "location" }];
    default:
      return null;
  }
}

/** Phần chữ của tin: chữ thường, hoặc chú thích kèm ảnh/video. */
export function noiDungZalo(m: Tin): string | null {
  const loai = loaiCua(m);
  const msg = chuoi(m.message);
  if (loai === "text") return msg;
  if (loai === "link") return msg ?? chuoi(m.url);
  if (loai === "file") return chuoi(m.description) ?? msg; // tên tệp nếu có
  return chuoi(m.description) ?? (msg && !/^https?:\/\//.test(msg) ? msg : null);
}

/** Dòng xem trước ở danh sách hội thoại / thông báo — dạng "[Photo]" để `moTaTin` đổi thành "📷 Đã gửi một ảnh". */
export function tinCuoiZalo(m: Tin): string | null {
  const loai = loaiCua(m);
  const chu = noiDungZalo(m);
  const NHAN: Record<string, string> = {
    photo: "[Photo]",
    image: "[Photo]",
    gif: "[Photo]",
    sticker: "[Sticker]",
    video: "[Video]",
    voice: "[Audio]",
    audio: "[Audio]",
    file: "[File]",
    link: "[Link]",
  };
  if (loai === "text") return chu;
  if (loai === "location") return "📍 Đã gửi vị trí";
  const nhan = NHAN[loai];
  if (!nhan) return chu;
  return chu && loai !== "link" ? `${nhan} ${chu}` : nhan;
}

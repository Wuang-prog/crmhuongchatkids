/**
 * CHAT WEBSITE — phần THUẦN (28/10/2026, test: web-chat-thuan.test.ts). Đọc / kiểm dữ liệu web
 * huongchatkids.vn gửi (API chatApi + webhook) theo tài liệu shop gửi. Phần gọi mạng: lib/web-chat.ts;
 * CSDL: lib/web-chat-db.ts.
 */

export const GOC_WEB = "https://huongchatkids.vn";

/** Mã phiên: "c" + 12–40 ký tự a-z0-9. */
export function laPhien(v: unknown): v is string {
  return typeof v === "string" && /^c[a-z0-9]{12,40}$/.test(v);
}

export type TuAi = "khach" | "nv" | "he-thong" | "tu-dong";
const TU_HOP_LE: TuAi[] = ["khach", "nv", "he-thong", "tu-dong"];

export type TinWeb = { ma: string; luc: Date; tu: TuAi; noiDung: string; nv: string | null; dk: Record<string, unknown> | null };
export type PhienWeb = {
  phien: string;
  ten: string;
  sdt: string;
  trang: string;
  soTin: number;
  chuaDoc: number;
  cuoi: string;
  cuoiTu: string;
  luc: Date | null;
};

const chuoi = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : "");
const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const ngay = (v: unknown) => {
  const n = so(v);
  return n > 1e12 && n < 1e14 ? new Date(n) : null;
};

/** Một tin web → dạng chuẩn; null = thiếu mã / giờ (bỏ). */
export function docTin(raw: unknown): TinWeb | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const ma = chuoi(r.ma, 80).trim();
  const luc = ngay(r.luc);
  if (!ma || !luc) return null;
  const tu = TU_HOP_LE.includes(r.tu as TuAi) ? (r.tu as TuAi) : "he-thong";
  const dk = r.dk && typeof r.dk === "object" && !Array.isArray(r.dk) ? (r.dk as Record<string, unknown>) : null;
  return { ma, luc, tu, noiDung: chuoi(r.noiDung), nv: chuoi(r.nv, 120).trim() || null, dk };
}

export function docPhien(raw: unknown): PhienWeb | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!laPhien(r.phien)) return null;
  return {
    phien: r.phien,
    ten: chuoi(r.ten, 120).trim(),
    sdt: chuoi(r.sdt, 20).replace(/[^\d+]/g, ""),
    trang: chuoi(r.trang, 500).trim(),
    soTin: Math.max(0, Math.trunc(so(r.soTin))),
    chuaDoc: Math.max(0, Math.trunc(so(r.chuaDoc))),
    cuoi: chuoi(r.cuoi, 300),
    cuoiTu: chuoi(r.cuoiTu, 20),
    luc: ngay(r.luc),
  };
}

export type DinhKem =
  | { kieu: "anh" | "video"; url: string }
  /** Thẻ SP (28/10/2026: web gửi kèm ten / gia / anh — thẻ cũ chỉ có id). link = product.html?id=. */
  | { kieu: "sp"; id: string; ten: string | null; gia: number | null; anh: string | null; link: string }
  | { kieu: "don"; ma: string; tong: number | null; trangThai: string }
  | { kieu: "khac"; moTa: string };

/** Đính kèm → cách hiện. Ảnh/video: link = huongchatkids.vn + url (đường tương đối). */
export function docDinhKem(dk: Record<string, unknown> | null): DinhKem | null {
  if (!dk) return null;
  const loai = chuoi(dk.loai, 20).toLowerCase();
  const url = chuoi(dk.url, 1000).trim();
  const tuyetDoi = (u: string) => (/^https?:\/\//.test(u) ? u : `${GOC_WEB}${u.startsWith("/") ? "" : "/"}${u}`);
  if ((loai === "anh" || loai === "img" || loai === "image") && url) return { kieu: "anh", url: tuyetDoi(url) };
  if (loai === "video" && url) return { kieu: "video", url: tuyetDoi(url) };
  if (loai === "sp") {
    const id = chuoi(dk.id, 60);
    const anh = chuoi(dk.anh, 1000).trim();
    const gia = dk.gia == null || dk.gia === "" ? null : so(dk.gia);
    return {
      kieu: "sp",
      id,
      ten: chuoi(dk.ten, 200).trim() || null,
      gia: gia && gia > 0 ? gia : null,
      // "img/…" → https://huongchatkids.vn/img/… ; link tuyệt đối giữ nguyên.
      anh: anh ? tuyetDoi(anh) : null,
      link: `${GOC_WEB}/product.html?id=${encodeURIComponent(id)}`,
    };
  }
  if (loai === "don") {
    const tong = dk.tong == null ? null : so(dk.tong);
    return { kieu: "don", ma: chuoi(dk.ma ?? dk.id, 60), tong, trangThai: chuoi(dk.trangThai ?? dk.tt, 60) };
  }
  if (url) return { kieu: "anh", url: tuyetDoi(url) };
  return { kieu: "khac", moTa: chuoi(JSON.stringify(dk), 200) };
}

/** Chữ ngắn cho danh sách / thông báo khi tin chỉ có đính kèm. */
export function tomTatTin(noiDung: string, dk: Record<string, unknown> | null): string {
  const t = noiDung.trim();
  if (t) return t;
  const d = docDinhKem(dk);
  if (!d) return "";
  if (d.kieu === "anh") return "📷 Ảnh";
  if (d.kieu === "video") return "🎬 Video";
  if (d.kieu === "sp") return d.ten ? `🛍️ ${d.ten}` : "🛍️ Thẻ sản phẩm";
  if (d.kieu === "don") return `🧾 Đơn ${d.ma}`;
  return "📎 Đính kèm";
}

/** "Trang khách đang xem" gọn: bỏ query dài (fbclid…). */
export function trangGon(trang: string): string {
  const t = trang.trim();
  if (!t) return "";
  const [duong, q] = t.split("?");
  if (!duong) return q?.includes("fbclid") ? "Trang chủ (từ Facebook)" : "Trang chủ";
  return duong.replace(/\.html$/, "");
}

/** Vai trò làm chat website (28/10/2026): admin + QL / CSKH / Sale page. */
export const VAI_TRO_CHAT_WEB = ["admin", "ql", "cskh", "sale_page"];

export type SpWeb = { id: string; ten: string; gia: number | null; anh: string | null };

/**
 * DANH MỤC SẢN PHẨM WEB (28/10/2026) — đọc `window.PRODUCTS = [...]` (JSON một dòng) trong
 * https://huongchatkids.vn/js/data.js để nhân viên chọn thẻ sản phẩm gửi khách. Ảnh = thumb (nhẹ) → image.
 */
export function docDanhMucWeb(js: string): SpWeb[] {
  const i = js.indexOf("window.PRODUCTS");
  if (i < 0) return [];
  const dau = js.indexOf("[", i);
  const het = js.indexOf("\n", dau);
  const doan = js.slice(dau, het < 0 ? undefined : het).trim().replace(/;\s*$/, "");
  let ds: unknown;
  try {
    ds = JSON.parse(doan);
  } catch {
    return [];
  }
  if (!Array.isArray(ds)) return [];
  return ds
    .map((p: Record<string, unknown>) => {
      const id = chuoi(p.id, 60).trim();
      const ten = (chuoi(p.short, 200) || chuoi(p.name, 200)).trim();
      const anh = (chuoi(p.thumb, 500) || chuoi(p.image, 500)).trim();
      const gia = so(p.price);
      return { id, ten, gia: gia > 0 ? gia : null, anh: anh || null };
    })
    .filter((p) => p.id && p.ten);
}

/**
 * TÊN GỬI SANG WEB khi nhân viên trả lời (30/10/2026 — chủ: "thông tin người trả lời là dữ liệu nội bộ, khách
 * không được nhìn thấy, không đưa vào payload public"). Web chỉ nhận tên SHOP; người gửi thật CRM tự ghi
 * (web_chat_tin.nv_user_id + nv = tên lúc gửi, migration 0091) từ phiên đăng nhập ở máy chủ.
 */
export const TEN_SHOP_CHAT_WEB = "Hương Chất Kids";

export type TrangThaiDonChat = { loai: "chua_xac_dinh" | "chua_co" | "huy_hoan" | "dang_xu_ly" | "da_dat"; nhan: string; soDon: number };

/**
 * TRẠNG THÁI ĐƠN của một ô chat (30/10/2026). Chỉ nhận diện theo SĐT (9 số cuối, cùng job) — KHÔNG theo tên.
 * Ô chưa có SĐT → "Chưa xác định". Đếm đơn Nhanh thật (bỏ mock / chưa có mã) như lịch sử mua.
 */
export function trangThaiDonChat(coSdt: boolean, d: { tong: number; hopLe: number; dangXuLy: number }): TrangThaiDonChat {
  if (!coSdt) return { loai: "chua_xac_dinh", nhan: "Chưa xác định", soDon: 0 };
  if (d.dangXuLy > 0) return { loai: "dang_xu_ly", nhan: "Đơn đang xử lý", soDon: d.tong };
  if (d.hopLe > 0) return { loai: "da_dat", nhan: "Đã đặt đơn", soDon: d.tong };
  if (d.tong > 0) return { loai: "huy_hoan", nhan: "Đơn huỷ / hoàn", soDon: d.tong };
  return { loai: "chua_co", nhan: "Chưa có đơn", soDon: 0 };
}

/** Dòng "Đã trả lời bởi …" dưới tin nhân viên (chỉ CRM). null = không phải tin nhân viên. */
export function dongNguoiTraLoi(t: { tu: string; nv: string | null; nvNghi?: boolean }): string | null {
  if (t.tu !== "nv") return null;
  const ten = (t.nv ?? "").trim();
  if (!ten || ten === TEN_SHOP_CHAT_WEB) return t.nvNghi ? "Đã trả lời bởi Nhân viên đã ngừng hoạt động" : "Đã trả lời bởi nhân viên (chưa ghi nhận tên)";
  return `Đã trả lời bởi ${ten}${t.nvNghi ? " (đã ngừng hoạt động)" : ""}`;
}

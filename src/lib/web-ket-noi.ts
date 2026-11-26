/**
 * KẾT NỐI WEB huongchatkids.vn (29/09/2026 — chủ chọn: đưa đơn web vào CRM mà vẫn giữ Google
 * Sheet; web tra SĐT chỉ thấy HẠNG + % GIẢM). Web là trang tĩnh (GitHub Pages) nên:
 *   · ĐƠN: web POST text/plain JSON (no-cors) tới /api/webhook/web-don/<WEB_ORDER_TOKEN> —
 *     CRM tạo khách "Đơn web" rồi chuyển NGUYÊN đơn sang Apps Script cũ (WEB_GAS_URL).
 *   · TRA HẠNG (công khai, JSONP): /api/webhook/web-hang?sdt=…&callback=… — chỉ hạng, % giảm,
 *     số đơn, tên đã che. Chặn tra dồn dập theo IP.
 *   · HỒ SƠ ĐẦY ĐỦ (máy chủ ↔ máy chủ): Apps Script — sau khi khách nhập đúng OTP — gọi
 *     /api/webhook/web-khach?sdt=…&key=<WEB_API_KEY> lấy tổng chi tiêu thật + đơn gần đây.
 * Hàm thuần ở đây (test ở web-ket-noi.test.ts).
 */

export type DonWeb = {
  ma: string;
  loai: "quick" | "callback" | string;
  ten: string;
  sdt: string;
  diaChi: string;
  sanPham: { ten: string; sl: number; gia: number }[];
  tamTinh: number;
  giam: number;
  phiShip: number;
  tong: number;
  thanhToan: string;
  maGiam: string;
  hang: string;
  qua: string;
  luc: string;
  /** Mã đối tác bán hàng, rỗng nếu khách không đến từ đối tác. */
  doiTac: string;
  /** "Đối tác" khi có mã, rỗng nếu không. */
  nguonDon: string;
  /** Ghi chú web gửi kèm. Đơn trước 09/11/2026 không lưu trường này. */
  note?: string;
};

const MA_DOI_TAC = /^[A-Z0-9]{2,16}$/;

export const laMaDoiTac = (v: unknown): v is string => typeof v === "string" && MA_DOI_TAC.test(v);

/** Thứ tự theo đặc tả web: maDoiTac → doiTac → "[Đối tác XXX]" trong note. Mã sai định dạng thì bỏ qua, không làm lỗi đơn. */
export function docMaDoiTac(maDoiTac: unknown, doiTac: unknown, note: unknown): string {
  for (const v of [maDoiTac, doiTac]) {
    const s = typeof v === "string" ? v.trim() : "";
    if (laMaDoiTac(s)) return s;
  }
  const m = typeof note === "string" ? note.normalize("NFC").match(/\[Đối tác\s+([^\]]*?)\s*\]/) : null;
  return m && laMaDoiTac(m[1]) ? m[1] : "";
}

// ĐƠN CỦA ĐỐI TÁC ĐI JOB KHÁC (09/11/2026 — chủ: đơn web từ đối tác TAM không đẩy về HC Kids mà đẩy về HC COS).
const JOB_CUA_DOI_TAC = new Map([["TAM", "hcc"]]);

/** Slug job nhận đơn của đối tác, null = đi job web mặc định. */
export function slugJobCuaDoiTac(ma: string): string | null {
  return JOB_CUA_DOI_TAC.get(ma) ?? null;
}

const chuoi = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const so = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n) : 0;
};

/** Đọc + làm sạch đơn web. null = không có SĐT (không tạo được khách). */
export function docDonWeb(raw: unknown): DonWeb | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kh = (o.customer ?? {}) as Record<string, unknown>;
  const sdt = chuoi(kh.phone, 20).replace(/[^0-9+]/g, "").replace(/^\+84/, "0");
  if (!/^0\d{9,10}$/.test(sdt)) return null;
  const items = Array.isArray(o.items) ? o.items.slice(0, 30) : [];
  const qua = (o.qua ?? null) as Record<string, unknown> | null;
  const doiTac = docMaDoiTac(o.maDoiTac, o.doiTac, o.note);
  return {
    ma: chuoi(o.code, 40) || `WEB-${Date.now()}`,
    loai: chuoi(o.type, 20) || "quick",
    ten: chuoi(kh.name, 120) || "Khách web",
    sdt,
    diaChi: chuoi(kh.address, 400).split("|").map((x) => x.trim()).filter(Boolean).reverse().join(", "),
    sanPham: items.map((x) => {
      const i = (x ?? {}) as Record<string, unknown>;
      const ten = chuoi(i.short, 120) || chuoi(i.name, 160) || "Sản phẩm";
      const bien = chuoi(i.variant, 60);
      return { ten: bien ? `${ten} (${bien})` : ten, sl: so(i.qty) || 1, gia: so(i.price) };
    }),
    tamTinh: so(o.subtotal),
    giam: so(o.discount),
    phiShip: so(o.ship),
    tong: so(o.total),
    thanhToan: chuoi(o.payment, 40),
    maGiam: chuoi(o.coupon, 40),
    hang: chuoi(o.hangLabel, 40),
    qua: qua ? chuoi(qua.moTa, 200) || chuoi(qua.ten, 120) : "",
    luc: chuoi(o.createdAt, 40),
    doiTac,
    nguonDon: doiTac ? "Đối tác" : "",
    note: chuoi(o.note, 1000),
  };
}

const tien = (n: number) => `${n.toLocaleString("vi-VN")}đ`;

/** Ghi chú đơn web cho nhật ký khách — nhân viên đọc là lên đơn Nhanh được. */
export function ghiChuDonWeb(d: DonWeb): string {
  if (d.loai === "callback") {
    const sp = d.sanPham.map((x) => x.ten).join(", ");
    return `🌐 Khách để lại SĐT trên web (mã ${d.ma}) — cần GỌI LẠI tư vấn${sp ? ` · quan tâm: ${sp}` : ""}.`;
  }
  const dong = d.sanPham.map((x) => `${x.ten} × ${x.sl}${x.gia ? ` (${tien(x.gia)})` : ""}`).join("; ");
  const phan = [
    `🌐 ĐƠN WEB ${d.ma}: ${dong || "(không rõ sản phẩm)"}`,
    `Tạm tính ${tien(d.tamTinh)}`,
    d.giam ? `giảm ${tien(d.giam)}${d.hang ? ` (hạng ${d.hang})` : ""}${d.maGiam ? ` mã ${d.maGiam}` : ""}` : "",
    `ship ${tien(d.phiShip)}`,
    `TỔNG ${tien(d.tong)}`,
    d.doiTac ? `Nguồn: Đối tác – ${d.doiTac}` : "",
    d.thanhToan ? `thanh toán: ${d.thanhToan}` : "",
    d.qua ? `quà: ${d.qua}` : "",
    d.diaChi ? `giao: ${d.diaChi}` : "",
  ].filter(Boolean);
  return phan.join(" · ");
}

/** Chữ nội bộ hay chèn vào tên khách trong CRM ("CS07.066.03 CSKH (VIP 10%) Ms Linh"). */
const TU_NOI_BO = new Set([
  "cskh", "kh", "khach", "khách", "ads", "mess", "mới", "moi", "cũ", "cu", "sale", "vip",
  "ms", "mr", "chị", "chi", "anh", "em", "c", "a", "e", "mẹ", "me", "bé", "be", "c.", "a.",
  "quà", "qua", "test", "kt", "km", "tv",
]);

/**
 * Che tên cho web công khai: bỏ mã nội bộ (có chữ số), phần trong ngoặc, chữ viết tắt
 * nội bộ; giữ tối đa 2 chữ CUỐI (tên thật thường ở cuối) và chỉ lộ chữ cái đầu:
 * "Nguyễn Thị Hằng" → "T** H***"; "CS07.066.03 CSKH (VIP 10%) Ms Linh" → "L***".
 */
export function cheTen(ten: string | null | undefined): string {
  const sach = (ten ?? "").replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  const tu = sach
    .split(/[\s:,;|/_-]+/)
    .filter((t) => t && !/\d/.test(t) && !TU_NOI_BO.has(t.toLowerCase()) && /\p{L}/u.test(t));
  return tu
    .slice(-2)
    .map((t) => t[0].toUpperCase() + "*".repeat(Math.max(1, Math.min(4, t.length - 1))))
    .join(" ");
}

/**
 * TÊN SẠCH để web TỰ ĐIỀN form sau OTP (01/10/2026): bỏ mã nội bộ + chữ nội bộ ở ĐẦU tên
 * ("KT07.98/1 ads mới Nguyễn Lành" → "Nguyễn Lành"), giữ nguyên phần còn lại — KHÔNG lọc
 * "anh"/"em"… giữa tên như cheTen (sẽ cắt "Vân Anh" thành "Vân"). Viết hoa chữ đầu mỗi từ.
 * Không còn chữ nào → "".
 */
export function tenSach(ten: string | null | undefined): string {
  const tu = (ten ?? "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .split(/[\s:,;|_]+/)
    .filter(Boolean);
  let i = 0;
  while (
    i < tu.length &&
    (/\d/.test(tu[i]) || !/\p{L}/u.test(tu[i]) || TU_NOI_BO.has(tu[i].toLowerCase()) || /[./]/.test(tu[i]))
  )
    i++;
  return tu
    .slice(i)
    .filter((t) => !/\d/.test(t))
    .map((t) => t[0].toLocaleUpperCase("vi") + t.slice(1).toLocaleLowerCase("vi"))
    .join(" ");
}

/** Chuẩn hoá SĐT về 9 số cuối để so khớp mọi cách viết (0912…, +84912…, 84912…). */
export function duoiSdt(sdt: string): string {
  const d = sdt.replace(/\D/g, "");
  return d.length >= 9 ? d.slice(-9) : "";
}

/**
 * MÃ ĐƠN WEB TRONG TÊN KHÁCH (23/10/2026 — chủ: "đơn trên web về thì tên khách hàng sẽ cấu trúc như
 * này: WEB+ năm/ số thứ tự đơn Tên KH (vd: WEB2026/000001 Anh Tân)"; sang năm 2027 đếm lại từ
 * WEB2027/000001). Số thứ tự theo job + năm (bảng `web_stt`, lib/web-ket-noi-db.ts).
 */
export function maStt(nam: number, stt: number): string {
  return `WEB${nam}/${String(stt).padStart(6, "0")}`;
}

export function tenKhachWeb(ma: string, ten: string): string {
  return `${ma} ${ten.trim()}`.trim();
}

/** Năm theo giờ Việt Nam (đơn 23:30 ngày 31/12 vẫn thuộc năm cũ). */
export function namVn(d = new Date()): number {
  return new Date(d.getTime() + 7 * 3_600_000).getUTCFullYear();
}

/**
 * ĐƠN VỊ VẬN CHUYỂN cho web (26/11/2026 — web: trường `donHang[].vanChuyen`; web coi đơn "Tự vận chuyển"
 * đang "Đang giao" là đã giao). Ưu tiên bản NHANH (raw_response.carrier.name — v3 / .data.carrier.name —
 * webhook) rồi cột `carrier`, cuối cùng mã hãng CRM gửi lúc lên đơn (12 / 24) — bản gửi đi có thể đã bị
 * đổi hãng trên Nhanh (đo 26/11: 117 đơn gửi id 12 mà Nhanh ghi JT Express). "Tự Vận Chuyển" của Nhanh
 * chuẩn về đúng chữ "Tự vận chuyển" web so khớp. Không rõ → "".
 */
export function vanChuyenCua(d: { carrier?: string | null; raw_request: unknown; raw_response: unknown }): string {
  const o = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
  const ten = (x: unknown) => (typeof o(x).name === "string" ? String(o(x).name).trim() : "");
  const rs = o(d.raw_response);
  const goc =
    ten(rs.carrier) ||
    ten(o(rs.data).carrier) ||
    (d.carrier ?? "").trim() ||
    ({ 12: "Tự vận chuyển", 24: "J&T Express" } as Record<number, string>)[Number(o(o(d.raw_request).carrier).id)] ||
    "";
  return /^tự vận chuyển$/i.test(goc.normalize("NFC")) ? "Tự vận chuyển" : goc;
}

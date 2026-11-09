// ════════════════════════════════════════════════════════════════════════════
// HỎI AI — phần THUẦN (05/11/2026, test ở hoi-ai-thuan.test.ts): chọn model, tính chi phí, tìm trong kho kiến thức,
// đọc danh sách sản phẩm từ file dữ liệu website. Kho chỉ gồm nội dung người có trách nhiệm đã duyệt.
// ════════════════════════════════════════════════════════════════════════════

/** Ba model để thử trên câu hỏi thật rồi chủ chọn. Giá USD / 1 triệu token (bảng giá Anthropic, 10/2026). */
export const MODEL_HOI_AI = [
  { id: "claude-opus-5-5", ten: "Claude Opus 5.5", vao: 4, ra: 20 },
  { id: "claude-sonnet-5-5", ten: "Claude Sonnet 5.5", vao: 2, ra: 10 },
  { id: "claude-haiku-5-5", ten: "Claude Haiku 5.5", vao: 0.1, ra: 0.5 },
] as const;
export const MODEL_MAC_DINH = "claude-opus-5-5";

export function chonModel(v: string | null | undefined): string {
  return MODEL_HOI_AI.some((m) => m.id === v) ? (v as string) : MODEL_MAC_DINH;
}

/** Đọc cache tính 0,1 lần, ghi cache 1,25 lần giá vào. */
export function chiPhiHoiAi(
  model: string,
  u: { vao: number; ra: number; docCache: number; ghiCache: number },
): number {
  const g = MODEL_HOI_AI.find((m) => m.id === model) ?? MODEL_HOI_AI[0];
  return (u.vao * g.vao + u.docCache * g.vao * 0.1 + u.ghiCache * g.vao * 1.25 + u.ra * g.ra) / 1_000_000;
}

export function boDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

const TU_BO = new Set(["san", "pham", "cho", "be", "con", "gia", "bao", "nhieu", "con", "hang", "khong", "co", "la", "gi", "va", "cua", "loai", "dung", "the", "nao", "mua", "ban", "thong", "tin", "ve", "em", "toi", "minh", "nay", "ma"]);

export function tuKhoa(q: string): string[] {
  const ds = boDau(q).split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const loc = ds.filter((t) => !TU_BO.has(t));
  return [...new Set(loc.length ? loc : ds)];
}

/** Điểm khớp: từ khoá trong tên nặng gấp 4 lần trong nội dung. */
export function diemKhop(tuKhoaTim: string[], ten: string, noiDung = ""): number {
  const a = boDau(ten);
  const b = boDau(noiDung);
  let diem = 0;
  for (const t of tuKhoaTim) {
    if (a.includes(t)) diem += 4;
    else if (b.includes(t)) diem += 1;
  }
  return diem;
}

export function dauTienTheoDiem<T>(ds: T[], diem: (x: T) => number, soLuong: number): T[] {
  return ds
    .map((x) => ({ x, d: diem(x) }))
    .filter((y) => y.d > 0)
    .sort((p, q) => q.d - p.d)
    .slice(0, soLuong)
    .map((y) => y.x);
}

export type SpWeb = {
  id: string;
  name: string;
  short?: string;
  origin?: string;
  weight?: string;
  ages?: string[];
  cosmetic?: boolean;
  variants?: { label?: string; price?: number }[];
  desc?: string;
  highlights?: string[];
  usage?: string;
};

/**
 * Lấy mảng `window.PRODUCTS` từ file js/data.js của website. CHỈ đọc như dữ liệu (JSON.parse), không chạy file —
 * đây là mã từ ngoài CRM. Trả null khi cấu trúc đổi để báo lỗi thay vì ghi rác.
 */
export function tachSanPhamWeb(js: string): SpWeb[] | null {
  const dau = js.indexOf("window.PRODUCTS");
  if (dau < 0) return null;
  const a = js.indexOf("[", dau);
  if (a < 0) return null;
  let sau = 0;
  let chuoi: string | null = null;
  let thoat = false;
  for (let i = a; i < js.length; i++) {
    const c = js[i];
    if (chuoi) {
      if (thoat) thoat = false;
      else if (c === "\\") thoat = true;
      else if (c === chuoi) chuoi = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      chuoi = c;
      continue;
    }
    if (c === "[" || c === "{") sau++;
    else if (c === "]" || c === "}") {
      sau--;
      if (sau === 0) {
        try {
          const ds = JSON.parse(js.slice(a, i + 1));
          if (!Array.isArray(ds)) return null;
          return ds.filter((p) => p && typeof p.id === "string" && typeof p.name === "string");
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

const TUOI: Record<string, string> = {
  "0-6m": "0–6 tháng",
  "6-12m": "6–12 tháng",
  "1-3y": "1–3 tuổi",
  "3-6y": "3–6 tuổi",
  "6-12y": "6–12 tuổi",
  "12-18y": "12–18 tuổi",
};

/** Nội dung nháp để người duyệt đọc và sửa — chỉ gồm những gì website đang đăng. */
export function noiDungTuWeb(p: SpWeb): string {
  const dong: string[] = [`Tên đầy đủ: ${p.name}`];
  if (p.weight) dong.push(`Quy cách: ${p.weight}`);
  if (p.origin) dong.push(`Xuất xứ: ${p.origin}`);
  if (p.ages?.length) dong.push(`Độ tuổi website gợi ý: ${p.ages.map((a) => TUOI[a] ?? a).join(", ")}`);
  if (p.desc) dong.push(`Mô tả: ${p.desc}`);
  if (p.highlights?.length) dong.push(`Điểm nổi bật:\n${p.highlights.map((h) => `- ${h}`).join("\n")}`);
  if (p.usage) dong.push(`Cách dùng: ${p.usage}`);
  return dong.join("\n");
}

// ── THẺ ẢNH SẢN PHẨM (09/11/2026 — chủ: SIMI tìm bằng ảnh, làm bước "hiện ảnh để đối chiếu" trước) ──
// Ảnh lấy từ raw.images.avatar của Nhanh, chỉ trình duyệt tải để nhân viên nhìn; KHÔNG gửi cho AI.

const MIEN_ANH_SP = ["pos.nvncdn.com", "cf.shopee.vn", "bucket.nhanh.vn", "ibyteimg.com"];

/** Link ảnh hợp lệ để hiện, hoặc null: chỉ https và đúng các nơi Nhanh lưu ảnh (khớp img-src ở next.config). */
export function anhSanPham(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "https:") return null;
    return MIEN_ANH_SP.some((m) => u.hostname === m || u.hostname.endsWith(`.${m}`)) ? u.href : null;
  } catch {
    return null;
  }
}

export type TheSanPham = { ten: string; ma: string | null; giaNhanh: number | null; tinhTrangTon: string; anh: string | null };

/** Ảnh Kho kiến thức: dưới giới hạn 256KB của Caddy khi gửi dạng nhị phân. */
export const ANH_KHO_BYTE_TOI_DA = 230_000;
export const ANH_KHO_TOI_DA_MOI_MUC = 8;
export const BUOC_THU_NHO_KHO = [[1280, 0.8], [1280, 0.65], [1024, 0.7], [800, 0.65], [640, 0.6]] as const;
export const BUOC_THU_NHO_HOI = [[1280, 0.82], [1280, 0.68], [1024, 0.68], [800, 0.6]] as const;

export type LoaiAnh = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

/** Nhận loại ảnh từ byte đầu, không tin phần mở rộng hay header: link Shopee không có đuôi, AI chỉ nhận 4 loại này. */
export function loaiAnhTuByte(b: Uint8Array): LoaiAnh | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

/** Mỗi mục kho chỉ giữ ảnh khớp nhất, để nhiều ảnh của một sản phẩm không chiếm hết chỗ ứng viên. */
export function moiMucMotAnh<T extends { khoId: number | null }>(ds: T[], soLuong: number): T[] {
  const daCo = new Set<number>();
  return ds
    .filter((x) => {
      if (x.khoId == null) return true;
      if (daCo.has(x.khoId)) return false;
      daCo.add(x.khoId);
      return true;
    })
    .slice(0, soLuong);
}

const chuoiTu = (s: string) => boDau(s).replace(/[^a-z0-9]+/g, " ").trim();

/** Câu trả lời có nêu sản phẩm này không: theo mã, nguyên tên, hoặc từ 70% số từ trong tên (tối thiểu 2 từ). */
function coNhac(sp: TheSanPham, vanBan: string, tuTrongBai: Set<string>): boolean {
  const ma = sp.ma ? chuoiTu(sp.ma) : "";
  if (ma.length >= 3 && ` ${vanBan} `.includes(` ${ma} `)) return true;
  const ten = chuoiTu(sp.ten);
  if (ten && vanBan.includes(ten)) return true;
  const tu = [...new Set(ten.split(" ").filter((t) => t.length >= 2))];
  const khop = tu.filter((t) => tuTrongBai.has(t)).length;
  return khop >= 2 && khop / tu.length >= 0.7;
}

/** Có AI: chỉ hiện thẻ cho sản phẩm SIMI thật sự nêu trong câu trả lời, để không đưa ảnh của hàng không liên quan. */
export function chonTheSanPham(ds: TheSanPham[], traLoi: string, toiDa = 6): TheSanPham[] {
  const vanBan = chuoiTu(traLoi);
  const tuTrongBai = new Set(vanBan.split(" "));
  const daCo = new Set<string>();
  const kq: TheSanPham[] = [];
  for (const sp of ds) {
    const khoa = chuoiTu(sp.ten);
    if (daCo.has(khoa) || !coNhac(sp, vanBan, tuTrongBai)) continue;
    daCo.add(khoa);
    kq.push(sp);
    if (kq.length >= toiDa) break;
  }
  return kq;
}

// ── SIMI KHÔNG AI (09/11/2026): tìm và trình bày nguyên văn nội dung đã duyệt ──

/** Độ giống tối thiểu để gợi ý theo hình; dưới mức này coi như không có sản phẩm giống. */
export const GIONG_TOI_THIEU = 0.45;

export const CAU_KHONG_THAY = "SIMI chưa tìm thấy trong kho. Hãy nhập tên hoặc mã sản phẩm, ví dụ: d3k2, váng sữa canxi.";

/** Vector đã chuẩn hoá ở dịch vụ so hình nên tích vô hướng chính là độ giống. */
export function xepTheoVector<T extends { vector: number[] }>(ds: T[], q: number[], nguong: number, soLuong: number): T[] {
  return ds
    .filter((x) => x.vector.length === q.length)
    .map((x) => ({ x, d: x.vector.reduce((t, v, i) => t + v * q[i], 0) }))
    .filter((y) => y.d >= nguong)
    .sort((a, b) => b.d - a.d)
    .slice(0, soLuong)
    .map((y) => y.x);
}

// Từ tả tình huống, không phải tên hàng: giữ lại thì "khách chê đắt" sẽ khớp nhầm sản phẩm.
const TU_TINH_HUONG = new Set([
  "khach", "che", "dat", "tu", "van", "xu", "ly", "tra", "loi", "tuoi", "nang", "nhu", "thi", "sao", "ten", "ban", "sp",
  "duoc", "trong", "hay", "nua", "cac", "nhung", "voi", "hinh", "anh", "cach", "lo", "chi", "cao", "dau", "nhanh", "len", "don", "uong", "bo", "sung", "an", "truoc", "sau", "cong", "thanh", "phan", "lieu", "ton", "xuat", "luu", "do", "huong", "dan", "dac", "diem", "chinh",
]);

/** Từ khoá để tìm hàng. Câu chỉ toàn từ tình huống thì trả rỗng, để không gợi ý bừa. */
export function tuKhoaSanPham(q: string): string[] {
  return tuKhoa(q).filter((t) => !TU_BO.has(t) && !TU_TINH_HUONG.has(t));
}

const tuCua = (s: string) => new Set(boDau(s).split(/[^a-z0-9]+/));

/** Số từ khoá xuất hiện NGUYÊN TỪ trong chuỗi ("lo" không khớp "Lotte", "che" không khớp "Chef"). */
export function demTu(tk: string[], s: string): number {
  const tu = tuCua(s);
  return tk.filter((t) => tu.has(t)).length;
}

/** Ưu tiên khớp TÊN nhiều từ nhất. Không ai khớp tên thì mới xét nội dung, cần phần lớn từ khoá (tối thiểu 2) để bớt nhiễu. */
export function xepKetQua<T>(ds: T[], tk: string[], ten: (x: T) => string, noiDung: (x: T) => string, soLuong: number): { ds: T[]; theoTen: boolean } {
  const diem = ds.map((x) => ({ x, t: demTu(tk, ten(x)), n: demTu(tk, noiDung(x)) }));
  const cao = Math.max(0, ...diem.map((y) => y.t));
  // Cùng số từ khớp thì tên ngắn hơn đứng trước: "d3k2" ra Vitamin D3K2 chứ không ra combo có kèm D3K2.
  const soTu = (x: T) => tuCua(ten(x)).size;
  if (cao > 0) return { ds: diem.filter((y) => y.t === cao).sort((a, b) => soTu(a.x) - soTu(b.x) || b.n - a.n).slice(0, soLuong).map((y) => y.x), theoTen: true };
  const can = Math.max(2, Math.ceil((tk.length * 2) / 3));
  return { ds: diem.filter((y) => y.n >= can).sort((a, b) => b.n - a.n).slice(0, soLuong).map((y) => y.x), theoTen: false };
}

export function coCauTuVan(q: string): boolean {
  return /tu van|che dat|xu ly|tra loi|the nao|lam sao|tu choi|thuyet phuc/.test(boDau(q));
}

// ── GHÉP MÃ NHANH VỚI MỤC KHO (09/11/2026) ──
// Đo trên dữ liệu thật: ghép lỏng theo phần lớn từ thì sai ("Kem chống nắng anubis" ra Hiskin, "Sữa bò Lotte" ra Sữa dê).
// Hàng trẻ em không được hiện nhầm công dụng, nên chỉ coi là chắc khi quản lý gắn tay, hoặc TOÀN BỘ từ đặc trưng của tên
// Nhanh đều có trong tên đúng MỘT mục kho. Còn lại chỉ gợi ý để nhân viên tự chọn.

const TU_CHUNG_TEN = new Set([
  "cap", "combo", "hop", "thung", "goi", "le", "lo", "chai", "tuyp", "ml", "gr", "kg", "va", "cho", "be", "moi", "mix", "set",
  "sp", "hc", "kem", "sua", "nuoc", "vien", "uong", "duong", "da", "mat", "ho", "tro", "hieu", "co", "tang", "qua", "vi",
]);

const tuTen = (s: string) => [...tuCua(s)].filter((t) => t.length >= 2);
const tuDacTrung = (s: string) => tuTen(s).filter((t) => !TU_CHUNG_TEN.has(t));
export const chuanMa = (s: string) => s.trim().toLowerCase();

export type MucGhep = { ten: string; maNhanh: string[]; tu: Set<string> };

export function lapChiMucKho<T extends { ten: string; maNhanh: string[] }>(kho: T[]): (T & MucGhep)[] {
  return kho.map((k) => ({ ...k, tu: new Set(tuTen(k.ten)) }));
}

/** Mục kho CHẮC CHẮN của một mã Nhanh, hoặc null. */
export function khoCuaSp<T extends MucGhep>(sp: { ten: string; ma: string | null }, kho: T[]): T | null {
  if (sp.ma) {
    const ma = chuanMa(sp.ma);
    const tay = kho.find((k) => k.maNhanh.some((m) => chuanMa(m) === ma));
    if (tay) return tay;
  }
  const rieng = tuDacTrung(sp.ten);
  if (rieng.length < 2) return null;
  const khop = kho.filter((k) => rieng.every((t) => k.tu.has(t)));
  return khop.length === 1 ? khop[0] : null;
}

/** Mục kho CÓ THỂ liên quan, chưa chắc là cùng sản phẩm: chỉ hiện thẻ để nhân viên tự chọn. */
export function goiYKho<T extends MucGhep>(ten: string, kho: T[], soLuong: number): T[] {
  const rieng = tuDacTrung(ten);
  return kho
    .map((k) => ({ k, n: rieng.filter((t) => k.tu.has(t)).length }))
    .filter((y) => y.n >= 2 && y.n / rieng.length >= 0.6)
    .sort((a, b) => b.n - a.n)
    .slice(0, soLuong)
    .map((y) => y.k);
}

/** Mã trong câu: thẻ gửi "(mã X)", hoặc nhân viên gõ thẳng mã (so nguyên từ, từ 4 ký tự). */
export function timTheoMa<T extends { ma: string | null }>(ds: T[], q: string): T | null {
  const ma = q.match(/\(\s*mã\s+([^)]+)\)/i)?.[1];
  if (ma) return ds.find((x) => x.ma && chuanMa(x.ma) === chuanMa(ma)) ?? null;
  const tu = new Set(q.split(/[\s,;]+/).map(chuanMa).filter((t) => t.length >= 4));
  return ds.find((x) => x.ma && tu.has(chuanMa(x.ma))) ?? null;
}

type MucKho = { ten: string; noiDung: string; the: TheSanPham };
type MucKichBan = { tieuDe: string; noiDung: string };

const giaChu = (g: number | null) => (g ? `${g.toLocaleString("vi-VN")}₫` : "chưa có giá trên Nhanh");

/** Hồ sơ sản phẩm: giá và tồn trước để sale đọc nhanh, rồi NGUYÊN VĂN nội dung đã duyệt. Không ai viết lại nội dung. */
export function soanTraLoiChu(v: { kho: MucKho[]; khoTheoTen: boolean; nhanh: TheSanPham[]; kichBan: MucKichBan[]; goiY?: MucKho[] }): string {
  const phan: string[] = [];
  const giaTon = v.nhanh.length
    ? `Giá và tồn trên Nhanh:\n${v.nhanh.map((x) => `- ${x.ten}${x.ma ? ` (mã ${x.ma})` : ""}: ${giaChu(x.giaNhanh)} · ${x.tinhTrangTon}`).join("\n")}`
    : "";
  if (v.khoTheoTen && v.kho[0]) {
    phan.push(v.kho[0].ten.toUpperCase());
    if (giaTon) phan.push(giaTon);
    phan.push(v.kho[0].noiDung);
    if (v.kho.length > 1) phan.push(`Mục gần giống, bấm thẻ để xem: ${v.kho.slice(1).map((x) => x.ten).join("; ")}`);
  } else {
    if (v.goiY?.length) {
      phan.push(`Chưa xác nhận được mã này ứng với mục nào trong Kho kiến thức. Có thể là một trong các mục dưới đây, hãy đối chiếu rồi bấm thẻ đúng:\n${v.goiY.map((x) => `- ${x.ten}`).join("\n")}`);
    } else if (v.nhanh.length > 0) {
      phan.push("Kho kiến thức chưa có nội dung đã duyệt cho sản phẩm này, chỉ có giá và tồn. Công dụng, cách dùng hãy hỏi quản lý.");
    } else if (v.kho.length > 0) {
      phan.push(`Các sản phẩm có nhắc tới nội dung này, bấm thẻ để xem: ${v.kho.map((x) => x.ten).join("; ")}`);
    }
    if (giaTon) phan.push(giaTon);
  }
  for (const k of v.kichBan) phan.push(`Kịch bản đã duyệt: ${k.tieuDe}\n${k.noiDung}`);
  return phan.join("\n\n") || CAU_KHONG_THAY;
}

/** Thẻ dưới câu trả lời: mục kho khác (mục đầu đã hiện nội dung, chỉ thêm thẻ nếu có ảnh) rồi tới hàng Nhanh. */
export function theCuaTraLoi(kho: MucKho[], khoTheoTen: boolean, nhanh: TheSanPham[], toiDa = 6): TheSanPham[] {
  const daCo = new Set<string>();
  const kq: TheSanPham[] = [];
  for (const t of [...kho.filter((x, i) => !khoTheoTen || i > 0 || x.the.anh).map((x) => x.the), ...nhanh]) {
    const khoa = boDau(t.ten);
    if (daCo.has(khoa)) continue;
    daCo.add(khoa);
    kq.push(t);
  }
  return kq.slice(0, toiDa);
}

/** Ảnh gửi cho AI: thu nhỏ ở trình duyệt thành JPEG. Máy chủ web mặc định chặn yêu cầu trên 1 MB nên giữ dưới mức đó. */
export const ANH_CANH_TOI_DA = 1280;
export const ANH_BYTE_TOI_DA = 600_000;

export function kichThuocThuNho(rong: number, cao: number, canhToiDa = ANH_CANH_TOI_DA): { rong: number; cao: number } {
  const lon = Math.max(rong, cao);
  if (lon <= canhToiDa) return { rong, cao };
  const tiLe = canhToiDa / lon;
  return { rong: Math.max(1, Math.round(rong * tiLe)), cao: Math.max(1, Math.round(cao * tiLe)) };
}

/** Kiểm ảnh ở máy chủ: đúng base64, đúng JPEG (đọc byte đầu, không tin khai báo), không quá dung lượng. */
export function loiAnh(base64: unknown): string | null {
  if (typeof base64 !== "string" || !base64) return "Ảnh không hợp lệ.";
  if (base64.length > Math.ceil(ANH_BYTE_TOI_DA / 3) * 4) return "Ảnh quá lớn, hãy chụp lại gần hơn.";
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return "Ảnh không hợp lệ.";
  if (!base64.startsWith("/9j/")) return "Ảnh không hợp lệ.";
  return null;
}

export const TRANG_THAI_KHO = ["nhap", "da_duyet", "an"] as const;
export type TrangThaiKho = (typeof TRANG_THAI_KHO)[number];

/** Tồn kho nói thế nào: số âm là sổ đang lệch, không được báo "còn hàng / hết hàng" theo số đó. */
export function moTaTon(remain: number | null): string {
  if (remain == null) return "chưa có số tồn — kiểm tra với kho";
  if (remain < 0) return "số tồn đang lệch (âm) — phải kiểm tra với kho, không báo khách còn hay hết hàng";
  return `tồn theo Nhanh: ${remain} — xác nhận với kho nếu khách mua số lượng lớn`;
}

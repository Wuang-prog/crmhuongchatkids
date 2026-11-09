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

const TU_BO = new Set(["san", "pham", "cho", "be", "con", "gia", "bao", "nhieu", "con", "hang", "khong", "co", "la", "gi", "va", "cua", "loai", "dung", "the", "nao", "mua", "ban"]);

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

/** Chỉ hiện thẻ cho sản phẩm SIMI thật sự nêu trong câu trả lời, để không đưa ảnh của hàng không liên quan. */
export function chonTheSanPham(ds: TheSanPham[], traLoi: string, toiDa = 6): TheSanPham[] {
  const vanBan = chuoiTu(traLoi);
  const tuTrongBai = new Set(vanBan.split(" "));
  const daCo = new Set<string>();
  const kq: TheSanPham[] = [];
  for (const sp of ds) {
    const khoa = `${sp.ma ?? ""}|${sp.ten}`;
    if (daCo.has(khoa) || !coNhac(sp, vanBan, tuTrongBai)) continue;
    daCo.add(khoa);
    kq.push(sp);
    if (kq.length >= toiDa) break;
  }
  return kq;
}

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

/** Lọc ứng viên so hình: từ càng hiếm trong kho càng nặng, để "hộp", "trắng" không lấn át tên riêng hay hình đặc trưng. */
export function xepTheoHinh<T extends { ten: string; moTa: string }>(ds: T[], moTaTim: string, soLuong: number): T[] {
  // Giữ cả chữ Hàn, Nhật, Trung: hàng xách tay có khi chỉ đọc được chữ đó trên bao bì.
  const tach = (s: string) => boDau(s).split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2);
  const tu = [...new Set(tach(moTaTim).filter((t) => !TU_BO.has(t)))];
  const taiLieu = ds.map((x) => new Set(tach(`${x.moTa} ${x.ten}`)));
  const trongSo = new Map(tu.map((t) => [t, Math.log(1 + ds.length / Math.max(1, taiLieu.filter((d) => d.has(t)).length))]));
  return ds
    .map((x, i) => ({ x, d: tu.reduce((tong, t) => tong + (taiLieu[i].has(t) ? (trongSo.get(t) ?? 0) : 0), 0) }))
    .filter((y) => y.d > 0)
    .sort((p, q) => q.d - p.d)
    .slice(0, soLuong)
    .map((y) => y.x);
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

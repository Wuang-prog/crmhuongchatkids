// ════════════════════════════════════════════════════════════════════════════
// KỊCH BẢN SALE HỌC TỪ HỘI THOẠI — phần THUẦN (05/11/2026, test ở kich-ban-sale-thuan.test.ts).
// Chủ: chỉ học hội thoại khách để lại SĐT + địa chỉ; học công dụng sản phẩm; cách tư vấn theo tuổi, chiều cao, cân nặng.
// Che thông tin cá nhân TRƯỚC khi gửi AI. Giữ lại tuổi, cân nặng, chiều cao vì đó là thứ cần học.
// ════════════════════════════════════════════════════════════════════════════

export const GIOI_HAN_USD = 50;
/** Giữ lại cho bước gom kịch bản: bước đọc dừng sớm hơn hạn mức từng này. */
export const DE_DANH_TONG_HOP_USD = 8;
export const SO_THU = 1000;
/**
 * Mỗi batch bao nhiêu hội thoại: kiểm tra hạn mức giữa các batch.
 * 12/11/2026: 2000 → 300. Đợt "tất cả" (#3, 9.983 hội thoại) nạp 2.000 hội thoại = 154 nghìn tin một lượt → app HẾT BỘ NHỚ,
 * sập mỗi 5 phút từ 10/11 11:15 (cron ai-phan-tich), con trỏ không tiến nên sập mãi. Xem thêm TIN_TOI_DA_MOT_HT.
 */
export const HT_MOT_BATCH = 300;
/** Mỗi hội thoại chỉ nạp ngần này tin ĐẦU (mỗi tin ≤ 1.000 ký tự) — bản ghi gửi AI vốn cắt ở 15.000 ký tự đầu. */
export const TIN_TOI_DA_MOT_HT = 150;
export const MODEL_DOC = "claude-haiku-5-5";
export const MODEL_GOM = "claude-sonnet-5-5";

export const TINH_HUONG = [
  ["hoi_san_pham", "Khách hỏi thông tin, công dụng sản phẩm"],
  ["hoi_gia", "Khách hỏi giá, khuyến mãi"],
  ["che_dat", "Khách chê đắt, so sánh giá"],
  ["so_gia_kem", "Khách sợ hàng giả, hỏi nguồn gốc"],
  ["so_tac_dung_phu", "Khách lo tác dụng phụ, độ an toàn"],
  ["be_bieng_an", "Bé biếng ăn, chậm tăng cân"],
  ["be_thap_coi", "Bé thấp còi, muốn tăng chiều cao"],
  ["de_khang_om_vat", "Bé hay ốm, muốn tăng đề kháng"],
  ["tieu_hoa", "Bé táo bón, rối loạn tiêu hoá"],
  ["hoi_cach_dung", "Khách hỏi cách dùng, liều dùng"],
  ["phan_van", "Khách phân vân, hẹn mua sau, cần hỏi chồng"],
  ["khach_cu_mua_lai", "Khách cũ quay lại mua tiếp"],
  ["cham_sau_mua", "Khách phản hồi sau khi dùng"],
  ["khieu_nai", "Khiếu nại, đổi trả, giao hàng"],
  ["khac", "Tình huống khác"],
] as const;
export const MA_TINH_HUONG = TINH_HUONG.map((t) => t[0]) as string[];

export const DO_TUOI = [
  ["0_6t", "Bé 0–6 tháng"],
  ["6_12t", "Bé 6–12 tháng"],
  ["1_3", "Bé 1–3 tuổi"],
  ["3_6", "Bé 3–6 tuổi"],
  ["6_12", "Bé 6–12 tuổi"],
  ["tren_12", "Trên 12 tuổi"],
  ["khong_ro", "Không rõ tuổi"],
] as const;
export const MA_DO_TUOI = DO_TUOI.map((t) => t[0]) as string[];

const boDau = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

const SDT = /(?<![\d])(?:\+?84|0)[\s.\-]?[35789](?:[\s.\-]?\d){8}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const LINK = /https?:\/\/\S+|www\.\S+|facebook\.com\/\S+|zalo\.me\/\S+/gi;
/** Dãy số dài còn lại: tài khoản ngân hàng, CCCD, mã vận đơn. */
const SO_DAI = /(?<![\d])\d{8,}(?!\d)/g;
/** Bỏ chữ "đường" vì trùng "đường ruột", "tiểu đường", "ăn đường". */
const TU_DIA_CHI = /(?:^|[^\p{L}])(phuong|xa|quan|huyen|tinh|thon|xom|ngo|ngach|thi tran|khu pho|to dan pho|chung cu|so nha|thanh pho|tp)(?=[^\p{L}]|$)/gu;

export function soTuDiaChi(s: string): number {
  return boDau(s).match(TU_DIA_CHI)?.length ?? 0;
}

export function coSdt(s: string): boolean {
  return new RegExp(SDT.source).test(s);
}

/** Tin của khách có địa chỉ: từ 2 từ địa chỉ trở lên, hoặc 1 từ đi cùng SĐT trong cùng tin. */
export function coDiaChi(s: string): boolean {
  const n = soTuDiaChi(s);
  return n >= 2 || (n >= 1 && coSdt(s));
}

/** Che trước khi gửi AI. Giữ nguyên tuổi, cân nặng, chiều cao. */
export function cheThongTin(s: string): string {
  if (coDiaChi(s)) return "[khách gửi địa chỉ, SĐT]";
  return s.replace(LINK, "[link]").replace(EMAIL, "[email]").replace(SDT, "[SĐT]").replace(SO_DAI, "[số]");
}

/** Nhóm tin chứa tên người: lời chào đuôi tên không che được bằng mẫu, nên yêu cầu AI không chép tên. */
export function chuanMa(v: unknown, ds: string[], macDinh: string): string {
  return typeof v === "string" && ds.includes(v) ? v : macDinh;
}

/** Ước tính chi phí đọc một batch (USD, giá batch Haiku), hệ số 1,3 để không vượt hạn mức. */
export function uocTinhBatchDoc(kyTu: number, soHt: number): number {
  return (((kyTu / 2.5) * 0.05 + soHt * 450 * 0.25) / 1_000_000) * 1.3;
}

export function chiPhiBatch(model: string, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }): number {
  const [vao, ra] = model === MODEL_DOC ? [0.05, 0.25] : [1, 5];
  return (u.input_tokens * vao + (u.cache_read_input_tokens ?? 0) * vao * 0.1 + (u.cache_creation_input_tokens ?? 0) * vao * 1.25 + u.output_tokens * ra) / 1_000_000;
}

export type DocKichBan = {
  id: number;
  tinhHuong: string;
  doTuoi: string;
  thongSoBe: string;
  sanPham: string[];
  congDungShopNoi: string[];
  cauHoiKhach: string[];
  cachTuVanTot: string[];
  cauCanTranh: string[];
  vaoDonNho: string;
};

export function hopLeDoc(x: unknown): x is DocKichBan {
  const o = x as DocKichBan;
  return !!o && Number.isInteger(o.id) && typeof o.tinhHuong === "string" && typeof o.doTuoi === "string" && Array.isArray(o.sanPham) && Array.isArray(o.cachTuVanTot);
}

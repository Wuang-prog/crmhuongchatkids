/**
 * AGENT SẢN PHẨM (01/12/2026) — phần THUẦN, có test (agent-san-pham-thuan.test.ts).
 * Hai agent cho MỖI sản phẩm của Kho kiến thức, rồi SIMI ghép thành kịch bản sale:
 *  · NGHIÊN CỨU SẢN PHẨM — thông tin đã duyệt + số liệu đơn (mua kèm, chu kỳ mua lại, độ tuổi bé) + câu khách hỏi.
 *  · KIẾN THỨC TƯ VẤN — cách đội đã chốt được đơn (hội thoại SIMI đã đọc) + bài kiến thức sức khoẻ đã duyệt.
 * Máy đếm số, chọn mẫu; AI chỉ đọc và viết. Kết quả là NHÁP — người có trách nhiệm duyệt thì SIMI mới dùng.
 */

export const MODEL_AGENT = "claude-sonnet-5-5";
/** Hạn mức chi cho mọi lượt chạy agent của một job (USD) — chặn bấm nhầm chạy lại liên tục. */
export const HAN_MUC_AGENT_USD = 40;
/** Ước tính một sản phẩm (3 lượt gọi AI). Đo thật sau lần chạy đầu thì sửa lại. */
export const UOC_MOT_SP_USD = 0.6;
/** Chỉ chạy thêm phần bán kèm + ghép lại kịch bản (dùng lại nghiên cứu + kiến thức đã có). */
export const UOC_BAN_KEM_USD = 0.2;
/** Tối thiểu hội thoại đã đọc nhắc tới sản phẩm, hoặc đơn 180 ngày, để đáng lập agent. */
export const TOI_THIEU_HT = 5;

/** Nhu cầu khách — để SIMI chọn sản phẩm phù hợp khi tư vấn. Agent gắn nhãn, máy lọc theo nhãn. */
export const NHU_CAU = [
  ["be_bieng_an", "Bé biếng ăn, chậm tăng cân"],
  ["be_thap_coi", "Bé thấp còi, muốn tăng chiều cao"],
  ["de_khang_om_vat", "Bé hay ốm, cần tăng đề kháng"],
  ["tieu_hoa", "Táo bón, tiêu hoá kém, cần lợi khuẩn"],
  ["tri_nao", "Trí não, tập trung, ngủ ngon"],
  ["vi_chat", "Bổ sung vi chất (canxi, D3K2, kẽm, sắt…)"],
  ["an_dam_an_vat", "Ăn dặm, đồ ăn vặt lành mạnh, gia vị"],
  ["me_bau_sau_sinh", "Mẹ bầu, sau sinh, phụ nữ"],
  ["lam_dep", "Chăm sóc da, làm đẹp"],
  ["ve_sinh", "Vệ sinh, chăm sóc cá nhân"],
  ["khac", "Khác"],
] as const;
export const MA_NHU_CAU = NHU_CAU.map((x) => x[0]) as string[];

export const DO_TUOI_AGENT = [
  ["0_6t", "0–6 tháng"],
  ["6_12t", "6–12 tháng"],
  ["1_3", "1–3 tuổi"],
  ["3_6", "3–6 tuổi"],
  ["6_12", "6–12 tuổi"],
  ["tren_12", "Trên 12 tuổi"],
  ["nguoi_lon", "Người lớn"],
] as const;
export const MA_DO_TUOI_AGENT = DO_TUOI_AGENT.map((x) => x[0]) as string[];

const boDau = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Tên sản phẩm SIMI ghi lúc đọc hội thoại → mục kho. Lúc đọc, SIMI được đưa đúng danh sách tên kho nên phần lớn
 * khớp nguyên văn; còn lại khớp khi tên ngắn hơn nằm trọn trong tên dài (≥ 8 ký tự để "Lotte" không ăn mọi thứ).
 */
export function khopTenKho(ten: string, kho: { id: number; ten: string }[]): number | null {
  const t = boDau(ten);
  if (!t) return null;
  const dung = kho.find((k) => boDau(k.ten) === t);
  if (dung) return dung.id;
  const chua = kho.filter((k) => {
    const kt = boDau(k.ten);
    const ngan = kt.length < t.length ? kt : t;
    return ngan.length >= 8 && (kt.includes(t) || t.includes(kt));
  });
  return chua.length === 1 ? chua[0].id : null;
}

/** Trung vị (số nguyên) hoặc null. */
export function trungVi(ds: number[]): number | null {
  if (!ds.length) return null;
  const s = [...ds].sort((a, b) => a - b);
  const g = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[g] : (s[g - 1] + s[g]) / 2);
}

/** Lấy mẫu dòng: ưu tiên hội thoại có đơn, mỗi câu không trùng, tối đa `n`. */
export function layMau(ds: { coDon: boolean; cau: string[] }[], n: number): string[] {
  const seen = new Set<string>();
  const ra: string[] = [];
  for (const x of [...ds].sort((a, b) => Number(b.coDon) - Number(a.coDon))) {
    for (const c of x.cau) {
      const k = boDau(c);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      ra.push(c.slice(0, 300));
      if (ra.length >= n) return ra;
    }
  }
  return ra;
}

export const chuanNhan = (ds: unknown, hopLe: string[]) =>
  [...new Set((Array.isArray(ds) ? ds : []).map(String).filter((x) => hopLe.includes(x)))];

/** Điểm khớp nhu cầu khách với một agent (công cụ SIMI tư vấn theo nhu cầu). 0 = không hợp. */
export function diemKhop(
  a: { ten: string; nhuCau: string[]; doTuoi: string[]; kichBan: string },
  q: { nhuCau: string[]; doTuoi: string | null; tuKhoa: string },
): number {
  let d = 0;
  for (const n of q.nhuCau) if (a.nhuCau.includes(n)) d += 10;
  if (q.nhuCau.length && d === 0) return 0;
  if (q.doTuoi) {
    if (a.doTuoi.includes(q.doTuoi)) d += 4;
    else if (a.doTuoi.length) d -= 6;
  }
  const tk = boDau(q.tuKhoa).split(" ").filter((t) => t.length >= 3);
  const ten = boDau(a.ten);
  const nd = boDau(a.kichBan);
  for (const t of tk) {
    if (ten.includes(t)) d += 3;
    else if (nd.includes(t)) d += 1;
  }
  return Math.max(0, d);
}

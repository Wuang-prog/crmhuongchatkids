// ════════════════════════════════════════════════════════════════════════════
// KIẾN THỨC SỨC KHOẺ TRẺ EM — phần THUẦN (17/11/2026, test ở suc-khoe-thuan.test.ts).
// Chủ: SIMI "tổng hợp các nguồn thông tin về chăm sóc sức khoẻ cho trẻ em, tăng chiều cao, cân nặng và đề kháng để đưa ra
// lời khuyên phù hợp cho sale tư vấn". Chủ chốt: AI soạn bài từ nguồn uy tín (kèm link) → CHỈ ADMIN duyệt → SIMI chỉ dùng
// bài đã duyệt. Phần gọi AI ở soan-suc-khoe.ts; SIMI tra ở simi-ai.ts (công cụ tim_kien_thuc_suc_khoe).
// ════════════════════════════════════════════════════════════════════════════

import { diemKhop, tuKhoa } from "@/lib/ai/hoi-ai-thuan";

/** Model soạn bài: mạnh nhất cho việc đọc nhiều nguồn rồi tổng hợp (chủ hỏi dùng Fable 5.2). */
export const MODEL_SOAN = "claude-fable-5-2";
/** Giá Fable 5.2 (USD / 1 triệu token) + tìm web 10 USD / 1.000 lượt (bảng giá Anthropic 17/11/2026). */
export const GIA_SOAN = { vao: 8, ra: 40, docCache: 0.025, ghiCache: 1.25, motLanTim: 0.01 } as const;
export const SO_LAN_TIM_TOI_DA = 15;
/** Quá thời gian này mà vẫn "đang soạn" (máy chủ khởi động lại giữa chừng…) → coi như lỗi, cho soạn lại. */
export const PHUT_SOAN_TOI_DA = 25;
export const NOI_DUNG_BAI_TOI_DA = 30_000;

export const CHU_DE = [
  { id: "chieu_cao", ten: "Tăng chiều cao" },
  { id: "can_nang", ten: "Cân nặng, biếng ăn, suy dinh dưỡng" },
  { id: "de_khang", ten: "Đề kháng, miễn dịch" },
  { id: "dinh_duong", ten: "Dinh dưỡng chung, vi chất" },
  { id: "khac", ten: "Chủ đề khác" },
] as const;
export type ChuDe = (typeof CHU_DE)[number]["id"];

export const DO_TUOI = ["0–12 tháng", "1–3 tuổi", "3–6 tuổi", "6–10 tuổi", "10–16 tuổi", "Mọi độ tuổi"] as const;

export const TRANG_THAI_BAI = ["dang_soan", "nhap", "da_duyet", "an", "loi"] as const;
export type TrangThaiBai = (typeof TRANG_THAI_BAI)[number];

export function tenChuDe(id: string): string {
  return CHU_DE.find((c) => c.id === id)?.ten ?? id;
}

/**
 * Chỉ tìm trong các trang y tế / dinh dưỡng chính thống (cơ quan nhà nước, tổ chức quốc tế, bệnh viện nhi, hội nhi khoa).
 * Không có trang bán hàng, diễn đàn, báo lá cải. Tên miền gồm cả tên miền con.
 */
export const NGUON_UY_TIN = [
  "viendinhduong.vn",
  "moh.gov.vn",
  "suckhoedoisong.vn",
  "benhviennhitrunguong.org.vn",
  "nhidong.org.vn",
  "bvnhi.vn",
  "vinmec.com",
  "who.int",
  "unicef.org",
  "healthychildren.org",
  "aap.org",
  "cdc.gov",
  "nih.gov",
  "nhs.uk",
  "mayoclinic.org",
  "efsa.europa.eu",
] as const;

/** Lời dặn soạn bài. Người đọc bài là SALE (và SIMI) — không phải khách, không phải bác sĩ. */
export function loiDanSoan(): string {
  return `Bạn soạn tài liệu kiến thức nội bộ cho đội bán hàng của Hương Chất Kids, cửa hàng thực phẩm bổ sung và sữa cho trẻ em ở Việt Nam. Người đọc là nhân viên tư vấn (không phải bác sĩ). Họ dùng tài liệu để hỏi đúng câu, nói đúng kiến thức chung và biết lúc nào phải khuyên khách đưa bé đi khám.

CÁCH LÀM
- Luôn tìm web trước khi viết. Mọi con số (chiều cao, cân nặng chuẩn, nhu cầu canxi, vitamin D, giờ ngủ…) phải lấy từ kết quả tìm được, không viết theo trí nhớ. Ưu tiên Viện Dinh dưỡng Quốc gia, Bộ Y tế, WHO, bệnh viện nhi; dùng nguồn quốc tế khi nguồn Việt Nam thiếu.
- Các nguồn nói khác nhau: ghi rõ mỗi nguồn nói gì, không tự chọn một con số.
- Không tìm được căn cứ cho một ý thì bỏ ý đó, không đoán.

NỘI DUNG
- Kiến thức chung, không nhắc tên hay thương hiệu sản phẩm nào (sản phẩm của cửa hàng có kho riêng).
- Nên có, nếu chủ đề phù hợp: chỉ số tham chiếu theo tuổi và cách mẹ tự đo, các yếu tố ảnh hưởng, dinh dưỡng (nhóm chất, nhu cầu khuyến nghị theo tuổi, thực phẩm giàu chất đó), vận động và giấc ngủ, quan niệm sai hay gặp, dấu hiệu phải đưa bé đi khám, câu hỏi sale nên hỏi mẹ để hiểu tình trạng bé, câu nói mẫu an toàn.
- An toàn: không chẩn đoán, không hứa hiệu quả, không nói thực phẩm bổ sung chữa hay phòng được bệnh. Nhắc thực phẩm bổ sung không phải là thuốc, không thay thế thuốc chữa bệnh. Bé bệnh mạn tính, sinh non, đang dùng thuốc, chậm lớn rõ rệt: khuyên đi khám bác sĩ nhi.

CÁCH TRÌNH BÀY
- Tiếng Việt, câu ngắn, dễ đọc trên điện thoại. Không dùng markdown (#, **, bảng). Tiêu đề mục viết IN HOA trên một dòng riêng; liệt kê dùng dấu gạch đầu dòng.
- Dòng đầu tiên đúng dạng: TIÊU ĐỀ: <tiêu đề ngắn của bài>
- Viết thẳng vào bài, không viết câu mở đầu kiểu "Tôi sẽ tìm…" hay lời kết hỏi lại. Dài khoảng 800–1.500 chữ.`;
}

export function yeuCauSoan(chuDe: string, doTuoi: string, yeuCau: string): string {
  return `Soạn bài kiến thức: ${tenChuDe(chuDe)}. Độ tuổi: ${doTuoi || "mọi độ tuổi"}.${yeuCau.trim() ? `\nYêu cầu thêm của quản lý: ${yeuCau.trim()}` : ""}`;
}

type KhoiNoiDung = { type: string; text?: string; citations?: unknown[] | null };

/**
 * Tách bài từ nội dung trả về: chỉ lấy CHỮ SAU khối công cụ cuối cùng (bỏ câu "em sẽ tìm…" trước khi tìm),
 * dòng "TIÊU ĐỀ:" làm tiêu đề, nguồn = các link được trích dẫn (không trùng).
 */
export function tachBai(content: KhoiNoiDung[]): { tieuDe: string; noiDung: string; nguon: { url: string; tieuDe: string }[] } {
  let cuoi = -1;
  content.forEach((b, i) => {
    if (b.type !== "text" && b.type !== "thinking" && b.type !== "redacted_thinking") cuoi = i;
  });
  const chu = content
    .slice(cuoi + 1)
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("")
    .replaceAll("**", "")
    .trim();
  const nguon = new Map<string, string>();
  for (const b of content) {
    for (const c of b.citations ?? []) {
      const o = c as { type?: string; url?: string; title?: string };
      if ((o.type === "web_search_result_location" || o.url) && o.url && !nguon.has(o.url)) nguon.set(o.url, (o.title ?? "").trim() || o.url);
    }
  }
  const m = /^\s*TIÊU ĐỀ\s*:\s*(.+)$/im.exec(chu);
  const tieuDe = m ? m[1].trim().slice(0, 200) : "";
  const noiDung = (m ? chu.replace(m[0], "") : chu).trim().slice(0, NOI_DUNG_BAI_TOI_DA);
  return { tieuDe, noiDung, nguon: [...nguon].map(([url, t]) => ({ url, tieuDe: t.slice(0, 200) })) };
}

export function chiPhiSoan(u: { vao: number; ra: number; docCache: number; ghiCache: number; soLanTim: number }): number {
  const g = GIA_SOAN;
  return (u.vao * g.vao + u.docCache * g.vao * g.docCache + u.ghiCache * g.vao * g.ghiCache + u.ra * g.ra) / 1_000_000 + u.soLanTim * g.motLanTim;
}

export type BaiSucKhoe = { id: number; chuDe: string; doTuoi: string; tieuDe: string; noiDung: string; nguon: { url: string; tieuDe: string }[] };

const TU_CHUNG = new Set(["tuoi", "thang", "tang", "giup", "lam", "sao", "nhu", "nen", "tre", "em", "bi", "duoc", "voi", "khi"]);

/** SIMI tìm bài đã duyệt: khớp tiêu đề / chủ đề / độ tuổi nặng hơn nội dung. Không khớp gì → rỗng. */
export function timBaiSucKhoe(ds: BaiSucKhoe[], q: string, toiDa = 2): BaiSucKhoe[] {
  // Bỏ từ quá chung (mọi bài đều có "tuổi", "tháng"…) để không khớp bừa.
  const tk = tuKhoa(q).filter((t) => !TU_CHUNG.has(t));
  if (tk.length === 0) return [];
  return ds
    .map((b) => ({ b, d: diemKhop(tk, `${b.tieuDe} ${tenChuDe(b.chuDe)} ${b.doTuoi}`, b.noiDung) }))
    .filter((x) => x.d > 0)
    .sort((a, b) => b.d - a.d)
    .slice(0, toiDa)
    .map((x) => x.b);
}

/** Gọn cho SIMI: nội dung cắt bớt, nguồn chỉ tên + link. */
export function baiChoSimi(b: BaiSucKhoe) {
  return {
    tieuDe: b.tieuDe || tenChuDe(b.chuDe),
    doTuoi: b.doTuoi,
    noiDungDaDuyet: b.noiDung.slice(0, 9000),
    nguon: b.nguon.slice(0, 8).map((n) => `${n.tieuDe} (${n.url})`),
  };
}


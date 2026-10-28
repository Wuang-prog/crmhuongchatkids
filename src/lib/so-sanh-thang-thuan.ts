/**
 * SO SÁNH THÁNG — phần THUẦN (28/10/2026 — chủ: "Trong phần báo cáo hãy cho tôi thêm mục: So sánh … Thể hiện
 * hết tất cả chỉ số của tháng này… Hãy suy nghĩ cho tôi các chỉ số nào cần so sánh với tháng trước… phân tích
 * việc nào đang làm tốt, việc nào chưa tốt, cần cải thiện điều gì trong tháng tới"). Test: so-sanh-thang-thuan.test.ts.
 *
 * So CÙNG KỲ: tháng đang chạy (vd 1–28/10) so với cùng số ngày tháng trước (1–28/9) — so với CẢ tháng trước thì
 * tháng nào đang dở cũng "giảm" oan. Cả tháng trước + dự báo cả tháng (theo tốc độ hiện tại) hiện kèm để tham chiếu.
 */

const VN = 7 * 3_600_000;
const NGAY = 86_400_000;

export type Khoang = { from: Date; to: Date };

export type KhoangSoSanh = {
  thang: string; // YYYY-MM
  thangTruoc: string;
  nay: Khoang;
  cungKy: Khoang;
  caThangTruoc: Khoang;
  /** Số ngày đã qua của tháng (tính cả hôm nay) / tổng số ngày tháng. */
  soNgay: number;
  soNgayThang: number;
  dangChay: boolean;
};

const dauThang = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1) - VN);
const soNgayCua = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** `thang` = "YYYY-MM". `bayGio` để test. */
export function khoangSoSanh(thang: string, bayGio = new Date()): KhoangSoSanh {
  const [y, m] = thang.split("-").map(Number);
  const yT = m === 1 ? y - 1 : y;
  const mT = m === 1 ? 12 : m - 1;
  const from = dauThang(y, m);
  const het = new Date(dauThang(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1).getTime() - 1);
  const dangChay = bayGio.getTime() >= from.getTime() && bayGio.getTime() <= het.getTime();
  const to = dangChay ? bayGio : het;
  const soNgayThang = soNgayCua(y, m);
  const soNgay = dangChay ? Math.min(soNgayThang, Math.floor((bayGio.getTime() + VN - (from.getTime() + VN)) / NGAY) + 1) : soNgayThang;
  const fromT = dauThang(yT, mT);
  const hetT = new Date(from.getTime() - 1);
  // Cùng kỳ: cùng số ngày + cùng giờ trong ngày tính từ đầu tháng trước, không vượt hết tháng trước.
  const cungKyTo = new Date(Math.min(hetT.getTime(), fromT.getTime() + (to.getTime() - from.getTime())));
  return {
    thang,
    thangTruoc: `${yT}-${String(mT).padStart(2, "0")}`,
    nay: { from, to },
    cungKy: { from: fromT, to: cungKyTo },
    caThangTruoc: { from: fromT, to: hetT },
    soNgay,
    soNgayThang,
    dangChay,
  };
}

/** Dự báo cả tháng theo tốc độ trung bình/ngày hiện tại. */
export function duBaoCaThang(giaTri: number, soNgay: number, soNgayThang: number): number {
  if (soNgay <= 0) return giaTri;
  return Math.round((giaTri / soNgay) * soNgayThang);
}

export type DonVi = "tien" | "so" | "pt";
/** cao = càng cao càng tốt; thap = càng thấp càng tốt; trung = chỉ để xem. */
export type HuongTot = "cao" | "thap" | "trung";

export type ChiSo = {
  khoa: string;
  nhom: string;
  ten: string;
  nay: number | null;
  truoc: number | null;
  donVi: DonVi;
  huong: HuongTot;
  /** Cả tháng trước (tham chiếu, không dùng để chấm). */
  caThangTruoc?: number | null;
  ghiChu?: string;
};

/** Mức thay đổi: % (số/tiền) hoặc điểm % (chỉ số dạng %). null = không so được. */
export function chenhLech(c: Pick<ChiSo, "nay" | "truoc" | "donVi">): number | null {
  if (c.nay == null || c.truoc == null) return null;
  if (c.donVi === "pt") return Math.round((c.nay - c.truoc) * 10) / 10;
  if (!c.truoc) return null;
  return Math.round(((c.nay - c.truoc) / Math.abs(c.truoc)) * 1000) / 10;
}

export type KetLuan = "tot" | "xau" | "ngang" | "khong_ro";

/** Chấm 1 chỉ số: vượt ngưỡng theo hướng tốt = tốt. Ngưỡng: ±5% (số/tiền) hoặc ±2 điểm % (tỷ lệ). */
export function cham(c: ChiSo): KetLuan {
  const d = chenhLech(c);
  if (d == null || c.huong === "trung") return "khong_ro";
  const nguong = c.donVi === "pt" ? 2 : 5;
  if (Math.abs(d) < nguong) return "ngang";
  return (d > 0) === (c.huong === "cao") ? "tot" : "xau";
}

const ptr = (v: number) => `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const moTaDoi = (c: ChiSo) => {
  const d = chenhLech(c);
  if (d == null) return "";
  return c.donVi === "pt" ? `${d > 0 ? "+" : ""}${d.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm %` : `${d > 0 ? "+" : ""}${ptr(d)}`;
};

/** Gợi ý hành động khi chỉ số XẤU — theo khoá chỉ số. */
const GOI_Y: Record<string, string> = {
  doanh_thu: "Đẩy mạnh chương trình bán lại cho khách cũ (Chiến dịch Resale) và kiểm tra lại các chiến dịch quảng cáo đang chạy.",
  doanh_thu_tong: "Đặt mục tiêu tuần cho từng sale, theo dõi Dashboard mỗi ngày để kịp điều chỉnh.",
  so_don: "Rà lại tỷ lệ chốt từng sale và kịch bản tư vấn; tăng tần suất gọi lại khách đang cân nhắc.",
  gia_tri_tb: "Gợi ý combo / mua 2 tặng 1, upsell sản phẩm đi kèm để tăng giá trị mỗi đơn.",
  san_luong: "Kiểm tra hàng hết / sắp hết làm mất đơn; đẩy sản phẩm chủ lực bằng ưu đãi số lượng.",
  ty_le_huy: "Gọi xác nhận đơn trước khi gửi, kiểm tra địa chỉ / SĐT; xem lại hãng vận chuyển hay hoàn.",
  tien_huy: "Ưu tiên xử lý đơn hoàn giá trị lớn; nhắc kho cập nhật trạng thái đơn đứng lâu trên Nhanh.",
  khach_quay_lai: "Chăm sóc khách cũ đúng lịch D3–D60, mời tái mua khi khách sắp dùng hết hàng.",
  ty_le_quay_lai: "Tăng chăm sóc sau bán + ưu đãi hạng thành viên để khách quay lại.",
  khach_moi: "Tăng ngân sách / thử mẫu quảng cáo mới cho khách mới; tối ưu trang đích.",
  lead: "Xem lại quảng cáo: mẫu nội dung, đối tượng, ngân sách — lượng khách tiềm năng đang giảm.",
  ty_le_chot: "Kèm cặp sale chốt thấp, rà kịch bản; gọi khách mới trong 5 phút đầu.",
  chi_phi_pr: "Chi phí quảng cáo tăng — kiểm tra chiến dịch nào kém hiệu quả để cắt.",
  roas: "Mỗi đồng quảng cáo đang mang về ít doanh thu hơn — tắt nhóm quảng cáo kém, dồn ngân sách cho nhóm tốt.",
  cp_don: "Chi phí để có 1 đơn tăng — tối ưu quảng cáo và tỷ lệ chốt.",
  loi_nhuan: "Rà chi phí (quảng cáo, vận hành) và giá vốn; ưu tiên bán sản phẩm biên lợi nhuận cao.",
  bien_loi_nhuan: "Biên lợi nhuận giảm — hạn chế giảm giá sâu, xem lại chi phí từng khoản.",
  cham_hoan_thanh: "Nhắc đội CSKH làm hết việc chăm mỗi ngày; chia lại việc nếu một người quá tải.",
  doanh_thu_shopee: "Xem lại quảng cáo Shopee, giá và khuyến mãi trên sàn.",
};

export type DanhGia = { tot: string[]; chuaTot: string[]; caiThien: string[] };

/**
 * ĐÁNH GIÁ THÁNG: chỉ số tốt lên rõ → "Làm tốt"; xấu đi rõ → "Chưa tốt" + gợi ý cải thiện tháng tới.
 * `them` = nhận xét bổ sung đã tính sẵn (sale, sản phẩm, kho…).
 */
export function danhGiaThang(ds: ChiSo[], them: Partial<DanhGia> = {}): DanhGia {
  const tot: string[] = [];
  const chuaTot: string[] = [];
  const caiThien: string[] = [];
  for (const c of ds) {
    const k = cham(c);
    if (k === "tot") tot.push(`${c.ten} ${moTaDoi(c)} so với cùng kỳ tháng trước.`);
    if (k === "xau") {
      chuaTot.push(`${c.ten} ${moTaDoi(c)} so với cùng kỳ tháng trước.`);
      const g = GOI_Y[c.khoa];
      if (g && !caiThien.includes(g)) caiThien.push(g);
    }
  }
  return {
    tot: [...tot, ...(them.tot ?? [])],
    chuaTot: [...chuaTot, ...(them.chuaTot ?? [])],
    caiThien: [...caiThien, ...(them.caiThien ?? [])],
  };
}

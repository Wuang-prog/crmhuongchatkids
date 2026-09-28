/**
 * NỘI DUNG THÔNG BÁO ĐẨY (28/09/2026) — hàm thuần, test ở noi-dung.test.ts.
 *
 * Nguyên tắc: màn hình khoá ai cũng nhìn thấy → KHÔNG đưa SĐT, số tiền vào thông báo; chỉ
 * tên khách + việc cần làm. Bấm vào mở đúng chỗ (url). `tag` trùng thì máy THAY thông báo
 * cũ (5 tin liên tiếp của một khách = 1 thông báo cập nhật, không phải 5 cái).
 */

export type LoaiThongBao = "tin_moi" | "chia_khach" | "viec_hom_nay" | "hen_goi" | "don_hoan";

export const LOAI_THONG_BAO: { khoa: LoaiThongBao; ten: string; moTa: string }[] = [
  { khoa: "tin_moi", ten: "Khách nhắn tin mới", moTa: "Hội thoại bạn phụ trách; đội Page nhận cả tin chưa ai nhận." },
  { khoa: "chia_khach", ten: "Được chia khách mới", moTa: "Khách mới cần gọi, hoặc khách được giao chăm sóc." },
  { khoa: "viec_hom_nay", ten: "Việc chăm sóc hôm nay", moTa: "Nhắc một lần lúc 8 giờ sáng: số việc 3/5/7/15 ngày cần làm." },
  { khoa: "hen_goi", ten: "Hẹn gọi lại tới giờ", moTa: "Đúng giờ hẹn gọi lại / hẹn chăm sóc khách." },
  { khoa: "don_hoan", ten: "Đơn bị huỷ / hoàn", moTa: "Đơn bạn lên bị huỷ hoặc hoàn về." },
];

export type NoiDungThongBao = {
  tieuDe: string;
  noiDung: string;
  url: string;
  tag: string;
};

const cat = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

export function tbTinMoi(h: {
  id: number;
  khachTen: string | null;
  tinCuoi: string | null;
  page: string | null;
}): NoiDungThongBao {
  return {
    tieuDe: `💬 ${cat(h.khachTen, 40) || "Khách"}${h.page ? ` · ${cat(h.page, 30)}` : ""}`,
    noiDung: cat(h.tinCuoi, 140) || "Tin nhắn mới",
    url: `/hop-thu?c=${h.id}`,
    tag: `tin-${h.id}`,
  };
}

/** Gộp khi một lượt quét có quá nhiều hội thoại cho cùng một người. */
export function tbTinMoiGop(soHoiThoai: number): NoiDungThongBao {
  return {
    tieuDe: `💬 ${soHoiThoai} khách vừa nhắn tin`,
    noiDung: "Mở hộp thư để trả lời.",
    url: "/hop-thu?chuaDoc=1",
    tag: "tin-gop",
  };
}

export function tbChiaKhach(
  loai: "goi" | "cham",
  ds: { leadId: number; ten: string | null }[],
): NoiDungThongBao {
  const viec = loai === "goi" ? "cần gọi" : "cần chăm sóc";
  if (ds.length === 1)
    return {
      tieuDe: loai === "goi" ? "📞 Bạn được chia 1 khách mới" : "💝 Bạn được giao 1 khách chăm sóc",
      noiDung: `${cat(ds[0].ten, 60) || "Khách"} — ${viec}.`,
      url: `/lead/${ds[0].leadId}`,
      tag: `chia-${loai}`,
    };
  const ten = ds
    .slice(0, 3)
    .map((d) => cat(d.ten, 24) || "Khách")
    .join(", ");
  return {
    tieuDe:
      loai === "goi"
        ? `📞 Bạn được chia ${ds.length} khách mới`
        : `💝 Bạn được giao ${ds.length} khách chăm sóc`,
    noiDung: `${ten}${ds.length > 3 ? ` và ${ds.length - 3} khách khác` : ""} — ${viec}.`,
    url: "/my",
    tag: `chia-${loai}`,
  };
}

export function tbViecHomNay(soViec: number, soQuaHan: number): NoiDungThongBao {
  return {
    tieuDe: `📋 Hôm nay có ${soViec} việc chăm sóc`,
    noiDung:
      soQuaHan > 0
        ? `Trong đó ${soQuaHan} việc đã quá hạn — làm trước nhé.`
        : "Khách mốc 3/5/7/15 ngày sau giao hàng.",
    url: "/viec-hom-nay",
    tag: "viec-hom-nay",
  };
}

export function tbHenGoi(
  loai: "goi" | "cham",
  h: { leadId: number; ten: string | null },
): NoiDungThongBao {
  return {
    tieuDe: loai === "goi" ? "⏰ Đến giờ gọi lại" : "⏰ Đến hẹn chăm sóc",
    noiDung: `${cat(h.ten, 60) || "Khách"} — bấm để mở hồ sơ.`,
    url: `/lead/${h.leadId}`,
    tag: `hen-${h.leadId}`,
  };
}

export function tbDonHoan(d: {
  leadId: number | null;
  ten: string | null;
  maDon: string | null;
  trangThai: "huy" | "tra_hang";
}): NoiDungThongBao {
  const viec = d.trangThai === "huy" ? "bị huỷ" : "bị hoàn về";
  return {
    tieuDe: `⚠️ Đơn ${d.maDon ?? ""} ${viec}`.replace(/\s+/g, " "),
    noiDung: `Khách ${cat(d.ten, 60) || "?"} — kiểm tra và gọi lại khách.`,
    url: d.leadId ? `/lead/${d.leadId}` : "/my",
    tag: `don-${d.maDon ?? d.leadId}`,
  };
}

/** Ngày VN "YYYY-MM-DD" + giờ VN (0–23) của một mốc. */
export function ngayGioVn(d: Date): { ngay: string; gio: number } {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { ngay: `${g("year")}-${g("month")}-${g("day")}`, gio: Number(g("hour")) };
}

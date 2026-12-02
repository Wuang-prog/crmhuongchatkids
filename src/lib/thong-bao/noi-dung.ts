/**
 * NỘI DUNG THÔNG BÁO ĐẨY (28/09/2026) — hàm thuần, test ở noi-dung.test.ts.
 *
 * Nguyên tắc: màn hình khoá ai cũng nhìn thấy → KHÔNG đưa SĐT, số tiền vào thông báo; chỉ
 * tên khách + việc cần làm. Bấm vào mở đúng chỗ (url). `tag` trùng thì máy THAY thông báo
 * cũ (5 tin liên tiếp của một khách = 1 thông báo cập nhật, không phải 5 cái).
 */

export type LoaiThongBao = "tin_moi" | "chia_khach" | "viec_hom_nay" | "hen_goi" | "don_hoan" | "don_moi";

/** `chiAdmin`: loại chỉ tài khoản admin nhận — trang Thông báo ẩn với người khác. */
export const LOAI_THONG_BAO: { khoa: LoaiThongBao; ten: string; moTa: string; chiAdmin?: boolean }[] = [
  { khoa: "tin_moi", ten: "Khách nhắn tin mới", moTa: "Hội thoại bạn phụ trách; đội Page nhận cả tin chưa ai nhận." },
  { khoa: "chia_khach", ten: "Được chia khách mới", moTa: "Khách mới cần gọi, hoặc khách được giao chăm sóc." },
  { khoa: "viec_hom_nay", ten: "Bản tin sáng của SIMI", moTa: "Bản tin SIMI lúc 8 giờ sáng: việc chăm, khách cần gọi và khách nên chăm để tăng doanh thu." },
  { khoa: "hen_goi", ten: "Hẹn gọi lại tới giờ", moTa: "Đúng giờ hẹn gọi lại / hẹn chăm sóc khách." },
  { khoa: "don_hoan", ten: "Đơn sắp hoàn / bị huỷ, hoàn", moTa: "Đơn của bạn hoặc của khách bạn phụ trách giao thất bại, đang chuyển hoàn, bị huỷ — để liên lạc khách." },
  // 23/11/2026 — chủ: đơn lên CRM từ tài khoản khác báo cho admin trên điện thoại + máy tính.
  { khoa: "don_moi", ten: "Đơn mới lên CRM", moTa: "Mỗi khi nhân viên lên đơn Nhanh từ CRM (trừ đơn bạn tự lên).", chiAdmin: true },
];

export type NoiDungThongBao = {
  tieuDe: string;
  noiDung: string;
  url: string;
  tag: string;
  /** Số hội thoại đang chờ mình trả lời — số đỏ trên biểu tượng app (như Zalo). */
  soChuaDoc?: number;
};

/**
 * Tin chỉ có đính kèm Pancake ghi dạng "[Sticker]", "[4 Photos]", "[Link] https://…" —
 * nói như Messenger: "Đã gửi 4 ảnh", "Đã gửi một nhãn dán".
 */
export function moTaTin(tin: string | null | undefined): string {
  const t = (tin ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "Đã gửi tin nhắn";
  const m = /^\[(\d+)?\s*([A-Za-z]+)\](.*)$/.exec(t);
  if (!m) return t;
  const so = m[1] ? Number(m[1]) : 1;
  const loai = m[2].toLowerCase();
  if (loai.startsWith("sticker")) return "Đã gửi một nhãn dán";
  if (loai.startsWith("photo") || loai.startsWith("image")) return so > 1 ? `📷 Đã gửi ${so} ảnh` : "📷 Đã gửi một ảnh";
  if (loai.startsWith("video")) return "🎬 Đã gửi video";
  if (loai.startsWith("audio")) return "🎤 Đã gửi tin nhắn thoại";
  if (loai.startsWith("link")) return "🔗 Đã gửi một liên kết";
  if (loai.startsWith("attachment") || loai.startsWith("file")) return so > 1 ? `📎 Đã gửi ${so} tệp` : "📎 Đã gửi một tệp";
  if (loai.startsWith("template")) return "Đã gửi một thẻ tin nhắn";
  return t;
}

const cat = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

/**
 * GIỐNG MESSENGER / ZALO (28/09/2026): tiêu đề = TÊN KHÁCH, thân = nội dung tin (khách
 * nhắn liền nhiều tin thì "(3) …"), page ghi nhỏ sau tên khi job có nhiều page. Cùng một
 * khách = cùng tag → thông báo mới THAY cái cũ (không chất 5 cái cho 5 tin).
 */
export function tbTinMoi(h: {
  id: number;
  khachTen: string | null;
  tinCuoi: string | null;
  page: string | null;
  soTin?: number | null;
  /** Hội thoại Zalo OA → mở mục /zalo-oa (02/12/2026). */
  zalo?: boolean;
}): NoiDungThongBao {
  const so = h.soTin && h.soTin > 1 ? `(${h.soTin > 99 ? "99+" : h.soTin}) ` : "";
  return {
    tieuDe: `${cat(h.khachTen, 40) || "Khách"}${h.page ? ` · ${cat(h.page, 28)}` : ""}`,
    noiDung: so + cat(moTaTin(h.tinCuoi), 150),
    url: `${h.zalo ? "/zalo-oa" : "/hop-thu"}?c=${h.id}`,
    tag: `tin-${h.id}`,
  };
}

/** Gộp khi một lượt quét có quá nhiều hội thoại cho cùng một người. */
export function tbTinMoiGop(soHoiThoai: number): NoiDungThongBao {
  return {
    tieuDe: `${soHoiThoai} khách vừa nhắn tin`,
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

/**
 * ĐƠN MỚI LÊN CRM → báo admin (23/11/2026). Không SĐT, không số tiền (màn hình khoá). Bấm mở chi tiết đơn.
 * tag riêng từng đơn: nhiều đơn liên tiếp hiện đủ, không đè nhau.
 */
export function tbDonMoi(d: { orderId: number; maNhanh: string; nguoiLen: string; tenKhach: string | null; job: string | null; soSanPham: number }): NoiDungThongBao {
  const sp = d.soSanPham > 0 ? ` · ${d.soSanPham} sản phẩm` : "";
  return {
    tieuDe: `🛒 Đơn mới · ${cat(d.nguoiLen, 40) || "Nhân viên"}`,
    noiDung: `${cat(d.tenKhach, 60) || "Khách"}${sp} · đơn #${d.maNhanh}${d.job ? ` · ${d.job}` : ""}`,
    url: `/tinh-trang-don/${d.orderId}`,
    tag: `don-moi-${d.orderId}`,
  };
}

export function tbViecHomNay(soViec: number, soQuaHan: number): NoiDungThongBao {
  return {
    tieuDe: `📋 Hôm nay có ${soViec} việc chăm sóc`,
    noiDung:
      soQuaHan > 0
        ? `Trong đó ${soQuaHan} việc đã quá hạn — làm trước nhé.`
        : "Khách mốc D3 · D7 · D15 · D30 · D45 · D60 sau giao hàng.",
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

/**
 * 01/12/2026 — chủ: "các đơn sắp hoàn, hủy khi cập nhật thông tin cần phải thông báo cho các sale, để các sale
 * liên lạc với khách". Đơn còn cứu được (Nhanh chưa kết thúc): giao thất bại, đang chuyển hoàn, hãng huỷ, chờ khách xác nhận.
 */
export const VIEC_DON_SAP_HOAN: Record<number, { nhan: string; viec: string }> = {
  57: { nhan: "chờ khách xác nhận", viec: "gọi khách xác nhận để đơn được giao" },
  58: { nhan: "bị hãng vận chuyển huỷ", viec: "liên hệ khách, kiểm tra địa chỉ / SĐT rồi lên lại đơn" },
  61: { nhan: "giao thất bại", viec: "gọi khách ngay, hẹn giao lại trước khi đơn bị hoàn" },
  71: { nhan: "đang chuyển hoàn", viec: "gọi khách ngay — còn kịp báo hãng giao lại" },
  74: { nhan: "đã xác nhận hoàn", viec: "gọi khách hỏi lý do, giữ khách cho đơn sau" },
};

export function tbDonSapHoan(d: { leadId: number | null; ten: string | null; maDon: string | null; ma: number }): NoiDungThongBao {
  const v = VIEC_DON_SAP_HOAN[d.ma] ?? { nhan: "có nguy cơ hoàn", viec: "liên hệ khách" };
  return {
    tieuDe: `🚨 Đơn ${d.maDon ?? ""} ${v.nhan}`.replace(/s+/g, " "),
    noiDung: `Khách ${cat(d.ten, 60) || "?"} — ${v.viec}.`,
    url: d.leadId ? `/lead/${d.leadId}` : "/tinh-trang-don",
    tag: `don-${d.maDon ?? d.leadId}`,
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

/**
 * 01/12/2026 — khách đang chờ trả lời (lib/khach-dang-cho.ts): chưa ai nhận ≥ 5 phút · chờ người
 * phụ trách ≥ 15 phút · chờ ≥ 30 phút (báo quản lý). Tên khách như tin mới; không SĐT, không tiền.
 */
export function tbKhachCho(
  h: { id: number; khach: string; page: string | null; phutCho: number; chuTen?: string | null },
  muc: "chua_nhan" | "cho_lau" | "qua_30",
): NoiDungThongBao {
  const tieuDe =
    muc === "chua_nhan"
      ? `👋 ${h.khach} nhắn ${h.phutCho} phút chưa ai nhận`
      : muc === "cho_lau"
        ? `⏰ ${h.khach} chờ bạn trả lời ${h.phutCho} phút`
        : `🚨 ${h.khach} chờ ${h.phutCho} phút chưa được trả lời`;
  const ai = muc === "qua_30" ? (h.chuTen ? ` · phụ trách: ${h.chuTen}` : " · chưa ai nhận") : "";
  return {
    tieuDe,
    noiDung: `${h.page ? `${h.page}${ai}. ` : ai ? `${ai.slice(3)}. ` : ""}Bấm để mở hội thoại và trả lời.`,
    url: `/hop-thu?c=${h.id}`,
    tag: `cho-${h.id}`,
  };
}

export function tbKhachChoGop(n: number): NoiDungThongBao {
  return {
    tieuDe: `⏰ ${n} khách đang chờ trả lời`,
    noiDung: "Có khách chưa ai nhận hoặc chờ quá lâu. Mở danh sách để xử lý.",
    url: "/khach-dang-cho",
    tag: "khach-cho-gop",
  };
}

/** 25/11/2026 — đơn tự vận chuyển tồn chưa bấm Thành công (sáng mỗi ngày). KHÔNG tiền, KHÔNG SĐT. */
export function tbTuVcTon(ds: { job: string; n: number }[], soNgay: number): NoiDungThongBao {
  const tong = ds.reduce((a, d) => a + d.n, 0);
  return {
    tieuDe: `📦 Còn ${tong} đơn tự vận chuyển chưa bấm Thành công`,
    noiDung: `${ds.map((d) => `${d.job}: ${d.n}`).join(" · ")} — đứng quá ${soNgay} ngày. Vào Nhanh bấm Thành công cho đơn khách đã nhận.`,
    url: "/kho/tu-van-chuyen",
    tag: "tu-vc-ton",
  };
}

/**
 * Nhắc chăm khách hạng thành viên (29/11/2026, lib/nhac-cham-hang.ts) — chỉ SỐ KHÁCH,
 * không tên / SĐT / tiền. `job` có khi gửi bản tóm tắt cho quản lý.
 */
export function tbKhachCanCham(d: { mua: number; cham: number; hang: number }, job?: string): NoiDungThongBao {
  const phan = [
    d.cham > 0 ? `${d.cham} lâu chưa chăm` : null,
    d.mua > 0 ? `${d.mua} lâu chưa mua` : null,
    d.hang > 0 ? `${d.hang} sắp lên hạng` : null,
  ].filter(Boolean);
  return {
    tieuDe: job ? `👑 ${job}: khách hạng thành viên cần chăm` : "👑 Khách hạng thành viên của bạn cần chăm",
    noiDung: `${phan.join(" · ")}. Mở danh sách để gọi / nhắn khách hôm nay.`,
    url: "/khach-can-cham",
    tag: "khach-can-cham",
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

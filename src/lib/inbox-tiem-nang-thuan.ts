/**
 * KHÁCH INBOX CÓ KHẢ NĂNG RA ĐƠN — phần THUẦN (03/12/2026, có test). CSDL + AI ở lib/ai/inbox-tiem-nang.ts.
 *
 * MÁY chọn hội thoại cần đọc (khách có nhắn trong 30 ngày, chưa có đơn sau đó, đã lặng ≥ 2 giờ); SIMI đọc
 * và chấm 0–100 "khả năng ra đơn nếu được chăm lại" + lý do + câu nhắn gợi ý. Vào danh sách khi
 * điểm ≥ NGUONG_TIEM_NANG và khách CHƯA mua / CHƯA từ chối.
 */

export const NGUONG_TIEM_NANG = 60;
export const NGUONG_CAO = 80;
/**
 * CỬA SỔ NHẮN LẠI (03/12/2026 — chủ: "nhắn tin từ CRM cho khách trong thời gian lâu hơn"):
 * · < 24 giờ kể từ tin cuối của khách: nhắn tự do.
 * · 24 giờ – 7 ngày: CHỈ tin nhân viên trả lời 1-1 nối tiếp việc khách hỏi (thẻ "Human Agent" của Facebook;
 *   Zalo OA tin tư vấn cũng 7 ngày). Đo 03/12: tin nhân viên gửi trên Pancake sau 1,8–5,2 ngày vẫn tới khách.
 *   KHÔNG dùng để gửi tin quảng cáo / mời mua hàng loạt (Facebook hạn chế page) — Chiến dịch resale vẫn 24 giờ.
 * · > 7 ngày: page không nhắn được — gọi / Zalo theo SĐT, hoặc chờ khách nhắn lại.
 */
export const GIO_CUA_SO_PAGE = 24;
export const NGAY_CUA_SO_NHAN_VIEN = 7;
export type CuaSoNhan = { loai: "tu_do" | "nhan_vien" | "het"; gioCon: number | null };

export const TINH_TRANG = ["dang_can_tu_van", "cho_chot", "da_mua", "tu_choi", "khong_lien_quan"] as const;
export type TinhTrang = (typeof TINH_TRANG)[number];

export const NHAN_TINH_TRANG: Record<TinhTrang, string> = {
  dang_can_tu_van: "Đang cần tư vấn",
  cho_chot: "Sắp chốt — cần chốt đơn",
  da_mua: "Đã mua",
  tu_choi: "Đã từ chối",
  khong_lien_quan: "Không liên quan",
};

export type KetQuaAi = {
  ma: number;
  diem: number;
  tinhTrang: TinhTrang;
  sanPham: string;
  lyDo: string;
  tinGoiY: string;
  coSdt: boolean;
};

const chu = (v: unknown, toiDa: number) => (typeof v === "string" ? v.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, toiDa) : "");

/** Đọc mảng kết quả AI, bỏ dòng sai mã / sai kiểu, kẹp điểm 0–100. */
export function docKetQuaAi(raw: unknown, maHopLe: Set<number>): KetQuaAi[] {
  const ds = Array.isArray((raw as { khach?: unknown })?.khach) ? (raw as { khach: unknown[] }).khach : [];
  const ra: KetQuaAi[] = [];
  const daCo = new Set<number>();
  for (const x of ds) {
    const o = x as Record<string, unknown>;
    const ma = Number(o.ma);
    if (!maHopLe.has(ma) || daCo.has(ma)) continue;
    const tinhTrang = (TINH_TRANG as readonly string[]).includes(String(o.tinhTrang)) ? (o.tinhTrang as TinhTrang) : "khong_lien_quan";
    let diem = Math.round(Number(o.diem));
    if (!Number.isFinite(diem)) diem = 0;
    diem = Math.min(100, Math.max(0, diem));
    // Đã mua / từ chối / không liên quan thì không phải khách cần chăm để ra đơn — hạ điểm cho chắc.
    if (tinhTrang === "da_mua" || tinhTrang === "tu_choi" || tinhTrang === "khong_lien_quan") diem = Math.min(diem, NGUONG_TIEM_NANG - 1);
    daCo.add(ma);
    ra.push({
      ma,
      diem,
      tinhTrang,
      sanPham: chu(o.sanPham, 120),
      lyDo: chu(o.lyDo, 300),
      tinGoiY: chu(o.tinGoiY, 500),
      coSdt: o.coSdt === true,
    });
  }
  return ra;
}

export function laTiemNang(k: { diem: number; tinhTrang: string }): boolean {
  return k.diem >= NGUONG_TIEM_NANG && (k.tinhTrang === "dang_can_tu_van" || k.tinhTrang === "cho_chot");
}

/** Đang ở khung nào, còn bao nhiêu giờ trong khung đó (null = hết). */
export function cuaSoNhan(tinKhachCuoi: Date, bayGio = Date.now()): CuaSoNhan {
  const qua = (bayGio - tinKhachCuoi.getTime()) / 3_600_000;
  if (qua < GIO_CUA_SO_PAGE) return { loai: "tu_do", gioCon: Math.max(1, Math.floor(GIO_CUA_SO_PAGE - qua)) };
  const het = NGAY_CUA_SO_NHAN_VIEN * 24;
  if (qua < het) return { loai: "nhan_vien", gioCon: Math.max(1, Math.floor(het - qua)) };
  return { loai: "het", gioCon: null };
}

/** "còn 5 giờ" / "còn 3 ngày". */
export function chuConLai(gio: number): string {
  return gio < 24 ? `còn ${gio} giờ` : `còn ${Math.floor(gio / 24)} ngày`;
}

/** Thông báo đẩy — không tên khách, không SĐT, không tiền. */
export function thongBaoTiemNang(soKhach: number, soCao: number, chuaAiNhan = false, job?: string) {
  return {
    tieuDe: `✨ SIMI${job ? ` · ${job}` : ""}: ${soKhach} khách inbox có thể ra đơn`,
    noiDung: chuaAiNhan
      ? `${soKhach} khách nhắn page có khả năng mua nhưng CHƯA AI NHẬN${soCao > 0 ? ` (${soCao} khách khả năng cao)` : ""}. Mở để giao người chăm.`
      : `${soCao > 0 ? `${soCao} khách khả năng cao. ` : ""}Nhắn / gọi lại các khách này hôm nay để chốt đơn — SIMI đã soạn sẵn câu nhắn.`,
    url: "/tang-doanh-thu#inbox",
    tag: chuaAiNhan ? "simi-inbox-chua-nhan" : "simi-inbox",
  };
}

import type { DonWeb } from "@/lib/web-ket-noi";

/**
 * ĐƠN WEBSITE — phần THUẦN (15/10/2026, test ở don-web-thuan.test.ts).
 *
 * Đơn web về CRM trước 15/10/2026 không lưu `source_meta.web_don`, chỉ có dòng nhật ký do
 * `ghiChuDonWeb` (lib/web-ket-noi.ts) viết: "🌐 ĐƠN WEB HCK…: A × 1 (986.000đ); B × 2 · Tạm tính … ·
 * giảm … (hạng Silver) mã X · ship … · TỔNG … · thanh toán: cod · quà: … · giao: …". Đọc ngược dòng
 * đó ra DonWeb để admin sửa được đơn cũ (tab Đơn website).
 */

const soTien = (s: string | undefined) => (s ? Number(s.replace(/\./g, "")) || 0 : 0);

export function docGhiChuDonWeb(
  ghiChu: string,
  goc: Pick<DonWeb, "ma" | "ten" | "sdt" | "diaChi" | "loai" | "luc">,
): DonWeb {
  const d: DonWeb = {
    ...goc,
    sanPham: [],
    tamTinh: 0,
    giam: 0,
    phiShip: 0,
    tong: 0,
    doiTac: "",
    nguonDon: "",
    thanhToan: "",
    maGiam: "",
    hang: "",
    qua: "",
  };
  const t = ghiChu.replace(/^🌐\s*/, "").trim();
  if (/^Khách để lại SĐT/.test(t)) {
    d.loai = "callback";
    const qt = t.match(/quan tâm: (.*?)\.?$/);
    if (qt) d.sanPham = qt[1].split(", ").filter(Boolean).map((ten) => ({ ten, sl: 1, gia: 0 }));
    return d;
  }
  const dau = t.indexOf(": ");
  const tamTinhAt = t.indexOf(" · Tạm tính ");
  const phanSp = dau >= 0 ? t.slice(dau + 2, tamTinhAt >= 0 ? tamTinhAt : undefined) : "";
  if (phanSp && phanSp !== "(không rõ sản phẩm)") {
    d.sanPham = phanSp.split("; ").map((x) => {
      const m = x.match(/^(.*) × (\d+)(?: \(([\d.]+)đ\))?$/);
      return m ? { ten: m[1].trim(), sl: Number(m[2]) || 1, gia: soTien(m[3]) } : { ten: x.trim(), sl: 1, gia: 0 };
    });
  }
  const sau = tamTinhAt >= 0 ? t.slice(tamTinhAt) : "";
  d.tamTinh = soTien(sau.match(/Tạm tính ([\d.]+)đ/)?.[1]);
  const giam = sau.match(/ · giảm ([\d.]+)đ(?: \(hạng ([^)]+)\))?(?: mã (\S+))?/);
  if (giam) {
    d.giam = soTien(giam[1]);
    d.hang = giam[2] ?? "";
    d.maGiam = giam[3] ?? "";
  }
  d.phiShip = soTien(sau.match(/ · ship ([\d.]+)đ/)?.[1]);
  d.tong = soTien(sau.match(/ · TỔNG ([\d.]+)đ/)?.[1]);
  d.thanhToan = sau.match(/ · thanh toán: ([^·]+?)(?: · |$)/)?.[1]?.trim() ?? "";
  d.qua = sau.match(/ · quà: (.+?)(?: · giao: |$)/)?.[1]?.trim() ?? "";
  const giao = sau.match(/ · giao: (.+)$/)?.[1]?.trim();
  if (giao && !d.diaChi) d.diaChi = giao;
  return d;
}

/**
 * VĂN BẢN COPY MỘT ĐƠN WEB (04/11/2026 — chủ: "copy chi tiết đơn bao gồm: STT đơn, tên khách hàng, số điện
 * thoại, nội dung đơn, tổng thu bao nhiêu"). STT nằm ở đầu tên hồ sơ ("WEB2026/000044 Nguyễn anh huy");
 * hồ sơ không có tiền tố đó thì dùng mã HCK. Đơn cũ không đọc được sản phẩm → dùng nguyên ghi chú.
 * + địa chỉ, đơn giá từng SP, phí ship (chủ bổ sung cùng ngày); có giảm giá thì ghi để cộng khớp tổng thu.
 */
export function vanBanCopyDonWeb(d: {
  ma: string;
  ten: string;
  sdt: string;
  diaChi?: string | null;
  tong: number;
  ghiChu?: string | null;
  chiTiet: Pick<DonWeb, "sanPham" | "qua" | "thanhToan" | "diaChi" | "phiShip" | "giam"> | null;
}): string {
  const tien = (n: number) => `${n.toLocaleString("vi-VN")} đ`;
  const m = d.ten.trim().match(/^(WEB\d+\/\d+)\s+(.*)$/i);
  const stt = m ? m[1] : d.ma || "—";
  const ten = m ? m[2] : d.ten.trim();
  const ct = d.chiTiet;
  const sp = ct?.sanPham ?? [];
  const noiDung = sp.length
    ? sp.map((x) => `- ${x.ten} × ${x.sl}${x.gia ? ` | đơn giá ${tien(x.gia)}` : ""}`)
    : [(d.ghiChu ?? "").replace(/^🌐\s*/, "").trim() || "—"];
  const qua = ct?.qua?.trim();
  const diaChi = ct?.diaChi?.trim() || d.diaChi?.trim() || "—";
  // Khách chọn chuyển khoản thì số này không phải COD shipper thu — ghi rõ để khỏi hiểu nhầm.
  const ck = ct?.thanhToan === "bank" ? " (khách chọn chuyển khoản)" : "";
  return [
    `STT đơn: ${stt}`,
    `Khách hàng: ${ten}`,
    `SĐT: ${d.sdt}`,
    `Địa chỉ: ${diaChi}`,
    "Nội dung đơn:",
    ...noiDung,
    ...(qua ? [`- Quà: ${qua}`] : []),
    ...(ct?.giam ? [`Giảm giá: ${tien(ct.giam)}`] : []),
    // Chỉ khi đọc được sản phẩm: đơn cũ không đọc được thì phí ship = 0 không có nghĩa là miễn ship.
    ...(sp.length ? [`Phí ship: ${ct?.phiShip ? tien(ct.phiShip) : "Miễn phí"}`] : []),
    `Tổng thu: ${tien(d.tong)}${ck}`,
  ].join("\n");
}

/** Tổng đơn = Σ (giá × SL) − giảm + ship, không âm. */
export function tinhTongDonWeb(d: Pick<DonWeb, "sanPham" | "giam" | "phiShip">): { tamTinh: number; tong: number } {
  const tamTinh = d.sanPham.reduce((t, x) => t + Math.max(0, x.gia) * Math.max(0, x.sl), 0);
  return { tamTinh, tong: Math.max(0, tamTinh - Math.max(0, d.giam) + Math.max(0, d.phiShip)) };
}

export type ThongKeDoiTac = {
  ma: string;
  soDon: number;
  giaTriWeb: number;
  doanhThuDaGiao: number;
  chuaLen: number;
  dangXuLy: number;
  daGiao: number;
  hoanHuy: number;
};

/**
 * Đơn Nhanh tối thiểu để ghép với đơn web. `webLeadId` = đơn web gốc CRM ghi lúc lên đơn CTV (migration 0112); `webLeadIds` = các đơn web
 * đơn Nhanh này GỘP (migration 0115 — lên đơn tích "Gộp" hoặc admin ghép tay).
 */
export type DonNhanhGhep = {
  id: number;
  trangThai: string;
  tien: number;
  webLeadId?: number | null;
  webLeadIds?: number[] | null;
  /** Phần upsale trong tien — KHÔNG tính cho CTV (16/11/2026). */
  upsale?: number;
};
export type DonWebGhep<D extends DonNhanhGhep = DonNhanhGhep> = {
  leadId?: number;
  maDoiTac: string | null;
  loai: string;
  luc: string;
  tong: number;
  huy?: unknown;
  donNhanh: D[];
};

const huyHoan = (t: string) => t === "huy" || t === "tra_hang";
const coGop = (n: DonNhanhGhep) => (n.webLeadIds?.length ?? 0) > 0;

/**
 * GHÉP ĐƠN WEB CTV ↔ ĐƠN NHANH (10/11/2026 — chủ chốt: chỉ tính ĐƠN ĐẦU lên từ đơn web khách đặt qua link CTV). Xem ghepDonNhanh.
 * Trả Map: vị trí đơn web trong `ds` → đơn Nhanh được tính (không có = chưa lên đơn).
 */
export function ghepDonCtv<D extends DonNhanhGhep>(ds: DonWebGhep<D>[]): Map<number, D> {
  return ghepDonNhanh(ds, (d) => Boolean(d.maDoiTac));
}

/**
 * Luật ghép đơn web ↔ đơn Nhanh cho MỌI đơn web (tab Upsale website, Doanh thu CTV). `chon` lọc thêm đơn web nào được ghép.
 * Khách xin gọi lại / đơn đã huỷ trong CRM luôn bỏ. Theo thứ tự:
 *   ⓪ đơn Nhanh GỘP ghi rõ đơn web này trong `webLeadIds` (16/11/2026 — khách đặt web 2 lần, sale gộp một đơn): NHIỀU đơn web
 *      được ghép cùng một đơn Nhanh; ưu tiên đơn còn hiệu lực;
 *   ① đơn CRM đã ghi đúng đơn web này (`webLeadId`, đơn CTV);
 *   ② còn lại → đơn sớm nhất cùng SĐT sau lúc đặt, chưa thuộc đơn web nào và không phải đơn gộp đã khai danh sách.
 * Đơn ở ⓪ / ① đã thuộc đơn web của nó nên ② không lấy lại (một khách mua lại sau không thổi doanh thu).
 */
export function ghepDonNhanh<D extends DonNhanhGhep>(ds: DonWebGhep<D>[], chon: (d: DonWebGhep<D>) => boolean = () => true): Map<number, D> {
  const kq = new Map<number, D>();
  const daDung = new Set<number>();
  const thuTu = ds.map((d, i) => ({ d, i })).sort((a, b) => a.d.luc.localeCompare(b.d.luc));
  const hopLe = ({ d }: { d: DonWebGhep<D> }) => d.loai !== "callback" && !d.huy && chon(d);
  const chonDon = (cua: D[]) => cua.find((n) => !huyHoan(n.trangThai)) ?? cua[0];
  // Lượt 0: đơn gộp đã khai danh sách đơn web — một đơn Nhanh nhận được nhiều đơn web.
  for (const x of thuTu.filter(hopLe)) {
    const don = x.d.leadId == null ? undefined : chonDon(x.d.donNhanh.filter((n) => n.webLeadIds?.includes(x.d.leadId!)));
    if (don) {
      kq.set(x.i, don);
      daDung.add(don.id);
    }
  }
  // Lượt 1: đơn đã ghi đúng đơn web (CTV) — giữ trước để lượt 2 không lấy mất.
  for (const x of thuTu.filter(hopLe)) {
    if (kq.has(x.i)) continue;
    const don = chonDon(x.d.donNhanh.filter((n) => x.d.leadId != null && n.webLeadId === x.d.leadId && !coGop(n) && !daDung.has(n.id)));
    if (don) {
      kq.set(x.i, don);
      daDung.add(don.id);
    }
  }
  for (const x of thuTu.filter(hopLe)) {
    if (kq.has(x.i)) continue;
    const don = chonDon(x.d.donNhanh.filter((n) => n.webLeadId == null && !coGop(n) && !daDung.has(n.id)));
    if (don) {
      kq.set(x.i, don);
      daDung.add(don.id);
    }
  }
  return kq;
}

/**
 * Phần tiền hàng web (đã trừ upsale) của MỖI đơn web khi một đơn Nhanh gộp nhiều đơn web — chia theo tỷ lệ giá trị đơn web
 * (`tong`), không có giá trị thì chia đều. Đơn không gộp: cả phần web. Trả Map vị trí đơn web → tiền.
 */
export function phanTienWeb<D extends DonNhanhGhep>(ds: DonWebGhep<D>[], ghep: Map<number, D>): Map<number, number> {
  const theoDon = new Map<number, number[]>();
  for (const [i, n] of ghep) theoDon.set(n.id, [...(theoDon.get(n.id) ?? []), i]);
  const ra = new Map<number, number>();
  for (const [, cacI] of theoDon) {
    const n = ghep.get(cacI[0])!;
    const phanWeb = n.tien - Math.min(n.upsale ?? 0, Math.max(0, n.tien));
    const tongGt = cacI.reduce((t, i) => t + Math.max(0, ds[i].tong), 0);
    let conLai = phanWeb;
    cacI.forEach((i, k) => {
      const v = k === cacI.length - 1 ? conLai : Math.round(tongGt > 0 ? (phanWeb * Math.max(0, ds[i].tong)) / tongGt : phanWeb / cacI.length);
      ra.set(i, v);
      conLai -= v;
    });
  }
  return ra;
}

/**
 * THỐNG KÊ THEO ĐỐI TÁC / CTV. Ghép bằng ghepDonNhanh trên MỌI đơn web (đơn gộp chia phần web theo tỷ lệ — phanTienWeb), rồi chỉ đếm
 * đơn có mã đối tác. Doanh thu tính lương = phần hàng web của đơn GIAO THÀNH CÔNG (chủ chốt 10/11/2026), không gồm upsale.
 */
export function thongKeDoiTac(ds: DonWebGhep[]): ThongKeDoiTac[] {
  const theoMa = new Map<string, ThongKeDoiTac>();
  const ghep = ghepDonNhanh(ds);
  const phan = phanTienWeb(ds, ghep);
  ds.forEach((d, i) => {
    if (!d.maDoiTac || d.loai === "callback" || d.huy) return;
    const t = theoMa.get(d.maDoiTac) ?? { ma: d.maDoiTac, soDon: 0, giaTriWeb: 0, doanhThuDaGiao: 0, chuaLen: 0, dangXuLy: 0, daGiao: 0, hoanHuy: 0 };
    theoMa.set(d.maDoiTac, t);
    t.soDon++;
    t.giaTriWeb += d.tong;
    const don = ghep.get(i);
    if (!don) t.chuaLen++;
    else if (don.trangThai === "da_giao") {
      t.daGiao++;
      t.doanhThuDaGiao += phan.get(i) ?? 0;
    } else if (huyHoan(don.trangThai)) t.hoanHuy++;
    else t.dangXuLy++;
  });
  return [...theoMa.values()].sort((a, b) => b.doanhThuDaGiao - a.doanhThuDaGiao || b.soDon - a.soDon || a.ma.localeCompare(b.ma));
}

/** Dòng tổng cuối bảng đối tác. */
export function tongThongKeDoiTac(ds: ThongKeDoiTac[]): ThongKeDoiTac {
  return ds.reduce(
    (t, x) => ({
      ma: "Tổng",
      soDon: t.soDon + x.soDon,
      giaTriWeb: t.giaTriWeb + x.giaTriWeb,
      doanhThuDaGiao: t.doanhThuDaGiao + x.doanhThuDaGiao,
      chuaLen: t.chuaLen + x.chuaLen,
      dangXuLy: t.dangXuLy + x.dangXuLy,
      daGiao: t.daGiao + x.daGiao,
      hoanHuy: t.hoanHuy + x.hoanHuy,
    }),
    { ma: "Tổng", soDon: 0, giaTriWeb: 0, doanhThuDaGiao: 0, chuaLen: 0, dangXuLy: 0, daGiao: 0, hoanHuy: 0 },
  );
}

// ═════════════════════════════════════════════════
// GHI KẾT QUẢ GỌI ĐƠN WEB (12/11/2026 — chủ: "từng đơn cho thêm các note: KNM, Thuê bao, Xác nhận và có bộ lọc để lọc ra các
// đơn khách chưa phản hồi để chăm sóc tiếp"). Lưu ở `source_meta.web_lien_he`; "chưa phản hồi" = lần ghi gần nhất là KNM / Thuê bao.
// ═════════════════════════════════════════════════

export const KQ_LIEN_HE = { knm: "KNM", thue_bao: "Thuê bao", xac_nhan: "Xác nhận" } as const;
export type KqLienHe = keyof typeof KQ_LIEN_HE;
export const laKqLienHe = (v: unknown): v is KqLienHe => typeof v === "string" && v in KQ_LIEN_HE;

/** Màu nhãn kết quả gọi. Để ở file thuần: trang (server) lẫn nút (client) cùng dùng — 21/11/2026 để trong file "use client" làm trang Đơn website lỗi khi có đơn đã ghi liên hệ. */
export const mauLienHe = (kq: KqLienHe) =>
  kq === "xac_nhan"
    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
    : kq === "knm"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      : "bg-orange-500/15 text-orange-700 dark:text-orange-300";

export type LanLienHe = { kq: KqLienHe; luc: string; ten: string | null };
/** `soLan` = số lần gọi không được liên tiếp tính tới lần gần nhất (KNM + Thuê bao), 0 khi đã xác nhận. */
export type LienHeDonWeb = LanLienHe & { soLan: number; lichSu: LanLienHe[] };

const khongDuoc = (k: KqLienHe) => k !== "xac_nhan";

/** Thêm một lần gọi. Giữ 20 lần gần nhất. */
export function themLanLienHe(cu: LienHeDonWeb | null, lan: LanLienHe): LienHeDonWeb {
  const lichSu = [...(cu?.lichSu ?? []), lan].slice(-20);
  let soLan = 0;
  for (let i = lichSu.length - 1; i >= 0 && khongDuoc(lichSu[i].kq); i--) soLan++;
  return { ...lan, soLan, lichSu };
}

/** Đọc lại từ jsonb; dữ liệu lạ → null. */
export function docLienHe(v: unknown): LienHeDonWeb | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!laKqLienHe(o.kq)) return null;
  const lichSu = (Array.isArray(o.lichSu) ? o.lichSu : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && laKqLienHe((x as Record<string, unknown>).kq))
    .map((x) => ({ kq: x.kq as KqLienHe, luc: String(x.luc ?? ""), ten: typeof x.ten === "string" ? x.ten : null }));
  return { kq: o.kq, luc: String(o.luc ?? ""), ten: typeof o.ten === "string" ? o.ten : null, soLan: Number(o.soLan) || 0, lichSu };
}

/** Nhãn ngắn: "KNM lần 2", "Thuê bao", "Xác nhận". */
export function nhanLienHe(l: Pick<LienHeDonWeb, "kq" | "soLan">): string {
  return khongDuoc(l.kq) && l.soLan > 1 ? `${KQ_LIEN_HE[l.kq]} lần ${l.soLan}` : KQ_LIEN_HE[l.kq];
}

export const chuaPhanHoi = (l: LienHeDonWeb | null) => !!l && khongDuoc(l.kq);

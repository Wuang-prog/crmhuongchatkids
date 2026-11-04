import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { mucTieuThang, type User } from "@/db/schema";
import { soLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { phanTram } from "@/lib/nhan-su-ban-hang";
import { cuoiThangVn, dauThangVn } from "@/lib/thang-vn";
import { tinhTienDoThang, type TienDoThang } from "@/lib/muc-tieu";
import { tongDoanhThuSan } from "@/lib/doanh-thu-san";

// ════════════════════════════════════════════════════════════════════════════
// MỤC TIÊU THÁNG + BẢNG SALE trên dashboard (18/09/2026, chủ yêu cầu 7 mục).
//
// 25/09/2026 — ĐỔI SANG TÍNH THEO ĐƠN NHANH (chủ: "Dashboard tính theo đơn Nhanh, không
// cần đặt lại mục tiêu 600tr"). Bản cũ = lead chốt (real_value ĐƠN ĐẦU) + resale_orders,
// bỏ sót đơn khách cũ mua lại mà đội Sale lên thẳng trên Nhanh (T9: 543tr vs 774tr thật).
//
// DOANH THU THÁNG = tiền hàng MỌI đơn Nhanh lên trong tháng, trừ huỷ/hoàn — kể cả đơn
// chưa gán cho ai (tiền là thật dù chưa biết của ai). Cùng số với thẻ "Doanh thu tháng",
// khối Tài chính, tab Sale & CSKH (lib/tien-hang-don.ts).
// BẢNG TỪNG NGƯỜI = số liệu tab Sale & CSKH (lib/so-lieu-ban-hang.ts), gồm CẢ đội Sale chat
// (không có tài khoản CRM — trước đây vắng mặt khỏi bảng). "Mess nhận": Sale = hội thoại
// có thẻ tên có tin khách trong tháng; CSKH = khách được giao chăm trong tháng.
// ════════════════════════════════════════════════════════════════════════════

export type DongSale = {
  id: number;
  name: string;
  nhom: "sale" | "cskh";
  messNhan: number;
  soDon: number;
  /** % đơn / mess nhận; null khi chưa nhận ai. */
  hieuSuat: number | null;
  doanhSo: number;
};

export type TongKetThang = {
  tienDo: TienDoThang;
  /** Tổng đơn Nhanh của tháng + tách theo đội để giải thích con số tổng. */
  donNhanh: { n: number; rev: number };
  /** Đơn sàn Shopee của tháng — cộng vào tiến độ (04/11/2026), không gắn cho sale nào. */
  san: { n: number; rev: number };
  chuaGan: { n: number; rev: number };
  sale: DongSale[];
  saleDoanhSoCaoNhat: DongSale | null;
  saleHieuQuaNhat: DongSale | null;
  mucTieuDatBoi: { ten: string | null; luc: Date } | null;
};

/** Ngưỡng mess nhận tối thiểu để xét "hiệu quả nhất" — 1/1 = 100% là số ảo. */
export const HIEU_QUA_MESS_TOI_THIEU = 10;

export async function docMucTieu(
  projectId: number,
  thang: string,
): Promise<{ doanhThu: number; updatedBy: number | null; updatedAt: Date } | null> {
  const r = await db.query.mucTieuThang.findFirst({
    where: and(eq(mucTieuThang.projectId, projectId), eq(mucTieuThang.thang, thang)),
  });
  return r ? { doanhThu: r.doanhThu, updatedBy: r.updatedBy, updatedAt: r.updatedAt } : null;
}

export async function datMucTieu(v: {
  projectId: number;
  thang: string;
  doanhThu: number;
  userId: number;
}): Promise<void> {
  await db
    .insert(mucTieuThang)
    .values({
      projectId: v.projectId,
      thang: v.thang,
      doanhThu: v.doanhThu,
      updatedBy: v.userId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [mucTieuThang.projectId, mucTieuThang.thang],
      set: { doanhThu: v.doanhThu, updatedBy: v.userId, updatedAt: new Date() },
    });
}

export async function tongKetThang(
  projectId: number,
  thang: string,
  user: User,
  now = Date.now(),
): Promise<TongKetThang | null> {
  const from = dauThangVn(thang);
  const to = cuoiThangVn(thang);
  if (!from || !to) return null;

  const [so, mucTieu, tongSan] = await Promise.all([
    soLieuBanHang(projectId, from, to, user),
    docMucTieu(projectId, thang),
    tongDoanhThuSan(projectId, from, to),
  ]);

  const donNhanh = { n: so.tongDon.soDon, rev: so.tongDon.doanhThu };
  const san = { n: tongSan.soDon, rev: tongSan.doanhThu };
  // 04/11/2026 — chủ: "chỗ nào chưa gồm shopee thì thêm shopee vào".
  const daDat = donNhanh.rev + san.rev;

  const sale: DongSale[] = [
    ...so.sale.map((r) => ({
      id: r.id,
      name: r.ten,
      nhom: "sale" as const,
      messNhan: r.messNhan,
      soDon: r.soDon,
      hieuSuat: r.hieuSuat,
      doanhSo: r.doanhThu,
    })),
    ...so.cskh.map((r) => ({
      id: r.id,
      name: r.ten,
      nhom: "cskh" as const,
      messNhan: r.nhan,
      soDon: r.soDon,
      hieuSuat: phanTram(r.soDon, r.nhan),
      doanhSo: r.doanhThu,
    })),
  ]
    // Chỉ người CÓ hoạt động trong tháng (nhận hoặc bán) — đủ 23 người mà nửa số 0/0/0 là
    // bảng toàn số 0.
    .filter((r) => r.messNhan > 0 || r.soDon > 0)
    .sort((a, b) => b.doanhSo - a.doanhSo || b.soDon - a.soDon);
  const daGan = sale.reduce(
    (t, r) => ({ n: t.n + r.soDon, rev: t.rev + r.doanhSo }),
    { n: 0, rev: 0 },
  );
  const chuaGan = { n: donNhanh.n - daGan.n, rev: donNhanh.rev - daGan.rev };

  const saleDoanhSoCaoNhat = sale.find((s) => s.doanhSo > 0) ?? null;
  const saleHieuQuaNhat =
    [...sale]
      .filter((s) => s.hieuSuat !== null && s.messNhan >= HIEU_QUA_MESS_TOI_THIEU)
      .sort((a, b) => (b.hieuSuat ?? 0) - (a.hieuSuat ?? 0) || b.doanhSo - a.doanhSo)[0] ??
    null;

  let mucTieuDatBoi: TongKetThang["mucTieuDatBoi"] = null;
  if (mucTieu) {
    let ten: string | null = null;
    if (mucTieu.updatedBy) {
      const u = await db.query.users.findFirst({
        where: (t, { eq: e }) => e(t.id, mucTieu.updatedBy!),
        columns: { displayName: true },
      });
      ten = u?.displayName ?? null;
    }
    mucTieuDatBoi = { ten, luc: mucTieu.updatedAt };
  }

  return {
    san,
    tienDo: tinhTienDoThang({ thang, daDat, mucTieu: mucTieu?.doanhThu ?? null, now }),
    donNhanh,
    chuaGan,
    sale,
    saleDoanhSoCaoNhat,
    saleHieuQuaNhat,
    mucTieuDatBoi,
  };
}

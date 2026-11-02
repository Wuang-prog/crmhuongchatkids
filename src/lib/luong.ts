import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { soLieuTheoTaiKhoan } from "@/lib/thuong-db";
import { doanhThuTheoNguon } from "@/lib/doanh-thu-nguon";
import { tongDoanhThuSan } from "@/lib/doanh-thu-san";
import { kyThanhNgay, tongChiPhiKy } from "@/lib/chi-phi";
import { khoaNguon, type ThanhPhan } from "@/lib/luong-thuan";

// ════════════════════════════════════════════════════════════════════════════
// BẢNG LƯƠNG — phần CSDL (02/11/2026). Công thức thuần ở lib/luong-thuan.ts. Số tự động lấy CÙNG NGUỒN các
// báo cáo sẵn có (không định nghĩa doanh thu mới):
//   · doanh thu của tài khoản = soLieuTheoTaiKhoan (tab Sale & CSKH / Thưởng): đơn tạo trong tháng, TRỪ huỷ / hoàn;
//   · doanh thu nguồn (Web, TLsale…) = doanhThuTheoNguon (Báo cáo tổng thể);
//   · đơn vận chuyển = đơn ĐÃ ĐÓNG GÓI trong tháng (giờ packedAt của Nhanh), trừ đơn huỷ trước khi giao hãng;
//     "Tự Vận Chuyển" = đơn nội, hãng khác = đơn tỉnh; đơn chưa có hãng KHÔNG tính (báo riêng);
//   · sàn = doanh thu đơn sàn giao thành công (tongDoanhThuSan) − ads Shopee nhập ở Marketing · chi phí;
//   · ads = Meta (số nhập tay nếu có, không thì số API — chưa thuế) + TikTok + Web + ads khác; KHÔNG gồm ads Shopee, KOL;
//   · liệu trình = (tổng thùng Lotte TP00017 / -2 / -3 bán có tiền) ÷ 3, làm tròn xuống;
//   · lợi nhuận nguồn: CRM chưa tính được → nhập tay.
// Trang /luong: admin + kế toán.
// ════════════════════════════════════════════════════════════════════════════

export type NhanSuLuong = {
  id: number;
  ten: string;
  viTri: string;
  userId: number | null;
  tenTaiKhoan: string | null;
  projectIds: number[];
  congThuc: ThanhPhan[];
  thuTu: number;
  active: boolean;
  ghiChu: string | null;
};

export async function dsNhanSuLuong(): Promise<NhanSuLuong[]> {
  const r = await db.execute<{
    id: number;
    ten: string;
    vi_tri: string;
    user_id: number | null;
    ten_tk: string | null;
    project_ids: number[];
    cong_thuc: ThanhPhan[];
    thu_tu: number;
    active: boolean;
    ghi_chu: string | null;
  }>(sql`
    select l.id, l.ten, l.vi_tri, l.user_id, u.display_name as ten_tk, l.project_ids, l.cong_thuc, l.thu_tu, l.active, l.ghi_chu
    from luong_nhan_su l left join users u on u.id = l.user_id
    order by l.active desc, l.thu_tu, l.id`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    ten: x.ten,
    viTri: x.vi_tri,
    userId: x.user_id == null ? null : Number(x.user_id),
    tenTaiKhoan: x.ten_tk,
    projectIds: (x.project_ids ?? []).map(Number),
    congThuc: Array.isArray(x.cong_thuc) ? x.cong_thuc : [],
    thuTu: Number(x.thu_tu),
    active: Boolean(x.active),
    ghiChu: x.ghi_chu,
  }));
}

export async function nhapCuaThang(thang: string): Promise<Map<number, Record<string, unknown>>> {
  const r = await db.execute<{ nhan_su_id: number; nhap: Record<string, unknown> }>(sql`
    select nhan_su_id, nhap from luong_thang where thang = ${thang}`);
  return new Map(r.rows.map((x) => [Number(x.nhan_su_id), x.nhap ?? {}]));
}

/** Mã đơn Nhanh đã giao cho hãng (đã đóng gói trở đi, kể cả hoàn) — cùng danh sách lib/kho-crm.ts + hoàn. */
const MA_DA_GUI = "(40,43,73,59,60,61,71,74,72,58)";
const LOTTE_THUNG = ["TP00017", "TP00017-2", "TP00017-3"];

type SoJob = {
  dtTaiKhoan: Map<number, number>;
  lotteTaiKhoan: Map<number, number>;
  dtNguon: Map<string, number>;
  dtSan: number;
  adsSan: number;
  ads: number;
  adsThieu: boolean;
};

async function soCuaJob(projectId: number, from: Date, to: Date, lotteIds: number[]): Promise<SoJob> {
  const admin = { role: "admin" as const };
  const { tu, den } = kyThanhNgay(from, to);
  const [tk, nguon, san, cp] = await Promise.all([
    soLieuTheoTaiKhoan(projectId, from, to, admin, lotteIds),
    doanhThuTheoNguon(projectId, { from, to }, { from, to }, admin),
    tongDoanhThuSan(projectId, from, to),
    tongChiPhiKy(projectId, tu, den),
  ]);
  const dtTaiKhoan = new Map<number, number>();
  const lotteTaiKhoan = new Map<number, number>();
  for (const [uid, x] of tk) {
    dtTaiKhoan.set(uid, x.doanhThu);
    const sl = lotteIds.reduce((s, id) => s + (x.slSp?.[String(id)] ?? 0), 0);
    if (sl) lotteTaiKhoan.set(uid, sl);
  }
  const dtNguon = new Map<string, number>();
  for (const n of nguon) dtNguon.set(khoaNguon(n.nguon), (dtNguon.get(khoaNguon(n.nguon)) ?? 0) + n.doanhThu);
  const l = cp.tong.theoLoai;
  const metaTay = (l.ads_meta ?? 0) > 0;
  const meta = metaTay ? (l.ads_meta ?? 0) : (cp.tong.adsMeta ?? 0);
  return {
    dtTaiKhoan,
    lotteTaiKhoan,
    dtNguon,
    dtSan: san.tienThanhCong,
    adsSan: l.ads_shopee ?? 0,
    ads: meta + (l.ads_tiktok ?? 0) + (l.ads_web ?? 0) + (l.ads ?? 0),
    adsThieu: !metaTay && cp.tong.adsMeta == null,
  };
}

async function donVanChuyen(projectIds: number[], from: Date, to: Date): Promise<{ noi: number; tinh: number; chuaRo: number; san: number }> {
  const ids = sql.raw(`(${projectIds.length ? projectIds.map(Number).join(",") : "0"})`);
  const ma = sql.raw(MA_DA_GUI);
  const lucDong = (cot: string, du: string) =>
    sql.raw(`coalesce(to_timestamp(nullif(nullif(${cot}->'info'->>'packedAt', ''), '0')::bigint), ${du})`);
  const [a, b] = await Promise.all([
    db.execute<{ k: string; n: number }>(sql`
      select case when coalesce(nullif(btrim(s.carrier), ''), s.raw_response->'carrier'->>'name') is null then 'chua_ro'
                  when coalesce(s.carrier, s.raw_response->'carrier'->>'name') ilike '%tự vận%' then 'noi' else 'tinh' end as k,
             count(*)::int as n
      from shipping_orders s
      where s.project_id in ${ids} and s.is_mock = false and s.nhanh_order_id is not null
        and s.nhanh_trang_thai in ${ma}
        and ${lucDong("s.raw_response", "s.created_at")} between ${from} and ${to}
      group by 1`),
    db.execute<{ n: number }>(sql`
      select count(*)::int as n from don_san d
      where d.project_id in ${ids} and d.trang_thai_nhanh in ${ma}
        and ${lucDong("d.raw", "d.tao_luc")} between ${from} and ${to}`),
  ]);
  const g = Object.fromEntries(a.rows.map((x) => [x.k, Number(x.n)]));
  return { noi: g.noi ?? 0, tinh: g.tinh ?? 0, chuaRo: g.chua_ro ?? 0, san: Number(b.rows[0]?.n ?? 0) };
}

export type SoTuDong = { so: Record<string, number>; ghiChu: string[] };

/** Số tự động từng nhân sự trong tháng. */
export async function soTuDongThang(ds: NhanSuLuong[], from: Date, to: Date): Promise<Map<number, SoTuDong>> {
  const lotte = await db.execute<{ nhanh_id: number }>(sql`
    select distinct nhanh_id from nhanh_products where code in (${sql.join(LOTTE_THUNG.map((c) => sql`${c}`), sql`, `)})`);
  const lotteIds = lotte.rows.map((x) => Number(x.nhanh_id));
  const jobs = [...new Set(ds.flatMap((n) => n.projectIds))];
  const soJob = new Map(await Promise.all(jobs.map(async (p) => [p, await soCuaJob(p, from, to, lotteIds)] as const)));
  const canDon = ds.some((n) => n.congThuc.some((t) => t.loai === "don_van_chuyen"));
  const cacheDon = new Map<string, Awaited<ReturnType<typeof donVanChuyen>>>();
  const ra = new Map<number, SoTuDong>();
  for (const n of ds) {
    const so: Record<string, number> = {};
    const ghiChu: string[] = [];
    const js = n.projectIds.map((p) => soJob.get(p)).filter((x): x is SoJob => Boolean(x));
    const cong = (f: (j: SoJob) => number) => js.reduce((s, j) => s + f(j), 0);
    for (const t of n.congThuc) {
      if (t.loai === "pt_doanh_thu" || t.loai === "lieu_trinh") {
        if (n.userId == null) {
          ghiChu.push("Chưa gắn tài khoản CRM — doanh thu / liệu trình phải nhập tay.");
          continue;
        }
        so.dt = cong((j) => j.dtTaiKhoan.get(n.userId!) ?? 0);
        so.lieuTrinh = Math.floor(cong((j) => j.lotteTaiKhoan.get(n.userId!) ?? 0) / 3);
      } else if (t.loai === "pt_doanh_thu_nguon") {
        so[khoaNguon(t.nguon)] = cong((j) => j.dtNguon.get(khoaNguon(t.nguon)) ?? 0);
      } else if (t.loai === "pt_san") {
        so.dtSan = cong((j) => j.dtSan);
        so.adsSan = cong((j) => j.adsSan);
      } else if (t.loai === "pt_ads") {
        so.ads = cong((j) => j.ads);
        if (js.some((j) => j.adsThieu)) ghiChu.push("Không lấy được chi tiêu Meta của một job — số ads có thể thiếu.");
      } else if (t.loai === "don_van_chuyen" && canDon) {
        const k = [...n.projectIds].sort().join(",");
        if (!cacheDon.has(k)) cacheDon.set(k, await donVanChuyen(n.projectIds, from, to));
        const d = cacheDon.get(k)!;
        so.donNoi = d.noi;
        so.donTinh = d.tinh;
        so.donSan = d.san;
        if (d.chuaRo) ghiChu.push(`${d.chuaRo} đơn đã đóng gói nhưng chưa có hãng vận chuyển — chưa tính (nhập tay nếu cần).`);
      }
    }
    ra.set(n.id, { so, ghiChu });
  }
  return ra;
}

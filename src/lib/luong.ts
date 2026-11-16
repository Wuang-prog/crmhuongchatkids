import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { soLieuTheoTaiKhoan } from "@/lib/thuong-db";
import { doanhThuTheoNguon } from "@/lib/doanh-thu-nguon";
import { tongDoanhThuSan } from "@/lib/doanh-thu-san";
import { docGiaVonPhanTram, kyThanhNgay, tongChiPhiKy } from "@/lib/chi-phi";
import { NGUON_SQL } from "@/lib/doanh-thu-nguon";
import { khoaCuaHang } from "@/lib/nhanh-cred";
import { dongSpSql, maDongSql, slDongSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { chiaNhapTheoNgay, congThucTheoNgay, khoaGiaVonNguon, khoaNguon, tinhLuong, type ThanhPhan } from "@/lib/luong-thuan";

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
//   · lợi nhuận nguồn (chủ 02/11/2026) = doanh thu nguồn − giá vốn đơn nguồn đó − lương (các phần lương khác
//     của chính người này) − chi phí nhập tay nếu có; nhập tay "lợi nhuận" thì đè cả số.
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
  /** Upsale từng tài khoản (shipping_orders.upsale_by, 16/11/2026). */
  upsaleTaiKhoan: Map<number, number>;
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
  // Upsale từng người (16/11/2026): đơn lên trong tháng, trừ huỷ / hoàn, không vượt tiền hàng đơn.
  const upR = await db.execute<{ uid: number; tien: string }>(sql`
    select s.upsale_by as uid, sum(least(s.tien_upsale, greatest(${tienHangDonSql("s")}, 0)))::bigint::text as tien
    from shipping_orders s
    where s.project_id = ${projectId} and s.tien_upsale > 0 and s.upsale_by is not null
      and s.nhanh_order_id is not null and s.is_mock = false and s.status not in ('huy', 'tra_hang')
      and s.created_at between ${from} and ${to}
    group by 1`);
  const upsaleTaiKhoan = new Map(upR.rows.map((x) => [Number(x.uid), Number(x.tien) || 0]));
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
    upsaleTaiKhoan,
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

/**
 * Giá vốn các đơn một nguồn trong tháng (cùng luật đơn tính doanh thu: lên trong tháng, trừ huỷ / hoàn).
 * Cùng cách tab Sàn (doanh-thu-san.ts): job đã khai % giá vốn → tiền hàng × %; không thì Σ SL × giá vốn SP
 * (giá admin sửa tay thắng giá Nhanh). `thieu` = số đơn có dòng SP chưa có giá vốn.
 */
async function giaVonNguon(projectId: number, from: Date, to: Date, nguon: string): Promise<{ giaVon: number; thieu: number }> {
  const [khoa, phanTram] = await Promise.all([khoaCuaHang(projectId), docGiaVonPhanTram(projectId)]);
  const dieuKien = sql`s.project_id = ${projectId} and s.nhanh_order_id is not null and s.is_mock = false
    and s.created_at >= ${from} and s.created_at <= ${to} and s.status::text not in ('huy', 'tra_hang')
    and lower(${NGUON_SQL}) = ${nguon.trim().toLowerCase()}`;
  if (phanTram != null) {
    const r = await db.execute<{ dt: string | null }>(sql`select sum(${tienHangDonSql("s")}) as dt from shipping_orders s where ${dieuKien}`);
    return { giaVon: Math.round((Number(r.rows[0]?.dt ?? 0) * phanTram) / 100), thieu: 0 };
  }
  const r = await db.execute<{ gv: string | null; thieu: number }>(sql`
    with dong as (
      select s.id, ${slDongSql("p")} as sl,
             coalesce(g.gia_von,
               -- Bình quân chỉ áp cho đơn từ ngày bắt đầu; đơn cũ giữ giá cũ để số các tháng trước không đổi.
               case when s.created_at >= (bq.tu::timestamp at time zone 'Asia/Ho_Chi_Minh') then bq.gia end,
               case when np.raw->'prices'->>'avgCost' ~ '^[0-9]+([.][0-9]+)?$' then nullif((np.raw->'prices'->>'avgCost')::numeric, 0) end,
               case when np.raw->'prices'->>'import' ~ '^[0-9]+([.][0-9]+)?$' then nullif((np.raw->'prices'->>'import')::numeric, 0) end) as gia
      from shipping_orders s
      cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
      left join nhanh_products np on np.business_id = ${khoa ?? ""} and np.nhanh_id::text = ${maDongSql("p")}
      left join gia_von_sua g on g.business_id = np.business_id and g.nhanh_id = np.nhanh_id
      left join kho_gia_von_bq bq on bq.khoa = np.business_id and bq.nhanh_id = np.nhanh_id
      where ${dieuKien}
    )
    select sum(sl * coalesce(gia, 0)) as gv, (count(distinct id) filter (where gia is null and sl > 0))::int as thieu from dong`);
  return { giaVon: Math.round(Number(r.rows[0]?.gv ?? 0)), thieu: Number(r.rows[0]?.thieu ?? 0) };
}

export type SoTuDong = { so: Record<string, number>; ghiChu: string[] };

/** Số tự động từng nhân sự trong tháng. */
export async function soTuDongThang(ds: NhanSuLuong[], from: Date, to: Date, opts: { khongLamTron?: boolean } = {}): Promise<Map<number, SoTuDong>> {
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
        // Theo ngày: không làm tròn (cộng các ngày lại mới ra số liệu trình của tháng).
        const thung = cong((j) => j.lotteTaiKhoan.get(n.userId!) ?? 0);
        so.lieuTrinh = opts.khongLamTron ? thung / 3 : Math.floor(thung / 3);
      } else if (t.loai === "pt_upsale") {
        if (n.userId == null) {
          ghiChu.push("Chưa gắn tài khoản CRM — doanh thu upsale phải nhập tay.");
          continue;
        }
        so.upsale = cong((j) => j.upsaleTaiKhoan.get(n.userId!) ?? 0);
      } else if (t.loai === "pt_doanh_thu_nguon") {
        so[khoaNguon(t.nguon)] = cong((j) => j.dtNguon.get(khoaNguon(t.nguon)) ?? 0);
      } else if (t.loai === "pt_loi_nhuan_nguon") {
        so[khoaNguon(t.nguon)] = cong((j) => j.dtNguon.get(khoaNguon(t.nguon)) ?? 0);
        const gv = await Promise.all(n.projectIds.map((p) => giaVonNguon(p, from, to, t.nguon)));
        so[khoaGiaVonNguon(t.nguon)] = gv.reduce((s, x) => s + x.giaVon, 0);
        const thieu = gv.reduce((s, x) => s + x.thieu, 0);
        if (thieu) ghiChu.push(`${thieu} đơn nguồn ${t.nguon} có sản phẩm chưa có giá vốn (tính 0) — sửa giá vốn ở tab Kho hoặc nhập đè.`);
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

// ────────────────────────────────────────────────────────────────────────────
// CHI PHÍ LƯƠNG THEO NGÀY (02/11/2026 — chủ: "chi phí lương theo ngày để tính toán được mỗi ngày tôi cần
// phải trả bao tiền lương"). Mỗi ngày = lương cứng ÷ số ngày của tháng + phần biến đổi tính trên SỐ CỦA
// CHÍNH NGÀY ĐÓ (doanh thu, đơn đóng gói, ads… cùng nguồn bảng tháng); số nhập tay cả tháng (số bài, chi
// phí, thưởng / trừ khác, số sửa đè) chia đều theo ngày. Cộng các ngày ≈ lương tháng.
// ────────────────────────────────────────────────────────────────────────────

export type LuongNgay = { ngay: string; tong: number; theoNguoi: Record<number, number> };

export async function luongTheoNgay(ds: NhanSuLuong[], thang: string, nhap: Map<number, Record<string, unknown>>, denNgay: string): Promise<LuongNgay[]> {
  const [y, m] = thang.split("-").map(Number);
  const soNgayThang = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ngays: string[] = [];
  for (let d = 1; d <= soNgayThang; d++) {
    const ngay = `${thang}-${String(d).padStart(2, "0")}`;
    if (ngay <= denNgay) ngays.push(ngay);
  }
  const ra: LuongNgay[] = [];
  // 3 ngày một lượt — đỡ dồn truy vấn (mỗi ngày ~10 truy vấn / job).
  for (let i = 0; i < ngays.length; i += 3) {
    const lo = await Promise.all(
      ngays.slice(i, i + 3).map(async (ngay) => {
        const from = new Date(`${ngay}T00:00:00+07:00`);
        const to = new Date(from.getTime() + 86_400_000 - 1);
        const td = await soTuDongThang(ds, from, to, { khongLamTron: true });
        const theoNguoi: Record<number, number> = {};
        let tong = 0;
        for (const n of ds) {
          const kq = tinhLuong(congThucTheoNgay(n.congThuc, soNgayThang), td.get(n.id)?.so ?? {}, chiaNhapTheoNgay(nhap.get(n.id) ?? {}, soNgayThang));
          theoNguoi[n.id] = kq.tong;
          tong += kq.tong;
        }
        return { ngay, tong, theoNguoi };
      }),
    );
    ra.push(...lo);
  }
  return ra;
}

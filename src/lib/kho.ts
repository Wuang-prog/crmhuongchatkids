import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanhProducts } from "@/db/schema";
import { postV3 } from "@/lib/nhanh";
import { cacJobDungNhanh, layCauHinhNhanh } from "@/lib/nhanh-cred";
import { dongSpSql, maDongSql, slDongSql } from "@/lib/tien-hang-don";
import { docGiaVon, docTonKho, type TonKho } from "@/lib/kho-thuan";
import { ghiDonGiaoMoi, ghiPhieuVaoSo, layMocKho, soLieuKhoCrm, type MocKho } from "@/lib/kho-crm";
import { giaVonBinhQuan, giaVonSuaCuaHang, type GiaVonBq, type GiaVonSua } from "@/lib/gia-von";

// ════════════════════════════════════════════════════════════════════════════
// TAB KHO (19/10/2026 — chủ: "thêm cho tôi tab Kho trong CRM tương tự với kho trên Nhanh").
// CHỈ ĐỌC Nhanh, không tạo/sửa gì bên Nhanh.
//   · TỒN KHO: danh mục `nhanh_products` (cron sync-nhanh-products 15 phút) — số cấp KHO của
//     job (inventory.depots[]): tồn / đang giao / tạm giữ / lỗi / đang chuyển / có thể bán, giá
//     vốn bình quân; + bán 30 ngày (đơn Nhanh trong CRM + đơn sàn `don_san`, mọi job chung cửa hàng).
//   · XUẤT NHẬP KHO: Nhanh v3 `bill/list`. Đo 19/10/2026: API chỉ trả PHIẾU LÀM TAY trên Nhanh
//     (nhập hàng hoàn, nhập NCC, chuyển kho…) — phiếu xuất của đơn hàng KHÔNG có (lọc type=2,
//     modes=[1] ra 0); bộ lọc fromDate/toDate cũng ra 0 → gọi không lọc (Nhanh mặc định 31 ngày
//     gần nhất), lọc ngày phía CRM. Cache 5 phút / cửa hàng.
// ════════════════════════════════════════════════════════════════════════════

/** Kho cửa hàng chung (như lib/nhanh-product-sync.ts DEPOT_CHUNG). */
const DEPOT_CHUNG = 216221;

export type DongTon = TonKho & {
  id: number;
  nhanhId: number;
  code: string | null;
  name: string;
  giaBan: number | null;
  /** Giá vốn đang dùng: admin sửa tay (lib/gia-von.ts) nếu có, không thì giá vốn Nhanh. */
  giaVon: number;
  /** Giá vốn Nhanh gốc (prices.avgCost → import). */
  giaVonNhanh: number;
  /** Có giá vốn admin sửa tay. */
  giaVonSua: GiaVonSua | null;
  /** Bình quân từ tồn đầu + phiếu nhập CRM (05/11/2026). */
  giaVonBq: GiaVonBq | null;
  ban30: number;
  /** Chỉ khi cửa hàng có mốc tồn CRM (lib/kho-crm.ts): nhập từ mốc · đã giao thành công từ mốc. */
  nhapMoc?: number;
  daGiaoMoc?: number;
};

export type CuaHangJob = { khoa: string; depotId: number | null; cred: Parameters<typeof postV3>[2] };

export async function cuaHangCuaJob(projectId: number): Promise<CuaHangJob | null> {
  const c = await layCauHinhNhanh(projectId);
  if (!c) return null;
  return {
    khoa: c.dungChung ? "" : c.businessId,
    depotId: c.depotId ?? (c.dungChung ? DEPOT_CHUNG : null),
    cred: c.dungChung ? undefined : { appId: c.appId, businessId: c.businessId, token: c.token },
  };
}

/** Mọi job dùng cùng cửa hàng Nhanh (HCMAB + HC3DO chung một cửa hàng) — để đếm hàng đã bán. */
export async function jobCungCuaHang(khoa: string): Promise<number[]> {
  const ds = await cacJobDungNhanh();
  return ds.filter((j) => (j.cauHinh.dungChung ? "" : j.cauHinh.businessId) === khoa).map((j) => j.projectId);
}

/**
 * Đồng bộ sổ tồn CRM của một cửa hàng (nếu có mốc): ghi đơn mới giao thành công + phiếu Nhanh lập
 * sau mốc. Gọi khi mở tab Kho và từ cron sync-nhanh-products (15 phút).
 */
export async function dongBoKhoCuaHang(ch: CuaHangJob, jobIds: number[]): Promise<MocKho | null> {
  const moc = await layMocKho(ch.khoa);
  if (!moc) return null;
  await ghiDonGiaoMoi(ch.khoa, jobIds);
  const p = await phieuKhoCuaHang(ch);
  if (!p.loi) await ghiPhieuVaoSo(ch.khoa, moc.mocLuc, p.ds);
  return moc;
}

/** Cron: đồng bộ sổ tồn CRM mọi cửa hàng đã reset. */
export async function dongBoKhoMoiCuaHang(): Promise<number> {
  const daLam = new Set<string>();
  for (const j of await cacJobDungNhanh()) {
    const ch = await cuaHangCuaJob(j.projectId);
    if (!ch || daLam.has(ch.khoa)) continue;
    daLam.add(ch.khoa);
    await dongBoKhoCuaHang(ch, await jobCungCuaHang(ch.khoa));
  }
  return daLam.size;
}

export async function tonKhoJob(projectId: number): Promise<{ ds: DongTon[]; depotId: number | null; capNhat: string | null; moc: MocKho | null } | null> {
  const ch = await cuaHangCuaJob(projectId);
  if (!ch) return null;
  const jobIds = await jobCungCuaHang(ch.khoa);
  const moc = await dongBoKhoCuaHang(ch, jobIds).catch((e) => {
    console.error("[kho] đồng bộ sổ tồn CRM lỗi:", e);
    return null;
  });
  const crm = moc ? await soLieuKhoCrm(ch.khoa, jobIds, moc.mocLuc) : null;
  const [sp, ban, gvSua, gvBq] = await Promise.all([
    db
      .select({
        id: nhanhProducts.id,
        nhanhId: nhanhProducts.nhanhId,
        code: nhanhProducts.code,
        name: nhanhProducts.name,
        price: nhanhProducts.price,
        raw: nhanhProducts.raw,
        syncedAt: nhanhProducts.syncedAt,
      })
      .from(nhanhProducts)
      .where(and(eq(nhanhProducts.businessId, ch.khoa), eq(nhanhProducts.active, true))),
    jobIds.length
      ? db.execute<{ id: string; sl: string }>(sql`
          select id, sum(sl) as sl from (
            select ${maDongSql("p")} as id, ${slDongSql("p")} as sl
            from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p
            where s.project_id in ${sql.raw(`(${jobIds.join(",")})`)} and s.is_mock = false
              and s.status not in ('huy', 'tra_hang') and s.created_at >= now() - interval '30 days'
            union all
            select p->>'id', coalesce((p->>'sl')::numeric, 0)
            from don_san d, jsonb_array_elements(d.san_pham) p
            where d.project_id in ${sql.raw(`(${jobIds.join(",")})`)}
              and d.trang_thai not in ('huy', 'tra_hang') and d.tao_luc >= now() - interval '30 days'
          ) x where id is not null group by id`)
      : Promise.resolve({ rows: [] as { id: string; sl: string }[] }),
    giaVonSuaCuaHang(ch.khoa),
    giaVonBinhQuan(ch.khoa),
  ]);
  const banTheo = new Map(ban.rows.map((r) => [String(r.id), Number(r.sl) || 0]));
  let capNhat: Date | null = null;
  const ds = sp.map((r) => {
    if (!capNhat || r.syncedAt > capNhat) capNhat = r.syncedAt;
    return {
      id: r.id,
      nhanhId: r.nhanhId,
      code: r.code,
      name: r.name,
      giaBan: r.price == null ? null : Number(r.price),
      giaVon: gvSua.get(r.nhanhId)?.giaVon ?? gvBq.get(r.nhanhId)?.gia ?? docGiaVon(r.raw),
      giaVonNhanh: docGiaVon(r.raw),
      giaVonSua: gvSua.get(r.nhanhId) ?? null,
      giaVonBq: gvBq.get(r.nhanhId) ?? null,
      ban30: banTheo.get(String(r.nhanhId)) ?? 0,
      ...tonDong(r.nhanhId, r.raw),
    };
  });
  return { ds, depotId: ch.depotId, capNhat: capNhat ? (capNhat as Date).toISOString() : null, moc };

  /** Có mốc → tồn CRM (nhập − đã giao; có thể bán = tồn − đang xử lý); không → số Nhanh. */
  function tonDong(nhanhId: number, raw: unknown): TonKho & { nhapMoc?: number; daGiaoMoc?: number } {
    if (!crm) return docTonKho(raw, ch!.depotId);
    const x = crm.get(String(nhanhId)) ?? { nhap: 0, daGiao: 0, dangXuLy: 0 };
    const ton = x.nhap - x.daGiao;
    return { ton, dangGiao: x.dangXuLy, tamGiu: 0, loi: 0, dangChuyen: 0, coTheBan: ton - x.dangXuLy, nhapMoc: x.nhap, daGiaoMoc: x.daGiao };
  }
}

export type PhieuKho = {
  id: number;
  /** Đơn Nhanh của phiếu (0 = phiếu làm tay). */
  orderId: number;
  ngay: string;
  luc: string | null;
  type: number;
  mode: number;
  depotId: number;
  nguoiTao: string | null;
  doiTac: string | null;
  ghiChu: string | null;
  tien: number;
  sanPham: { id: number; code: string | null; name: string; sl: number; gia: number; tien: number }[];
};

type BillRaw = {
  id?: number;
  orderId?: number;
  date?: string;
  type?: number;
  mode?: number;
  depotId?: number;
  created?: { name?: string; createdAt?: number };
  customer?: { name?: string };
  supplier?: { id?: number; name?: string };
  description?: string;
  payment?: { amount?: number };
  products?: { id?: number; code?: string; name?: string; quantity?: number; price?: number; amount?: number }[];
};

const cachePhieu = new Map<string, { at: number; ds: PhieuKho[]; loi?: string }>();

/** Phiếu xuất nhập kho Nhanh (31 ngày gần nhất — giới hạn của Nhanh), mới nhất trước. */
export async function phieuKhoJob(projectId: number): Promise<{ ds: PhieuKho[]; loi?: string } | null> {
  const ch = await cuaHangCuaJob(projectId);
  if (!ch) return null;
  return phieuKhoCuaHang(ch);
}

async function phieuKhoCuaHang(ch: CuaHangJob): Promise<{ ds: PhieuKho[]; loi?: string }> {
  const c = cachePhieu.get(ch.khoa);
  if (c && Date.now() - c.at < 5 * 60_000) return c;
  const ds: PhieuKho[] = [];
  let loi: string | undefined;
  let next: unknown;
  try {
    // Chặn 10 trang × 100 phiếu để một ngày Nhanh đổi con trỏ cũng không quay vô hạn.
    for (let i = 0; i < 10; i++) {
      const j = (await postV3("/bill/list", { paginator: { size: 100, ...(next ? { next } : {}) } }, ch.cred)) as {
        code?: number;
        messages?: unknown;
        data?: BillRaw[];
        paginator?: { next?: unknown };
      } | null;
      if (!j || j.code !== 1) {
        loi = `Nhanh không trả phiếu kho (${JSON.stringify(j?.messages ?? "không phản hồi").slice(0, 160)})`;
        break;
      }
      for (const b of j.data ?? []) {
        if (ch.depotId && b.depotId && b.depotId !== ch.depotId) continue;
        ds.push({
          id: Number(b.id),
          orderId: Number(b.orderId) || 0,
          ngay: String(b.date ?? ""),
          luc: b.created?.createdAt ? new Date(b.created.createdAt * 1000).toISOString() : null,
          type: Number(b.type) || 0,
          mode: Number(b.mode) || 0,
          depotId: Number(b.depotId) || 0,
          nguoiTao: b.created?.name || null,
          doiTac: b.supplier?.name || b.customer?.name || null,
          ghiChu: b.description?.trim() || null,
          tien: Number(b.payment?.amount) || 0,
          sanPham: (b.products ?? []).map((p) => ({
            id: Number(p.id) || 0,
            code: p.code || null,
            name: p.name || "?",
            sl: Number(p.quantity) || 0,
            gia: Number(p.price) || 0,
            tien: Number(p.amount) || 0,
          })),
        });
      }
      next = j.paginator?.next;
      if (!next || !(j.data ?? []).length) break;
    }
  } catch (e) {
    loi = `Không gọi được Nhanh: ${e instanceof Error ? e.message : String(e)}`;
  }
  ds.sort((a, b) => b.ngay.localeCompare(a.ngay) || b.id - a.id);
  const kq = { at: Date.now(), ds, loi };
  if (!loi) cachePhieu.set(ch.khoa, kq);
  return kq;
}

export type TongKho = { soMa: number; tongTon: number; tongCoTheBan: number; giaTriTon: number; soMaHet: number; soMaSapHet: number };

/** Tổng hợp tồn của một job (cùng cách tính tab Kho: tồn CRM nếu đã reset, không thì số Nhanh). */
export async function tongKhoJob(projectId: number): Promise<TongKho | null> {
  const kq = await tonKhoJob(projectId);
  if (!kq) return null;
  let tongTon = 0;
  let tongCoTheBan = 0;
  let giaTriTon = 0;
  let soMaHet = 0;
  let soMaSapHet = 0;
  for (const r of kq.ds) {
    tongTon += r.ton;
    tongCoTheBan += r.coTheBan;
    giaTriTon += Math.max(0, r.ton) * r.giaVon;
    if (r.coTheBan <= 0) soMaHet++;
    else if (r.coTheBan < 10) soMaSapHet++;
  }
  return { soMa: kq.ds.length, tongTon, tongCoTheBan, giaTriTon: Math.round(giaTriTon), soMaHet, soMaSapHet };
}

/** ẢNH TỒN KHO HẰNG NGÀY (28/10/2026, migration 0089) — cron sync-nhanh-products, ghi đè dòng của ngày. */
export async function chupTonKhoMoiCuaHang(): Promise<number> {
  const daLam = new Set<string>();
  for (const j of await cacJobDungNhanh()) {
    const ch = await cuaHangCuaJob(j.projectId);
    if (!ch || daLam.has(ch.khoa)) continue;
    daLam.add(ch.khoa);
    const t = await tongKhoJob(j.projectId);
    if (!t) continue;
    await db.execute(sql`
      insert into ton_kho_chup (khoa, ngay, so_ma, tong_ton, tong_co_the_ban, gia_tri_ton, so_ma_het, so_ma_sap_het, luc)
      values (${ch.khoa}, (now() at time zone 'Asia/Ho_Chi_Minh')::date, ${t.soMa}, ${t.tongTon}, ${t.tongCoTheBan}, ${t.giaTriTon}, ${t.soMaHet}, ${t.soMaSapHet}, now())
      on conflict (khoa, ngay) do update set so_ma = excluded.so_ma, tong_ton = excluded.tong_ton, tong_co_the_ban = excluded.tong_co_the_ban,
        gia_tri_ton = excluded.gia_tri_ton, so_ma_het = excluded.so_ma_het, so_ma_sap_het = excluded.so_ma_sap_het, luc = now()`);
  }
  return daLam.size;
}

/** Ảnh tồn cuối một ngày (hoặc ngày gần nhất trước đó trong 7 ngày). null = chưa có ảnh. */
export async function anhTonNgay(projectId: number, ngay: string): Promise<(TongKho & { ngay: string }) | null> {
  const ch = await cuaHangCuaJob(projectId);
  if (!ch) return null;
  const r = await db.execute<{ ngay: string; so_ma: number; tong_ton: number; tong_co_the_ban: number; gia_tri_ton: string; so_ma_het: number; so_ma_sap_het: number }>(sql`
    select ngay::text, so_ma, tong_ton, tong_co_the_ban, gia_tri_ton, so_ma_het, so_ma_sap_het from ton_kho_chup
    where khoa = ${ch.khoa} and ngay <= ${ngay}::date and ngay > ${ngay}::date - 7 order by ngay desc limit 1`);
  const x = r.rows[0];
  return x
    ? { ngay: x.ngay, soMa: x.so_ma, tongTon: x.tong_ton, tongCoTheBan: x.tong_co_the_ban, giaTriTon: Number(x.gia_tri_ton), soMaHet: x.so_ma_het, soMaSapHet: x.so_ma_sap_het }
    : null;
}

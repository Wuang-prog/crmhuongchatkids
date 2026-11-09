import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { khoKienThuc, khoKienThucAnh, nhanhProducts, spAnhMoTa } from "@/db/schema";
import { anhSanPham, GIONG_TOI_THIEU, loaiAnhTuByte, moiMucMotAnh, moTaTon, xepTheoVector, type LoaiAnh, type TheSanPham } from "@/lib/ai/hoi-ai-thuan";
import { cuaHangCuaJob } from "@/lib/kho";

// ════════════════════════════════════════════════════════════════════════════
// SIMI SO HÌNH KHÔNG TỐN TOKEN (09/11/2026 — chủ chọn "So hình trên máy chủ mình").
// Dịch vụ `simi-hinh` (systemd, 127.0.0.1:3010, /srv/apps/simi-hinh, mô hình mở ONNX) biến ảnh thành vector.
// CRM giữ vector ảnh Nhanh (sp_anh_mo_ta) và ảnh Kho kiến thức, chỉ mục ĐÃ DUYỆT mới được so.
// Mô hình so hình dáng, KHÔNG đọc chữ: kết quả luôn là gợi ý để nhân viên bấm chọn.
// Không thu nhỏ bằng sharp: libvips còn CVE chưa vá (xem next.config.ts); dịch vụ dùng Pillow, tách tiến trình.
// ════════════════════════════════════════════════════════════════════════════

const DICH_VU = "http://127.0.0.1:3010/vector";
const ANH_SP_BYTE = 2_000_000;
const UNG_VIEN_TOI_DA = 5;
const SO_LAN_LOI_TOI_DA = 3;
/** Đủ chỗ để lọc lại khi nhiều ảnh cùng một mục kho đứng đầu. */
const LAY_TRUOC_KHI_LOC = 40;

/** Dịch vụ so hình không chạy: không tính là lỗi của ảnh, lần sau làm lại. */
export class DichVuHinhLoi extends Error {}

const chuoiMang = (v: number[]) => `{${v.join(",")}}`;

/** Trả null nếu ảnh hỏng; ném DichVuHinhLoi nếu dịch vụ không trả lời. */
async function vectorCua(anh: Uint8Array): Promise<number[] | null> {
  let r: Response;
  try {
    r = await fetch(DICH_VU, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: anh as BodyInit,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new DichVuHinhLoi("Không gọi được dịch vụ so hình.");
  }
  if (r.status === 422) return null;
  if (!r.ok) throw new DichVuHinhLoi(`Dịch vụ so hình trả ${r.status}.`);
  const j = (await r.json()) as { vector?: number[] };
  return j.vector?.length ? j.vector : null;
}

async function taiAnhSanPham(url: string): Promise<Uint8Array | null> {
  const sach = anhSanPham(url);
  if (!sach) return null;
  try {
    const r = await fetch(sach, { redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > ANH_SP_BYTE) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    return buf.length && buf.length <= ANH_SP_BYTE && loaiAnhTuByte(buf) ? buf : null;
  } catch {
    return null;
  }
}

async function ghiVector(businessId: string, nhanhId: number, url: string, v: number[] | null) {
  const mang = v ? chuoiMang(v) : null;
  await db.execute(sql`
    insert into sp_anh_mo_ta (business_id, nhanh_id, url, vector, so_lan_loi)
    values (${businessId}, ${nhanhId}, ${url}, ${mang}::real[], ${v ? 0 : 1})
    on conflict (business_id, nhanh_id) do update set
      url = excluded.url,
      vector = excluded.vector,
      so_lan_loi = case when sp_anh_mo_ta.url = excluded.url and excluded.vector is null then sp_anh_mo_ta.so_lan_loi + 1 else excluded.so_lan_loi end,
      cap_nhat_luc = now()`);
}

/** Xử lý ảnh Nhanh mới hoặc vừa đổi. Ảnh hỏng thì thử lại tối đa 3 lần; dịch vụ không chạy thì dừng lượt, lần sau làm tiếp. */
export async function docVectorAnhSanPhamMoi(soLuong: number): Promise<{ daDoc: number; loiAnh: number }> {
  const r = await db.execute<{ business_id: string; nhanh_id: number; url: string }>(sql`
    select p.business_id, p.nhanh_id, p.raw #>> '{images,avatar}' as url
    from nhanh_products p
    left join sp_anh_mo_ta a on a.business_id = p.business_id and a.nhanh_id = p.nhanh_id
    where p.active
      and coalesce(p.raw #>> '{images,avatar}', '') <> ''
      and (a.nhanh_id is null
           or a.url <> p.raw #>> '{images,avatar}'
           or (a.vector is null and a.so_lan_loi < ${SO_LAN_LOI_TOI_DA}))
    order by p.id
    limit ${soLuong}`);
  const kq = { daDoc: 0, loiAnh: 0 };
  for (const d of r.rows) {
    const anh = await taiAnhSanPham(d.url);
    const v = anh ? await vectorCua(anh) : null;
    await ghiVector(d.business_id, d.nhanh_id, d.url, v);
    if (v) kq.daDoc++;
    else kq.loiAnh++;
  }
  return kq;
}

/** Tính vector một ảnh Kho kiến thức, ngay sau khi tải lên hoặc khi cron chạy lại. */
export async function docVectorAnhKho(id: number): Promise<boolean> {
  const a = await db.query.khoKienThucAnh.findFirst({ where: eq(khoKienThucAnh.id, id), columns: { duLieu: true } });
  if (!a) return false;
  const v = await vectorCua(new Uint8Array(Buffer.from(a.duLieu, "base64")));
  await db.execute(sql`
    update kho_kien_thuc_anh set
      vector = ${v ? chuoiMang(v) : null}::real[],
      so_lan_loi = so_lan_loi + ${v ? 0 : 1}
    where id = ${id}`);
  return Boolean(v);
}

export async function docVectorAnhKhoConThieu(soLuong: number): Promise<number> {
  const ds = await db.execute<{ id: number }>(sql`
    select id from kho_kien_thuc_anh
    where vector is null and so_lan_loi < ${SO_LAN_LOI_TOI_DA} and tao_luc < now() - interval '2 minutes'
    limit ${soLuong}`);
  let n = 0;
  for (const d of ds.rows) if (await docVectorAnhKho(d.id)) n++;
  return n;
}

/** Chọn ứng viên giống ảnh nhân viên gửi. Ảnh kho xếp trước khi điểm bằng nhau. */
async function chonUngVien(projectId: number, base64: string) {
  const q = await vectorCua(new Uint8Array(Buffer.from(base64, "base64")));
  if (!q) return [];
  const ch = await cuaHangCuaJob(projectId);
  const [anhKho, dsNhanh] = await Promise.all([
    db
      .select({ anhId: khoKienThucAnh.id, khoId: khoKienThucAnh.khoId, ten: khoKienThuc.ten, vector: khoKienThucAnh.vector })
      .from(khoKienThucAnh)
      .innerJoin(khoKienThuc, eq(khoKienThuc.id, khoKienThucAnh.khoId))
      .where(and(eq(khoKienThuc.trangThai, "da_duyet"), isNotNull(khoKienThucAnh.vector))),
    ch
      ? db
          .select({
            ten: nhanhProducts.name,
            ma: nhanhProducts.code,
            gia: nhanhProducts.price,
            ton: nhanhProducts.remain,
            url: spAnhMoTa.url,
            vector: spAnhMoTa.vector,
          })
          .from(spAnhMoTa)
          .innerJoin(nhanhProducts, and(eq(nhanhProducts.businessId, spAnhMoTa.businessId), eq(nhanhProducts.nhanhId, spAnhMoTa.nhanhId)))
          .where(and(eq(spAnhMoTa.businessId, ch.khoa), eq(nhanhProducts.active, true), isNotNull(spAnhMoTa.vector)))
      : Promise.resolve([]),
  ]);

  const gop = [
    ...anhKho.map((x) => ({ ten: x.ten, ma: null, gia: null, ton: null, url: null, anhId: x.anhId, khoId: x.khoId, vector: x.vector ?? [] })),
    ...dsNhanh.map((x) => ({ ...x, anhId: null, khoId: null, vector: x.vector ?? [] })),
  ];
  return moiMucMotAnh(xepTheoVector(gop, q, GIONG_TOI_THIEU, LAY_TRUOC_KHI_LOC), UNG_VIEN_TOI_DA);
}

type UngVien = Awaited<ReturnType<typeof chonUngVien>>[number];

const thanhThe = (x: UngVien): TheSanPham => ({
  ten: x.ten,
  ma: x.ma,
  giaNhanh: x.gia,
  tinhTrangTon: moTaTon(x.ton),
  anh: x.anhId ? `/api/kho-kien-thuc/anh/${x.anhId}` : x.url ? anhSanPham(x.url) : null,
});

/** Dự phòng không AI: chỉ cần thẻ để nhân viên chọn. */
export async function timTheoAnh(projectId: number, base64: string): Promise<TheSanPham[]> {
  return (await chonUngVien(projectId, base64)).map(thanhThe);
}

/** Có AI: kèm dữ liệu ảnh để model so trực tiếp với ảnh nhân viên gửi. */
export async function ungVienCoAnh(projectId: number, base64: string): Promise<{ the: TheSanPham; anh: { media_type: LoaiAnh; data: string } | null }[]> {
  const chon = await chonUngVien(projectId, base64);
  const ids = chon.flatMap((x) => (x.anhId ? [x.anhId] : []));
  const banh = ids.length
    ? await db.select({ id: khoKienThucAnh.id, duLieu: khoKienThucAnh.duLieu }).from(khoKienThucAnh).where(inArray(khoKienThucAnh.id, ids))
    : [];
  const duLieu = new Map(banh.map((b) => [b.id, b.duLieu]));
  return Promise.all(
    chon.map(async (x) => {
      const the = thanhThe(x);
      const kho = x.anhId ? duLieu.get(x.anhId) : undefined;
      if (kho) return { the, anh: { media_type: "image/jpeg" as const, data: kho } };
      const byte = x.url ? await taiAnhSanPham(x.url) : null;
      const loai = byte ? loaiAnhTuByte(byte) : null;
      return { the, anh: byte && loai ? { media_type: loai, data: Buffer.from(byte).toString("base64") } : null };
    }),
  );
}

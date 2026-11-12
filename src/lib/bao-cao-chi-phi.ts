import "server-only";
import type { User } from "@/db/schema";
import { docGiaVonPhanTram, docSoChiPhi, tongChiPhiKy, type DongChiPhi } from "@/lib/chi-phi";
import { laChiPhiPr, tinhTaiChinh, type KetQuaTaiChinh, type TongChiPhi } from "@/lib/tai-chinh";
import { xemGiaVon } from "@/lib/quyen-tai-chinh";
import { pageCuaDong, PAGE_KBHC, PAGE_KIDS, PAGE_MOMMY, PAGE_WEB, tongTheoLoai } from "@/lib/chi-phi-page";
import { PAGE_GOP_CU } from "@/lib/tai-chinh";
import type { ChiTieuMeta } from "@/lib/chi-tieu-meta";

// ════════════════════════════════════════════════════════════════════════════
// BÁO CÁO CHI PHÍ (12/11/2026 — chủ: "tách chi phí quảng cáo Meta Kids và Mommy riêng biệt · tải file Excel · lọc theo từng page
// Kids, Mommy, Website"). Một nguồn cho trang /chi-phi và file /api/export/chi-phi.
// Luật cũ giữ nguyên: nhập tay "Quảng cáo Meta" trong kỳ thì số Meta tự lấy chỉ để đối chiếu (tinhTaiChinh) — nay xét THEO PAGE khi lọc.
// QL / marketing chỉ thấy chi phí PR (xemGiaVon).
// ════════════════════════════════════════════════════════════════════════════

export type MetaTheoPage = { page: string | null; nhapTay: number; tuLay: number | null };

export type BaoCaoChiPhi = {
  /** Sổ đã lọc theo quyền + page. */
  so: DongChiPhi[];
  /** Sổ theo quyền, CHƯA lọc page (bảng chéo loại × page cần đủ các page). */
  soDu: DongChiPhi[];
  tong: TongChiPhi;
  kq: KetQuaTaiChinh;
  meta: ChiTieuMeta;
  /** Số Meta tự lấy của phạm vi đang xem (cả job hoặc một page); null = không lấy được. */
  metaTuLay: number | null;
  metaTheoPage: MetaTheoPage[];
  giaVon: number | null;
  day: boolean;
  /** Tổng đang xem: admin = tổng chi phí, người khác = chi phí PR. */
  tongXem: number;
};

export async function baoCaoChiPhi(projectId: number, tu: string, den: string, user: Pick<User, "role">, page: string | null): Promise<BaoCaoChiPhi> {
  const [soGoc, { tong: tongJob, meta }, giaVon] = await Promise.all([docSoChiPhi(projectId, tu, den), tongChiPhiKy(projectId, tu, den), docGiaVonPhanTram(projectId)]);
  const day = xemGiaVon(user.role);
  const soDu = day ? soGoc : soGoc.filter((r) => laChiPhiPr(r.loai));
  const so = page ? soDu.filter((r) => pageCuaDong(r) === page) : soDu;
  const metaTuLay = !meta.ok ? null : !page ? meta.spend : page === PAGE_WEB ? 0 : (meta.theoPage[page] ?? 0);
  const tong: TongChiPhi = page ? { adsMeta: metaTuLay, theoLoai: tongTheoLoai(so) } : tongJob;
  const kq = tinhTaiChinh({ doanhThu: 0, giaVonPhanTram: giaVon, chiPhi: tong });
  const metaTheoPage = [PAGE_KIDS, PAGE_MOMMY, PAGE_KBHC, PAGE_GOP_CU, null]
    .map((p) => ({
      page: p,
      nhapTay: soDu.filter((r) => r.loai === "ads_meta" && (r.nguonPage ?? null) === p).reduce((t, r) => t + r.soTien, 0),
      tuLay: meta.ok ? (p === PAGE_GOP_CU ? 0 : (meta.theoPage[p ?? ""] ?? 0)) : null,
    }))
    // Dòng "Kids + Mommy (cũ)" chỉ hiện khi sổ kỳ này còn khoản chưa tách.
    .filter((x) => x.page !== PAGE_GOP_CU || x.nhapTay > 0);
  return { so, soDu, tong, kq, meta, metaTuLay, metaTheoPage, giaVon, day, tongXem: day ? kq.tongChiPhi : kq.chiPhiPr };
}

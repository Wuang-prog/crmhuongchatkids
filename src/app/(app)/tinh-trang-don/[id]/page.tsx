import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { ArrowLeft, ExternalLink, Package, Truck, UserRound, Wallet } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { requireRolePage } from "@/lib/scope";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { canSeeWholesale } from "@/lib/wholesale";
import { docChiTietDon } from "@/lib/chi-tiet-don";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { NutCapNhatNhanh } from "./nut-cap-nhat";
import { Suspense } from "react";
import { HanhTrinhDonNhanh } from "./hanh-trinh";

export const metadata = { title: "Chi tiết đơn · Hương Chất Kids - CRM" };

const MAU: Record<string, string> = {
  cho_xac_nhan: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  da_xac_nhan: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
  dang_giao: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200",
  da_giao: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  tra_hang: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200",
  huy: "bg-muted text-muted-foreground",
};

/**
 * CHI TIẾT ĐƠN NHƯ TRÊN NHANH (10/10/2026 — chủ: "cho tôi hiện chi tiết từng đơn trong phần tình
 * trạng đơn như trên nhanh"). Đọc bản Nhanh đã lưu (lib/chi-tiet-don.ts); nút "Cập nhật từ Nhanh"
 * hỏi lại đúng đơn (1 lượt gọi). Quyền xem = quyền ở danh sách Tình trạng đơn.
 */
export default async function ChiTietDonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page", "resale", "cskh"]);
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const quanLy = user.role === "admin" || user.role === "ql";

  const goc = (
    await db.execute<{ project_id: number }>(sql`select project_id from shipping_orders where id = ${id} and is_mock = false`)
  ).rows[0];
  if (!goc) notFound();
  const projectId = Number(goc.project_id);
  let cuaAi = sql`true`;
  if (quanLy) {
    if (user.role === "ql") {
      const tv = await db.execute<{ c: number }>(
        sql`select count(*)::int as c from project_members where project_id = ${projectId} and user_id = ${user.id}`,
      );
      if (!Number(tv.rows[0]?.c)) notFound();
    }
  } else {
    const ds = await docNhanSuBanHang(projectId);
    const dong = ds.find((d) => d.userId === user.id);
    cuaAi = dkDonCuaNguoi(dong ? [dong] : [], "s", user.id);
  }
  const anSi = canSeeWholesale(user) ? sql`` : sql`and coalesce(l.wholesale, false) = false`;

  const r = (
    await db.execute<{
      id: number;
      lead_id: number;
      ma: string;
      status: string;
      ma_nhanh: number | null;
      raw_response: unknown;
      raw_request: unknown;
      created_at: string;
      updated_at: string;
      cod_amount: string | null;
      note: string | null;
      ten_lead: string;
      nguoi_len: string | null;
    }>(sql`
      select s.id, s.lead_id, s.nhanh_order_id as ma, s.status::text as status, s.nhanh_trang_thai as ma_nhanh,
             s.raw_response, s.raw_request, s.created_at, s.updated_at, s.cod_amount, s.note,
             l.name as ten_lead, u.display_name as nguoi_len
      from shipping_orders s
      left join leads l on l.id = s.lead_id
      left join users u on u.id = s.created_by
      where s.id = ${id} and ${cuaAi} ${anSi}`)
  ).rows[0];
  if (!r) notFound();

  const d = docChiTietDon(r.raw_response, r.raw_request);
  // Khu vực: Nhanh có chữ sẵn thì dùng; không thì tra bảng địa giới theo id.
  let khuVuc = d.khach.khuVuc;
  if (!khuVuc && d.khach.wardId) {
    const kv = await db.execute<{ t: string }>(sql`
      select location as t from nhanh_locations where ward_id = ${d.khach.wardId} ${d.khach.cityId ? sql`and city_id = ${d.khach.cityId}` : sql``} limit 1`);
    khuVuc = kv.rows[0]?.t ?? null;
    if (!khuVuc) {
      const v2 = await db.execute<{ t: string }>(sql`select ward || ', ' || city as t from nhanh_dia_gioi_v2 where ward_id = ${d.khach.wardId} limit 1`);
      khuVuc = v2.rows[0]?.t ?? null;
    }
  }
  const lichSu = await db.execute<{ luc: string; noi_dung: string; boi: string | null }>(sql`
    select a.created_at as luc, a.content as noi_dung, u.display_name as boi
    from lead_activities a left join users u on u.id = a.user_id
    where a.lead_id = ${r.lead_id} and a.content like ${`%${r.ma}%`}
    order by a.created_at desc limit 30`);

  const tt = d.thanhToan;
  const vc = d.vanChuyen;
  const tenTt = tenTrangThaiNhanh(r.ma_nhanh) ?? r.status;
  const tongPhaiThu = tt.tienHang - tt.chietKhauDon + tt.phiShipKhach;

  return (
    <div className="space-y-3">
      <Link href="/tinh-trang-don" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" /> Tình trạng đơn
      </Link>
      <PageHeader
        icon={Package}
        title={`Đơn #${r.ma}`}
        description={`${d.loaiDon ?? "Đơn hàng"}${d.kenh ? ` · kênh ${d.kenh}` : ""}${d.nguon ? ` · nguồn ${d.nguon}` : ""}${d.maApp ? ` · mã app/sàn ${d.maApp}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", MAU[r.status])}>{tenTt}</span>
            <NutCapNhatNhanh id={r.id} />
            {vc.theoDoi && (
              <a href={vc.theoDoi} target="_blank" rel="noreferrer" className="border-input bg-card hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm">
                <ExternalLink className="size-4" /> Theo dõi đơn
              </a>
            )}
          </div>
        }
      />

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="hc-panel space-y-1.5 p-3 text-sm">
          <h2 className="font-heading flex items-center gap-1.5 font-semibold">
            <UserRound className="size-4" /> Khách hàng
          </h2>
          <p className="font-medium">
            <Link href={`/khach-hang/${r.lead_id}`} className="hover:underline">
              {d.khach.ten ?? r.ten_lead}
            </Link>
          </p>
          <p className="tabular-nums">{d.khach.sdt ?? "—"}</p>
          <p>{d.khach.diaChi ?? "—"}</p>
          {khuVuc && <p className="text-muted-foreground">{khuVuc}</p>}
        </section>

        <section className="hc-panel space-y-1 p-3 text-sm">
          <h2 className="font-heading flex items-center gap-1.5 font-semibold">
            <Truck className="size-4" /> Vận chuyển
          </h2>
          <Dong nhan="Hãng" gt={[vc.hang, vc.dichVu].filter(Boolean).join(" · ") || "—"} />
          <Dong nhan="Mã vận đơn" gt={vc.maVanDon ?? "—"} mono />
          {vc.maPhanLoai && <Dong nhan="Mã phân loại" gt={vc.maPhanLoai} mono />}
          {vc.khoiLuong != null && <Dong nhan="Khối lượng" gt={`${vc.khoiLuong.toLocaleString("vi-VN")} g`} />}
          {vc.phiVc != null && <Dong nhan="Phí vận chuyển (shop trả hãng)" gt={formatMoney(vc.phiVc)} />}
          {vc.phiCod != null && vc.phiCod > 0 && <Dong nhan="Phí thu hộ" gt={formatMoney(vc.phiCod)} />}
          {vc.phiHoan != null && vc.phiHoan > 0 && <Dong nhan="Phí hoàn" gt={formatMoney(vc.phiHoan)} />}
          {vc.phiSan != null && <Dong nhan="Phí sàn" gt={formatMoney(vc.phiSan)} />}
          {vc.choXemHang != null && <Dong nhan="Cho xem hàng" gt={vc.choXemHang ? "Có" : "Không"} />}
        </section>

        <section className="hc-panel space-y-1 p-3 text-sm">
          <h2 className="font-heading font-semibold">Nhân sự & mốc thời gian</h2>
          <Dong nhan="NV bán (Nhanh)" gt={d.nhanVien ?? "—"} />
          {r.nguoi_len && <Dong nhan="Lên từ CRM bởi" gt={r.nguoi_len} />}
          {d.nguoiTao && <Dong nhan="Người tạo" gt={d.nguoiTao} />}
          {d.nguoiDongGoi && <Dong nhan="Người đóng gói" gt={d.nguoiDongGoi} />}
          {d.khoId && <Dong nhan="Kho" gt={`#${d.khoId}`} />}
          <Dong nhan="Tạo đơn" gt={d.moc.tao ? formatDateTime(d.moc.tao) : formatDateTime(r.created_at)} />
          {d.moc.xacNhan && <Dong nhan="Xác nhận" gt={formatDateTime(d.moc.xacNhan)} />}
          {d.moc.dongGoi && <Dong nhan="Đóng gói" gt={formatDateTime(d.moc.dongGoi)} />}
          {d.moc.guiHang && <Dong nhan="Gửi hãng VC" gt={formatDateTime(d.moc.guiHang)} />}
          {d.moc.giao && <Dong nhan="Ngày giao" gt={formatDateTime(d.moc.giao)} />}
          <Dong nhan="Nhanh cập nhật" gt={d.moc.capNhat ? formatDateTime(d.moc.capNhat) : "—"} />
        </section>
      </div>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <Package className="size-4" /> Sản phẩm
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-b text-left">
                <th className="py-1.5 font-medium">Mã</th>
                <th className="py-1.5 font-medium">Sản phẩm</th>
                <th className="py-1.5 font-medium">ĐVT</th>
                <th className="py-1.5 text-right font-medium">SL</th>
                <th className="py-1.5 text-right font-medium">Đơn giá</th>
                <th className="py-1.5 text-right font-medium">Chiết khấu</th>
                <th className="py-1.5 text-right font-medium">Thành tiền</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {d.sanPham.map((p, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-1.5 font-mono text-xs">{p.ma ?? "—"}</td>
                  <td className="py-1.5">{p.ten}</td>
                  <td className="py-1.5">{p.donVi ?? ""}</td>
                  <td className="py-1.5 text-right">{p.sl.toLocaleString("vi-VN")}</td>
                  <td className="py-1.5 text-right">{formatMoney(p.donGia)}</td>
                  <td className="py-1.5 text-right">{p.chietKhau ? formatMoney(p.chietKhau) : "—"}</td>
                  <td className="py-1.5 text-right font-medium">{formatMoney(p.thanhTien)}</td>
                </tr>
              ))}
              {d.sanPham.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-muted-foreground py-3 text-center">
                    Chưa có dòng sản phẩm — bấm “Cập nhật từ Nhanh”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {d.quaTang.length > 0 && <p className="text-muted-foreground mt-2 text-xs">Quà tặng: {d.quaTang.map((g) => `${g.ten} ×${g.sl}`).join(", ")}</p>}
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="hc-panel space-y-1 p-3 text-sm">
          <h2 className="font-heading flex items-center gap-1.5 font-semibold">
            <Wallet className="size-4" /> Thanh toán
          </h2>
          <Dong nhan="Tiền hàng" gt={formatMoney(tt.tienHang)} />
          {tt.chietKhauDon > 0 && <Dong nhan="Chiết khấu đơn" gt={`− ${formatMoney(tt.chietKhauDon)}`} />}
          <Dong nhan="Phí ship thu khách" gt={formatMoney(tt.phiShipKhach)} />
          {tt.vat > 0 && <Dong nhan="VAT" gt={formatMoney(tt.vat)} />}
          <Dong nhan="Tổng phải thu" gt={formatMoney(tongPhaiThu)} dam />
          {tt.datCoc > 0 && <Dong nhan="Đặt cọc" gt={`− ${formatMoney(tt.datCoc)}`} />}
          {tt.chuyenKhoan > 0 && <Dong nhan="Chuyển khoản" gt={`− ${formatMoney(tt.chuyenKhoan)}`} />}
          {tt.quetThe > 0 && <Dong nhan="Quẹt thẻ" gt={`− ${formatMoney(tt.quetThe)}`} />}
          {tt.diem > 0 && <Dong nhan="Dùng điểm" gt={`− ${formatMoney(tt.diem)}`} />}
          <Dong nhan="COD (thu hộ)" gt={formatMoney(tt.cod || Number(r.cod_amount ?? 0))} dam />
          {tt.shopNhan != null && <Dong nhan="Shop thực nhận" gt={formatMoney(tt.shopNhan)} />}
        </section>

        <section className="hc-panel space-y-2 p-3 text-sm">
          <h2 className="font-heading font-semibold">Ghi chú & lịch sử</h2>
          {d.ghiChu && (
            <p>
              <span className="text-muted-foreground">Ghi chú giao hàng:</span> {d.ghiChu}
            </p>
          )}
          {d.ghiChuNoiBo && (
            <p>
              <span className="text-muted-foreground">Ghi chú nội bộ:</span> {d.ghiChuNoiBo}
            </p>
          )}
          <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
            {lichSu.rows.map((h, i) => (
              <li key={i} className="border-b pb-1 last:border-0">
                <span className="text-muted-foreground tabular-nums">{formatDateTime(h.luc)}</span>
                {h.boi ? <span className="text-muted-foreground"> · {h.boi}</span> : null} — {h.noi_dung}
              </li>
            ))}
            {lichSu.rows.length === 0 && <li className="text-muted-foreground">Chưa có lịch sử.</li>}
          </ul>
        </section>
      </div>

      <Suspense fallback={<p className="hc-panel text-muted-foreground p-3 text-sm">Đang lấy hành trình đơn từ Nhanh…</p>}>
        <HanhTrinhDonNhanh projectId={projectId} maNhanh={r.ma} />
      </Suspense>
    </div>
  );
}

function Dong({ nhan, gt, mono, dam }: { nhan: string; gt: string; mono?: boolean; dam?: boolean }) {
  return (
    <p className="flex justify-between gap-3">
      <span className="text-muted-foreground">{nhan}</span>
      <span className={cn("text-right tabular-nums", mono && "font-mono text-xs", dam && "font-semibold")}>{gt}</span>
    </p>
  );
}

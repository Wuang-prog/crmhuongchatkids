// XUẤT ĐƠN HÀNG ra Excel (29/09/2026 — chủ: "tải file excel cho đơn hàng, doanh thu…").
// Admin/QL (xem toàn bộ, trong job mình): mọi đơn Nhanh của job trong kỳ. Nhân viên: CHỈ
// đơn ghi nhận cho mình (cùng luật "Doanh số của tôi", lib/pham-vi-don.ts).
import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { formatCsvDateTime, resolvePeriod } from "@/lib/format";
import { dieuKienDonCuaToi, xemToanBoDon } from "@/lib/pham-vi-don";
import { dongSpSql, slDongSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";
import { phanHoiBang } from "@/lib/xuat-excel";

const TRANG_THAI: Record<string, string> = {
  cho_xac_nhan: "Chờ xác nhận",
  da_xac_nhan: "Đã xác nhận",
  dang_giao: "Đang giao",
  da_giao: "Đã giao",
  tra_hang: "Trả hàng",
  huy: "Hủy",
};

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await requireApiUser();
    if (error) return error;
    const sp = req.nextUrl.searchParams;
    const projectId = Number(sp.get("project"));
    if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
    const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
    if (!project) return jsonError(404, "project_not_found");
    if (user.role !== "admin") {
      const memberIds = await getMemberProjectIds(user.id);
      if (!memberIds.includes(projectId)) return jsonError(403, "not_member_of_project");
    }
    const { from, to } = resolvePeriod(
      sp.get("period") ?? undefined,
      sp.get("from") ?? undefined,
      sp.get("to") ?? undefined,
    );
    // "Của tôi" ép luật cá nhân kể cả với admin/QL (nút ở Doanh số của tôi).
    const cuaToi = sp.get("cuaToi") === "1" || !xemToanBoDon(user);
    const pham = cuaToi
      ? await dieuKienDonCuaToi({ id: user.id, role: "resale" }, "s")
      : sql`true`;
    const anSi = canSeeWholesale(user)
      ? sql``
      : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`;

    const r = await db.execute<{
      luc: string;
      ma: string | null;
      ten: string | null;
      sdt: string | null;
      dia_chi: string | null;
      sp: string | null;
      tien_hang: string | null;
      cod: string | null;
      status: string;
      nguon: string | null;
      nguoi: string | null;
      vc: string | null;
      ma_vd: string | null;
    }>(sql`
      select s.created_at as luc, s.nhanh_order_id::text as ma,
             coalesce(l.name, s.raw_response->'shippingAddress'->>'name') as ten,
             coalesce(l.phone, s.raw_response->'shippingAddress'->>'mobile') as sdt,
             coalesce(l.address, s.raw_response->'shippingAddress'->>'address') as dia_chi,
             (select string_agg(coalesce(p->>'name', p->>'productName', '?') || ' × ' || ${slDongSql("p")}::int, '; ')
                from jsonb_array_elements(${dongSpSql("s")}) p) as sp,
             ${tienHangDonSql("s")} as tien_hang,
             s.cod_amount as cod, s.status::text as status,
             coalesce(s.nhanh_traffic_source, s.raw_request->'channel'->>'sourceName') as nguon,
             coalesce(u.display_name, s.raw_response->'info'->>'saleName') as nguoi,
             coalesce(s.raw_response->'carrier'->>'name', s.raw_response->'data'->'carrier'->>'name') as vc,
             coalesce(s.raw_response->'carrier'->>'carrierCode', s.raw_response->'data'->'carrier'->>'carrierCode') as ma_vd
      from shipping_orders s
      left join leads l on l.id = s.lead_id
      left join users u on u.id = s.created_by
      where s.project_id = ${projectId}
        and s.nhanh_order_id is not null and s.is_mock = false
        and s.created_at >= ${from} and s.created_at <= ${to}
        and ${pham}
        ${anSi}
      order by s.created_at desc
      limit 20000`);

    const header = [
      "Ngày lên đơn",
      "Mã đơn Nhanh",
      "Khách",
      "SĐT",
      "Địa chỉ",
      "Sản phẩm",
      "Tiền hàng",
      "COD",
      "Trạng thái",
      "Nguồn đơn",
      "Người bán",
      "Hãng vận chuyển",
      "Mã vận đơn",
    ];
    const lines = r.rows.map((x) => [
      formatCsvDateTime(new Date(x.luc)),
      x.ma,
      x.ten,
      x.sdt,
      x.dia_chi,
      x.sp,
      x.tien_hang == null ? null : Number(x.tien_hang),
      x.cod == null ? null : Number(x.cod),
      TRANG_THAI[x.status] ?? x.status,
      x.nguon,
      x.nguoi,
      x.vc,
      x.ma_vd,
    ]);
    return phanHoiBang({
      req,
      tenFile: `don-hang${cuaToi ? "-cua-toi" : ""}-${project.slug}-${new Date().toISOString().slice(0, 10)}`,
      tenSheet: "Don hang",
      header,
      rows: lines,
    });
  } catch (e) {
    console.error("export don-hang error:", e);
    return jsonError(500, "internal_error");
  }
}

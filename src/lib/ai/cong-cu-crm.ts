import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { baiNhatKyTheoNguoi, kyChoCongCu, sdtChe, vaiTroCongCu, type VaiTroCongCu } from "@/lib/ai/cong-cu-crm-thuan";
import { soLieuKyNhanh } from "@/lib/bao-cao-tong-the";
import { laChamChung } from "@/lib/cham-chung";
import { soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { dsDonTuVcTon, SO_NGAY_TU_VC } from "@/lib/don-tu-van-chuyen";
import { hangHieuLuc } from "@/lib/hang-thanh-vien";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { docLichSuMua } from "@/lib/lich-su-mua";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { dsKhachNhac } from "@/lib/nhac-cham-hang";
import { docNguong } from "@/lib/nhac-cham-hang-thuan";
import { docNhatKy, tongTheoNhanVien, type LocNhatKy } from "@/lib/nhat-ky-lam-viec";
import { donLaCuaToi } from "@/lib/pham-vi-don";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { vanChuyenCua } from "@/lib/web-ket-noi";
import { bamMucTieu, moTaMucTieuChoAi } from "@/lib/simi-muc-tieu";
import { homNayVn } from "@/lib/ky-loc";

// ════════════════════════════════════════════════════════════════════════════
// SIMI ĐỌC DỮ LIỆU CRM — giai đoạn 1 agent (01/12/2026, chủ: "làm cho anh giai đoạn 1 trước").
//
// Ba luật (đã trình chủ):
// 1. MƯỢN QUYỀN NGƯỜI HỎI — mỗi công cụ đi qua đúng cổng phân quyền của màn tương ứng
//    (pham-vi-don, tra cứu đội bán, nhật ký chỉ của mình…). Không có công cụ thì model không
//    thấy (`congCuChoVaiTro`), có cũng kiểm lại khi chạy.
// 2. CHỈ ĐỌC — không công cụ nào ghi CSDL hay gọi Nhanh.
// 3. SỐ DO MÁY TÍNH — doanh thu, hạng, tồn… lấy từ CHÍNH hàm báo cáo của Dashboard / Sale &
//    CSKH / Khách hạng cần chăm, nên SIMI nói khớp màn hình; model chỉ đọc hiểu.
// SĐT luôn che còn 3 số cuối (`sdtChe`) — không gửi SĐT đầy đủ sang AI.
// ════════════════════════════════════════════════════════════════════════════

type NguoiHoi = Pick<User, "id" | "role">;

const KY_SCHEMA = {
  kieu: { type: "string", enum: ["ngay", "thang", "nam"], description: "Kiểu kỳ: ngay, thang hoặc nam" },
  gia_tri: {
    type: "string",
    description: "ngay: YYYY-MM-DD · thang: YYYY-MM · nam: YYYY (giờ Việt Nam). Để trống = kỳ hiện tại (hôm nay / tháng này / năm nay).",
  },
} as const;

const TAT_CA: Record<string, Anthropic.Beta.BetaTool> = {
  tra_khach: {
    name: "tra_khach",
    description:
      "Tìm khách trong job theo tên hoặc số điện thoại (đủ hoặc vài số cuối). Trả về mã khách, tên, hạng thành viên, tổng đã mua, lần mua gần nhất, người phụ trách. Gọi trước lich_su_mua khi chưa biết mã khách.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { tu_khoa: { type: "string", description: "Tên khách hoặc số điện thoại" } },
      required: ["tu_khoa"],
      additionalProperties: false,
    },
  },
  lich_su_mua: {
    name: "lich_su_mua",
    description:
      "Lịch sử mua chi tiết của một khách (gộp mọi hồ sơ cùng SĐT trong job): tổng đã mua, số đơn, sản phẩm hay mua, các đơn gần nhất kèm trạng thái và sản phẩm. Cần mã khách từ tra_khach.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { ma_khach: { type: "integer", description: "Mã khách (leadId) lấy từ tra_khach" } },
      required: ["ma_khach"],
      additionalProperties: false,
    },
  },
  tinh_trang_don: {
    name: "tinh_trang_don",
    description: "Tra một đơn Nhanh theo mã đơn (dãy số Nhanh): trạng thái hiện tại, ngày lên, tiền hàng, hãng vận chuyển, mã vận đơn.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { ma_don: { type: "string", description: "Mã đơn Nhanh, ví dụ 886908834" } },
      required: ["ma_don"],
      additionalProperties: false,
    },
  },
  doanh_thu: {
    name: "doanh_thu",
    description:
      "Doanh thu theo kỳ. Quản lý / kế toán: doanh thu cả job (cùng số Dashboard) so với kỳ trước, số đơn, giá trị TB, đơn huỷ/hoàn, Shopee nếu có. Nhân viên: doanh số của chính mình và mục tiêu.",
    strict: true,
    input_schema: { type: "object", properties: KY_SCHEMA, required: ["kieu", "gia_tri"], additionalProperties: false },
  },
  doanh_so_nhan_vien: {
    name: "doanh_so_nhan_vien",
    description: "Bảng doanh số từng nhân viên trong kỳ (cùng số tab Sale & CSKH): doanh thu, số đơn, tin nhắn/khách nhận, mục tiêu, % đạt.",
    strict: true,
    input_schema: { type: "object", properties: KY_SCHEMA, required: ["kieu", "gia_tri"], additionalProperties: false },
  },
  khach_can_cham: {
    name: "khach_can_cham",
    description:
      "Khách hạng thành viên cần chú ý (như trang Khách hạng cần chăm): lâu chưa mua, lâu chưa chăm, hoặc sắp lên hạng (kèm số tiền còn thiếu). Nhân viên chỉ thấy khách mình phụ trách.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        nhom: { type: "string", enum: ["tat_ca", "lau_chua_mua", "lau_chua_cham", "sap_len_hang"] },
        so_ngay_chua_mua: { type: "integer", description: "Mốc lâu chưa mua, mặc định 60" },
        so_ngay_chua_cham: { type: "integer", description: "Mốc lâu chưa chăm, mặc định 14" },
      },
      required: ["nhom", "so_ngay_chua_mua", "so_ngay_chua_cham"],
      additionalProperties: false,
    },
  },
  nhat_ky_lam_viec: {
    name: "nhat_ky_lam_viec",
    description:
      "Nhân viên đã làm gì trong khoảng ngày: số khách làm việc, số ghi chú, cuộc gọi, đổi trạng thái, lên đơn, việc chăm xong, và các ghi chú gần nhất. Quản lý xem được mọi người (lọc theo tên), nhân viên chỉ của mình.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        tu_ngay: { type: "string", description: "YYYY-MM-DD" },
        den_ngay: { type: "string", description: "YYYY-MM-DD" },
        ten_nhan_vien: { type: "string", description: "Tên nhân viên (quản lý dùng), để trống = tất cả / chính mình" },
      },
      required: ["tu_ngay", "den_ngay", "ten_nhan_vien"],
      additionalProperties: false,
    },
  },
  bam_muc_tieu: {
    name: "bam_muc_tieu",
    description:
      "Bám mục tiêu doanh thu của job (quản lý): mục tiêu tháng, đã đạt tới hết hôm qua, % so với mức lẽ ra phải đạt, nhịp thực tế, dự kiến cuối tháng, chỉ tiêu HÔM NAY, mục tiêu năm (cộng các tháng đã đặt), chỉ tiêu đề xuất + cần mỗi ngày của từng bộ phận (Website, Resale, CSKH, Sale Page, Shopee), và số việc đang chờ có thể ra tiền (khách chốt chưa lên đơn, inbox tiềm năng, hàng chờ, việc chăm...). Dùng khi được hỏi về mục tiêu, tiến độ, kế hoạch tăng doanh thu.",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  don_tu_vc_ton: {
    name: "don_tu_vc_ton",
    description: "Đơn hãng Tự vận chuyển đứng ở Đã đóng gói / Đang chuyển quá 3 ngày, chưa ai bấm Thành công trên Nhanh (như trang Đơn tự VC chưa bấm).",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
};

/** Công cụ CRM model ĐƯỢC THẤY theo vai trò — không đủ quyền thì không đưa vào yêu cầu. */
export function congCuChoVaiTro(role: string): Anthropic.Beta.BetaTool[] {
  const v = vaiTroCongCu(role);
  const ten: string[] = [];
  if (v.traKhach) ten.push("tra_khach", "lich_su_mua", "khach_can_cham", "nhat_ky_lam_viec");
  if (v.traDon) ten.push("tinh_trang_don");
  if (v.doanhThu) ten.push("doanh_thu");
  if (v.bangNhanVien) ten.push("doanh_so_nhan_vien");
  if (v.bangNhanVien) ten.push("bam_muc_tieu");
  if (v.donTuVc) ten.push("don_tu_vc_ton");
  return ten.map((t) => TAT_CA[t]);
}

export function laCongCuCrm(ten: string): boolean {
  return ten in TAT_CA;
}

const khongQuyen = (viec: string) => JSON.stringify({ loi: `Tài khoản này không có quyền ${viec}. Hãy nói rõ với người hỏi.` });
const chuoi = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const ngayVn = (v: unknown) =>
  v ? new Date(v as string).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : null;

/** Chạy một công cụ CRM — luôn trả chuỗi JSON (lỗi quyền / dữ liệu cũng là JSON để model nói lại). */
export async function chayCongCuCrm(
  ten: string,
  input: Record<string, unknown>,
  ctx: { user: NguoiHoi; projectId: number },
): Promise<string> {
  const v = vaiTroCongCu(ctx.user.role);
  switch (ten) {
    case "tra_khach":
      return v.traKhach ? traKhach(chuoi(input.tu_khoa), ctx, v) : khongQuyen("tra cứu khách");
    case "lich_su_mua":
      return v.traKhach ? lichSuMua(Number(input.ma_khach), ctx) : khongQuyen("xem lịch sử mua");
    case "tinh_trang_don":
      return v.traDon ? tinhTrangDon(chuoi(input.ma_don), ctx, v) : khongQuyen("tra đơn");
    case "doanh_thu":
      return v.doanhThu ? doanhThu(input, ctx, v) : khongQuyen("xem doanh thu");
    case "doanh_so_nhan_vien":
      return v.bangNhanVien ? bangNhanVien(input, ctx) : khongQuyen("xem doanh số nhân viên khác");
    case "khach_can_cham":
      return v.traKhach ? khachCanCham(input, ctx, v) : khongQuyen("xem khách cần chăm");
    case "nhat_ky_lam_viec":
      return v.traKhach ? nhatKy(input, ctx, v) : khongQuyen("xem nhật ký làm việc");
    case "bam_muc_tieu":
      return v.bangNhanVien
        ? JSON.stringify(moTaMucTieuChoAi(await bamMucTieu(ctx.projectId, homNayVn())))
        : khongQuyen("xem mục tiêu cả job");
    case "don_tu_vc_ton":
      return v.donTuVc ? donTuVc(ctx) : khongQuyen("xem đơn tự vận chuyển tồn");
    default:
      return JSON.stringify({ loi: "Công cụ không tồn tại." });
  }
}

// ── tra_khach ─────────────────────────────────────────────────────────────────
async function traKhach(q: string, ctx: { user: NguoiHoi; projectId: number }, v: VaiTroCongCu): Promise<string> {
  if (q.length < 2) return JSON.stringify({ loi: "Cần ít nhất 2 ký tự tên hoặc 3 số điện thoại." });
  const so = q.replace(/\D/g, "");
  const theoSo = so.length >= 3 && so.length >= q.replace(/\s/g, "").length - 1;
  const dk = theoSo
    ? sql`regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g') like ${`%${so.slice(-9)}`}`
    : sql`l.name ilike ${`%${q}%`}`;
  const r = await db.execute<{
    id: number;
    name: string;
    phone: string;
    status: string;
    tong_mua: string | null;
    ghi_de: string | null;
    phu_trach: string | null;
    mua_cuoi: string | null;
  }>(sql`
    select l.id, l.name, l.phone, l.status::text as status, l.tong_mua, l.hang_tv_ghi_de as ghi_de,
           coalesce(ur.display_name, ua.display_name) as phu_trach,
           (select max(o.created_at) from shipping_orders o
             where o.lead_id = l.id and o.is_mock = false and o.status not in ('huy', 'tra_hang')) as mua_cuoi
    from leads l
    left join users ur on ur.id = l.resale_user_id
    left join users ua on ua.id = l.assigned_to
    where l.project_id = ${ctx.projectId} and l.an_luc is null and l.gop_vao is null and ${dk}
      ${v.admin ? sql`` : sql`and coalesce(l.wholesale, false) = false`}
    order by l.tong_mua desc nulls last, l.id desc
    limit 8`);
  if (r.rows.length === 0) return JSON.stringify({ ketQua: [], ghiChu: "Không thấy khách nào khớp trong job này." });
  const ds = await layDsHangTv();
  return JSON.stringify({
    ketQua: r.rows.map((x) => ({
      maKhach: Number(x.id),
      ten: x.name,
      sdt: sdtChe(x.phone),
      hangThanhVien: hangHieuLuc(Number(x.tong_mua ?? 0), x.ghi_de, ds)?.ten ?? "Chưa có hạng",
      tongDaMua: Number(x.tong_mua ?? 0),
      lanMuaCuoi: ngayVn(x.mua_cuoi),
      nguoiPhuTrach: x.phu_trach ?? "Chưa ai",
      trangHoSo: `/khach-hang/${x.id}`,
    })),
  });
}

// ── lich_su_mua ───────────────────────────────────────────────────────────────
async function lichSuMua(leadId: number, ctx: { user: NguoiHoi; projectId: number }): Promise<string> {
  if (!Number.isInteger(leadId)) return JSON.stringify({ loi: "Mã khách không hợp lệ." });
  const goc = (
    await db.execute<{ project_id: number; wholesale: boolean | null; an_luc: string | null }>(
      sql`select project_id, wholesale, an_luc from leads where id = ${leadId}`,
    )
  ).rows[0];
  if (!goc || Number(goc.project_id) !== ctx.projectId) return JSON.stringify({ loi: "Không thấy khách này trong job đang chọn." });
  if (ctx.user.role !== "admin" && (goc.wholesale || goc.an_luc)) return khongQuyen("xem khách này");
  const ls = await docLichSuMua(leadId);
  if (!ls) return JSON.stringify({ loi: "Không đọc được lịch sử mua." });
  return JSON.stringify({
    tong: {
      daMua: ls.tong.daMua,
      soDonDaGiao: ls.tong.soDonGiao,
      dangXuLy: ls.tong.dangXuLy,
      huyHoan: ls.tong.huyHoan,
      giaTriTbDon: ls.tong.tbDon,
      donDau: ngayVn(ls.tong.donDau),
      donGanNhat: ngayVn(ls.tong.donCuoi),
    },
    sanPhamHayMua: ls.sanPham.map((s) => ({ ten: s.ten, soLan: s.soLan, soLuong: s.soLuong, lanCuoi: ngayVn(s.lanCuoi) })),
    donGanNhat: ls.don.slice(0, 10).map((d) => ({
      ma: d.ma,
      ngay: ngayVn(d.luc),
      trangThai: d.trangThai,
      tienHang: d.tienHang,
      sanPham: d.hang.map((h) => `${h.soLuong} × ${h.ten}`).join(", "),
    })),
    taiMuaGhiTay: ls.taiMua.slice(0, 5).map((t) => ({ ngay: ngayVn(t.luc), sanPham: t.sanPham, tien: t.tien })),
    ghiChu:
      "daMua = tiền hàng (sau chiết khấu) các đơn đã giao. Tổng mua dùng xếp hạng thành viên (tongDaMua ở tra_khach) tính theo tiền thu COD nên có thể lệch nhẹ (phí ship, cọc) — đó là bình thường, không phải lỗi.",
    trangHoSo: `/khach-hang/${leadId}`,
  });
}

// ── tinh_trang_don ────────────────────────────────────────────────────────────
async function tinhTrangDon(ma: string, ctx: { user: NguoiHoi; projectId: number }, v: VaiTroCongCu): Promise<string> {
  const so = ma.replace(/\D/g, "");
  if (so.length < 6) return JSON.stringify({ loi: "Mã đơn Nhanh là dãy số, ví dụ 886908834." });
  const d = (
    await db.execute<{
      id: number;
      lead_id: number | null;
      status: string;
      ma_nhanh: number | null;
      created_at: string;
      created_by: number | null;
      carrier: string | null;
      raw_request: unknown;
      raw_response: unknown;
      tien_hang: string;
      ten: string | null;
      resale_user_id: number | null;
      assigned_to: number | null;
    }>(sql`
      select s.id, s.lead_id, s.status::text as status, s.nhanh_trang_thai as ma_nhanh, s.created_at, s.created_by,
             s.carrier, s.raw_request, s.raw_response, ${tienHangDonSql("s")} as tien_hang,
             s.customer_name as ten, l.resale_user_id, l.assigned_to
      from shipping_orders s left join leads l on l.id = s.lead_id
      where s.project_id = ${ctx.projectId} and s.nhanh_order_id = ${so} and s.is_mock = false
      limit 1`)
  ).rows[0];
  if (!d) return JSON.stringify({ loi: `Không thấy đơn ${so} trong job đang chọn.` });
  const cuaToi =
    v.quanLy ||
    v.kho ||
    d.resale_user_id === ctx.user.id ||
    d.assigned_to === ctx.user.id ||
    (await donLaCuaToi(ctx.user, { createdBy: d.created_by, rawResponse: d.raw_response }));
  if (!cuaToi) return khongQuyen("xem đơn này (đơn không phải của mình hoặc khách mình chăm)");
  const rr = (d.raw_response ?? {}) as Record<string, unknown>;
  const carrier = (((rr.data as Record<string, unknown> | undefined)?.carrier ?? rr.carrier) ?? {}) as Record<string, unknown>;
  return JSON.stringify({
    maDon: so,
    trangThaiNhanh: tenTrangThaiNhanh(d.ma_nhanh) ?? d.status,
    ngayLen: ngayVn(d.created_at),
    // Kho: không tên khách, không tiền (luật tab Kho).
    tienHang: v.kho ? undefined : Number(d.tien_hang ?? 0),
    khach: v.kho ? undefined : d.ten,
    hangVanChuyen: vanChuyenCua({ carrier: d.carrier, raw_request: d.raw_request, raw_response: d.raw_response }) || null,
    maVanDon: typeof carrier.carrierCode === "string" ? carrier.carrierCode : null,
    trangChiTiet: v.kho ? undefined : `/tinh-trang-don/${d.id}`,
  });
}

// ── doanh_thu / doanh_so_nhan_vien ────────────────────────────────────────────
async function doanhThu(input: Record<string, unknown>, ctx: { user: NguoiHoi; projectId: number }, v: VaiTroCongCu): Promise<string> {
  const ky = kyChoCongCu(input.kieu, input.gia_tri);
  if (v.xemCaJob) {
    const s = await soLieuKyNhanh(ctx.projectId, ky, ctx.user);
    return JSON.stringify({
      ky: ky.nhan,
      kyTruoc: s.kyTruoc.nhan,
      doanhThu: s.doanhThu,
      doanhThuKyTruoc: s.doanhThuTruoc,
      tongDonLen: s.tongDonLen,
      donHuyHoan: s.soDonHuyHoan,
      shopee: s.san,
      ghiChu:
        "doanhThu = tiền hàng đơn Nhanh của đội bán lên trong kỳ, trừ huỷ/hoàn (cùng số Dashboard). shopee là nguồn RIÊNG, KHÔNG nằm trong doanhThu — muốn tổng hai nguồn thì nói rõ là cộng doanhThu với doanh thu Shopee.",
      trangKiemTra: "/dashboard",
    });
  }
  // Nhân viên: chỉ dòng của chính mình (bảng tính như quản lý rồi lọc đúng người hỏi).
  const s = await soLieuMoiNguoi(ctx.projectId, ky, { role: "admin" });
  const cua = s.nguoi.filter((n) => n.userId === ctx.user.id);
  if (cua.length === 0)
    return JSON.stringify({ ky: ky.nhan, ghiChu: "Tài khoản chưa được nối vào bảng nhân sự bán hàng nên chưa có doanh số cá nhân. Hãy báo quản lý." });
  const n = cua[0];
  return JSON.stringify({
    ky: ky.nhan,
    doanhSoCuaToi: { doanhThu: n.doanhThu, soDon: n.soDon, mucTieu: n.mucTieu, phanTramDat: n.dat },
    trangKiemTra: "/doanh-so-cua-toi",
  });
}

async function bangNhanVien(input: Record<string, unknown>, ctx: { user: NguoiHoi; projectId: number }): Promise<string> {
  const ky = kyChoCongCu(input.kieu, input.gia_tri);
  const s = await soLieuMoiNguoi(ctx.projectId, ky, ctx.user);
  return JSON.stringify({
    ky: ky.nhan,
    tongJob: s.tongJob,
    nhanVien: s.nguoi
      .filter((n) => n.dangLam || n.doanhThu > 0)
      .sort((a, b) => b.doanhThu - a.doanhThu)
      .map((n) => ({
        ten: n.ten,
        nhom: n.nhom === "sale" ? "Sale" : "CSKH",
        doanhThu: n.doanhThu,
        soDon: n.soDon,
        tinNhanHoacKhachNhan: n.tinNhan,
        mucTieu: n.mucTieu,
        phanTramDat: n.dat,
      })),
    trangKiemTra: "/sale",
  });
}

// ── khach_can_cham ────────────────────────────────────────────────────────────
async function khachCanCham(input: Record<string, unknown>, ctx: { user: NguoiHoi; projectId: number }, v: VaiTroCongCu): Promise<string> {
  const nguong = docNguong({ mua: String(input.so_ngay_chua_mua ?? ""), cham: String(input.so_ngay_chua_cham ?? "") });
  const ds = await dsKhachNhac(
    ctx.projectId,
    nguong,
    v.quanLy ? {} : { chiCua: ctx.user.id, kemChuaAi: await laChamChung(ctx.projectId) },
  );
  const nhom = chuoi(input.nhom);
  const loc = ds.filter((k) =>
    nhom === "lau_chua_mua" ? k.lauChuaMua : nhom === "lau_chua_cham" ? k.lauChuaCham : nhom === "sap_len_hang" ? k.sapLenHang : true,
  );
  loc.sort((a, b) =>
    nhom === "sap_len_hang"
      ? (a.lenHang?.thieu ?? 1e15) - (b.lenHang?.thieu ?? 1e15)
      : nhom === "lau_chua_cham"
        ? (b.soNgayCham ?? 1e9) - (a.soNgayCham ?? 1e9)
        : nhom === "lau_chua_mua"
          ? (b.soNgayMua ?? 0) - (a.soNgayMua ?? 0)
          : b.tongMua - a.tongMua,
  );
  return JSON.stringify({
    moc: { ngayChuaMua: nguong.ngayMua, ngayChuaCham: nguong.ngayCham },
    dem: {
      tatCa: ds.length,
      lauChuaMua: ds.filter((k) => k.lauChuaMua).length,
      lauChuaCham: ds.filter((k) => k.lauChuaCham).length,
      sapLenHang: ds.filter((k) => k.sapLenHang).length,
    },
    dauDanhSach: loc.slice(0, 15).map((k) => ({
      maKhach: k.leadId,
      ten: k.ten,
      hang: k.hang?.ten ?? "Chưa có hạng",
      tongDaMua: k.tongMua,
      soNgayTuLanMuaCuoi: k.soNgayMua,
      soNgayTuLanChamCuoi: k.soNgayCham,
      conThieuDeLenHang: k.lenHang ? { hang: k.lenHang.hang.ten, thieu: k.lenHang.thieu } : null,
      nguoiPhuTrach: v.quanLy ? (k.tenPhuTrach ?? "Chưa ai") : undefined,
    })),
    trangDayDu: "/khach-can-cham",
  });
}

// ── nhat_ky_lam_viec ──────────────────────────────────────────────────────────
async function nhatKy(input: Record<string, unknown>, ctx: { user: NguoiHoi; projectId: number }, v: VaiTroCongCu): Promise<string> {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const tu = chuoi(input.tu_ngay);
  const den = chuoi(input.den_ngay) || tu;
  if (!re.test(tu) || !re.test(den) || den < tu) return JSON.stringify({ loi: "Ngày phải dạng YYYY-MM-DD, từ ≤ đến." });
  if ((Date.parse(den) - Date.parse(tu)) / 86_400_000 > 31) return JSON.stringify({ loi: "Tối đa 31 ngày mỗi lần hỏi." });
  let nhanVien: number | null = null;
  const tenNv = chuoi(input.ten_nhan_vien);
  if (v.quanLy && tenNv) {
    const r = await db.execute<{ id: number; ten: string }>(sql`
      select u.id, u.display_name as ten from users u
      where u.active and u.display_name ilike ${`%${tenNv}%`}
        and (u.role = 'admin' or exists (select 1 from project_members pm where pm.user_id = u.id and pm.project_id = ${ctx.projectId}))
      limit 5`);
    if (r.rows.length === 0) return JSON.stringify({ loi: `Không thấy nhân viên tên "${tenNv}" trong job.` });
    if (r.rows.length > 1) return JSON.stringify({ loi: "Có nhiều nhân viên trùng tên, hỏi lại người dùng chọn đúng người.", ungVien: r.rows.map((x) => x.ten) });
    nhanVien = Number(r.rows[0].id);
  }
  // docNhatKy / tongTheoNhanVien tự giới hạn nhân viên về chính mình (xemToanBoDon = false).
  const loc: LocNhatKy = { tu, den, nhanVien, loaiKhach: "", loaiViec: "", q: "", ganNhat: false };
  const [tong, dong] = await Promise.all([
    tongTheoNhanVien(ctx.projectId, ctx.user, loc),
    docNhatKy(ctx.projectId, ctx.user, loc, 60),
  ]);
  return JSON.stringify({
    khoang: tu === den ? tu : `${tu} → ${den}`,
    tongTheoNhanVien: tong,
    ghiChuGanNhat: baiNhatKyTheoNguoi(dong, 30),
    trangDayDu: `/nhat-ky?tu=${tu}&den=${den}${nhanVien ? `&nv=${nhanVien}` : ""}`,
  });
}

// ── don_tu_vc_ton ─────────────────────────────────────────────────────────────
async function donTuVc(ctx: { user: NguoiHoi; projectId: number }): Promise<string> {
  const ds = await dsDonTuVcTon(ctx.projectId, SO_NGAY_TU_VC, ctx.user.role !== "admin");
  const xemTien = ctx.user.role === "admin";
  return JSON.stringify({
    soDon: ds.length,
    tongTienCod: xemTien ? ds.reduce((a, r) => a + Number(r.tien ?? 0), 0) : undefined,
    lauNhat: ds.slice(0, 10).map((r) => ({ ma: r.ma, trangThai: tenTrangThaiNhanh(r.ma_nhanh), soNgay: r.so_ngay, khach: r.ten })),
    trangDayDu: "/kho/tu-van-chuyen",
  });
}

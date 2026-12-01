import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, type User } from "@/db/schema";
import { chiaHangCho, docGioHen, type DeXuat } from "@/lib/ai/de-xuat-thuan";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { locKhachLamViec } from "@/lib/khach-an";
import { getNguoiNhanChia } from "@/lib/scope";
import { laDoiBan } from "@/lib/vai-tro";

// ════════════════════════════════════════════════════════════════════════════
// SIMI ĐỀ XUẤT VIỆC (agent giai đoạn 2, 01/12/2026 — chủ: "làm cho a giai đoạn 2 và 3").
// Công cụ ở đây KHÔNG GHI gì: trả bản nháp (`DeXuat`) để khung chat hiện thẻ "Đồng ý". Bấm đồng ý thì
// trình duyệt gọi đúng API của màn thường (notes / resale / status / assign) — quyền kiểm ở đó.
// Ở đây chỉ lọc sớm để SIMI không đề xuất việc người hỏi chắc chắn không làm được.
// ════════════════════════════════════════════════════════════════════════════

type NguoiHoi = Pick<User, "id" | "role">;
const quanLy = (role: string) => role === "admin" || role === "ql";

const TAT_CA: Record<string, Anthropic.Beta.BetaTool> = {
  de_xuat_ghi_chu: {
    name: "de_xuat_ghi_chu",
    description:
      "Soạn sẵn MỘT ghi chú cho khách để người dùng duyệt (không tự lưu): khung chat hiện thẻ, người dùng sửa rồi bấm Đồng ý mới lưu. Dùng khi người dùng nhờ ghi lại kết quả chăm/gọi, hoặc bạn tóm tắt xong và nên lưu lại. Cần mã khách từ tra_khach.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        ma_khach: { type: "integer", description: "Mã khách (leadId)" },
        noi_dung: { type: "string", description: "Nội dung ghi chú, ngắn gọn, không chứa SĐT" },
      },
      required: ["ma_khach", "noi_dung"],
      additionalProperties: false,
    },
  },
  de_xuat_hen: {
    name: "de_xuat_hen",
    description:
      "Đề xuất lịch hẹn gọi lại / hẹn chăm một khách để người dùng duyệt (không tự lưu). Hệ thống tự chọn kiểu hẹn theo việc người dùng đang giữ khách (chăm sau bán hoặc gọi lại). Cần mã khách từ tra_khach.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        ma_khach: { type: "integer", description: "Mã khách (leadId)" },
        luc: { type: "string", description: "Giờ hẹn theo giờ Việt Nam, dạng YYYY-MM-DD HH:mm, trong tương lai" },
        ghi_chu: { type: "string", description: "Lý do / việc cần làm khi tới hẹn, ngắn gọn" },
      },
      required: ["ma_khach", "luc", "ghi_chu"],
      additionalProperties: false,
    },
  },
  de_xuat_chia_hang_cho: {
    name: "de_xuat_chia_hang_cho",
    description:
      "CHỈ quản lý. Lập phương án chia số trong Hàng chờ (khách chưa chia, mới nhất trước) cho đội bán để quản lý duyệt — không tự chia. Máy tính phương án; bạn chỉ trình bày lại.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        so_luong: { type: "integer", description: "Số khách muốn chia (1–200)" },
        ten_nguoi: {
          type: "array",
          items: { type: "string" },
          description: "Tên người nhận (tên hiển thị). Mảng rỗng = mọi người trong đội bán của job.",
        },
        nhom: {
          type: "string",
          enum: ["tat_ca", "sale_page", "cskh_page", "resale", "sale"],
          description: "Chỉ chia cho một nhóm vai trò (tat_ca = cả đội bán). Dùng khi người hỏi nói 'đội Sale page', 'CSKH'…",
        },
        can_bang: {
          type: "boolean",
          description: "true = người đang giữ ít số cần gọi nhận nhiều hơn cho ngang tải; false = chia đều vòng tròn",
        },
      },
      required: ["so_luong", "ten_nguoi", "nhom", "can_bang"],
      additionalProperties: false,
    },
  },
};

export function congCuDeXuat(role: string): Anthropic.Beta.BetaTool[] {
  if (quanLy(role)) return Object.values(TAT_CA);
  if (laDoiBan(role)) return [TAT_CA.de_xuat_ghi_chu, TAT_CA.de_xuat_hen];
  return [];
}

export const laCongCuDeXuat = (ten: string) => ten in TAT_CA;

type KetQua = { noiDung: string; deXuat?: DeXuat };
const loi = (s: string): KetQua => ({ noiDung: JSON.stringify({ loi: s }) });

export async function chayDeXuat(
  ten: string,
  input: Record<string, unknown>,
  ctx: { user: NguoiHoi; projectId: number },
): Promise<KetQua> {
  if (!congCuDeXuat(ctx.user.role).some((c) => c.name === ten)) return loi("Tài khoản này không dùng được đề xuất này.");
  if (ten === "de_xuat_chia_hang_cho") return chiaHangChoDeXuat(input, ctx);

  const leadId = Number(input.ma_khach);
  if (!Number.isInteger(leadId)) return loi("Thiếu mã khách.");
  const [lead] = await db
    .select({
      id: leads.id,
      name: leads.name,
      status: leads.status,
      assignedTo: leads.assignedTo,
      resaleUserId: leads.resaleUserId,
    })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.projectId, ctx.projectId), locKhachLamViec(ctx.user)))
    .limit(1);
  if (!lead) return loi("Không tìm thấy khách này trong job.");
  const cuaMinh = lead.assignedTo === ctx.user.id || lead.resaleUserId === ctx.user.id;
  if (!quanLy(ctx.user.role) && !cuaMinh) return loi("Khách này không do người hỏi phụ trách nên không đề xuất được; chỉ tra cứu.");
  const tenKhach = lead.name ?? `Khách #${lead.id}`;

  if (ten === "de_xuat_ghi_chu") {
    const noiDung = String(input.noi_dung ?? "").trim().slice(0, 2000);
    if (!noiDung) return loi("Ghi chú trống.");
    return {
      noiDung: JSON.stringify({ ok: "Đã soạn bản nháp ghi chú, người dùng cần bấm Đồng ý để lưu." }),
      deXuat: { loai: "ghi_chu", leadId, tenKhach, noiDung },
    };
  }

  // de_xuat_hen — chọn kiểu theo việc người hỏi đang giữ (khớp quyền API resale / status).
  const luc = docGioHen(input.luc);
  if (!luc) return loi("Giờ hẹn không hợp lệ: cần dạng YYYY-MM-DD HH:mm, trong tương lai, không quá 180 ngày.");
  const chamDuoc =
    lead.resaleUserId != null &&
    ["admin", "ql", "sale", "resale"].includes(ctx.user.role) &&
    (quanLy(ctx.user.role) || lead.resaleUserId === ctx.user.id);
  const goiDuoc =
    ["moi", "dang_goi", "hen_lai"].includes(lead.status) && (quanLy(ctx.user.role) || lead.assignedTo === ctx.user.id);
  const cach = chamDuoc ? "cham" : goiDuoc ? "goi" : null;
  if (!cach) return loi("Không đặt hẹn được cho khách này bằng tài khoản người hỏi (khách không ở danh sách gọi hay chăm của họ). Gợi ý họ ghi chú thay.");
  return {
    noiDung: JSON.stringify({ ok: `Đã soạn bản nháp hẹn ${cach === "cham" ? "chăm" : "gọi lại"}, người dùng cần bấm Đồng ý để lưu.` }),
    deXuat: { loai: "hen", cach, leadId, tenKhach, luc: luc.toISOString(), ghiChu: String(input.ghi_chu ?? "").trim().slice(0, 500) },
  };
}

async function chiaHangChoDeXuat(input: Record<string, unknown>, ctx: { user: NguoiHoi; projectId: number }): Promise<KetQua> {
  const soLuong = Math.min(200, Math.max(1, Math.floor(Number(input.so_luong) || 0)));
  const tenMuon = (Array.isArray(input.ten_nguoi) ? input.ten_nguoi : []).map((x) => chuanHoaTen(String(x))).filter(Boolean);
  const VAI: Record<string, string> = { sale_page: "sale_page", cskh_page: "cskh", resale: "resale", sale: "sale" };
  const vai = VAI[String(input.nhom)];
  const doi = (await getNguoiNhanChia(ctx.projectId)).filter((u) => !vai || u.vaiTro === vai);
  const nhan = tenMuon.length
    ? doi.filter((u) => tenMuon.some((t) => chuanHoaTen(u.displayName).includes(t) || chuanHoaTen(u.username) === t))
    : doi;
  if (nhan.length === 0) {
    return loi(`Không khớp người nhận nào. Người nhận được trong nhóm đã chọn: ${doi.map((u) => u.displayName).join(", ") || "(trống)"}.`);
  }
  const [cho, tai] = await Promise.all([
    db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.projectId, ctx.projectId), eq(leads.status, "cho_chia"), locKhachLamViec(ctx.user)))
      .orderBy(desc(leads.createdAt))
      .limit(soLuong),
    db.execute<{ uid: number; n: number }>(sql`
      select assigned_to as uid, count(*)::int as n from leads
      where project_id = ${ctx.projectId} and status in ('moi', 'dang_goi', 'hen_lai') and assigned_to is not null
      group by 1`),
  ]);
  if (cho.length === 0) return loi("Hàng chờ đang trống.");
  const taiMap = new Map(tai.rows.map((r) => [Number(r.uid), Number(r.n)]));
  const phuongAn = chiaHangCho(
    cho.map((c) => c.id),
    nhan.map((u) => ({ userId: u.id, ten: u.displayName, vaiTro: u.vaiTro, dangGiu: taiMap.get(u.id) ?? 0 })),
    input.can_bang !== false,
  );
  const [{ n: tongCho }] = (
    await db.execute<{ n: number }>(sql`
      select count(*)::int as n from leads l where l.project_id = ${ctx.projectId} and l.status = 'cho_chia'
        and l.an_luc is null and l.gop_vao is null`)
  ).rows;
  const deXuat: DeXuat = { loai: "chia_hang_cho", tong: cho.length, conLai: Math.max(0, Number(tongCho) - cho.length), phuongAn };
  return {
    noiDung: JSON.stringify({
      ok: "Đã lập phương án, quản lý cần bấm Áp dụng trên thẻ.",
      soKhachChia: cho.length,
      hangChoConLai: deXuat.conLai,
      phuongAn: phuongAn.map((p) => ({ nguoi: p.ten, dangGiuCanGoi: p.dangGiu, nhanThem: p.leadIds.length })),
    }),
    deXuat,
  };
}

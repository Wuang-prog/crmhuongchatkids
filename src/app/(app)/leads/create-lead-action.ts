"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { leadActivities, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectRole, vaiTroDat } from "@/lib/scope";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { isValidMoney } from "@/lib/money";
import { canSeeWholesale, isWholesalePhone } from "@/lib/wholesale";
import { timHoSoChinh } from "@/lib/mot-sdt";

/**
 * THÊM SỐ BẰNG TAY.
 *
 * Vì sao cần: trước 26/08/2026 lead chỉ vào hệ được bằng ba đường — landing gửi
 * webhook, nhập CSV, hoặc đồng bộ từ Nhanh. Khách cũ giới thiệu người quen gọi thẳng
 * vào thì nhân viên KHÔNG có chỗ nhập, phải nhớ ra giấy hoặc dựng cả file CSV cho
 * một số. Doanh thu đi mất ở đúng chỗ rẻ nhất: khách giới thiệu không tốn tiền quảng cáo.
 *
 * ĐÁNH DẤU NGUỒN RÕ RÀNG: số nhập tay KHÔNG có `campaign_id`, nên các báo cáo quảng
 * cáo (CPL, phễu) vốn lọc theo campaign_id sẽ tự bỏ qua — không làm hỏng chi phí mỗi
 * lead. `thu_cong: true` để tách riêng khi cần đếm.
 */

export type NguonThuCong = "gioi_thieu" | "goi_den" | "inbox" | "khac";

export type TaoLeadInput = {
  projectId: number;
  name: string;
  phone: string;
  product?: string;
  value?: number | null;
  address?: string;
  note?: string;
  nguon?: NguonThuCong;
  /** Gán ngay cho ai. Bỏ trống = vào hàng chờ chia. */
  assignedTo?: number | null;
};

export type TaoLeadResult =
  | { ok: true; leadId: number; trung?: { id: number; ten: string } }
  | { ok: false; error: string; trung?: { id: number; ten: string } };

const NHAN_NGUON: Record<NguonThuCong, string> = {
  gioi_thieu: "Khách giới thiệu",
  goi_den: "Khách gọi đến",
  inbox: "Từ hộp thư",
  khac: "Nhập tay",
};

export async function taoLeadThuCong(
  input: TaoLeadInput,
): Promise<TaoLeadResult> {
  const user = await requireUser();

  // Quyền theo TỪNG JOB (xem lib/scope.ts). Ai làm trong job đều được thêm số —
  // chặn ở đây là chặn đúng người đang cầm khách trên tay.
  const vaiTro = await getProjectRole(user, input.projectId);
  if (!vaiTroDat(vaiTro, ["project_admin", "ql", "sale", "resale"])) {
    return { ok: false, error: "Bạn không thuộc job này." };
  }

  const ten = input.name.trim();
  if (!ten) return { ok: false, error: "Nhập tên khách." };

  const phone = normalizePhone(input.phone ?? "");
  if (!isValidPhone(phone)) {
    return { ok: false, error: "Số điện thoại không hợp lệ." };
  }

  if (input.value != null && !isValidMoney(input.value)) {
    return { ok: false, error: "Giá trị đơn phải là số nguyên ≥ 0." };
  }

  // KHÁCH SỈ / KHÁCH RIÊNG: admin giữ riêng, nhân viên không thêm vào luồng của mình được
  // (thêm xong lead cũng bị ẩn ngay — báo thẳng thay vì để họ tưởng mất số). Admin thêm
  // thì lead mang cờ ẩn như mọi khách sỉ khác.
  const laKhachSi = await isWholesalePhone(phone);
  if (laKhachSi && !canSeeWholesale(user)) {
    return {
      ok: false,
      error:
        "Số này là khách sếp chăm riêng (khách sỉ) — bạn không cần thêm hay gọi.",
    };
  }

  // TRÙNG SỐ — 08/11/2026 CHẶN (chủ: "1 sđt chỉ lên được 1 lần trên CRM", trước chỉ cảnh báo nên
  // một khách thành hai hồ sơ, hai người chăm). Trả hồ sơ cũ để mở ra làm tiếp trên đó.
  const daCo = await timHoSoChinh(db, input.projectId, phone);
  if (daCo) {
    return {
      ok: false,
      error: `Số này đã có hồ sơ #${daCo.id} (${daCo.name})${daCo.nguoiGiu ? ` — ${daCo.nguoiGiu} đang chăm` : ""}${daCo.khoLoai ? " — đang ở kho loại" : ""}. Mỗi SĐT chỉ một hồ sơ: mở hồ sơ đó để ghi chú / gọi.`,
      trung: { id: daCo.id, ten: daCo.name },
    };
  }

  // Gán ngay chỉ khi người gán có quyền quản lý; sale tự thêm thì số về tay chính họ.
  let assignedTo: number | null = null;
  if (vaiTroDat(vaiTro, ["project_admin", "ql"])) {
    assignedTo = input.assignedTo ?? null;
  } else {
    assignedTo = user.id;
  }

  /**
   * CSKH THÊM SỐ THÌ PHẢI THẤY LẠI SỐ ĐÓ (07/09/2026).
   *
   * Màn "Việc của tôi" của người làm chăm sóc KHÔNG liệt kê lead theo `assigned_to`
   * (xem /my: `isResale` bỏ hẳn truy vấn lead gọi) — họ chỉ thấy danh sách theo
   * `resale_user_id`. Nếu chỉ gán `assigned_to` thì số CSKH vừa nhập rơi vào vùng
   * không màn hình nào của họ hiện: nhập xong là mất dấu, đúng cái bệnh mà tính năng
   * này sinh ra để chữa. Nên gán thêm chính họ làm người chăm sóc.
   */
  const laCskh = vaiTroDat(vaiTro, ["resale"]);

  const nguon = input.nguon ?? "khac";
  const now = new Date();

  const [tao] = await db
    .insert(leads)
    .values({
      projectId: input.projectId,
      name: ten,
      phone,
      product: input.product?.trim() || null,
      value: input.value ?? null,
      address: input.address?.trim() || null,
      note: input.note?.trim() || null,
      status: assignedTo ? "moi" : "cho_chia",
      wholesale: laKhachSi,
      assignedTo,
      assignedAt: assignedTo ? now : null,
      ...(laCskh ? { resaleUserId: user.id, resaleAssignedAt: now } : {}),
      sourceMeta: {
        thu_cong: true,
        nguon,
        nguon_nhan: NHAN_NGUON[nguon],
        nguoi_tao: user.id,
        nguoi_tao_ten: user.displayName,
      },
    })
    .returning({ id: leads.id });

  await db.insert(leadActivities).values({
    leadId: tao.id,
    userId: user.id,
    type: "tao",
    content: `Thêm số bằng tay · ${NHAN_NGUON[nguon]}${
      laCskh ? " · CSKH tự nhập, vào luôn danh sách chăm sóc của họ" : ""
    }`,
  });

  revalidatePath("/leads");
  revalidatePath("/my");
  return {
    ok: true,
    leadId: tao.id,
  };
}

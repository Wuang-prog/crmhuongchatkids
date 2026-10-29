"use server";

import { requireUser } from "@/lib/auth";
import { getProjectRole, vaiTroDat } from "@/lib/scope";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { dsSanPhamWeb, traLoiWeb } from "@/lib/web-chat";
import { capNhatSauTin, leadCuaKhoa, luuTinNhanVien, phienCuaJob, type DongTin } from "@/lib/web-chat-db";
import { docLichSuMua, type LichSuMua } from "@/lib/lich-su-mua";
import { TEN_SHOP_CHAT_WEB, tomTatTin, VAI_TRO_CHAT_WEB, type SpWeb } from "@/lib/web-chat-thuan";

/**
 * CỔNG QUYỀN CHAT WEBSITE (30/10/2026): vai trò chat web (admin / QL / CSKH / Sale page) VÀ thuộc job web
 * (admin hệ thống luôn qua). Trước chỉ kiểm vai trò chung — nay kiểm cả thành viên job ở máy chủ.
 */
async function quyenChatWeb() {
  const u = await requireUser();
  if (!VAI_TRO_CHAT_WEB.includes(u.role)) return null;
  const duAn = await duAnWeb();
  if (!duAn) return null;
  if (!vaiTroDat(await getProjectRole(u, duAn.id), ["project_admin", "ql", "cskh", "sale_page"])) return null;
  return { u, duAn };
}

/** Tên lúc gửi — từ phiên đăng nhập ở máy chủ, không nhận từ trình duyệt. */
const tenNv = (u: { displayName: string | null; username: string }) => u.displayName || u.username;

/**
 * Nhân viên trả lời khách trên khung chat web (khách nhận sau vài giây). Web chỉ nhận TÊN SHOP (30/10/2026 —
 * người trả lời là dữ liệu nội bộ); CRM tự ghi người gửi thật vào tin (luuTinNhanVien).
 */
export async function traLoiChatWeb(phien: string, noiDung: string): Promise<{ ok: true; tin: DongTin | null } | { ok: false; loi: string }> {
  const q = await quyenChatWeb();
  if (!q) return { ok: false, loi: "Bạn không có quyền trả lời chat website." };
  if (!(await phienCuaJob(q.duAn.id, String(phien)))) return { ok: false, loi: "Không thấy cuộc chat." };
  const nd = String(noiDung ?? "").trim().slice(0, 2000);
  if (!nd) return { ok: false, loi: "Nhập nội dung trả lời." };
  try {
    const tin = await traLoiWeb(String(phien), TEN_SHOP_CHAT_WEB, nd);
    const ten = tenNv(q.u);
    if (tin) {
      await luuTinNhanVien(String(phien), tin, q.u.id, ten);
      await capNhatSauTin(String(phien), 0, 1, { noiDung: tomTatTin(tin.noiDung, tin.dk), tu: tin.tu, luc: tin.luc });
    }
    return {
      ok: true,
      tin: tin ? { ma: tin.ma, luc: tin.luc.toISOString(), tu: tin.tu, noiDung: tin.noiDung, nv: ten, dk: tin.dk } : null,
    };
  } catch (e) {
    return { ok: false, loi: `Web chưa nhận tin: ${(e as Error).message.slice(0, 160)}` };
  }
}

/** Danh mục SP web cho ô chọn thẻ sản phẩm. */
export async function layDsSanPhamWeb(): Promise<SpWeb[]> {
  if (!(await quyenChatWeb())) return [];
  return dsSanPhamWeb();
}

/**
 * LỊCH SỬ ĐẶT HÀNG của khách trong ô chat (30/10/2026) — chỉ khách của ô đang mở, nhận diện theo SĐT trong job
 * web; dùng lại docLichSuMua (đọc, không sửa đơn). Ô chưa có SĐT → "chua_xac_dinh".
 */
export async function layLichSuDonChatWeb(
  phien: string,
): Promise<{ ok: true; ls: LichSuMua | null; leadId: number | null; luc: number } | { ok: false; loi: string }> {
  const q = await quyenChatWeb();
  if (!q) return { ok: false, loi: "Bạn không có quyền xem đơn của khách này." };
  const o = await phienCuaJob(q.duAn.id, String(phien));
  if (!o) return { ok: false, loi: "Không thấy cuộc chat." };
  const leadId = await leadCuaKhoa(q.duAn.id, o.khoa);
  if (!leadId) return { ok: true, ls: null, leadId: null, luc: Date.now() };
  return { ok: true, ls: await docLichSuMua(leadId), leadId, luc: Date.now() };
}

/**
 * GỬI THẺ SẢN PHẨM cho khách (28/10/2026 — shop: "khi CRM gửi thẻ sản phẩm cho khách, nhớ kèm luôn ten,
 * gia, anh trong dinhKem để web lưu đủ"). SP tra lại ở máy chủ theo id (không tin trình duyệt).
 */
export async function guiTheSanPham(phien: string, spId: string): Promise<{ ok: true; tin: DongTin | null } | { ok: false; loi: string }> {
  const q = await quyenChatWeb();
  if (!q) return { ok: false, loi: "Bạn không có quyền trả lời chat website." };
  if (!(await phienCuaJob(q.duAn.id, String(phien)))) return { ok: false, loi: "Không thấy cuộc chat." };
  const sp = (await dsSanPhamWeb()).find((x) => x.id === String(spId));
  if (!sp) return { ok: false, loi: "Không thấy sản phẩm trên web (danh mục vừa đổi?)." };
  const dinhKem = { loai: "sp", id: sp.id, moi: true, ten: sp.ten, gia: sp.gia ?? 0, anh: sp.anh ?? "" };
  const nv = TEN_SHOP_CHAT_WEB;
  const ten = tenNv(q.u);
  try {
    // Thử gửi thẻ không kèm chữ; web đòi nội dung thì gửi kèm tên sản phẩm.
    // Chỉ gửi lại khi web BÁO LỖI (ném) — web nhận rồi mà không trả tin thì KHÔNG gửi lần 2 (trùng thẻ).
    let tin;
    try {
      tin = await traLoiWeb(String(phien), nv, "", dinhKem);
    } catch {
      tin = await traLoiWeb(String(phien), nv, sp.ten, dinhKem);
    }
    if (tin) {
      await luuTinNhanVien(String(phien), { ...tin, dk: tin.dk ?? dinhKem }, q.u.id, ten);
      await capNhatSauTin(String(phien), 0, 1, { noiDung: tomTatTin(tin.noiDung, tin.dk), tu: tin.tu, luc: tin.luc });
    }
    return { ok: true, tin: tin ? { ma: tin.ma, luc: tin.luc.toISOString(), tu: tin.tu, noiDung: tin.noiDung, nv: ten, dk: tin.dk ?? dinhKem } : null };
  } catch (e) {
    return { ok: false, loi: `Web chưa nhận thẻ: ${(e as Error).message.slice(0, 160)}` };
  }
}

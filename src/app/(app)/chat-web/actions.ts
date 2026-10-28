"use server";

import { requireUser } from "@/lib/auth";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { dsSanPhamWeb, traLoiWeb } from "@/lib/web-chat";
import { capNhatSauTin, luuTin, phienCuaJob, type DongTin } from "@/lib/web-chat-db";
import { tomTatTin, VAI_TRO_CHAT_WEB, type SpWeb } from "@/lib/web-chat-thuan";

/** Nhân viên trả lời khách trên khung chat web (khách nhận sau vài giây). Tên NV = tên hiển thị CRM. */
export async function traLoiChatWeb(phien: string, noiDung: string): Promise<{ ok: true; tin: DongTin | null } | { ok: false; loi: string }> {
  const u = await requireUser();
  if (!VAI_TRO_CHAT_WEB.includes(u.role)) return { ok: false, loi: "Bạn không có quyền trả lời chat website." };
  const duAn = await duAnWeb();
  if (!duAn || !(await phienCuaJob(duAn.id, String(phien)))) return { ok: false, loi: "Không thấy cuộc chat." };
  const nd = String(noiDung ?? "").trim().slice(0, 2000);
  if (!nd) return { ok: false, loi: "Nhập nội dung trả lời." };
  try {
    const tin = await traLoiWeb(String(phien), u.displayName || u.username, nd);
    if (tin) {
      await luuTin(String(phien), [tin]);
      await capNhatSauTin(String(phien), 0, 1, { noiDung: tomTatTin(tin.noiDung, tin.dk), tu: tin.tu, luc: tin.luc });
    }
    return {
      ok: true,
      tin: tin ? { ma: tin.ma, luc: tin.luc.toISOString(), tu: tin.tu, noiDung: tin.noiDung, nv: tin.nv, dk: tin.dk } : null,
    };
  } catch (e) {
    return { ok: false, loi: `Web chưa nhận tin: ${(e as Error).message.slice(0, 160)}` };
  }
}

/** Danh mục SP web cho ô chọn thẻ sản phẩm. */
export async function layDsSanPhamWeb(): Promise<SpWeb[]> {
  const u = await requireUser();
  if (!VAI_TRO_CHAT_WEB.includes(u.role)) return [];
  return dsSanPhamWeb();
}

/**
 * GỬI THẺ SẢN PHẨM cho khách (28/10/2026 — shop: "khi CRM gửi thẻ sản phẩm cho khách, nhớ kèm luôn ten,
 * gia, anh trong dinhKem để web lưu đủ"). SP tra lại ở máy chủ theo id (không tin trình duyệt).
 */
export async function guiTheSanPham(phien: string, spId: string): Promise<{ ok: true; tin: DongTin | null } | { ok: false; loi: string }> {
  const u = await requireUser();
  if (!VAI_TRO_CHAT_WEB.includes(u.role)) return { ok: false, loi: "Bạn không có quyền trả lời chat website." };
  const duAn = await duAnWeb();
  if (!duAn || !(await phienCuaJob(duAn.id, String(phien)))) return { ok: false, loi: "Không thấy cuộc chat." };
  const sp = (await dsSanPhamWeb()).find((x) => x.id === String(spId));
  if (!sp) return { ok: false, loi: "Không thấy sản phẩm trên web (danh mục vừa đổi?)." };
  const dinhKem = { loai: "sp", id: sp.id, moi: true, ten: sp.ten, gia: sp.gia ?? 0, anh: sp.anh ?? "" };
  const nv = u.displayName || u.username;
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
      await luuTin(String(phien), [tin]);
      await capNhatSauTin(String(phien), 0, 1, { noiDung: tomTatTin(tin.noiDung, tin.dk), tu: tin.tu, luc: tin.luc });
    }
    return { ok: true, tin: tin ? { ma: tin.ma, luc: tin.luc.toISOString(), tu: tin.tu, noiDung: tin.noiDung, nv: tin.nv, dk: tin.dk ?? dinhKem } : null };
  } catch (e) {
    return { ok: false, loi: `Web chưa nhận thẻ: ${(e as Error).message.slice(0, 160)}` };
  }
}

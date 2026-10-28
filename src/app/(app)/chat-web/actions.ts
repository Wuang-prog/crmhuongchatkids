"use server";

import { requireUser } from "@/lib/auth";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { traLoiWeb } from "@/lib/web-chat";
import { capNhatSauTin, luuTin, phienCuaJob, type DongTin } from "@/lib/web-chat-db";
import { tomTatTin, VAI_TRO_CHAT_WEB } from "@/lib/web-chat-thuan";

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

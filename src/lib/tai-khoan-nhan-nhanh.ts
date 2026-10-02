import "server-only";
import { postV3 } from "@/lib/nhanh";
import type { CauHinhNhanh } from "@/lib/nhanh-cred";
import { locTaiKhoanNhan, type TaiKhoanNhan } from "@/lib/tai-khoan-nhan";

/**
 * Danh sách TÀI KHOẢN NHẬN TIỀN của cửa hàng Nhanh (02/10/2026) — /v3.0/accounting/account.
 * Nhớ tạm 10 phút theo cửa hàng: danh mục tài khoản gần như không đổi, mà mỗi lần mở hộp
 * lên đơn gọi Nhanh thì chậm và tốn quota. Lỗi → không nhớ, lần sau gọi lại.
 */
const NHO_MS = 10 * 60_000;
const g = globalThis as { __taiKhoanNhan?: Map<string, { luc: number; ds: TaiKhoanNhan[] }> };
const nho = (g.__taiKhoanNhan ??= new Map());

export async function dsTaiKhoanNhan(cfg: CauHinhNhanh): Promise<{ ok: true; ds: TaiKhoanNhan[] } | { ok: false; loi: string }> {
  const cu = nho.get(cfg.businessId);
  if (cu && Date.now() - cu.luc < NHO_MS) return { ok: true, ds: cu.ds };
  try {
    const j = (await postV3(
      "/accounting/account",
      { filters: { types: [1, 3], status: [1] }, paginator: { size: 100 } },
      cfg.dungChung ? undefined : cfg,
    )) as { code?: number; data?: unknown; messages?: unknown } | null;
    if (!j || j.code !== 1) {
      return { ok: false, loi: `Nhanh không trả danh sách tài khoản: ${j?.messages ? JSON.stringify(j.messages) : "không rõ"}` };
    }
    const ds = locTaiKhoanNhan(j.data);
    nho.set(cfg.businessId, { luc: Date.now(), ds });
    return { ok: true, ds };
  } catch (e) {
    return { ok: false, loi: `Không gọi được Nhanh: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * Kiểm + dựng phần TIỀN TRẢ TRƯỚC cho đơn gửi Nhanh (lên đơn + sửa đơn dùng chung). Có
 * tiền mà chưa chọn tài khoản, hoặc tài khoản không thuộc cửa hàng này → báo lỗi NGAY ở
 * CRM, không để Nhanh từ chối rồi sale phải đoán vì sao.
 */
export async function traTruocChoNhanh(
  cfg: CauHinhNhanh,
  soTien: number,
  hinhThuc: unknown,
  taiKhoanId: unknown,
): Promise<
  | {
      ok: true;
      truong: { moneyDeposit: number; moneyTransfer: number; depositAccountId: number | null; transferAccountId: number | null };
    }
  | { ok: false; loi: string }
> {
  if (!(soTien > 0)) return { ok: true, truong: { moneyDeposit: 0, moneyTransfer: 0, depositAccountId: null, transferAccountId: null } };
  const id = Number(taiKhoanId);
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, loi: "Đơn có tiền cọc/chuyển khoản — chọn Tài khoản nhận tiền trước khi gửi." };
  }
  const ds = await dsTaiKhoanNhan(cfg);
  if (!ds.ok) return { ok: false, loi: `${ds.loi}. Thử lại sau ít phút, hoặc để tiền cọc = 0.` };
  if (!ds.ds.some((t) => t.id === id)) {
    return { ok: false, loi: "Tài khoản nhận tiền không thuộc cửa hàng Nhanh của job này — chọn lại." };
  }
  return hinhThuc === "coc"
    ? { ok: true, truong: { moneyDeposit: soTien, moneyTransfer: 0, depositAccountId: id, transferAccountId: null } }
    : { ok: true, truong: { moneyDeposit: 0, moneyTransfer: soTien, depositAccountId: null, transferAccountId: id } };
}

import "server-only";
import { postV3, type NhanhCred } from "@/lib/nhanh";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";

// ════════════════════════════════════════════════════════════════════════════
// HÀNH TRÌNH ĐƠN NHƯ TRÊN NHANH (03/11/2026 — chủ: "tình trạng đơn hàng có thể thể hiện chi tiết hành
// trình đơn như trên nhanh được không"). Nhanh v3 `/order/history` (CHỈ ĐỌC), hai loại:
//   · mặc định (loguser): thao tác trên Nhanh — tạo, xác nhận, in, đóng gói, gửi hãng, đổi trạng thái…
//     kèm người làm + trạng thái cũ → mới. Mã bước: apidocs.nhanh.vn/v3/modelconstant (Order Step).
//   · `type: "logcarrier"`: lịch trình hãng vận chuyển (bưu cục nhận kiện, chuyển kiện, giao…).
// Đọc trực tiếp lúc mở trang chi tiết đơn, nhớ 5 phút / đơn — không lưu vào CSDL.
// ════════════════════════════════════════════════════════════════════════════

const BUOC: Record<number, string> = {
  1: "Tạo đơn hàng", 2: "Xác nhận", 3: "In đơn hàng", 4: "Vận chuyển", 6: "Sửa đơn hàng", 7: "Đổi trạng thái",
  8: "Gửi đơn sang hãng vận chuyển", 9: "Cập nhật tiền chuyển khoản", 10: "Đổi kho hàng", 11: "Thêm vào biên bản bàn giao",
  12: "Xoá khỏi biên bản bàn giao", 13: "Hãng vận chuyển cập nhật trạng thái", 14: "Đổi hãng vận chuyển", 15: "Báo hãng vận chuyển huỷ",
  16: "Hãng vận chuyển trả mã vận đơn", 17: "Xoá đơn hàng", 18: "Trả về trạng thái và khối lượng", 19: "Thêm nội dung đơn hàng",
  20: "Cập nhật qua API", 21: "Hãng vận chuyển đã nhận hàng", 22: "Gộp đơn hàng", 23: "Gộp đơn hàng (lỗi)",
  25: "Gửi đơn sang hãng vận chuyển (lỗi)", 26: "Đổi mã vận đơn", 27: "Lấy trạng thái từ hãng vận chuyển",
  28: "Đổi trạng thái từ biên bản bàn giao", 29: "Chuyển từ tour sang biên bản", 30: "Lỗi huỷ đơn hãng vận chuyển",
  31: "Lỗi lấy lịch trình hãng vận chuyển", 32: "Vượt cân", 33: "Đối soát lỗi", 34: "Import đơn hàng", 35: "Import trạng thái",
  36: "Đang đối soát", 37: "Đã đối soát", 38: "Tạo hoá đơn bán lẻ", 39: "Chuyển sang bán sỉ", 40: "Chuyển kho",
  41: "Copy đơn hàng", 42: "Đóng gói", 43: "Cập nhật nhân viên đóng gói", 44: "Tạo đơn giao một phần", 45: "Xoá khỏi tour",
  46: "Tạo link thanh toán", 47: "Tạo phiếu xuất kho", 48: "Tạo phiếu nhập kho", 49: "Xoá phiếu xuất kho", 50: "Xoá phiếu nhập kho",
  51: "Gửi thông tin sang Vpage", 52: "Huỷ ghép giao dịch chuyển khoản", 53: "Nhập hoàn kho", 54: "Tách đơn hàng",
  55: "Gửi hàng đa điểm", 56: "Sửa COD", 57: "Cập nhật nhân viên bán hàng", 58: "Tạo hoá đơn điện tử",
};

export type ThaoTacNhanh = { luc: string; buoc: string; tu: string | null; den: string | null; boi: string | null };
export type MocVanChuyen = { luc: string; buoc: string; noiDung: string };
export type HanhTrinhDon = { ok: boolean; loi?: string; thaoTac: ThaoTacNhanh[]; vanChuyen: MocVanChuyen[]; hang: string | null };

const g = globalThis as unknown as { __hanhTrinh?: Map<string, { luc: number; v: HanhTrinhDon }> };
const nho = (g.__hanhTrinh ??= new Map());

const lucUnix = (v: unknown): string | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 1_000_000_000 ? new Date(n * 1000).toISOString() : null;
};
const tenTt = (v: unknown): string | null => {
  const n = Number(v);
  return v == null || !Number.isFinite(n) ? null : (tenTrangThaiNhanh(n) ?? `Mã ${n}`);
};

type DongLog = { step?: unknown; status?: unknown; createdAt?: unknown; createdBy?: unknown };
type DongCarrier = { logs?: { timestamp?: unknown; step?: unknown; content?: unknown }[]; carrier?: { name?: unknown } };

export async function hanhTrinhDon(nhanhOrderId: string, cred: NhanhCred): Promise<HanhTrinhDon> {
  const id = Number(nhanhOrderId);
  if (!Number.isFinite(id) || id <= 0) return { ok: false, loi: "Mã đơn không hợp lệ.", thaoTac: [], vanChuyen: [], hang: null };
  const khoa = `${cred.businessId}:${id}`;
  const cu = nho.get(khoa);
  if (cu && Date.now() - cu.luc < 5 * 60_000) return cu.v;
  try {
    const [a, b] = await Promise.all([
      postV3("/order/history", { filters: { orderIds: [id] } }, cred) as Promise<{ code?: number; data?: DongLog[] } | null>,
      postV3("/order/history", { filters: { orderIds: [id], type: "logcarrier" } }, cred) as Promise<{ code?: number; data?: DongCarrier[] } | null>,
    ]);
    const thaoTac: ThaoTacNhanh[] = (a?.code === 1 && Array.isArray(a.data) ? a.data : [])
      .map((x) => {
        const st = x.status && typeof x.status === "object" && !Array.isArray(x.status) ? (x.status as { old?: unknown; new?: unknown }) : null;
        const buoc = Number(x.step);
        return {
          luc: lucUnix(x.createdAt) ?? "",
          buoc: BUOC[buoc] ?? `Thao tác ${x.step}`,
          tu: st ? tenTt(st.old) : null,
          den: st ? tenTt(st.new) : null,
          boi: x.createdBy ? String(x.createdBy) : null,
        };
      })
      .filter((x) => x.luc)
      .sort((p, q) => q.luc.localeCompare(p.luc));
    const dongVc = b?.code === 1 && Array.isArray(b.data) ? b.data[0] : undefined;
    const vanChuyen: MocVanChuyen[] = (dongVc?.logs ?? [])
      .map((x) => ({ luc: lucUnix(x.timestamp) ?? "", buoc: x.step === "CreateOrder" ? "Tạo đơn" : String(x.step ?? ""), noiDung: String(x.content ?? "") }))
      .filter((x) => x.luc)
      .sort((p, q) => q.luc.localeCompare(p.luc));
    const v: HanhTrinhDon = {
      ok: a?.code === 1 || b?.code === 1,
      loi: a?.code === 1 || b?.code === 1 ? undefined : "Nhanh chưa trả lịch sử đơn — thử lại sau.",
      thaoTac,
      vanChuyen,
      hang: dongVc?.carrier?.name ? String(dongVc.carrier.name) : null,
    };
    if (v.ok) nho.set(khoa, { luc: Date.now(), v });
    return v;
  } catch {
    return { ok: false, loi: "Không kết nối được Nhanh — thử lại sau.", thaoTac: [], vanChuyen: [], hang: null };
  }
}

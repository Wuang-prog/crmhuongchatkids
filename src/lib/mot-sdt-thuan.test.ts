import { describe, expect, it } from "vitest";
import { chonHoSoChinh, quyetDinhNoi } from "@/lib/mot-sdt-thuan";

const h = (o: Partial<Parameters<typeof quyetDinhNoi>[0]>) => ({
  status: "moi",
  assignedTo: null,
  saleConLam: false,
  resaleUserId: null,
  cskhConLam: false,
  ...o,
});

describe("khách quay lại — giữ người đang chăm", () => {
  it("sale đang gọi giữ khách, không về hàng chờ", () => {
    const q = quyetDinhNoi(h({ status: "hen_lai", assignedTo: 5, saleConLam: true }));
    expect(q).toMatchObject({ nguoiGiu: [5], saleGiu: true, veHangCho: false, khachCuQuayLai: false });
  });
  it("CSKH đang chăm giữ khách đã mua", () => {
    const q = quyetDinhNoi(h({ status: "len_don", assignedTo: 5, saleConLam: true, resaleUserId: 9, cskhConLam: true }));
    expect(q.nguoiGiu).toEqual([9]);
    expect(q.khachCuQuayLai).toBe(false);
  });
  it("sale đã bỏ / nghỉ việc → về hàng chờ", () => {
    expect(quyetDinhNoi(h({ status: "bo", assignedTo: 5, saleConLam: true })).veHangCho).toBe(true);
    expect(quyetDinhNoi(h({ status: "dang_goi", assignedTo: 5, saleConLam: false })).veHangCho).toBe(true);
  });
  it("đã mua, không ai chăm → thẻ khách cũ quay lại, không đổi trạng thái", () => {
    const q = quyetDinhNoi(h({ status: "len_don", assignedTo: 5, saleConLam: true }));
    expect(q).toMatchObject({ nguoiGiu: [], veHangCho: false, khachCuQuayLai: true });
  });
  it("đang chờ chia thì để nguyên", () => {
    expect(quyetDinhNoi(h({ status: "cho_chia" }))).toMatchObject({ veHangCho: false, khachCuQuayLai: false, nguoiGiu: [] });
  });
});

describe("chọn hồ sơ chính", () => {
  const d = (s: string) => new Date(s);
  it("ưu tiên có người giữ, rồi có đơn, rồi cũ nhất", () => {
    const ds = [
      { id: 1, coNguoiGiu: false, coDon: true, taoLuc: d("2026-01-01") },
      { id: 2, coNguoiGiu: true, coDon: false, taoLuc: d("2026-05-01") },
      { id: 3, coNguoiGiu: false, coDon: false, taoLuc: d("2025-01-01") },
    ];
    expect(chonHoSoChinh(ds)?.id).toBe(2);
    expect(chonHoSoChinh(ds.filter((x) => x.id !== 2))?.id).toBe(1);
    expect(chonHoSoChinh([ds[2], { ...ds[2], id: 4, taoLuc: d("2026-01-01") }])?.id).toBe(3);
    expect(chonHoSoChinh([])).toBeNull();
  });
});

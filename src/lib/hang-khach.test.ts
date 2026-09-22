import { describe, expect, it } from "vitest";
import {
  NGUONG_HANG,
  tinhDiemKhach,
  tinhHangKhach,
  isHangKhach,
} from "./hang-khach";

const NOW = Date.UTC(2026, 8, 18); // 18/09/2026
const ngayTruoc = (n: number) => new Date(NOW - n * 86_400_000);

describe("tinhHangKhach", () => {
  it("chưa mua gì → tiềm năng, không ngủ đông", () => {
    const r = tinhHangKhach(
      { soDonGiao: 0, tongTien: 0, soDonHong: 0, donCuoiAt: null },
      NOW,
    );
    expect(r).toEqual({
      hang: "tiem_nang",
      nguDong: false,
      coDonHong: false,
      ngayTuDonCuoi: null,
    });
  });

  it("1 đơn → mới", () => {
    expect(
      tinhHangKhach(
        { soDonGiao: 1, tongTien: 500_000, soDonHong: 0, donCuoiAt: ngayTruoc(3) },
        NOW,
      ).hang,
    ).toBe("moi");
  });

  it("2–4 đơn → thân thiết; 5 đơn → VIP", () => {
    for (const n of [2, 3, 4]) {
      expect(
        tinhHangKhach(
          { soDonGiao: n, tongTien: 1_000_000, soDonHong: 0, donCuoiAt: ngayTruoc(1) },
          NOW,
        ).hang,
      ).toBe("than_thiet");
    }
    expect(
      tinhHangKhach(
        { soDonGiao: 5, tongTien: 1_000_000, soDonHong: 0, donCuoiAt: ngayTruoc(1) },
        NOW,
      ).hang,
    ).toBe("vip");
  });

  it("ít đơn nhưng tổng tiền ≥ 10tr → VIP", () => {
    expect(
      tinhHangKhach(
        {
          soDonGiao: 1,
          tongTien: NGUONG_HANG.VIP_TIEN,
          soDonHong: 0,
          donCuoiAt: ngayTruoc(1),
        },
        NOW,
      ).hang,
    ).toBe("vip");
  });

  it("có đơn trả/hủy → rủi ro, trừ VIP (giữ VIP nhưng cắm cờ)", () => {
    const thuong = tinhHangKhach(
      { soDonGiao: 2, tongTien: 900_000, soDonHong: 1, donCuoiAt: ngayTruoc(1) },
      NOW,
    );
    expect(thuong.hang).toBe("rui_ro");
    expect(thuong.coDonHong).toBe(true);

    const vip = tinhHangKhach(
      { soDonGiao: 8, tongTien: 6_000_000, soDonHong: 1, donCuoiAt: ngayTruoc(1) },
      NOW,
    );
    expect(vip.hang).toBe("vip");
    expect(vip.coDonHong).toBe(true);

    // Chỉ có đơn hỏng, chưa giao thành công đơn nào → vẫn rủi ro (không phải tiềm năng).
    expect(
      tinhHangKhach(
        { soDonGiao: 0, tongTien: 0, soDonHong: 1, donCuoiAt: null },
        NOW,
      ).hang,
    ).toBe("rui_ro");
  });

  it("ngủ đông khi đơn cuối > 180 ngày; đúng mốc 180 chưa tính", () => {
    const im = tinhHangKhach(
      { soDonGiao: 3, tongTien: 1_500_000, soDonHong: 0, donCuoiAt: ngayTruoc(181) },
      NOW,
    );
    expect(im.nguDong).toBe(true);
    expect(im.ngayTuDonCuoi).toBe(181);
    expect(im.hang).toBe("than_thiet"); // ngủ đông là cờ, không đổi hạng

    expect(
      tinhHangKhach(
        { soDonGiao: 3, tongTien: 1_500_000, soDonHong: 0, donCuoiAt: ngayTruoc(180) },
        NOW,
      ).nguDong,
    ).toBe(false);
  });

  it("nhận chuỗi ISO cho donCuoiAt; chuỗi hỏng → coi như chưa biết ngày", () => {
    expect(
      tinhHangKhach(
        {
          soDonGiao: 1,
          tongTien: 1,
          soDonHong: 0,
          donCuoiAt: ngayTruoc(10).toISOString(),
        },
        NOW,
      ).ngayTuDonCuoi,
    ).toBe(10);
    expect(
      tinhHangKhach(
        { soDonGiao: 1, tongTien: 1, soDonHong: 0, donCuoiAt: "không phải ngày" },
        NOW,
      ).ngayTuDonCuoi,
    ).toBeNull();
  });

  it("số âm/NaN đầu vào không làm vỡ luật", () => {
    const r = tinhHangKhach(
      { soDonGiao: -2, tongTien: Number.NaN, soDonHong: -1, donCuoiAt: null },
      NOW,
    );
    expect(r.hang).toBe("tiem_nang");
    expect(r.coDonHong).toBe(false);
  });
});

describe("tinhDiemKhach", () => {
  it("chưa mua → 0 điểm, nhãn 'Chưa mua hàng'", () => {
    const d = tinhDiemKhach(
      { soDonGiao: 0, tongTien: 0, soDonHong: 0, donCuoiAt: null },
      NOW,
    );
    expect(d.diem).toBe(0);
    expect(d.nhan).toBe("Chưa mua hàng");
  });

  it("khách lớn mua gần đây → 100", () => {
    const d = tinhDiemKhach(
      { soDonGiao: 87, tongTien: 172_000_000, soDonHong: 0, donCuoiAt: ngayTruoc(3) },
      NOW,
    );
    expect(d).toMatchObject({ diem: 100, tanSuat: 35, giaTri: 35, ganDay: 30, phat: 0 });
    expect(d.nhan).toBe("Khách hàng tiềm năng cao");
  });

  it("1 đơn 7,59tr cách 4 ngày → 5 + 26,6 + 30 ≈ 62", () => {
    const d = tinhDiemKhach(
      { soDonGiao: 1, tongTien: 7_592_400, soDonHong: 0, donCuoiAt: ngayTruoc(4) },
      NOW,
    );
    expect(d.diem).toBe(62);
    expect(d.nhan).toBe("Tiềm năng khá");
  });

  it("gần đây giảm đều: 197 ngày ≈ giữa 30 và 365 → 15 điểm", () => {
    const d = tinhDiemKhach(
      { soDonGiao: 1, tongTien: 0, soDonHong: 0, donCuoiAt: ngayTruoc(197.5) },
      NOW,
    );
    expect(d.ganDay).toBe(15);
    // ≥365 ngày → 0
    expect(
      tinhDiemKhach(
        { soDonGiao: 1, tongTien: 0, soDonHong: 0, donCuoiAt: ngayTruoc(400) },
        NOW,
      ).ganDay,
    ).toBe(0);
  });

  it("đơn hỏng trừ 15/đơn, không âm", () => {
    const d = tinhDiemKhach(
      { soDonGiao: 1, tongTien: 500_000, soDonHong: 2, donCuoiAt: ngayTruoc(1) },
      NOW,
    );
    // 5 + 1.75 + 30 - 30 ≈ 7
    expect(d.phat).toBe(30);
    expect(d.diem).toBe(7);
    expect(d.nhan).toBe("Rủi ro trả / hủy");
    expect(
      tinhDiemKhach(
        { soDonGiao: 0, tongTien: 0, soDonHong: 3, donCuoiAt: null },
        NOW,
      ).diem,
    ).toBe(0);
  });
});

describe("isHangKhach", () => {
  it("chỉ nhận đúng 5 giá trị", () => {
    expect(isHangKhach("vip")).toBe(true);
    expect(isHangKhach("VIP")).toBe(false);
    expect(isHangKhach("")).toBe(false);
    expect(isHangKhach(null)).toBe(false);
  });
});

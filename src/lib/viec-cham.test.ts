import { describe, it, expect } from "vitest";
import {
  MOC_CHAM,
  AN_HAN_NGAY,
  hanMoc,
  mocCanSinh,
  mocCanSinhTheoLienHe,
  ngayGiaoSomNhatCanQuet,
} from "./viec-cham";

const NGAY = 86_400_000;
/** 10:00 giờ VN ngày 13/08/2026 */
const BAY_GIO = new Date("2026-08-13T10:00:00.000+07:00");
const truoc = (ngay: number, gio = 10) =>
  new Date(
    new Date(`2026-08-13T${String(gio).padStart(2, "0")}:00:00.000+07:00`).getTime() -
      ngay * NGAY,
  );

describe("hanMoc", () => {
  it("cộng đúng số ngày và ghim 08:00 giờ VN", () => {
    const h = hanMoc(new Date("2026-08-01T21:30:00.000+07:00"), 3);
    expect(h.toISOString()).toBe("2026-08-04T01:00:00.000Z"); // 08:00 +07:00
  });

  it("giao lúc nửa đêm giờ VN vẫn ra đúng ngày VN, không lùi 1 ngày", () => {
    // 00:30 ngày 01/08 giờ VN = 17:30 ngày 31/07 UTC — dễ lệch nếu tính theo UTC
    const h = hanMoc(new Date("2026-08-01T00:30:00.000+07:00"), 7);
    expect(h.toISOString()).toBe("2026-08-08T01:00:00.000Z");
  });

  it("nhảy đúng qua ranh giới tháng", () => {
    const h = hanMoc(new Date("2026-08-25T09:00:00.000+07:00"), 15);
    expect(h.toISOString()).toBe("2026-09-09T01:00:00.000Z");
  });
});

describe("mocCanSinh", () => {
  it("giao 3 ngày trước → chỉ tới mốc 3", () => {
    expect(mocCanSinh(truoc(3), BAY_GIO)).toEqual([3]);
  });

  it("giao 7 ngày trước → tới D3, D7 (29/09/2026: bỏ mốc 5)", () => {
    expect(mocCanSinh(truoc(7), BAY_GIO)).toEqual([3, 7]);
  });

  it("6 mốc chủ chốt 29/09/2026: D3 · D7 · D15 · D30 · D45 · D60", () => {
    expect([...MOC_CHAM]).toEqual([3, 7, 15, 30, 45, 60]);
    expect(mocCanSinh(truoc(30), BAY_GIO)).toEqual([30]);
    expect(mocCanSinh(truoc(45), BAY_GIO)).toEqual([45]);
    expect(mocCanSinh(truoc(60), BAY_GIO)).toEqual([60]);
  });

  it("giao 2 ngày trước → chưa tới mốc nào", () => {
    expect(mocCanSinh(truoc(2), BAY_GIO)).toEqual([]);
  });

  it("mốc đã có việc thì không sinh lại", () => {
    expect(mocCanSinh(truoc(7), BAY_GIO, { daCo: new Set([3]) })).toEqual([7]);
  });

  it("khách cũ 400 ngày → KHÔNG sinh việc nào (chặn đổ 3.875 khách cũ vào lịch)", () => {
    expect(mocCanSinh(truoc(400), BAY_GIO)).toEqual([]);
  });

  it("quá hạn vừa đúng cửa sổ ân hạn thì còn sinh, quá 1 ngày thì thôi", () => {
    // mốc 60 (xa nhất từ 29/09/2026): giao cách đây 60+7 ngày → hạn đúng bằng mép ân hạn
    expect(mocCanSinh(truoc(60 + AN_HAN_NGAY), BAY_GIO)).toContain(60);
    expect(mocCanSinh(truoc(60 + AN_HAN_NGAY + 1), BAY_GIO)).not.toContain(60);
  });

  it("đúng hôm tới hạn: trước 08:00 chưa hiện, sau 08:00 mới hiện", () => {
    const giao = new Date("2026-08-10T09:00:00.000+07:00");
    const truoc8 = new Date("2026-08-13T07:59:00.000+07:00");
    const sau8 = new Date("2026-08-13T08:01:00.000+07:00");
    expect(mocCanSinh(giao, truoc8)).toEqual([]);
    expect(mocCanSinh(giao, sau8)).toEqual([3]);
  });

  it("không bao giờ trả mốc lạ ngoài danh sách đã chốt", () => {
    for (let n = 0; n <= 80; n++) {
      for (const m of mocCanSinh(truoc(n), BAY_GIO)) {
        expect(MOC_CHAM).toContain(m);
      }
    }
  });
});

describe("ngayGiaoSomNhatCanQuet", () => {
  it("lùi đủ xa để không bỏ sót mốc xa nhất (60) còn trong ân hạn", () => {
    const som = ngayGiaoSomNhatCanQuet(BAY_GIO);
    // khách giao đúng 60+7 ngày trước vẫn phải nằm trong khoảng quét
    expect(truoc(60 + AN_HAN_NGAY).getTime()).toBeGreaterThan(som.getTime());
  });
});

describe("mocCanSinhTheoLienHe — mốc tính từ lần liên hệ gần nhất (19/10/2026)", () => {
  const vn = (s: string) => new Date(`${s}T10:00:00.000+07:00`);
  const h8 = (s: string) => new Date(`${s}T08:00:00.000+07:00`).toISOString();
  const giao = vn("2026-10-01");

  it("chưa liên hệ → y lịch cũ (giao + N)", () => {
    const kq = mocCanSinhTheoLienHe(giao, vn("2026-10-08"));
    expect(kq.map((x) => [x.moc, x.han.toISOString()])).toEqual([
      [3, h8("2026-10-04")],
      [7, h8("2026-10-08")],
    ]);
  });

  it("ví dụ chủ: D3 chăm trễ ngày 6/10 → D7 hạn 10/10 (6 + 4)", () => {
    const daCo = new Map([[3, new Date(h8("2026-10-04"))]]);
    const lienHe = new Date("2026-10-06T15:00:00.000+07:00");
    expect(mocCanSinhTheoLienHe(giao, vn("2026-10-09"), { daCo, lienHeCuoi: lienHe })).toEqual([]);
    const kq = mocCanSinhTheoLienHe(giao, vn("2026-10-10"), { daCo, lienHeCuoi: lienHe });
    expect(kq.map((x) => [x.moc, x.han.toISOString()])).toEqual([[7, h8("2026-10-10")]]);
  });

  it("D7 ghi chú 10/10 → D15 hạn 18/10 (10 + 8); D15 ghi chú 20/10 → D30 hạn 4/11 (+15)", () => {
    const daCo = new Map([
      [3, new Date(h8("2026-10-04"))],
      [7, new Date(h8("2026-10-10"))],
    ]);
    const kq = mocCanSinhTheoLienHe(giao, vn("2026-10-18"), { daCo, lienHeCuoi: vn("2026-10-10") });
    expect(kq.map((x) => [x.moc, x.han.toISOString()])).toEqual([[15, h8("2026-10-18")]]);
    daCo.set(15, new Date(h8("2026-10-18")));
    expect(mocCanSinhTheoLienHe(giao, vn("2026-11-03"), { daCo, lienHeCuoi: vn("2026-10-20") })).toEqual([]);
    const kq2 = mocCanSinhTheoLienHe(giao, vn("2026-11-04"), { daCo, lienHeCuoi: vn("2026-10-20") });
    expect(kq2.map((x) => [x.moc, x.han.toISOString()])).toEqual([[30, h8("2026-11-04")]]);
  });

  it("liên hệ TRƯỚC hạn mốc trước → không kéo lịch sớm lên", () => {
    const daCo = new Map([[3, new Date(h8("2026-10-04"))]]);
    const kq = mocCanSinhTheoLienHe(giao, vn("2026-10-08"), { daCo, lienHeCuoi: vn("2026-10-02") });
    expect(kq.map((x) => [x.moc, x.han.toISOString()])).toEqual([[7, h8("2026-10-08")]]);
  });

  it("liên hệ trước ngày giao không tính", () => {
    const kq = mocCanSinhTheoLienHe(giao, vn("2026-10-04"), { lienHeCuoi: vn("2026-09-20") });
    expect(kq.map((x) => x.moc)).toEqual([3]);
  });

  it("đơn cũ quá ân hạn → không sinh việc", () => {
    expect(mocCanSinhTheoLienHe(vn("2025-01-01"), vn("2026-10-19"))).toEqual([]);
  });
});

describe("mocCanSinhTheoLienHe — không làm sống lại mốc chết", () => {
  const vn = (s: string) => new Date(`${s}T10:00:00.000+07:00`);
  const h8 = (s: string) => new Date(`${s}T08:00:00.000+07:00`).toISOString();

  it("đơn giao 60 ngày trước, chỉ có D3, khách vừa được nhắn hôm qua → KHÔNG sinh D7/D15 cũ", () => {
    const giao = vn("2026-08-20");
    const daCo = new Map([[3, new Date(h8("2026-08-23"))]]);
    expect(mocCanSinhTheoLienHe(giao, vn("2026-10-19"), { daCo, lienHeCuoi: vn("2026-10-18") })).toEqual([]);
  });

  it("liên hệ trễ hơn 7 ngày nhưng lúc mốc còn sống → mốc vẫn sinh, lùi theo liên hệ", () => {
    // D15 hạn 16/10; D30 theo lịch không liên hệ = 31/10; nhân viên liên hệ 22/10 (mốc D30 còn sống)
    const giao = vn("2026-10-01");
    const daCo = new Map([
      [3, new Date(h8("2026-10-04"))],
      [7, new Date(h8("2026-10-08"))],
      [15, new Date(h8("2026-10-16"))],
    ]);
    const lienHe = vn("2026-10-22");
    expect(mocCanSinhTheoLienHe(giao, vn("2026-11-05"), { daCo, lienHeCuoi: lienHe })).toEqual([]);
    // hạn mới 22/10 + 15 = 6/11; tới ngày 8/11 (quá 8 ngày so với lịch cũ 31/10) vẫn còn
    const kq = mocCanSinhTheoLienHe(giao, vn("2026-11-08"), { daCo, lienHeCuoi: lienHe });
    expect(kq.map((x) => [x.moc, x.han.toISOString()])).toEqual([[30, h8("2026-11-06")]]);
  });
});

import { describe, it, expect } from "vitest";
import {
  MOC_CHAM,
  AN_HAN_NGAY,
  hanMoc,
  mocCanSinh,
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

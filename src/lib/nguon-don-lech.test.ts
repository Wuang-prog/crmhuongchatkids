import { describe, expect, it } from "vitest";
import { lechNguon, nguonCrmGui, nguonNhanhGhi } from "./nguon-don-lech";

describe("nguonNhanhGhi — ba dạng payload thật của Nhanh", () => {
  it("webhook: data.channel.trafficSource = {id,name}", () => {
    expect(
      nguonNhanhGhi({ data: { channel: { trafficSource: { id: 9, name: "CSKH" } } } }),
    ).toBe("CSKH");
  });

  it("order/list v3: channel.trafficSource là CHUỖI trần", () => {
    expect(nguonNhanhGhi({ channel: { trafficSource: "TLsale" } })).toBe("TLsale");
  });

  it("channel.trafficSource dạng object", () => {
    expect(
      nguonNhanhGhi({ channel: { trafficSource: { id: 31, name: "TLsale" } } }),
    ).toBe("TLsale");
  });

  it("dự phòng _v3", () => {
    expect(nguonNhanhGhi({ _v3: { channel: { trafficSource: "Resale" } } })).toBe(
      "Resale",
    );
    expect(nguonNhanhGhi({ _v3: { trafficSourceName: "KOL" } })).toBe("KOL");
  });

  it("thiếu / hỏng → null, không ném lỗi", () => {
    expect(nguonNhanhGhi(null)).toBeNull();
    expect(nguonNhanhGhi("hỏng")).toBeNull();
    expect(nguonNhanhGhi({})).toBeNull();
    expect(nguonNhanhGhi({ channel: {} })).toBeNull();
    expect(nguonNhanhGhi({ channel: { trafficSource: "  " } })).toBeNull();
    expect(nguonNhanhGhi({ channel: { trafficSource: { id: 9 } } })).toBeNull();
  });
});

describe("nguonCrmGui", () => {
  it("đọc channel.sourceName của payload order/add", () => {
    expect(nguonCrmGui({ channel: { appOrderId: "5239", sourceName: "TLsale" } })).toBe(
      "TLsale",
    );
  });
  it("đơn không do CRM tạo → null", () => {
    expect(nguonCrmGui(null)).toBeNull();
    expect(nguonCrmGui({})).toBeNull();
  });
});

describe("lechNguon", () => {
  it("khác nhau → lệch", () => {
    expect(lechNguon("TLsale", "CSKH")).toBe(true);
  });
  it("giống nhau (kể cả hoa/thường, khoảng trắng) → không lệch", () => {
    expect(lechNguon("TLsale", "TLsale")).toBe(false);
    expect(lechNguon("TLsale", "tlsale ")).toBe(false);
    expect(lechNguon("CSKH", "CSKH")).toBe(false);
  });
  it("thiếu một vế → KHÔNG báo lệch (đơn chưa sync / khách tự mua)", () => {
    expect(lechNguon("TLsale", null)).toBe(false);
    expect(lechNguon(null, "CSKH")).toBe(false);
    expect(lechNguon(null, null)).toBe(false);
    expect(lechNguon("TLsale", "")).toBe(false);
  });
});

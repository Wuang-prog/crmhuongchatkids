import { describe, expect, it } from "vitest";
import { lienKetNgoai, linkHopThuFacebook } from "./lien-ket-hoi-thoai";

describe("lienKetNgoai", () => {
  it("Pancake + Facebook: ra 2 link đúng id", () => {
    const l = lienKetNgoai({
      kenh: "facebook",
      nhaCungCap: "pancake",
      pageExternalId: "123456789",
      khachExternalId: "987654321",
      externalId: "123456789_987654321",
    });
    expect(l.map((x) => x.label)).toEqual(["Pancake", "Hộp thư Facebook"]);
    expect(l[0].href).toBe(
      "https://pancake.vn/123456789?c_id=123456789_987654321",
    );
    expect(l[1].href).toContain("asset_id=123456789");
    expect(l[1].href).toContain("selected_item_id=987654321");
  });

  it("kết nối trực tiếp (không Pancake) chỉ ra link Facebook", () => {
    const l = lienKetNgoai({
      kenh: "facebook",
      nhaCungCap: "truc_tiep",
      pageExternalId: "337796096309593",
      khachExternalId: "24567890123456789",
      externalId: "t_abc",
    });
    expect(l.map((x) => x.label)).toEqual(["Hộp thư Facebook"]);
  });

  it("Zalo OA: chưa có link ngoài", () => {
    expect(
      lienKetNgoai({
        kenh: "zalo_oa",
        nhaCungCap: "truc_tiep",
        pageExternalId: "111",
        khachExternalId: "222",
        externalId: "333",
      }),
    ).toEqual([]);
  });

  it("id lạ (có ký tự ngoài chữ số/gạch) → không dựng link, tránh chèn URL bậy", () => {
    expect(
      lienKetNgoai({
        kenh: "facebook",
        nhaCungCap: "pancake",
        pageExternalId: "12/../x",
        khachExternalId: "9",
        externalId: "a b",
      }),
    ).toEqual([]);
    expect(
      lienKetNgoai({
        kenh: "facebook",
        nhaCungCap: "pancake",
        pageExternalId: "123",
        khachExternalId: "<script>",
        externalId: "123_456",
      }).map((x) => x.label),
    ).toEqual(["Pancake"]);
  });
});

describe("linkHopThuFacebook", () => {
  it("mở đúng hội thoại trên Business Suite; Zalo / thiếu id thì null", () => {
    const l = linkHopThuFacebook("facebook", "123456789", "987654321");
    expect(l).toContain("business.facebook.com/latest/inbox/all/");
    expect(l).toContain("asset_id=123456789");
    expect(l).toContain("selected_item_id=987654321");
    expect(linkHopThuFacebook("zalo_oa", "123456789", "987654321")).toBeNull();
    expect(linkHopThuFacebook("facebook", "123456789", null)).toBeNull();
    expect(linkHopThuFacebook("facebook", "12 3", "987654321")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { loaiTokenPancake, loiTokenCaNhan } from "@/lib/loai-token-pancake";

const jwt = (p: object) =>
  `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify(p)).toString("base64url")}.chuky`;

describe("loại token Pancake", () => {
  it("khoá page (id là mã page)", () => {
    expect(loaiTokenPancake(jwt({ id: "337796096309593", timestamp: 1 }))).toEqual({
      loai: "page",
      pageId: "337796096309593",
    });
    expect(loiTokenCaNhan(jwt({ id: "337796096309593" }), () => "Hương Chất Kids")).toContain(
      "KHOÁ PAGE (Hương Chất Kids)",
    );
  });
  it("token cá nhân / chuỗi lạ", () => {
    expect(loaiTokenPancake(jwt({ uid: "abc", name: "Chủ" })).loai).toBe("ca_nhan");
    expect(loaiTokenPancake("khong-phai-jwt").loai).toBe("khong_ro");
    expect(loiTokenCaNhan("x")).toContain("Personal Settings");
  });
});

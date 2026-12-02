import { describe, expect, it } from "vitest";
import { docDinhKem } from "@/lib/media-tin";
import { moTaTin } from "@/lib/thong-bao/noi-dung";
import { dinhKemZalo, noiDungZalo, tinCuoiZalo } from "@/lib/zalo-tin";

// Dạng thật đo 02/12/2026 trên OA Hương Chất Kids (đã bỏ id).
const anh = { src: 1, type: "photo", url: "https://photo-stal-15.zdn.vn/a.jpg", thumb: "https://photo-stal-15.zdn.vn/t.jpg", description: "" };

describe("tin Zalo không phải chữ", () => {
  it("ảnh → khối ảnh hiển thị được, không có chữ", () => {
    expect(docDinhKem(dinhKemZalo(anh))).toEqual([{ kieu: "anh", url: anh.url, video: false }]);
    expect(noiDungZalo(anh)).toBeNull();
    expect(moTaTin(tinCuoiZalo(anh))).toBe("📷 Đã gửi một ảnh");
  });
  it("ảnh kèm chú thích giữ chú thích", () => {
    expect(noiDungZalo({ ...anh, description: "mẫu này còn không" })).toBe("mẫu này còn không");
  });
  it("tin chữ giữ nguyên, không đính kèm", () => {
    const t = { type: "text", message: "cho tui hộp nghệ" };
    expect(dinhKemZalo(t)).toBeNull();
    expect(noiDungZalo(t)).toBe("cho tui hộp nghệ");
    expect(tinCuoiZalo(t)).toBe("cho tui hộp nghệ");
  });
  it("sticker / video / thoại / tệp / vị trí có nhãn", () => {
    expect(docDinhKem(dinhKemZalo({ type: "sticker", url: "https://zdn.vn/s.png" }))).toHaveLength(1);
    expect(docDinhKem(dinhKemZalo({ type: "video", thumb: "https://zdn.vn/v.jpg", url: "https://zdn.vn/v.mp4" }))[0]).toEqual({
      kieu: "anh",
      url: "https://zdn.vn/v.jpg",
      video: true,
      phat: "https://zdn.vn/v.mp4",
    });
    expect(docDinhKem(dinhKemZalo({ type: "voice", url: "https://zdn.vn/a.aac" }))).toEqual([{ kieu: "chu", noiDung: "Đã gửi ghi âm" }]);
    expect(docDinhKem(dinhKemZalo({ type: "file" }))).toEqual([{ kieu: "chu", noiDung: "Đã gửi tệp" }]);
    expect(tinCuoiZalo({ type: "location" })).toBe("📍 Đã gửi vị trí");
  });
});

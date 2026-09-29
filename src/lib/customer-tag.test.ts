import { describe, expect, it } from "vitest";
import { customerTag, HA_NOI_CITY_ID, TAG_NOI, TAG_TINH } from "@/lib/customer-tag";

describe("customerTag", () => {
  it("Hà Nội theo cityId → Khách nội", () => {
    expect(customerTag(HA_NOI_CITY_ID)).toBe(TAG_NOI);
  });

  it("tỉnh khác theo cityId → Khách tỉnh", () => {
    expect(customerTag(255)).toBe(TAG_TINH); // Hồ Chí Minh
    expect(customerTag(312)).toBe(TAG_TINH); // Đà Nẵng
  });

  it("không có cityId thì đoán theo TÊN tỉnh (địa chỉ nhập tay)", () => {
    expect(customerTag(null, "Hà Nội")).toBe(TAG_NOI);
    expect(customerTag(null, "TP Hà Nội")).toBe(TAG_NOI);
    expect(customerTag(null, "Thành phố Hà Nội")).toBe(TAG_NOI);
    expect(customerTag(null, "ha noi")).toBe(TAG_NOI); // không dấu
    expect(customerTag(null, "Vĩnh Long")).toBe(TAG_TINH);
    expect(customerTag(null, "Bắc Ninh")).toBe(TAG_TINH);
  });

  it("cityId LUÔN thắng tên (id chắc chắn hơn chuỗi tự do)", () => {
    expect(customerTag(255, "Hà Nội")).toBe(TAG_TINH);
  });

  it("chưa chọn tỉnh → null, KHÔNG đoán bừa", () => {
    expect(customerTag(null)).toBeNull();
    expect(customerTag(null, "")).toBeNull();
    expect(customerTag(undefined, "   ")).toBeNull();
  });
});

describe("nhãn theo hãng vận chuyển (30/09/2026)", () => {
  it("J&T / hãng ngoài = Khách tỉnh kể cả địa chỉ Hà Nội; Tự vận chuyển = Khách nội", async () => {
    const { customerTag, HA_NOI_CITY_ID, TU_VAN_CHUYEN_ID } = await import("./customer-tag");
    expect(customerTag(HA_NOI_CITY_ID, "Hà Nội", 24)).toBe("Khách tỉnh"); // J&T
    expect(customerTag(HA_NOI_CITY_ID, "Hà Nội", TU_VAN_CHUYEN_ID)).toBe("Khách nội");
    expect(customerTag(300, "Bắc Ninh", TU_VAN_CHUYEN_ID)).toBe("Khách nội");
    // Chưa chọn hãng → theo tỉnh như cũ
    expect(customerTag(HA_NOI_CITY_ID, "Hà Nội", null)).toBe("Khách nội");
    expect(customerTag(300, "Bắc Ninh")).toBe("Khách tỉnh");
  });
});

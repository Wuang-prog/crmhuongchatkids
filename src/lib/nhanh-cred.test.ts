import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Giả lập tầng CSDL + giải mã để test được luật chọn cấu hình mà không cần Postgres.
const hangCauHinh = vi.hoisted(() => ({ value: null as Record<string, unknown> | null }));
const giaiMa = vi.hoisted(() => ({ fn: (s: string) => `giai-ma:${s}` }));

const dsJob = vi.hoisted(() => ({ value: [{ id: 1, slug: "hcmab" }] as { id: number; slug: string }[] }));

vi.mock("@/db", () => ({
  db: {
    query: {
      nhanhSettings: { findFirst: async () => hangCauHinh.value },
      projects: {
        findFirst: async () => dsJob.value.find((p) => p.slug === "hcmab") ?? dsJob.value[0],
      },
    },
    select: () => ({ from: async () => dsJob.value }),
  },
}));
vi.mock("@/db/schema", () => ({
  nhanhSettings: { projectId: "project_id" },
  projects: { id: "id", slug: "slug" },
}));
vi.mock("@/lib/crypto", () => ({ decryptSecret: (s: string) => giaiMa.fn(s) }));

import { layCauHinhNhanh, nhanhSanSang, cacJobDungNhanh } from "./nhanh-cred";

const MT = { ...process.env };

beforeEach(() => {
  hangCauHinh.value = null;
  dsJob.value = [{ id: 1, slug: "hcmab" }];
  giaiMa.fn = (s: string) => `giai-ma:${s}`;
  process.env.NHANH_APP_ID = "app-chung";
  process.env.NHANH_BUSINESS_ID = "bus-chung";
  process.env.NHANH_ACCESS_TOKEN_V3 = "token-chung";
  delete process.env.NHANH_DEPOT_ID;
});
afterEach(() => {
  process.env = { ...MT };
});

describe("layCauHinhNhanh", () => {
  it("job có tài khoản riêng thì dùng tài khoản riêng, không đụng biến môi trường", async () => {
    hangCauHinh.value = {
      projectId: 7,
      nhanhAppId: "app-rieng",
      nhanhBusinessId: "bus-rieng",
      nhanhTokenCipher: "cipher-rieng",
      nhanhDepotId: 999,
    };
    const c = await layCauHinhNhanh(7);
    expect(c).toEqual({
      appId: "app-rieng",
      businessId: "bus-rieng",
      token: "giai-ma:cipher-rieng",
      depotId: 999,
      dungChung: false,
    });
  });

  it("job CŨ chưa cắm riêng thì rơi về biến môi trường (không gãy)", async () => {
    hangCauHinh.value = { projectId: 1, nhanhAppId: null };
    dsJob.value = [{ id: 1, slug: "hcmab" }];
    const c = await layCauHinhNhanh(1);
    expect(c?.appId).toBe("app-chung");
    expect(c?.dungChung).toBe(true);
  });

  it("job MỚI chưa cắm riêng thì KHÔNG được mượn tài khoản chung", async () => {
    // Nếu cho mượn, job mới sẽ hút sạch đơn của gian hàng job cũ về làm khách của nó.
    hangCauHinh.value = null;
    dsJob.value = [{ id: 2, slug: "hc3do" }];
    expect(await layCauHinhNhanh(2)).toBeNull();
  });

  it("cắm THIẾU (có appId mà không có token) vẫn coi là chưa cắm", async () => {
    hangCauHinh.value = {
      projectId: 2,
      nhanhAppId: "app-rieng",
      nhanhBusinessId: "bus-rieng",
      nhanhTokenCipher: null,
    };
    const c = await layCauHinhNhanh(2);
    expect(c?.dungChung).toBe(true);
  });

  it("token hỏng thì trả null, TUYỆT ĐỐI không rơi về tài khoản dùng chung", async () => {
    // Đẩy đơn của job A lên gian hàng của job B còn tệ hơn là không đẩy được.
    hangCauHinh.value = {
      projectId: 3,
      nhanhAppId: "app-rieng",
      nhanhBusinessId: "bus-rieng",
      nhanhTokenCipher: "hong",
    };
    giaiMa.fn = () => {
      throw new Error("khoa ma hoa sai");
    };
    expect(await layCauHinhNhanh(3)).toBeNull();
  });

  it("không có cấu hình riêng và cũng không có biến môi trường → null", async () => {
    delete process.env.NHANH_ACCESS_TOKEN_V3;
    hangCauHinh.value = null;
    expect(await layCauHinhNhanh(9)).toBeNull();
    expect(await nhanhSanSang(9)).toBe(false);
  });

  it("kho lấy từ biến môi trường khi job chưa cắm riêng, số rác thì bỏ", async () => {
    hangCauHinh.value = null;
    dsJob.value = [{ id: 1, slug: "hcmab" }];
    process.env.NHANH_DEPOT_ID = "216221";
    expect((await layCauHinhNhanh(1))?.depotId).toBe(216221);
    process.env.NHANH_DEPOT_ID = "khong-phai-so";
    expect((await layCauHinhNhanh(1))?.depotId).toBeNull();
  });
});

describe("cacJobDungNhanh", () => {
  it("bỏ qua job có token hỏng thay vì làm chết cả vòng cron", async () => {
    hangCauHinh.value = {
      projectId: 5,
      nhanhAppId: "a",
      nhanhBusinessId: "b",
      nhanhTokenCipher: "hong",
    };
    giaiMa.fn = () => {
      throw new Error("hong");
    };
    expect(await cacJobDungNhanh()).toEqual([]);
  });

  it("job MỚI có tài khoản riêng thì cron chạy cho nó — đây là mục đích cả thay đổi", async () => {
    dsJob.value = [{ id: 5, slug: "job-moi" }];
    hangCauHinh.value = {
      projectId: 5,
      nhanhAppId: "a",
      nhanhBusinessId: "b",
      nhanhTokenCipher: "c",
    };
    const ds = await cacJobDungNhanh();
    expect(ds).toHaveLength(1);
    expect(ds[0].projectId).toBe(5);
    expect(ds[0].slug).toBe("job-moi");
    expect(ds[0].cauHinh.token).toBe("giai-ma:c");
  });
});

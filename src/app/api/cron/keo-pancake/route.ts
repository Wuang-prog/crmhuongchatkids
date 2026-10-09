// Cron KÉO PANCAKE — tách riêng khỏi keo-hoi-thoai (15/09/2026).
//
// Vì sao tách: sáng 15/09 Pancake bắt đầu trả "An error occurred. Please try again later."
// cho MỌI lời gọi (hạn chế tần suất sau khi ta gọi dồn), mỗi lời gọi kèm thử lại kéo dài
// tới hàng chục giây → route keo-hoi-thoai chung vượt 110 giây, cron cắt, và cả Facebook
// lẫn Zalo cũng không kéo được vì cùng một lượt. Nhà cung cấp nào lỗi thì chỉ nhà đó chờ.
//
// Ba việc, mỗi việc có NGÂN SÁCH GIÂY riêng, hết giờ thì để phút sau:
//   1. kéo nóng vỏ hội thoại (phần vừa có hoạt động)          ≤ 35s
//   2. kéo lịch sử (lùi từng cửa sổ 90 ngày về quá khứ)          ≤ 30s
//   3. kéo đủ nội dung tin cho hội thoại còn thiếu (mới nhất trước) ≤ 35s
// Khi Pancake đang hạn chế (lib/pancake.ts báo `dangBiHan`), bỏ qua cả lượt — gọi thêm
// chỉ kéo dài thời gian bị chặn.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ghiNhipCron } from "@/lib/cron-heartbeat";
import { jsonError } from "@/lib/api";
import { pancakeDangBiHan } from "@/lib/pancake";
import {
  dongBoTinConThieu,
  keoLichSuPancake,
  keoPancakeTatCa,
} from "@/lib/hop-thu-pancake";
import { banLeadInboxConThieu } from "@/lib/capi-inbox";
import { guiTinMoiNgay } from "@/lib/thong-bao/quet";
import { keoAnhDaiDien } from "@/lib/anh-dai-dien";

export const maxDuration = 300;

function secretMatches(given: string, expected: string): boolean {
  const g = Buffer.from(given);
  const e = Buffer.from(expected);
  return g.length === e.length && timingSafeEqual(g, e);
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(auth, `Bearer ${expected}`)) {
    return jsonError(401, "unauthorized");
  }

  // "Lead" kèm PSID cho hội thoại vừa gắn lead — gọi Meta, không gọi Pancake, nên chạy
  // kể cả lúc Pancake đang chặn.
  const leadInbox = await banLeadInboxConThieu(30).catch(() => ({
    quet: 0,
    gui: 0,
    hong: 0,
  }));

  const hanConLai = pancakeDangBiHan();
  if (hanConLai > 0) {
    await ghiNhipCron("keo-pancake", true);
    return NextResponse.json({
      ts: new Date().toISOString(),
      leadInbox,
      boQua: `Pancake đang hạn chế tần suất — chờ thêm ${Math.ceil(hanConLai / 1000)}s`,
    });
  }

  const sp = req.nextUrl.searchParams;
  const soTrangNong = Math.min(
    5,
    Math.max(1, Number(sp.get("nong") ?? 2) || 2),
  );
  const soTrangLichSu = Math.min(
    6,
    Math.max(0, Number(sp.get("lichsu") ?? 2) || 0),
  );
  const soCuuTin = Math.min(60, Math.max(0, Number(sp.get("tin") ?? 12) || 0));

  const t0 = Date.now();
  const nong = await keoPancakeTatCa(soTrangNong, 35_000);
  // THÔNG BÁO TIN MỚI NGAY sau phần kéo nóng (28/09/2026 — "giống Mess, Zalo"): chạy SONG
  // SONG với phần kéo lịch sử / nội dung (không dùng after() — nó chờ cả route ~100 giây).
  const guiNgay = guiTinMoiNgay().catch((e) => {
    console.error("[thong-bao] sau keo", e);
    return 0;
  });
  const lichSu =
    soTrangLichSu > 0 && !pancakeDangBiHan()
      ? await keoLichSuPancake(10, soTrangLichSu, 30_000)
      : [];
  const cuuTin =
    soCuuTin > 0 && !pancakeDangBiHan()
      ? await dongBoTinConThieu(soCuuTin, 35_000)
      : { hoiThoai: 0, tinMoi: 0 };

  // 4. ẢNH ĐẠI DIỆN khách (09/10/2026, lib/anh-dai-dien.ts) — vài ảnh mỗi lượt, khách có
  //    hồ sơ CRM trước, hội thoại mới trước. Tối đa 30 ảnh / 20s, và chỉ dùng phần thời gian còn
  //    lại của lượt (curl cron cắt ở 110s).
  const conGiay = 95_000 - (Date.now() - t0);
  const anh =
    !pancakeDangBiHan() && conGiay > 5_000
      ? await keoAnhDaiDien(30, Math.min(20_000, conGiay)).catch((e) => ({ hoi: 0, coAnh: 0, loi: String(e) }))
      : { hoi: 0, coAnh: 0 };

  const daBao = await guiNgay;
  await ghiNhipCron(
    "keo-pancake",
    nong.every((r) => r.ok),
  );
  return NextResponse.json({
    ts: new Date().toISOString(),
    leadInbox,
    giay: Math.round((Date.now() - t0) / 1000),
    biHanSauLuot: pancakeDangBiHan() > 0,
    nong: {
      soPage: nong.length,
      hoiThoaiMoi: nong.reduce((t, r) => t + r.hoiThoaiMoi, 0),
      hoiThoaiGhep: nong.reduce((t, r) => t + r.hoiThoaiGhep, 0),
      hoiThoaiCapNhat: nong.reduce((t, r) => t + r.hoiThoaiCapNhat, 0),
      chiTiet: nong,
    },
    lichSu: {
      soPage: lichSu.length,
      tongQuet: lichSu.reduce((t, r) => t + r.quet, 0),
      chiTiet: lichSu,
    },
    cuuTin,
    anh,
    thongBaoTinMoi: daBao,
  });
}

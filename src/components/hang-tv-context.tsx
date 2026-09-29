"use client";

import { createContext, useContext } from "react";
import { HANG_TV_MAC_DINH, type HangTv } from "@/lib/hang-thanh-vien";

// Danh sách hạng thành viên admin đã chỉnh — layout (app) nạp 1 lần rồi phát xuống mọi nhãn
// hạng / hộp lên đơn phía trình duyệt (30/09/2026).
const Ctx = createContext<HangTv[]>(HANG_TV_MAC_DINH);

export function HangTvProvider({ ds, children }: { ds: HangTv[]; children: React.ReactNode }) {
  return <Ctx.Provider value={ds}>{children}</Ctx.Provider>;
}

export function useDsHangTv(): HangTv[] {
  return useContext(Ctx);
}

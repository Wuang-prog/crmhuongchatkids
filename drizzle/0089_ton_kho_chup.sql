-- 28/10/2026 — ẢNH TỒN KHO HẰNG NGÀY (chủ cần so "tồn kho tháng trước" ở mục So sánh tháng — CRM trước giờ chỉ
-- có tồn HIỆN TẠI). Cron sync-nhanh-products ghi đè dòng của ngày (lần cuối trong ngày = tồn cuối ngày).
-- Theo cửa hàng (khoa '' = HCMAB + HC3DO). lib/kho.ts chupTonKhoMoiCuaHang.
CREATE TABLE IF NOT EXISTS ton_kho_chup (
  khoa text NOT NULL,
  ngay date NOT NULL,
  so_ma integer NOT NULL,
  tong_ton integer NOT NULL,
  tong_co_the_ban integer NOT NULL,
  gia_tri_ton bigint NOT NULL,
  so_ma_het integer NOT NULL,
  so_ma_sap_het integer NOT NULL,
  luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (khoa, ngay)
);

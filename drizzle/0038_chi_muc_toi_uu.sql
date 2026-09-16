-- 16/09/2026 — chỉ mục theo đo đạc thật (pg_stat_user_tables + log_min_duration_statement):
-- 1) conversations: 648.184 lần quét tuần tự trên 300k dòng — do cron Pancake tra hội thoại
--    theo (channel_account_id, khach_external_id) để GHÉP theo PSID; mỗi lần 47ms.
-- 2) leads.closed_at: /sales, dashboard, báo cáo tháng lọc theo kỳ chốt — chưa có chỉ mục.
CREATE INDEX IF NOT EXISTS conversations_khach_idx
  ON conversations (channel_account_id, khach_external_id)
  WHERE khach_external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_project_closed_idx
  ON leads (project_id, closed_at)
  WHERE closed_at IS NOT NULL;
-- 3) Huy hiệu "Hàng chờ" trên MỌI trang: count leads cho_chia không phải từ page — 16ms/lần,
--    72 lần trong 5 phút (pg_stat_statements). Hai chỉ mục bộ phận đúng vị từ → 0,03ms.
--    Hoạt động vì node-postgres dùng unnamed statement (lập kế hoạch với tham số thật).
CREATE INDEX IF NOT EXISTS leads_hang_cho_landing_idx
  ON leads (project_id)
  WHERE status = 'cho_chia' AND wholesale = false
    AND coalesce(source_meta->>'tu_hop_thu','') <> 'true';
CREATE INDEX IF NOT EXISTS leads_hang_cho_page_idx
  ON leads (project_id)
  WHERE status = 'cho_chia' AND wholesale = false
    AND coalesce(source_meta->>'tu_hop_thu','') = 'true';
-- 4) Hộp thư đếm gom theo page (mỗi lần mở hội thoại): index-only scan 88ms → 62ms, 2MB.
CREATE INDEX IF NOT EXISTS conversations_dem_idx
  ON conversations (project_id, channel_account_id, tin_cuoi_tu_khach, assigned_to);

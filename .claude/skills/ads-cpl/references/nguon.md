# Nguồn tham khảo — skill `ads-cpl`

Tra cứu ngày 05/08/2026. Đánh dấu: **[META]** = tài liệu chính thức của Meta; **[KN]** = blog/agency/benchmark cộng đồng.

## Tài liệu chính thức Meta

- **[META]** Conversions API for CRM integration — Meta for Developers.
  https://developers.facebook.com/documentation/ads-commerce/conversions-api/conversion-leads-integration
  → Điều kiện cứng: chỉ dành cho **Facebook/Instagram Lead Ads (Instant Forms)**, KHÔNG áp dụng lead từ website; ≥200 lead/tháng; upload ≥1 lần/ngày; giai đoạn tối ưu trong 28 ngày; tỷ lệ chuyển đổi 1%–40%; nên có Meta Lead ID 15–17 chữ số (fallback: click ID / phone / email); time-to-value ~1 tháng.

- **[META]** Health and Wellness — Meta Transparency Center, Ad Standards / Restricted Goods & Services.
  https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/
  → Thực phẩm bổ sung & quản lý cân nặng phải target 18+; cấm claim chữa bệnh không chữa được, cấm câu nói hạ thấp ngoại hình, hạn chế before/after; khi target 18+ được minh họa cách dùng nhưng phải nêu rõ thời gian thấy kết quả; miễn trừ tuổi cho thực phẩm thông thường/protein.

- **[META]** Meta Advantage+ leads campaigns — Meta for Business.
  https://www.facebook.com/business/ads/meta-advantage-plus/leads/
  → Số Meta công bố: −14% CPL, −10% cost per qualified lead, −15% cost per quality lead, +44% tỷ lệ lead→qualified, và −60% chi phí / +125% volume khi kết hợp web form + instant form. Yêu cầu setup: bật Advantage+ budget, ≥1 ad set bật Advantage+ audience, mở toàn bộ placement, 18+, không hạn chế tệp quá tay.

- **[META]** About the learning phase — Meta Business Help Center (không fetch được nội dung qua công cụ; nội dung được trích lại qua nhiều nguồn thứ cấp bên dưới).
  https://www.facebook.com/business/help/112167992830700
  → ~50 sự kiện tối ưu / 7 ngày / ad set; "Learning limited"; các chỉnh sửa đáng kể reset learning.

## Learning phase & ngân sách

- **[KN]** The 50-Conversions-a-Week Rule: How Meta's Learning Phase Really Works in 2026 — Pigeon Digital.
  https://www.pigeondigital.com/insight/facebook-ads-learning-phase-50-conversions-rule-2026
  → 50 conversion/tuần để chuyển sang "active"; thoát learning chỉ cải thiện CPA ~5–10%; ngân sách bị băm nhỏ là nguyên nhân chính; đừng chọn event dễ (view/ATC) chỉ để thoát learning; khi CPL đạt mục tiêu thì bỏ qua nhãn "learning limited".

- **[KN]** How Meta's Ads Algorithm Works in 2026: Lattice, UTIS & Andromeda — greghal.no.
  https://greghal.no/en/blog/meta-ads-algorithm-2026-complete-guide/
  → Công thức ngân sách tối thiểu = (CPA mục tiêu × 50) ÷ 7; cấu trúc đơn giản (1 camp prospecting + 1 retarget cho lead gen); entity ID / creative diversity (đổi headline-crop-font KHÔNG tạo entity mới); no-touch ≥7 ngày; EMQ sàn 6.0, đích 7.0+; fbc/fbp không được hash; pixel-only bắt 60–70% conversion; creative chiếm ~56% kết quả; nhịp refresh theo mức chi; broad + Advantage+ là mặc định mới.

- **[KN]** Meta Ads Learning Phase 50 Conversions Per Week — Wonderful.
  https://www.usewonderful.com/blog/meta-ads-learning-phase-50-conversions-per-week-help-center

- **[KN]** How to Exit the Meta Ads Learning Phase Fast — Modern Marketing Institute.
  https://www.modernmarketinginstitute.com/blog/how-to-exit-the-meta-ads-learning-phase-fast-and-start-scaling-profitably-in-2026

## Cấu trúc campaign, CBO vs ABO, số ads

- **[KN]** Facebook Ads Budget Optimization: CBO vs ABO Guide (2026) — Adligator.
  https://adligator.com/blog/facebook-ads-budget-optimization-cbo-vs-abo-guide
  → ABO để test (chia tiền công bằng), CBO để scale cái đã thắng; ngân sách nhỏ ($50–200/ngày) CBO ít đất tối ưu; Meta khuyến nghị 3–5 ad set cho phần lớn camp CBO.

- **[KN]** ABO vs CBO: Which Budget Strategy Actually Works in 2026 — AdsUploader.
  https://adsuploader.com/blog/abo-vs-cbo

- **[KN]** How Many Ads Should You Put in A Meta Ad Set? (2026) — Flighted.
  https://www.flighted.co/blog/how-many-ads-should-you-put-in-a-meta-ad-set
  → Giới hạn kỹ thuật 50 ads/ad set (Meta Business Help Center); thực chiến 3–6; quy tắc ngân sách/ads ≥ 1 conversion kỳ vọng/ngày.

- **[KN]** No More Six Ad Limit Per Ad Set — Jon Loomer Digital.
  https://www.jonloomer.com/qvt/no-more-six-ad-limit-per-ad-set/
  → Bối cảnh khuyến nghị "≤6 ads/ad set" của Meta (trên 6 trung bình không thêm lợi ích).

- **[KN]** So sánh Ngân sách nhóm (ABO) và Chiến dịch (CBO) 2026 — Kmedia Việt Nam.
  https://kmedia.vn/so-sanh-ngan-sach-nhom-abo-va-ngan-sach-chien-dich-cbo/
  → Góc nhìn VN: 2026 nghiêng CBO; tăng ngân sách 20–30%/lần; chiến lược 2 pha ABO test → CBO scale.

- **[KN]** Tối ưu hoá ngân sách chiến dịch CBO — Dinos.vn / HBMedia.
  https://dinos.vn/toi-uu-hoa-cbo/ · https://hbmedia.com.vn/toi-uu-hoa-ngan-sach-chien-dich-cbo-hieu-qua-loi-khuyen/

- **[KN]** Tối ưu Facebook Ads 2026: chạy hiệu quả hơn với ngân sách thấp — Tinhte.
  https://tinhte.vn/thread/toi-uu-facebook-ads-2026-cach-chay-ads-hieu-qua-hon-voi-ngan-sach-thap.4120463/

## Tệp: Advantage+, Custom Audience, Lookalike, exclusion

- **[KN]** A Guide to Meta Ads Targeting in 2026 — Jon Loomer Digital. (trang chặn fetch tự động, dùng qua trích dẫn thứ cấp)
  https://www.jonloomer.com/meta-ads-targeting-2026/

- **[KN]** Meta Audience Targeting in 2026: Options, Strategy & What Works — AdsUploader.
  https://adsuploader.com/blog/meta-audience-targeting
  → Hard control: vị trí, ngôn ngữ, tuổi tối thiểu, **exclusions**, Special Ad Category. Suggestion: tuổi trần, giới tính, sở thích, Custom Audience, Lookalike.

- **[KN]** Meta Broad Targeting 2026: Why Advantage+ Audiences Replace Interest Targeting — Adligator.
  https://adligator.com/blog/meta-broad-targeting-advantage-plus-audiences-2026

- **[KN]** Lookalike Audience 2026: Still Worth It After Andromeda? — AdLibrary.
  https://adlibrary.com/posts/lookalike-audience
  → Broad +49% ROAS so lookalike dưới Andromeda (dữ liệu Lebesgue); ngoại lệ tài khoản <$5k/tháng.

- **[KN]** Lookalike Audiences Facebook Ads: Seed Strategy & Scaling Guide — Adligator.
  https://adligator.com/blog/lookalike-audiences-facebook-ads-strategy-guide
  → Meta tối thiểu 100 người trong seed; chất lượng thực tế từ 1.000; vùng ngọt 5.000–10.000; seed chất thắng seed to.

- **[KN]** Meta 730-Day Custom Audiences: The Retargeting Exclusion Trap — David Tamachi.
  https://davidtamachi.ca/blog-meta-730-day-custom-audience-expansion
  → Cửa sổ Custom Audience theo Purchase mở rộng 180 → 730 ngày, hiệu lực 18/05/2026.

- **[KN]** Exclusion Audiences on Meta Ads: How to Stop Wasting Budget — MHI Growth Engine.
  https://mhigrowthengine.com/blog/exclusion-audiences-meta-ads-dtc/
  → Exclude người mua 30–90 ngày khỏi prospecting; exclusion đúng tiết kiệm 18–24% chi lãng phí.

- **[KN]** Meta Ads Budget Allocation: How to Split Prospecting vs Retargeting — MHI Growth Engine.
  https://mhigrowthengine.com/blog/meta-ads-budget-allocation-guide/
  → 70–80% prospecting / 20–30% retarget; giai đoạn đầu 85–90 / 10–15.

## Creative & fatigue

- **[KN]** Creative Fatigue in Meta Ads: Detection Thresholds & Fix Playbook (2026) — AdSights.
  https://www.adsights.ai/blog/topics/creative-strategy/creative-fatigue-in-meta-ads-detection-and-management-strategies
  → Bảng ngưỡng đầy đủ (frequency 2–2.5 watch / 3.5–4 act; CTR −20–25% act; CPM +20% act; first-time impression <40% act; hook rate −15% act) và **nhãn chính thức của Meta**: *Creative limited* (chi phí cao hơn, <2×) vs *Creative fatigue* (≥2×). Nêu rõ cái nào là Meta, cái nào là practitioner.

- **[KN]** Meta Andromeda Update 2026: Creative Strategy Playbook — Segwise.
  https://segwise.ai/blog/meta-andromeda-update-creative-strategy-2026
  → 20–30 creative đa dạng/ad set; test 1 ad set 25 creative vs 5 ad set: +17% conversion, −16% chi phí (Five Nine Strategy); 8–12 concept/campaign; Creative Similarity Score <40%.

- **[KN]** Meta Andromeda — The ultimate guide to Meta Ads in 2026 — Confect.io.
  https://confect.io/tactics/meta-andromeda-2026

- **[KN]** Meta Video Ad Benchmarks: ThruPlay, Hook & Hold Rate 2026 — Ryze.
  https://www.get-ryze.ai/blog/meta-video-ad-benchmarks-thruplay-hook-and-hold-rate-2026
  → Video 15s ThruPlay ~28% vs ~19% cho ≥60s; hold rate cold 20–25%.

- **[KN]** What Is Thumbstop Rate? 18–28% Meta Hook Benchmark — AdSights.
  https://www.adsights.ai/resources/glossary/metrics/thumbstop-rate-tsr
  → Hook rate theo placement: Feed 18–28%, Reels 24–36%, Stories 22–32%.

- **[KN]** Short-Form Video Ads: Hooks, Length & Frameworks (2026) — Adligator.
  https://adligator.com/blog/short-form-video-ads-facebook-instagram
  → Feed 15–30s, Stories/Reels 6–15s; cùng body/CTA đổi hook chênh 2–5 lần.

- **[KN]** How often to refresh Meta Ads creative in 2026 — GoodMorning.
  https://goodmorningco.com/blog/how-often-refresh-meta-ads-creative

## Lead gen, CAPI, tối ưu event

- **[KN]** Meta Ads for Lead Generation: The 2026 Practitioner's Guide — AdLibrary.
  https://adlibrary.com/posts/meta-ads-for-lead-generation
  → Tăng ngân sách 20–25%/3–4 ngày; frequency >3.5/7 ngày thì mở tệp trước khi thay creative; kill creative khi CTR/engagement giảm ≥25% so tuần đầu; EMQ >6.0; Pixel+CAPI thu thêm 25–40% conversion; value optimization cần 50+ conversion/tuần có giá trị, cải thiện lead→pipeline 30–50%; bắn tín hiệu Closed Won về Meta giảm CPL 20–35% trong 4–6 tuần; CPL warm thấp hơn cold 40–60%; landing cần CVR 15–20%+ để cạnh tranh với instant form.

- **[KN]** Meta Conversions API (CAPI): Complete 2026 Implementation Guide — AdLibrary.
  https://adlibrary.com/posts/conversions-api

- **[KN]** Meta Conversion API for Lead Generation: 2026 Guide — LeadJourney.
  https://leadjourney.io/blog/meta-conversion-api-lead-generation

- **[KN]** Facebook Conversions API: A guide to better lead quality — Zapier.
  https://zapier.com/blog/meta-guide-to-better-lead-quality/
  → CAPI + conversion leads performance goal giảm ~19% cost per quality lead.

- **[KN]** Make and Meta Conversions API for CRM — Make.com blog.
  https://www.make.com/en/blog/meta-meta-conversions-api-for-crm (bài: "leads to revenue")
  → Số cập nhật: −21% cost per quality lead so mục tiêu Leads tiêu chuẩn.

- **[KN]** How to setup Meta Conversion Leads Optimization — Driftrock.
  https://www.driftrock.com/features/meta-conversion-leads-optimization

- **[KN]** Master The Meta Custom Events for Non-E-commerce Lead Gen — AdScrew.
  https://adscrewph.com/meta-ads/how-to-guide/custom-event-for-non-ecommerce/

## Landing / CRO / speed-to-lead

- **[KN]** Landing Page Statistics 2026: 120+ Conversion Data — Digital Applied.
  https://www.digitalapplied.com/blog/landing-page-statistics-2026-conversion-data-points
  → Unbounce 2026: 1 trường 13,4% · 3 trường 10,1% · 5 trường 7,8% · 7 trường 5,3% · 9 trường 3,6%.

- **[KN]** 3 Form Fields That Kill Landing Page Conversion Rates — HubSpot.
  https://blog.hubspot.com/blog/tabid/6307/bid/6748/3-form-fields-that-kill-landing-page-conversion-rates.aspx
  → Trường số điện thoại: −5% khi bắt buộc, −2% khi tùy chọn (một số nghiên cứu khác báo mức giảm lớn hơn nhiều).

- **[KN]** How Page Speed Affects Conversion Rates: Research & Revenue Data — MigrateLab.
  https://migratelab.com/resources/page-speed-affects-conversion-rates-research
  → Google (900.000 landing page mobile): 1s→3s xác suất bounce +32%; 1s→10s +123%; 53% rời nếu >3s; trang 1s CVR ~40% vs 3s ~29%.

- **[KN]** Website Load Time Statistics 2026 — Tooltester.
  https://www.tooltester.com/en/blog/website-loading-time-statistics/

- **[KN]** Speed-to-Lead Benchmarks 2026 — Digital Applied.
  https://www.digitalapplied.com/blog/speed-to-lead-response-time-benchmarks-2026-data-playbook
  → MIT/InsideSales: gọi trong 5 phút → khả năng qualify cao 21 lần so 30 phút; Velocify: +391% conversion khi gọi trong 60 giây; chất lượng lead rớt ~80% sau 5 phút.

## Chi phí & benchmark thị trường

- **[KN]** Facebook Ads Cost in Vietnam — ADCostly.
  https://adcostly.com/facebook-ads-cost-in-vietnam
  → CPM VN ~$1,83; CPC ~$0,16.

- **[KN]** Meta Ads CPM by Country 2026 — Adligator.
  https://adligator.com/blog/meta-ads-cpm-by-country-benchmarks

- **[KN]** Facebook CPM Benchmarks by Industry (2026) — AdManage.ai.
  https://admanage.ai/blog/facebook-cpm-benchmarks-by-industry
  → CPM toàn ngành +20% trong 2026; Health & Wellness +38% (mức tăng cao nhất).

- **[KN]** Facebook Ads Cost Per Lead: 2026 Benchmarks by Industry — AdManage.ai.
  https://admanage.ai/blog/facebook-ads-cost-per-lead-benchmarks

- **[KN]** Meta Ads Cost Per Lead Rising: 8 Ways to Cut CPL 30% in 2026 — Ryze.
  https://www.get-ryze.ai/blog/meta-ads-cost-per-lead-increasing-reduce

- **[KN]** Meta Ads Bidding in 2026: Cost Cap vs Bid Cap — TheOptimizer.
  https://theoptimizer.io/blog/meta-ads-bidding-in-2026-cost-cap-vs-bid-cap-and-when-to-use-each
  → Bắt đầu Lowest Cost; chuyển Cost Cap khi ổn định, đặt cap cao hơn CPA mục tiêu 10–20%.

- **[KN]** Meta Weight Loss & Supplement Ads 2026: Banned Claims — AuditSocials.
  https://www.auditsocials.com/blog/meta-health-wellness-restricted-ads-2026-supplements-body-image-medical-claim-rules

- **[KN]** How to Advertise Supplements on Meta Without Getting Disapproved (2026) — Forge Digital Marketing.
  https://forgedigitalmarketing.com/how-to-advertise-supplements-on-meta/

## Ghi chú về độ tin cậy

- Hai trang Meta Business Help Center (learning phase) và Jon Loomer bị chặn fetch tự động; nội dung của chúng chỉ được dùng khi có ít nhất 2 nguồn thứ cấp trùng khớp.
- Con số "≥200 lead/tháng" của Conversion Leads lấy từ tài liệu Meta for Developers; một số blog ghi 250 — dùng 200 làm mốc chính thức, 250 làm mốc an toàn.
- Mọi benchmark quốc tế (CPL, CVR, hook rate) chỉ dùng để định hướng. **Số quyết định luôn là CPL CRM theo `campaign_id` của act_2211829052664291.**

-- Refresh derived study data after the full preview migration chain.
-- This seed does not load contributions or any production rows.
select public.refresh_data_center_study_cache();

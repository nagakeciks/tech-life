-- Phase 7.4 enables the existing IT Support ladder without changing IDs,
-- ranks, titles, salary multipliers, or historical promotion records.
UPDATE career_level_definitions
SET promotion_enabled = 1,
    policy_version = 'career-promotions-v2'
WHERE track_id = 'it-support'
  AND id IN ('it-support-junior', 'it-support-engineer', 'it-support-senior');

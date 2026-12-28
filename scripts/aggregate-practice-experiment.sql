-- Read-only cohort query. Bind UTC Unix seconds from the predeclared plan.
-- Both arms are suppressed until the window and follow-up close and each has ten participants.
WITH eligible_run AS (
    SELECT id, starts_at, ends_at
    FROM practice_experiment_runs
    WHERE id = 'practice-next-step-v1'
      AND starts_at = :starts_at AND ends_at = :ends_at
      AND :as_of >= ends_at + 14400
      AND :as_of - starts_at <= 3024000
),
cohort AS (
    SELECT s.arm, COUNT(*) AS assigned, SUM(s.completed) AS completed,
           SUM(s.confusing) AS guardrail_events
    FROM practice_experiment_sessions s
    JOIN eligible_run r ON s.experiment_id = r.id
    WHERE s.assigned_at >= r.starts_at AND s.assigned_at < r.ends_at
      AND s.revoked = 0 AND s.arm IN ('control', 'variant')
    GROUP BY s.arm
)
SELECT arm, assigned, completed, guardrail_events
FROM cohort
WHERE (SELECT COUNT(*) FROM cohort) = 2
  AND (SELECT MIN(assigned) FROM cohort) >= 10
ORDER BY arm;

-- Bind starts_at, ends_at and as_of to UTC Unix seconds from the predeclared plan.
-- Suppress incomplete observations, small arms, open windows and potentially pruned cohorts.
WITH eligible_run AS (
    SELECT id, starts_at, ends_at FROM practice_experiment_runs
    WHERE id='practice-next-step-v2' AND starts_at=:starts_at AND ends_at=:ends_at
      AND :as_of>=ends_at+14400 AND :as_of-starts_at<=3024000
), cohort AS (
    SELECT s.arm, COUNT(*) AS assigned, SUM(s.completed) AS completed,
           SUM(s.confusing) AS guardrail_events, COUNT(o.token_hash) AS observations,
           SUM(o.exposed) AS exposed, SUM(o.started) AS started,
           SUM(o.exposed*o.started) AS exposed_started
    FROM practice_experiment_sessions s JOIN eligible_run r ON s.experiment_id=r.id
    LEFT JOIN practice_experiment_observations o ON o.token_hash=s.token_hash
    WHERE s.assigned_at>=r.starts_at AND s.assigned_at<r.ends_at
      AND s.revoked=0 AND s.arm IN ('control','variant') GROUP BY s.arm
)
SELECT arm, assigned, completed, guardrail_events, exposed, started, exposed_started FROM cohort
WHERE (SELECT COUNT(*) FROM cohort)=2 AND (SELECT MIN(assigned) FROM cohort)>=10
  AND (SELECT SUM(assigned-observations) FROM cohort)=0
ORDER BY arm;

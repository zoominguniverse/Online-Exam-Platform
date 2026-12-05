-- Per-question values remain integer. Aggregates must represent all 200 legal questions.
ALTER TABLE attempts
    ALTER COLUMN automatic_score_minor TYPE bigint,
    ALTER COLUMN final_score_minor TYPE bigint;
ALTER TABLE gradings ALTER COLUMN final_score_minor TYPE bigint;

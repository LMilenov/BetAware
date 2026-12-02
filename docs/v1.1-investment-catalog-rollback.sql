-- Requires separate approval. Replace [] with the exact nonempty JSON journal
-- returned by the insertion transaction. Do not select rows by name alone.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF current_database() <> (chr(9) || 'betaware') THEN
        RAISE EXCEPTION 'Unexpected database name for the v1.1 catalog rollback';
    END IF;
END $$;

SELECT pg_advisory_xact_lock(4784358003675591269);
LOCK TABLE public."InvestmentScenarios" IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE v11_rollback ON COMMIT DROP AS
SELECT * FROM jsonb_populate_recordset(NULL::public."InvestmentScenarios", $journal$[]$journal$::jsonb);

DO $$
BEGIN
    IF (SELECT count(*) FROM v11_rollback) NOT BETWEEN 1 AND 4
        OR (SELECT count(DISTINCT "Id") FROM v11_rollback) <> (SELECT count(*) FROM v11_rollback)
        OR EXISTS (
            SELECT 1 FROM v11_rollback j
            LEFT JOIN public."InvestmentScenarios" s ON s."Id" = j."Id"
            WHERE s."Id" IS NULL
                OR j."Name" IS NULL
                OR j."Name" NOT IN ('S&P 500', 'Gold', 'NASDAQ-100', 'Real Estate ETF (REIT)')
                OR to_jsonb(s) IS DISTINCT FROM to_jsonb(j)
        )
    THEN
        RAISE EXCEPTION 'Rollback journal missing or live rows differ from the inserted inventory';
    END IF;
END $$;

DELETE FROM public."InvestmentScenarios" s USING v11_rollback j
WHERE s."Id" = j."Id"
RETURNING s."Id", s."Name";
COMMIT;

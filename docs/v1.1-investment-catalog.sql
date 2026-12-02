-- Proposed data operation. Obtain explicit approval of all values and production execution.
-- Confirm the Neon project and production branch separately before running.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF current_database() <> (chr(9) || 'betaware') THEN
        RAISE EXCEPTION 'Unexpected database name for the v1.1 catalog rollout';
    END IF;
END $$;

SELECT pg_advisory_xact_lock(4784358003675591269);
LOCK TABLE public."InvestmentScenarios" IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE v11_expected (
    position int, name text PRIMARY KEY, minimum numeric,
    increment numeric, rate numeric, description text
) ON COMMIT DROP;

INSERT INTO v11_expected VALUES
    (1, 'Emergency Savings', 10, NULL, 0, NULL),
    (2, 'Savings Account', 50, NULL, 1.5, NULL),
    (3, 'Government Bonds', 100, 100, 2.5, NULL),
    (4, 'Global ETF', 25, 25, 6, NULL),
    (5, 'S&P 500', 25, NULL, 8, 'Broad US large-company equity illustration. Equity, concentration and currency risks apply.'),
    (6, 'Gold', 25, NULL, 4, 'Hypothetical gold price appreciation. Gold pays no interest or dividends, and its price can fall.'),
    (7, 'NASDAQ-100', 25, NULL, 10, 'Large Nasdaq-listed non-financial companies. Concentrated equity exposure can amplify losses.'),
    (8, 'Real Estate ETF (REIT)', 25, NULL, 6, 'Listed real estate equities. Property markets, equity markets and interest rates affect results.');

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public."InvestmentScenarios"
        GROUP BY lower(trim("Name")) HAVING count(*) > 1
    ) OR EXISTS (
        SELECT 1 FROM v11_expected e
        LEFT JOIN public."InvestmentScenarios" s ON s."Name" = e.name
        WHERE e.position <= 4 AND s."Id" IS NULL
    ) OR EXISTS (
        SELECT 1 FROM public."InvestmentScenarios" s
        LEFT JOIN v11_expected e ON e.name = s."Name"
        WHERE e.name IS NULL
            OR s."MinimumAmount" IS DISTINCT FROM e.minimum
            OR s."InvestmentIncrement" IS DISTINCT FROM e.increment
            OR s."AnnualReturnRate" IS DISTINCT FROM e.rate
            OR s."Currency" IS DISTINCT FROM 'EUR'
            OR s."IsActive" IS DISTINCT FROM true
            OR (e.position > 4 AND s."Description" IS DISTINCT FROM e.description)
    ) THEN
        RAISE EXCEPTION 'Unexpected investment inventory or conflicting definition';
    END IF;
END $$;

WITH inserted AS (
    INSERT INTO public."InvestmentScenarios"
        ("Name", "Description", "MinimumAmount", "InvestmentIncrement", "AnnualReturnRate", "Currency", "IsActive")
    SELECT name, description, minimum, increment, rate, 'EUR', true
    FROM v11_expected e
    WHERE e.position > 4
      AND NOT EXISTS (SELECT 1 FROM public."InvestmentScenarios" s WHERE s."Name" = e.name)
    ORDER BY e.position
    RETURNING *
)
SELECT coalesce(jsonb_agg(to_jsonb(inserted) ORDER BY "Id"), '[]'::jsonb) AS rollback_journal
FROM inserted;

DO $$
BEGIN
    IF (SELECT count(*) FROM public."InvestmentScenarios") <> 8 THEN
        RAISE EXCEPTION 'Unexpected final investment scenario count';
    END IF;
END $$;

SELECT s."Id", s."Name", s."MinimumAmount", s."InvestmentIncrement", s."AnnualReturnRate", s."Currency", s."IsActive"
FROM public."InvestmentScenarios" s JOIN v11_expected e ON s."Name" = e.name
ORDER BY e.position;
COMMIT;

-- Ortschafts- and Bezirksräte that komm.one names after the place only were filed under "Andere" (10)
-- instead of Ortschaftsratswahl (8). Same rule as setElectionType in src/lib/server/scraper/elections.ts.
CREATE TEMPORARY TABLE "moved_election" AS
SELECT e."rs", e."election_id", e."date" FROM "elections" e
WHERE e."election_type" = 10 AND (
	e."election_name" LIKE '%Bezirksbeirat%'
	OR (
		regexp_replace(e."election_name", ' - [^-]*$', '') !~* '(wahl|rat|rät|entscheid|abstimm|befrag|anhörung|test)'
		AND EXISTS (
			SELECT 1 FROM "elections" g
			WHERE g."rs" = e."rs" AND g."date" = e."date" AND g."election_type" = 6
		)
	)
);--> statement-breakpoint
UPDATE "elections" e SET "election_type" = 8 FROM "moved_election" m
WHERE e."rs" = m."rs" AND e."election_id" = m."election_id";--> statement-breakpoint
UPDATE "election_elected_candidates" c SET "election_type" = 8 FROM "moved_election" m
WHERE c."rs" = m."rs" AND c."election_id" = m."election_id" AND c."election_type" = 10;--> statement-breakpoint
-- The sums of both types on those days, as updateAggregateParty computes them.
DELETE FROM "election_result_aggregate_meta_region"
WHERE "election_type" IN (8, 10) AND "date" IN (SELECT "date" FROM "moved_election");--> statement-breakpoint
DELETE FROM "election_result_aggregate_party_region"
WHERE "election_type" IN (8, 10) AND "date" IN (SELECT "date" FROM "moved_election");--> statement-breakpoint
INSERT INTO "election_result_aggregate_meta_region"
	("rs", "election_type", "date", "votetype_id", "votes_eligible", "voters", "invalid_ballots", "valid_ballots", "votes_cast", "turnout")
SELECT area."rs", e."election_type", e."date", r."votetype_id",
	COALESCE(SUM(r."votes_eligible"), 0), COALESCE(SUM(r."voters"), 0),
	COALESCE(SUM(r."invalid_ballots"), 0), COALESCE(SUM(r."valid_ballots"), 0),
	COALESCE(SUM(r."votes_cast"), 0),
	COALESCE(SUM(r."voters"), 0) / NULLIF(COALESCE(SUM(r."votes_eligible"), 0), 0)
FROM "election_result_ps" r
JOIN "elections" e ON e."election_id" = r."election_id" AND e."rs" = r."rs"
-- UNION, not UNION ALL: a Gemeinde that is its own Kreis has one row.
CROSS JOIN LATERAL (
	SELECT r."rs" UNION SELECT rpad(substr(r."rs"::text, 1, 4), 11, '0')::bigint
	UNION SELECT rpad(substr(r."rs"::text, 1, 2), 11, '0')::bigint
) area("rs")
WHERE e."election_type" IN (8, 10) AND e."date" IN (SELECT "date" FROM "moved_election")
GROUP BY 1, 2, 3, 4;--> statement-breakpoint
INSERT INTO "election_result_aggregate_party_region"
	("party_family_id", "rs", "election_type", "date", "votetype_id", "color", "vote_count", "vote_percent")
SELECT votes."party_family_id", votes."rs", votes."election_type", votes."date", votes."votetype_id",
	p."color", votes."n", votes."n"::numeric / NULLIF(meta."votes_cast", 0)
FROM (
	SELECT f."party_family_id", area."rs", e."election_type", e."date", r."votetype_id",
		COALESCE(SUM(r."vote_count"), 0) AS "n"
	FROM "election_result" r
	JOIN "elections" e ON e."election_id" = r."election_id" AND e."rs" = r."rs"
	JOIN "election_party_family" f ON f."rs" = r."rs" AND f."election_id" = r."election_id"
		AND f."votetype_id" = r."votetype_id" AND f."party_id" = r."party_id"
	CROSS JOIN LATERAL (
		SELECT r."rs" UNION SELECT rpad(substr(r."rs"::text, 1, 4), 11, '0')::bigint
		UNION SELECT rpad(substr(r."rs"::text, 1, 2), 11, '0')::bigint
	) area("rs")
	WHERE e."election_type" IN (8, 10) AND e."date" IN (SELECT "date" FROM "moved_election")
	GROUP BY 1, 2, 3, 4, 5
) votes
JOIN "party" p ON p."party_family_id" = votes."party_family_id"
LEFT JOIN "election_result_aggregate_meta_region" meta ON meta."rs" = votes."rs"
	AND meta."election_type" = votes."election_type" AND meta."date" = votes."date"
	AND meta."votetype_id" = votes."votetype_id";--> statement-breakpoint
DROP TABLE "moved_election";

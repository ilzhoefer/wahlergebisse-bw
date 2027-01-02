-- Crawls stored these rows again each time, because a null never equalled another null.
DELETE FROM "election_vote_district_mapping" WHERE "id" IN (
	SELECT "id" FROM (
		SELECT "id", row_number() OVER (
			PARTITION BY "rs", "election_type", "date", "ps_id", "district_id" ORDER BY "id" DESC
		) AS n FROM "election_vote_district_mapping"
	) numbered WHERE n > 1
);--> statement-breakpoint
DELETE FROM "election_elected_candidates" a USING "election_elected_candidates" b
WHERE a."id" < b."id" AND a."rs" = b."rs" AND a."election_type" = b."election_type" AND a."date" = b."date"
	AND a."election_id" = b."election_id" AND a."party_id" IS NOT DISTINCT FROM b."party_id"
	AND a."name" = b."name";--> statement-breakpoint
ALTER TABLE "election_result_ps" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "polling_stations" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "election_vote_district_mapping" ADD CONSTRAINT "unique_election_vote_district_mapping_district" UNIQUE NULLS NOT DISTINCT("rs","election_type","date","ps_id","district_id");--> statement-breakpoint
ALTER TABLE "election_elected_candidates" DROP CONSTRAINT "unique_election_elected_candidates";--> statement-breakpoint
ALTER TABLE "election_elected_candidates" ADD CONSTRAINT "unique_election_elected_candidates" UNIQUE NULLS NOT DISTINCT("rs","election_type","date","election_id","party_id","name");
-- Crawls stored these rows again each time, because a null never equalled another null.
DELETE FROM "election_vote_district_mapping" a USING "election_vote_district_mapping" b
WHERE a."id" < b."id" AND a."rs" IS NOT DISTINCT FROM b."rs"
	AND a."election_type" IS NOT DISTINCT FROM b."election_type" AND a."date" IS NOT DISTINCT FROM b."date"
	AND a."ps_id" IS NOT DISTINCT FROM b."ps_id" AND a."district_id" IS NOT DISTINCT FROM b."district_id";--> statement-breakpoint
DELETE FROM "election_elected_candidates" a USING "election_elected_candidates" b
WHERE a."id" < b."id" AND a."rs" = b."rs" AND a."election_type" = b."election_type" AND a."date" = b."date"
	AND a."election_id" = b."election_id" AND a."party_id" IS NOT DISTINCT FROM b."party_id"
	AND a."name" = b."name";--> statement-breakpoint
ALTER TABLE "election_result_ps" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "polling_stations" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "election_vote_district_mapping" ADD CONSTRAINT "unique_election_vote_district_mapping_district" UNIQUE NULLS NOT DISTINCT("rs","election_type","date","ps_id","district_id");--> statement-breakpoint
ALTER TABLE "election_elected_candidates" DROP CONSTRAINT "unique_election_elected_candidates";--> statement-breakpoint
ALTER TABLE "election_elected_candidates" ADD CONSTRAINT "unique_election_elected_candidates" UNIQUE NULLS NOT DISTINCT("rs","election_type","date","election_id","party_id","name");
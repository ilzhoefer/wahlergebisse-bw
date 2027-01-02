CREATE TABLE "local_vote" (
	"id" serial PRIMARY KEY,
	"rs" bigint NOT NULL,
	"election_id" integer NOT NULL,
	"election_type" integer NOT NULL,
	"date" date NOT NULL,
	"title" text NOT NULL,
	"runoff" boolean NOT NULL,
	"question" text,
	"quorum" integer,
	"eligible" integer,
	"voters" integer,
	"invalid" integer,
	"valid" integer NOT NULL,
	"options" jsonb NOT NULL,
	"complete" boolean NOT NULL,
	"source_url" text,
	CONSTRAINT "unique_local_vote" UNIQUE("election_id","rs")
);
--> statement-breakpoint
CREATE INDEX "idx_local_vote_type_date" ON "local_vote" ("election_type","date");--> statement-breakpoint
ALTER TABLE "local_vote" ADD CONSTRAINT "local_vote_rs_cities_rs_fkey" FOREIGN KEY ("rs") REFERENCES "cities"("rs");--> statement-breakpoint
ALTER TABLE "local_vote" ADD CONSTRAINT "local_vote_election_type_election_type_election_type_fkey" FOREIGN KEY ("election_type") REFERENCES "election_type"("election_type");--> statement-breakpoint
ALTER TABLE "local_vote" ADD CONSTRAINT "local_vote_election_id_rs_elections_election_id_rs_fkey" FOREIGN KEY ("election_id","rs") REFERENCES "elections"("election_id","rs");
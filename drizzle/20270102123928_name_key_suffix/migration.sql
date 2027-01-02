-- name_key now keeps "jun."/"sen." (see nameKey in src/lib/server/map/queries.ts). Only a crawl writes
-- it, and old elections are not crawled again.
UPDATE "election_candidate" SET "name_key" = (
	SELECT string_agg(t, ' ' ORDER BY t COLLATE "C")
	FROM regexp_split_to_table(lower("name"), '[\s,]+') word,
		regexp_replace(word, '^(jun|sen|jr|sr)\.$', '\1') t
	WHERE t <> '' AND t !~ '^(dr|prof|dipl|ing)\.?$' AND t !~ '\.$'
)
WHERE lower("name") ~ '(^|[\s,])(jun|sen|jr|sr)\.([\s,]|$)';

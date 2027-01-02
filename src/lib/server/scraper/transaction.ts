import type { db as DbType } from '#lib/server/db/index.ts';

type Db = typeof DbType;

/**
 * For steps that delete an election's rows and write them anew: visitors see the old rows until the new
 * ones are complete, and a failure in between leaves the old ones. Inside, use only the passed `tx`.
 */
export function inTransaction<T>(db: Db, work: (tx: Db) => Promise<T>): Promise<T> {
	return db.transaction((tx) => work(tx as unknown as Db));
}

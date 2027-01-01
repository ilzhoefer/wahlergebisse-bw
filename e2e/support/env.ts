/** Where the E2E run lives. Its own ports and database, so a dev server can keep running. */
export const PORT = process.env.E2E_PORT ?? '4011';
const KOMM_ONE_PORT = String(Number(PORT) + 1);
export const ORIGIN = `http://localhost:${PORT}`;
export const KOMM_ONE_URL = `http://127.0.0.1:${KOMM_ONE_PORT}`;
export { KOMM_ONE_PORT };
/** Dropped and created anew on every run. The default fits docker-compose.yaml's Postgres. */
export const DATABASE_URL =
	process.env.E2E_DATABASE_URL ?? 'postgres://election:election@localhost:5432/wahlergebnisse_e2e';
export const PASSWORD = 'e2e-only-password';
export const ADMIN_STATE = 'e2e/.auth/admin.json';

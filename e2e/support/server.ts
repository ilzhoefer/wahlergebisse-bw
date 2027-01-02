/**
 * Empties the E2E database (unless E2E_KEEP_DATABASE is set) and starts the production build on it. The build applies the migrations
 * itself. Needs `bun run build` first.
 */
import { spawn } from 'node:child_process';
import postgres from 'postgres';
import { DATABASE_URL, KOMM_ONE_URL, ORIGIN, PASSWORD, PORT } from './env.ts';

const url = new URL(DATABASE_URL);
const name = url.pathname.slice(1);
// Everything in it is deleted, so never anything but a database made for this.
if (!/^\w*e2e$/.test(name))
	throw new Error(`E2E_DATABASE_URL must name a database ending in "e2e"`);

// scripts/migration-upgrade.sh starts this version on what the previous release left behind.
if (!process.env.E2E_KEEP_DATABASE) {
	url.pathname = '/postgres';
	const sql = postgres(url.href, { max: 1, onnotice: () => {} });
	await sql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
	await sql.unsafe(`CREATE DATABASE "${name}"`);
	await sql.end();
}

const app = spawn('bun', ['build/index.js'], {
	stdio: 'inherit',
	env: {
		...process.env,
		NODE_ENV: 'production',
		DATABASE_URL,
		KOMM_ONE_URL,
		STATISTIK_BW_URL: KOMM_ONE_URL,
		ORIGIN,
		PORT,
		ADDRESS_HEADER: 'x-forwarded-for',
		ADMIN_PASSWORD: PASSWORD,
		SESSION_SECRET: 'e2e-only-session-secret-0123456789abcdef',
		OPERATOR_NAME: 'Max Mustermann',
		OPERATOR_ADDRESS: 'Musterstraße 1, 12345 Musterstadt',
		OPERATOR_EMAIL: 'kontakt@example.org'
	}
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.kill(signal));
app.on('exit', (code) => process.exit(code ?? 0));

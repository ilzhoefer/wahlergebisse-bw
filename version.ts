import { execFileSync } from 'node:child_process';

const git = (...args: string[]) => {
	try {
		return execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return ''; // not a git checkout, or one without tags
	}
};

/** The release this checkout is, or comes after: the last `v*` tag. The Docker build has no .git and gets
 * it as APP_VERSION. */
export const releaseVersion = () =>
	(process.env.APP_VERSION || git('describe', '--tags', '--abbrev=0', '--match', 'v*')).replace(
		/^v/,
		''
	) || 'dev';

/** Likewise as GIT_SHA. */
export const commit = () =>
	(process.env.GIT_SHA || git('rev-parse', 'HEAD')).slice(0, 7) || 'unknown';

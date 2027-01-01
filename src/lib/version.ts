import { version } from '$app/env';

/** Release and commit of the running build, set in vite.config.ts. */
export const [APP_VERSION, APP_COMMIT] = version.split('+');

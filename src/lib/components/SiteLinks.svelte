<script lang="ts">
	import { resolve } from '$app/paths';
	import * as m from '#lib/paraglide/messages.js';
	import { APP_COMMIT, APP_VERSION } from '#lib/version.ts';

	let { class: className = '' }: { class?: string } = $props();

	/** AGPL §13: a modified version run as a website must offer its users the source, so point this at
	 * your own repository if you deploy a fork. */
	const SOURCE_URL = 'https://github.com/ilzhoefer/wahlergebisse-bw';
</script>

<nav class="site-links {className}">
	<a href={resolve('ueber')}>{m.nav_about()}</a>
	<a href={resolve('impressum')}>{m.nav_impressum()}</a>
	<a href={resolve('datenschutz')}>{m.nav_datenschutz()}</a>
	<a href={SOURCE_URL} rel="noopener">{m.nav_source()}</a>
	<a href="{SOURCE_URL}/releases" rel="noopener" title="Commit {APP_COMMIT}">
		{m.nav_version({ version: APP_VERSION })}
	</a>
</nav>

<style>
	.site-links {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		font-size: 12px;
	}
	.site-links a {
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
</style>

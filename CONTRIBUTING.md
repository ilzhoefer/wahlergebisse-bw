# Contributing

The [README](README.md#developing) explains the setup.

## Pull requests

Work on a short branch and open a PR against `main`. CI has to pass, and a check looks at two things:

- **Title:** `type: description` or `type (Scope): description`, e.g. `feat (Map): add a legend`. Types:
  `feat`, `fix`, `style`, `refactor`, `perf`, `docs`, `test`, `chore`, `build`, `ci`, `deps`.
- **Label:** at least one of `PR: Feature`, `PR: Enhancement`, `PR: Bug`, `PR: Performance`,
  `PR: Refactor`, `PR: Infrastructure`, `PR: Tests`, `documentation`, `dependencies`.

The title becomes the PR's line in the release notes and the label its section. `skip-changelog` leaves a
PR out.

Before pushing, run `bun run check`, `bun run lint` and `bun run test`. CI also runs the end-to-end tests
(`bun run test:e2e`, see "Tests" in the README); a new feature needs one.

- UI text goes into both `messages/de.json` and `messages/en.json`.
- Test data must not contain real people's names, use Max or Erika Mustermann.
- After changing `schema.ts`, commit the migration from `bun run db:generate`. Migrations that are in a
  release are never edited.

## Releases

Version numbers follow [Semantic Versioning](https://semver.org): patch for fixes, minor for features,
major when whoever runs the app has to change something.

1. Raise the version in a PR: `npm version minor --no-git-tag-version` (or `patch`, `major`).
2. Once it is merged, tag `main`:

   ```sh
   git switch main && git pull
   git tag "v$(jq -r .version package.json)" && git push origin --tags
   ```

CI then tests the tag, publishes the Docker image as `1.2.3`, `1.2` and `latest`, and creates the GitHub
release. A tag like `v1.3.0-rc.1` becomes a pre-release and doesn't move `latest`.

By contributing you agree to release your work under the project's [license](LICENSE).

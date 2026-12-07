# Releasing `@mailtester/core`

This repository publishes one package, `@mailtester/core`. Releases are made by the maintainer;
npm publishing is done **manually** from a tagged commit.

## Overview

```
feature PRs ──► development ──(release PR, merge commit)──► main ──► tag vX.Y.Z ──► npm publish ──► GitHub Release
                                                              └──► docs site deploys after CI passes on main
```

- Work lands on `development` through pull requests.
- A release is one pull request from `development` to `main`, merged with **"Create a merge
  commit"** (never squash), so `main` keeps the history that was tested.
- The tag `vX.Y.Z` goes on that merge commit, and the npm package is published from the tag.
- The version lives in **one place**: `packages/core/package.json`. The `VERSION` export and the
  docs site navigation are derived from it at build time.

## Prerequisites

- Node.js 22+ and Corepack (`corepack enable`, the repository pins Yarn 4)
- `gh` (GitHub CLI) logged in with write access to the repository
- An npm account with publish rights on `@mailtester/core` (`npm login`)

### npm two-factor authentication

npm requires 2FA for publishing. If you use a **passkey** (Touch ID, a password manager, …)
instead of an authenticator app, the CLI cannot prompt for a code. In that case:

1. On [npmjs.com](https://www.npmjs.com) → Profile → **Access Tokens**, generate a **Granular
   Access Token** with **Read and write** permission for the `@mailtester` scope and
   **Bypass 2FA for publishing** enabled.
2. Keep it in a password manager and use it only for the publish step; revoke it when no longer
   needed.

## 1. Prepare the release on `development`

```bash
git switch development && git pull --ff-only
git switch -c release-X.Y.Z
```

1. Bump `"version"` in `packages/core/package.json` (Semantic Versioning: patch for fixes,
   minor for new backwards-compatible features, major for breaking changes).
2. In `packages/core/CHANGELOG.md`:
   - rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` and add a new, empty
     `## [Unreleased]` above it;
   - update the link references at the bottom:
     `[Unreleased]: https://github.com/kazmiali/mailtester/compare/vX.Y.Z...HEAD` and
     `[X.Y.Z]: https://github.com/kazmiali/mailtester/releases/tag/vX.Y.Z`.
3. Run the checks:

   ```bash
   yarn install --immutable
   yarn build
   yarn lint
   yarn typecheck
   yarn workspace @mailtester/core format:check
   yarn workspace @mailtester/core test:coverage
   yarn workspace @mailtester/core smoke:pack
   yarn docs:check
   yarn docs:build
   ```

4. Run the real-network tests once: `yarn workspace @mailtester/core test:live`. They use real
   DNS and open SMTP connections to Gmail, so run them from a machine where outbound port 25 is
   allowed, and expect SMTP-dependent results to vary.
5. Optional: `yarn workspace @mailtester/core bench` and `bench:size` to update
   `packages/core/bench/RESULTS.md`.
6. Open a pull request `release-X.Y.Z` → `development` and merge it when CI is green.

## 2. Release pull request `development` → `main`

```bash
gh pr create --base main --head development --title "Release vX.Y.Z" --body "<changelog section>"
```

Wait for CI to pass, then merge with **"Create a merge commit"**.

## 3. Tag the merge commit

```bash
git switch main && git pull --ff-only
git log -1 --oneline                 # must be the release merge commit
git tag -a vX.Y.Z -m "Release vX.Y.Z"
git push origin vX.Y.Z
```

Never move or delete a tag that has been pushed.

## 4. Publish to npm (manual)

Publish from a clean checkout of the tag:

```bash
git switch --detach vX.Y.Z
git status                            # must be clean
corepack enable
yarn install --immutable
yarn build

cd packages/core
node -p "require('./package.json').version"   # must print X.Y.Z
npm whoami                            # must be the maintainer account
npm publish --dry-run                 # check the file list: dist/*.js, dist/*.cjs, dist/*.d.ts,
                                      # dist/*.d.cts, README.md, CHANGELOG.md, LICENSE, package.json
npm publish --access public
npm view @mailtester/core version dist-tags   # latest must be X.Y.Z

cd ../.. && git switch main
```

A published version can never be republished. If something is wrong, release a new patch
version — do not unpublish.

## 5. GitHub Release

Use the version's section of `packages/core/CHANGELOG.md` as the release notes:

```bash
gh release create vX.Y.Z --verify-tag --title "vX.Y.Z" --notes-file notes.md --latest
```

`gh release list` should show `vX.Y.Z` as **Latest**, matching `npm view @mailtester/core dist-tags`.

## 6. Documentation site

The "Deploy Documentation" workflow runs automatically after CI succeeds on `main` and deploys
[mailtester.alikazmi.dev](https://mailtester.alikazmi.dev). Check that the navigation shows
`vX.Y.Z` and the changelog page lists the release.

## After the release

- Delete the merged release branch on GitHub.
- If a fix is ever committed directly to `main`, merge `main` back into `development`.

## Troubleshooting

- **`EOTP` — "This operation requires a one-time password"**: the CLI cannot use passkey 2FA.
  Use a granular access token with "Bypass 2FA for publishing" (see Prerequisites).
- **`EPUBLISH` / "cannot publish over the previously published version"**: the version in
  `packages/core/package.json` was already published. Bump it in a new release.
- **Docs not updated**: the deploy only runs after a successful CI run on `main`; check the
  Actions tab, or start "Deploy Documentation" manually (`workflow_dispatch`).

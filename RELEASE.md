# Release Guide

The Kotodayori monorepo uses an automated release flow built on **Changesets**.

## Release Flow Overview

```
Development
  ↓
Describe your changes with pnpm changeset (include .changeset/*.md in the PR)
  ↓
Merge the PR into main
  ↓
CircleCI (npm-monorepo.yaml) runs the following automatically, in a single pass:
  changeset version (version bump + CHANGELOG)
    → commit & push to main ([skip ci])
    → changeset publish (publish to npm, OIDC)
    → push tags
```

> The CI configuration for releases lives in a separate repository, [`hideokamoto/circleci-configurations`](https://github.com/hideokamoto/circleci-configurations),
> at `workflows/publish/npm-monorepo.yaml`, and is linked to this repository through the [multiple config files feature](https://circleci.com/docs/guides/orchestrate/set-up-multiple-configuration-files-for-a-project/).
> **Both the version bump and the publish are handled by CircleCI**; we use neither GitHub Actions (`changesets/action`) nor a "Version Packages" PR.
> npm publishing uses **OIDC Trusted Publishing**, so no long-lived npm token is needed.
> Because CI **pushes the version bump commit directly to main**, if you enable branch protection on main, allow the bot/token to bypass the protection.

---

## Step by Step

### 1. When creating a PR

After making your code changes, run:

```bash
pnpm changeset
```

You will be prompted interactively for the following:

- **Which packages changed** - select packages (multiple selection is allowed)
- **Version bump type** - choose from `patch`, `minor`, `major`
- **Description of the change** - the text that goes into the CHANGELOG

This generates a `.changeset/*.md` file. Example:

```markdown
# .changeset/pink-dogs-look.md

---
"@kotodayori/core": minor
"@kotodayori/stripe": patch
---

Added support for custom error handlers in event routing
```

Run `git add` on this file as well and include it in the PR.

```bash
git add .
git commit -m "feat: add custom error handlers"
git push
```

### 2. After merging into main (automatic, single pass)

When a PR containing `.changeset/*.md` is merged into main, CircleCI's `npm-monorepo.yaml` automatically runs the following in order (**no manual review PR is involved**):

1. **Check for unconsumed changesets** - if there are no `.changeset/*.md` files (other than README), it exits immediately with `step halt`
2. **Run `changeset version`** - bumps the versions in `package.json`, generates `CHANGELOG.md`, and deletes the consumed `.changeset/*.md` files
3. **Commit & push to main** - `chore: release version packages [skip ci]` (`[skip ci]` prevents this push from triggering another run)
4. **`changeset publish`** - builds and publishes unpublished versions to npm (OIDC Trusted Publishing)
5. **Push tags** - pushes the Git tags generated for each package to origin

> **Why it does not run twice**: The push in step 3 carries `[skip ci]`. Even if that failed to take effect and the pipeline ran again, the changesets would already be consumed, so it would halt at step 1. `changeset publish` also only publishes versions that are not yet published, so there is no double publishing.

> **If publishing fails midway**: If step 4 (publish) fails after step 3 (push) succeeded, main will have the version bump but npm will not have the release. To recover, manually re-run `pnpm changeset:publish` (even without changeset files, it compares `package.json` against npm and publishes whatever is missing, with no double publishing).

---

## Manual Release from Local

If you want to release from outside the CI environment (for testing, etc.):

### Version Bump and Build

```bash
# Update package.json and CHANGELOG.md
pnpm changeset:version

# Review and commit
git diff
git add .
git commit -m "chore: version packages"
```

### Publishing to npm

```bash
# Build → publish
pnpm changeset:publish
```

**Note**: Publishing from your local machine requires npm authentication.

```bash
npm adduser
# or
npm login
```

---

## Required Configuration (CircleCI)

npm publishing uses **OIDC Trusted Publishing**, so **no long-lived npm token is needed**. Configure the following instead.

### 1. npmjs.com side: register a Trusted Publisher (required)

For **each package** you publish, register CircleCI under npmjs.com → the package → Settings → Trusted Publisher
(all 8 packages, including `@kotodayori/core`). For details on the settings, see
the [publish README in `circleci-configurations`](https://github.com/hideokamoto/circleci-configurations/blob/main/workflows/publish/README.md).

### 2. CircleCI side: Contexts

| Context name | Purpose |
|-----------|------|
| `npm-publish-guard` | Restricts the release job to approved branches/users (a restricted context; do not put an npm token in it) |
| `github` | `gh` CLI authentication. The GitHub token used to **push the version bump commit to main** and to **push tags after publishing** (requires `contents:write`; also needs a protection bypass if main is branch-protected) |

### 3. CircleCI side: linking the config file

Use the [multiple config files feature](https://circleci.com/docs/guides/orchestrate/set-up-multiple-configuration-files-for-a-project/) to link the following file from `circleci-configurations` to this project.

- `workflows/publish/npm-monorepo.yaml` (a single file that runs version → publish together)

### 4. Branch protection on main (caution)

CI pushes the version bump commit directly to main. If main is protected, allow the bot/token used by CircleCI to **bypass protection** (otherwise the push in step 3 will fail).

---

## Troubleshooting

### The release does not run / nothing is published

- Check that `.changeset/*.md` files (other than README) are committed to main (without them it exits immediately with `step halt`)
- Check the execution log of the CircleCI `release` job
- If pushing the version bump commit fails, check the token permissions (`contents:write`) of the `github` Context and the branch protection bypass on main

### Publish fails

- Check on npmjs.com that a **Trusted Publisher (CircleCI)** is registered for the package
- Check that no `NODE_AUTH_TOKEN` / `NPM_TOKEN` or `_authToken` in `.npmrc` is left over (if present, the OIDC exchange is skipped, resulting in `ENEEDAUTH` / `E404`)
- Check that you are on Node 22.14 or later and npm 11.11.0 or later. npm Trusted Publishing needs npm 11.5.1 or later in general, but npm reads the CircleCI OIDC token only from [11.11.0](https://github.com/npm/cli/releases/tag/v11.11.0) on ([npm/cli#8925](https://github.com/npm/cli/pull/8925))
- Check that `pnpm build` succeeds

### Excluding specific packages from publishing

Add the package name to the `ignore` array in `.changeset/config.json`:

```json
{
  "ignore": ["@kotodayori/internal-only"]
}
```

---

## References

- [Changesets - Getting Started](https://github.com/changesets/changesets/blob/main/docs/intro-to-changesets.md)
- [CircleCI configuration for releases (circleci-configurations)](https://github.com/hideokamoto/circleci-configurations/tree/main/workflows/publish)
- [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
- [pnpm Monorepo](https://pnpm.io/workspaces)

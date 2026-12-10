# Kotodayori agent skills (distributable)

This directory holds agent skills in the same layout as [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills): **`skills/<skill-name>/SKILL.md`**. You can install them in two ways:

- as a **Claude Code plugin** (see [Install as a Claude Code plugin](#install-as-a-claude-code-plugin)), or
- with the [`skills` CLI on npm](https://www.npmjs.com/package/skills) (`npx skills add …`), which pulls a subtree straight from GitHub (see [Install with `npx skills add`](#install-with-npx-skills-add)).

## Included skills

| Directory | `name` (frontmatter) | Purpose |
| --- | --- | --- |
| [`kotodayori-webhooks/`](./kotodayori-webhooks/SKILL.md) | `kotodayori-webhooks` | Kotodayori / Stripe webhooks / adapters / `create-kotodayori` |
| [`create-kotodayori/`](./create-kotodayori/SKILL.md) | `create-kotodayori` | Generating a project with the `create-kotodayori` CLI (preview, then approval, then run; Stripe CLI constraints) |

When you change the `create-kotodayori` CLI (flags, accepted values, `engines.node`, generated output), update `create-kotodayori/SKILL.md` in the same pull request. `packages/create-kotodayori/src/skill.test.ts` fails when they drift apart. The docs site reads this file at build time and serves it at `/skill.md` and `/.well-known/agent-skills/`, so there is no copy to sync.

## Install as a Claude Code plugin

The repository root is both a Claude Code **marketplace** (`.claude-plugin/marketplace.json`) and a **plugin** (`.claude-plugin/plugin.json`). Claude Code loads every `skills/<name>/SKILL.md` in this directory automatically, so the plugin and the `skills` CLI share one source of truth.

From a shell:

```bash
claude plugin marketplace add hideokamoto/kotodayori
claude plugin install kotodayori@kotodayori
```

Or from inside a Claude Code session:

```text
/plugin marketplace add hideokamoto/kotodayori
/plugin install kotodayori@kotodayori
```

Plugin skills are namespaced by the plugin name, so they run as `/kotodayori:kotodayori-webhooks` and `/kotodayori:create-kotodayori`. Claude also loads them on its own when a task matches a skill's `description`.

To share the plugin with a team, add the marketplace to the project's `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "kotodayori": {
      "source": { "source": "github", "repo": "hideokamoto/kotodayori" }
    }
  },
  "enabledPlugins": {
    "kotodayori@kotodayori": true
  }
}
```

Notes:

- `plugin.json` sets no `version`, so Claude Code treats every commit on the default branch as a new version. Run `claude plugin marketplace update kotodayori` to pull changes.
- The plugin source is the repository root (`"source": "./"`), so Claude Code copies the whole repository into its plugin cache, not only `skills/`.
- To try a local checkout, run `claude plugin validate .` and then `claude plugin marketplace add /path/to/kotodayori`. Use `claude --plugin-dir /path/to/kotodayori` to load it for one session only.
- Check the manifests after editing them with `claude plugin validate .`.

## Install with `npx skills add`

This assumes the repository's **default branch (normally `main`)** is merged on GitHub. To try a version that exists only on a PR branch, replace the branch name in the URL (for example `tree/cursor/kotodayori-agent-skill-abe1/skills/kotodayori-webhooks`).

```bash
# Install only kotodayori-webhooks into the current project
npx skills add hideokamoto/kotodayori --skill kotodayori-webhooks -y

# The create-kotodayori skill
npx skills add hideokamoto/kotodayori --skill create-kotodayori -y
```

To point at a subtree URL:

```bash
npx skills add https://github.com/hideokamoto/kotodayori/tree/main/skills/kotodayori-webhooks -y
```

To install globally (into the agent directories under your home directory):

```bash
npx skills add hideokamoto/kotodayori --skill kotodayori-webhooks -g -y
```

See `npx skills add --help` for the other flags, such as `-a` to pick an agent.

## Install with `gh` + `npx skills add`

Make a shallow clone, then pass the local path to `skills`.

```bash
gh repo clone hideokamoto/kotodayori /tmp/kotodayori -- --depth 1
npx skills add /tmp/kotodayori/skills/kotodayori-webhooks --copy -y
rm -rf /tmp/kotodayori
```

## Manual copy

Copy a whole skill directory, such as `skills/kotodayori-webhooks/`, into your agent's skills directory (for example `.cursor/skills/` in a project, or `~/.claude/skills/`).

## `skills.sh.json`

`skills.sh.json` at the repository root holds optional metadata for [skills.sh](https://skills.sh/).

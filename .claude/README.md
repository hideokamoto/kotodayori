# Claude Code Settings

This directory contains the configuration files that control behavior in Claude Code on the web.

## 📋 File Structure

- `settings.json` - Project-wide settings (tracked in Git)
- `settings.local.json` - Personal settings (Gitignored)
- `settings.local.json.template` - Template for local settings

## 🎯 Current Configuration

### SessionStart Hook
Runs the following at the start of a session:
- Installs dependencies with pnpm install

### PreToolUse Hook (Bash)
Automatically runs the following before a `git commit` command is executed:
1. **Lint** - `pnpm lint`
2. **Typecheck** - `pnpm typecheck`
3. **Test** - `pnpm test`

This ensures the checks always run before Claude Code executes git commit, preventing anything from slipping through into a commit. If a check fails, the commit is not executed.

## 🔧 Customization

To add your own personal settings:

```bash
cp settings.local.json.template settings.local.json
```

Edit `settings.local.json` to add your own hooks.

## 📚 References

- [Claude Code Hooks Documentation](https://code.claude.com/docs/en/hooks-guide)
- [Settings.json Schema](https://json.schemastore.org/claude-code-settings.json)

## ⚠️ Notes

- `settings.json` is shared across the whole team
- `settings.local.json` is for personal settings and is not included in Git
- Commands in hooks run synchronously (avoid long-running commands)

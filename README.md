# Concurrence

**Experimental project and chat sidebar for [Hermes Desktop](https://github.com/NousResearch/hermes-agent).** Find the conversations that need attention, then start a new chat with links to the ones you choose.

## Try it without connecting an account

Use Node.js 22.15+ or 24 and npm. From the repository root:

```sh
npm ci
npm run trial
```

Open the generated `Concurrence.html` in a browser. The demo uses fictional chats and has no send operation. Expand **Field Summit**, click **Continue…**, choose two chats and inspect the unsent draft. **Reset** starts over.

## What the sidebar does

- Separate Projects and Chats, resize the split, and filter by Needs You, Unread, Working, Flagged or Multi-Chat.
- Pin, hold or flag items locally. Use **••• → Move to… → + New project…** to create a project and move one chat.
- Use **Continue…** to choose individual chats or **Select All**. Review the session links in the new draft before sending. Links are not copied transcripts.

## Install the experimental plugin

Use a test profile first. The [single-file plugin](desktop/plugin.js) runs in Desktop, not in a browser extension. It requires a Desktop build with the plugin SDK, profile routes, project APIs and composer access. There is no stable compatibility guarantee yet.

1. Review the source. If you already have a Concurrence installation, back it up outside the plugin directory.
2. Copy `desktop/plugin.js` to `~/.hermes/desktop-plugins/concurrence/plugin.js` on the computer running Desktop (substitute your Desktop Hermes home if customized).
3. Reload Desktop plugins, enable **Concurrence** in the plugin settings and open the sidebar. It is disabled by default.

The default configuration includes only the `default` profile. To opt in to another profile, add its exact ID and a display name to `lanes` in your local copy, for example `['studio', 'Studio']`. Reload the plugin. The selected profile must have a matching Desktop route. Keep personal configuration out of commits.

**Live mode changes real data.** Opening a chat can mark it read. Creating, moving and archiving update Hermes records. Continue can create an empty session before you send anything. Nothing sends automatically. If a move cannot be verified, check the destination before retrying. Switching from an existing chat relies on Desktop to preserve unsent text; finish a standalone unsent draft before switching.

This build uses native status information only. A `+` means a lower bound; a dash means unknown. Optional companion integrations are disabled. No separate helper or model is required.

## Test

```sh
npm test
npx playwright install chromium
npm run trial
npm run verify
node tests/narrow.mjs
```

Tests use a simulated Desktop host and a local browser. They do not establish compatibility with every Desktop version. To remove the plugin, disable it and remove the installed copy. This does not undo project or chat changes.

[MIT license](LICENSE)

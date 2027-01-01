# Concurrence

An experimental sidebar for [Hermes Desktop](https://github.com/NousResearch/hermes-agent). See which chats need a reply, which are still running, and which have unread messages.

## Continue a project across chats

Say you discussed venues in one chat and speaker availability in another. Open the project, click **Continue…**, and pick those two chats. Leave catering out.

<img src="docs/concurrence.png" width="450" alt="Field Summit: venue and speaker chats selected, catering unchecked">

Concurrence creates a new chat in the same project. The draft links to the selected chats without copying their transcripts. You edit it and decide when to send.

## Install

1. On the computer running Hermes Desktop, save [plugin.js](https://raw.githubusercontent.com/0xalphaprime/hermes-concurrence/main/desktop/plugin.js) as `~/.hermes/desktop-plugins/concurrence/plugin.js`.
2. Run **Reload desktop plugins** from the command palette.
3. Enable **Concurrence** in plugin settings, then run **Show Concurrence**.

The plugin starts with the `default` profile. To add another, put its ID and display name in `lanes` in your installed copy, for example `['studio', 'Studio']`, then reload.

Opening a chat can mark it read. Moves and archives change your Hermes data. Pin, hold and flag settings stay local.

## Try it offline

From the repository root with [Node.js](https://nodejs.org/) 22.15+:

```sh
npm ci
npm run trial
```

Open `Concurrence.html` in your browser. The demo uses fictional chats and can't send messages.

<details>
<summary>Run the tests</summary>

After building the demo:

```sh
npm test
npx playwright install chromium
npm run verify
node tests/narrow.mjs
```

</details>

[MIT license](LICENSE)

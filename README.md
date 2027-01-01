# Concurrence

A project sidebar for [Hermes Desktop](https://github.com/NousResearch/hermes-agent). See which chats are waiting on you, then start a new conversation with links to the threads you need.

**Experimental** · [Try the demo](#try-the-demo) · [Install](#install) · [Source](desktop/plugin.js)

![Field Summit in the offline demo. The venue chat needs a decision, catering is still running, and the speakers have replied.](docs/concurrence.png)

## What needs your attention?

In the example above, three chats are active. Only one needs a decision. Pick a room now, check the speakers' reply next, and leave catering running.

| Filter | What you'll find |
| --- | --- |
| **Needs You** | Chats waiting for your input or approval. |
| **Unread** | Replies you haven't opened yet. Opening one leaves the others unread. |
| **Working** | Chats where the agent is still running. |
| **Flagged** | Chats you marked to revisit, even after reading them. |
| **Multi-Chat** | Projects with more than one conversation. |

Collapsed projects still show their status. A chat can be both **Working** and **Unread**. If Hermes can't check every chat, `3+` means at least three and `–` means unknown.

## Pick up where two chats left off

The room options are in one chat. Speaker availability is in another. You want to ask one question without copying both conversations into a prompt.

| 1. Choose the source chats | 2. Add your question |
| --- | --- |
| ![Continue picker with venue and speakers selected, catering unchecked](docs/pick.png) | ![Editable draft with two session links and the question: Which room works for both speakers?](docs/draft.png) |

- Expand the project and click **Continue…**. Pick individual chats or use **Select All** and uncheck the ones you don't need.
- **Continue with 2 chats** creates a new chat in the same project. The draft includes `@session` links and asks Hermes to check the latest turns before answering.
- Review the draft and send it when you're ready. Concurrence doesn't copy transcripts or send the message for you.

**Select All** covers the whole project, even when a filter hides some chats. Check the count before continuing.

## Turn a standalone chat into a project

When a one-off question turns into ongoing work, open **••• → Move to… → + New project…** on the chat. Name the project and click **Create & move**.

| Before: a chat in the general list | After: the first chat in Travel plans |
| --- | --- |
| ![Naming a new project from the chat menu](docs/move.png) | ![Book a meeting room inside Travel plans](docs/filed.png) |

The original chat moves with its history. If Hermes confirms creation but can't verify the move, check the new project before retrying.

### Keep the sidebar in order

- **Pin** keeps a project or standalone chat near the top of its section. **Hold** moves it down without pausing the agent.
- **Flag** marks a chat for follow-up. Pins, holds and flags stay local.
- Drag the divider between **Projects** and **Chats** to give either list more room. Each scrolls independently.
- **Archive** changes Hermes data. Restore projects from **Archived** in Concurrence and individual chats from **Chats → Archived** in Hermes.

## Try the demo

The screenshots use fictional chats from the offline demo. It runs in a browser without a Hermes account and can't send messages.

With [Node.js](https://nodejs.org/) 22.15+ and npm:

```sh
git clone https://github.com/0xalphaprime/hermes-concurrence.git
cd hermes-concurrence
npm ci
npm run trial
```

Open `Concurrence.html`. Click **Needs You → Choose the venue → River Room** and watch the count change. **Reset** restores the sample chats.

## Install

The plugin runs on the computer running Hermes Desktop, even if your agent runs elsewhere. You only need [plugin.js](desktop/plugin.js). No build step or separate service is required.

1. Create `~/.hermes/desktop-plugins/concurrence/` and save [plugin.js](https://raw.githubusercontent.com/0xalphaprime/hermes-concurrence/main/desktop/plugin.js) there. Back up any existing copy first.
2. Run **Reload desktop plugins** from the command palette.
3. Enable **Concurrence** in plugin settings, then run **Show Concurrence**.

Start with a test profile. Unlike the demo, the installed plugin works on real chats. Opening a chat can mark it read, and **Continue** can create an empty session before you send anything.

<details>
<summary>Use more than one agent</summary>

The plugin starts with the `default` profile. To add an existing Desktop profile, edit `lanes` in your installed copy and reload plugins. Use the exact profile ID followed by the name you want to see:

```js
const lanes = new Map([
  ['default', 'Default'],
  ['studio', 'Studio'],
])
```

Choose the agent in the sidebar header. You see one agent's projects and chats at a time. Switching doesn't move chats between agents. If you've typed in a blank chat, finish or save the draft before switching.

</details>

<details>
<summary>Run the tests</summary>

After building the demo, run:

```sh
npm test
npx playwright install chromium
npm run verify
node tests/narrow.mjs
```

The tests use a simulated Desktop host and Chromium. They don't connect to your Hermes account.

</details>

[MIT license](LICENSE)

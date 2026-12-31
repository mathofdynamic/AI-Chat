<div align="center">

<img src="public/icon.svg" width="76" alt="">

# AI Chat

**One private chat app for the AI subscriptions you already pay for,<br>with answers you can click, drag and use.**

![Node 22.13+](https://img.shields.io/badge/Node-22.13+-2563ff?style=flat-square) ![AI SDK 7](https://img.shields.io/badge/AI_SDK-7-2563ff?style=flat-square) ![React 19](https://img.shields.io/badge/React-19-2563ff?style=flat-square) ![TypeScript](https://img.shields.io/badge/TypeScript-5-2563ff?style=flat-square) [![MIT license](https://img.shields.io/badge/License-MIT-2563ff?style=flat-square)](LICENSE)

[Quick start](#quick-start) · [What it does](#what-it-does) · [Connect your AI](#connect-your-ai) · [Privacy](#privacy-and-safety) · [Development](#development)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp">
  <img src="docs/images/home-light.webp" alt="The new chat page: a message box with example cards sliding out from under it">
</picture>

</div>

<br>

AI Chat runs on your own computer and talks to Claude and ChatGPT through the plans you already have, using their official command-line tools, so no API key is needed. Your chats stay in a file on your disk.

When words are not the best answer, the model builds an interface instead: a chart, a comparison with sliders, a quiz, a trip plan, or a small tool it writes for you on the spot.

## What it does

### Answers you can use

Ask about your numbers and get charts, not a paragraph about charts. The model picks from **49 ready-made components** and 52 smaller building blocks, and the interface appears while it is still being written.

<img src="docs/images/data.webp" alt="Sales figures answered with key numbers and a line chart">

<table>
<tr>
<td width="50%"><img src="docs/images/decide.webp" alt="Two job offers compared with sliders"><br><b>Weigh a decision.</b> Move the sliders and the ranking changes as you go.</td>
<td width="50%"><img src="docs/images/learn.webp" alt="A step-by-step lesson about black holes"><br><b>Learn step by step.</b> Go through the stages, then take the quiz.</td>
</tr>
</table>

### Real documents, spreadsheets and presentations

Tell the assistant what you need, and it decides whether an answer is enough or a real file would serve you better. "Write a birthday text" stays in the chat. "I have to present our results on Monday" becomes a presentation. When a conversation grows into something you will need later, it offers to make the file, once, with the reason.

- **Edit everything yourself.** Documents with real pages, tables, charts and pictures. Spreadsheets with working formulas, drop-downs, sorting, charts and highlights. Slides you can move, resize and restyle, with speaker notes and a full-screen show.
- **Point at what should change.** Select words, cells or a part of a slide, or draw a box around an area, and write what you want. Only that part changes, and one click takes it back.
- **Bring your own files.** Open Word, Excel, PowerPoint, CSV and Markdown files, or attach them to a message.
- **Take them with you.** Download as `.docx`, `.xlsx`, `.pptx`, CSV or PDF. Charts in Excel and PowerPoint stay real charts.
- **Nothing gets lost.** Every version is kept, and you can keep typing while the AI works on another part.

<img src="docs/images/slides.webp" alt="A presentation about a coffee shop open in the editor, at a slide with a sales chart">

### Tools written for you

If nothing ready-made fits, the model writes its own React component. Open it at full size, read or copy the code, and save the good ones: every model can use them again by name.

<img src="docs/images/build.webp" alt="A pomodoro timer written by the model, open in the side panel">

### Several models, one question

Ask up to three models at once, read the answers side by side, and continue from the one you like.

<img src="docs/images/compare.webp" alt="Three models answering the same question next to each other">

### Help while you write

- **Smart prompt.** When you pause, a soft light passes over each new sentence, and the parts that could be clearer take on a hint of your colour. A sentence is read once, and again only when you change it. Rest the mouse on one to see the better wording and why, click it, and the words change in front of you. <kbd>Ctrl</kbd> <kbd>Z</kbd> brings yours back, and a good message is left alone.
- **It finishes your sentences.** The rest appears in grey, <kbd>Tab</kbd> takes it. In English, Persian, and Persian in Latin letters.
- **It knows what you want to say next.** After each answer, the message you will most likely send stands faintly in the message box, in your own language and tone. Take it with <kbd>Tab</kbd>, or just write something else.

<img src="docs/images/write.webp" alt="Parts of a message have a hint of blue, and a card above one of them shows the better wording">

### A memory you can see and change

- **It learns from your chats.** Lasting facts become short notes, and each one shows under the answer that saved it, with an undo. You can also just say "remember that…" or "forget…".
- **Its own page.** Every note, sorted into groups, with search and the chat it came from. Click one to edit it, move it or remove it.
- **Projects keep their own notes.** A budget or a date for one project stays there, and other chats do not see the note.
- **You decide.** Switch off learning, or all of memory. Temporary chats never read or save notes, and passwords and keys are refused.

<img src="docs/images/memory.webp" alt="The memory page, with notes in groups, a search field and two projects with their own notes">

### Long chats that keep going

- **See how full a chat is.** A small ring in the message box shows it, with what takes up the room.
- **The older part becomes a summary.** By itself before a chat gets too long, or whenever you type `/compact`, also with a wish: `/compact keep the prices`. The newest messages stay word for word.
- **Nothing is lost.** You still see every message. The summary stands in the chat for you to read, and one click brings the full messages back.

<img src="docs/images/long.webp" alt="The summary of the older part inside a travel chat, and a suggested next message in the message box">

### Talk to it, face to face

Press the wave button and start talking. An animated avatar steps up behind the message box, listens, and answers aloud, in Persian or English.

<img src="docs/images/live.webp" alt="The avatar stands beside a temperature chart behind the message box, and the sentence it is speaking is marked in the chat">

- **It behaves like someone in the room.** It nods while you speak, waits when you leave a sentence hanging, lowers its voice when you start to talk and stops when you mean it. It knows how much of its answer you heard.
- **It shows feelings.** The model chooses them, and they move the face, the body and the gestures.
- **It shows you things.** For a chart, a plan or a table it steps aside, looks at it and talks you through it. The conversation is written in the chat behind it, with the spoken sentence marked.
- **Your voice stays with you.** Hearing and speaking run in your browser, with small models (about 82 MB). The app offers to download them once, and each browser then fetches them from your computer the first time, with a progress bar. After that, Live needs a few seconds to start.
- **Or only dictate.** The microphone button writes what you say into the message while you say it.

The microphone needs an `https` address, or the computer the app runs on. With Tailscale: `sudo tailscale serve --bg --https=8448 http://127.0.0.1:4850`. The app finds that address and offers it.

### Let it run the app, and let your chats work together

- **Ask for any change.** "Make the text bigger and use the dark theme" or "tidy up my travel chats". A card shows what will change, nothing happens until you approve, and most changes can be undone.
- **Mention a chat with `@`.** The assistant reads it, asks it questions and waits for its answer, also when that chat is still busy.
- **Split up big jobs.** It can open new chats for the parts of a task, wait for all of them and bring the results together. You set how many messages chats may exchange.

<img src="docs/images/approve.webp" alt="A card with three prepared changes, waiting for approval">

### Let it work while you are away

- **Scheduled tasks.** "Every morning at 8, summarise the news about solar power", or "check this page every 6 hours and tell me only if it changed". Results collect in one chat, or a new one each time. What was missed while the computer was off is done once it is back.
- **Reminders.** "Remind me in 20 minutes to call Sara."
- **Notifications on your devices.** For finished tasks, for steps that need your approval, and for long answers when no window is open. They need the `https` address described above, and on an iPhone the app has to be added to the Home Screen first.

<img src="docs/images/schedule.webp" alt="The Scheduled page: the next 24 hours on a line, and a list of tasks and reminders">

### Connect your other tools, over MCP

- **Add any [MCP](https://modelcontextprotocol.io) server.** By address with its own sign-in page, as a program on your computer, or by pasting the JSON from its instructions. Every model can use it.
- **You stay in charge.** Tools that say they only read run at once. All others wait on a card that says in plain words what will happen. For each tool you choose: runs, asks, or off.
- **AI Chat is an MCP server too.** Give Claude Code or another program its own key under **Settings → Tools**, and it can search your chats, read your files or ask one of your chats. The address is `/mcp`.

<img src="docs/images/tools.webp" alt="The Tools page: a connected task board, with a rule for each of its tools">

### Persian and right-to-left, done properly

Direction, digits, charts and sliders all follow the language of the answer.

<img src="docs/images/persian.webp" alt="A Persian answer with a three-day plan for Shiraz">

### On your phone too

Open it from any device on your [Tailscale](https://tailscale.com) network.

<img src="docs/images/phones.webp" alt="Three phone screens: Live with the avatar, a decision tool and a Persian trip plan">

### And everything you expect from a chat app

| | |
|---|---|
| **Conversations** | Automatic names, search, pins, archive, temporary chats, export |
| **Editing** | Edit any message, retry, switch between versions, branch into a new chat |
| **Projects** | Group chats that share files, instructions and their own memory |
| **Files** | Paste or drop pictures and files exactly where the cursor is |
| **Thinking** | Adjustable depth, with the model's reasoning in a block you can open |
| **Text** | Code highlighting, formulas, diagrams, web search |
| **Personal** | Saved prompts, writing styles, your own instructions |
| **Look** | Light and dark, any accent colour, fonts, sizes, spacing, backgrounds, motion |

Answers keep going when you close the tab, and are there when you come back.

<img src="docs/images/components.webp" alt="The component library, with live examples and a switch for each one">

### Settings you can find

Type a word in the settings search, in English or Persian, and change the setting right in the results. <kbd>Ctrl</kbd> <kbd>K</kbd> finds them too. Anything you changed has a button next to it that brings the default back.

<img src="docs/images/settings.webp" alt="The Appearance page of the settings: a search field, pages in four groups, and a preview that follows every change">

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer, and at least one of the connections below.

```bash
git clone https://github.com/mathofdynamic/AI-Chat.git
cd AI-Chat
npm install
npm run build
npm start
```

Open **http://localhost:4850**.

## Connect your AI

| Service | What you need | How to connect |
|---|---|---|
| **Claude** | A Claude plan and [Claude Code](https://code.claude.com/docs) | Run `claude auth login` once |
| **ChatGPT** | A ChatGPT plan and [Codex CLI](https://github.com/openai/codex) | **Settings → Models → Sign in** |
| **Gemini, Grok, OpenRouter, Ollama and others** | An OpenAI-compatible address, and a key if it asks for one | **Settings → Models → Another service** |

Use counts towards the limits of your own plan, and each provider's terms apply.

> [!NOTE]
> This is an early version. The Claude connection has been tested with real conversations. The ChatGPT connection and the other services are built, but have not yet been tested with real answers.

## Privacy and safety

- **Your data stays with you.** Chats, files and settings are stored on your computer. A message leaves it only to reach the model you picked. While smart prompt or sentence completion is on, a small model of the same company also reads what you type before you send it. Text that looks like a password or key is left out, and both can be switched off in **Settings → Assistant**.
- **Not open to the internet.** The app answers only the computer it runs on and devices on your Tailscale network. There is no login, so anyone on that network can use it.
- **You approve what it changes.** The assistant can prepare changes in the app, but only you can carry them out. It never handles passwords or keys. A chat you did not mention is only read or asked after your approval.
- **Tools keep their distance.** Keys and sign-ins for connected services stay on your computer and are never shown again or given to a model. A program you add runs with the rights of your account, so only the owner of the computer can add one, and Tailscale confirms who that is. Whether a tool "only reads" is what its maker says, so connect services you trust.
- **Notifications are encrypted.** The company behind your browser delivers them, but cannot read them.
- **Generated code is sealed off.** Components written by a model run in an isolated frame with no network, no storage and no access to the app.

Your data is in `~/.local/share/weft` (the app's first name). To make a copy, use **Settings → Data → Export**.

## How interactive answers work

```mermaid
flowchart LR
  Q[Your question] --> M[Model]
  M -->|text| T[Formatted text]
  M -->|OpenUI Lang| L[Ready-made components]
  M -->|React code| S[Sealed frame]
  T --> A[One answer, drawn as it arrives]
  L --> A
  S --> A
  A -->|clicks and choices| M
```

You decide how far it goes: text only, interactive when it helps, or always interactive. Any component can be switched off in the library.

## Development

| Command | What it does |
|---|---|
| `npm run build` | Builds the interface. Run it after changing anything in `src/` |
| `npm start` | Starts the app |
| `npm test` | Checks every component example, the parsers, the styles, and the rules for memory, writing help, long chats, Live, schedules, tools and approvals |
| `npm run typecheck` | Checks the types |

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4850` | Where the app listens |
| `AICHAT_DATA` | `~/.local/share/weft` | Where chats and files are stored |

```text
server/        Hono server: models, answers, schedules, MCP, notifications, SQLite storage
shared/        Types used by both sides
src/ui/        Screens
src/live/      Voice, avatar and dictation
src/genui/     Ready-made components and their examples
src/sandbox/   What runs inside the sealed frame
src/lib/       State, streaming and uploads
tests/         Unit tests
```

**Adding a component:** define it in a file in `src/genui/`, add it to that file's list, and add an example to `samples.ts` and `samples.fa.ts`. The prompt, the library page and the tests pick it up from there.

## Built with

[AI SDK](https://ai-sdk.dev), [OpenUI](https://github.com/thesysdev/open-intelligent-ui), [React](https://react.dev), [Vite](https://vite.dev), [Hono](https://hono.dev), [Tailwind CSS](https://tailwindcss.com), [Motion](https://motion.dev) and [Streamdown](https://streamdown.ai). Persian text uses [Vazirmatn](https://github.com/rastikerdar/vazirmatn), under the [SIL Open Font License](src/assets/OFL.txt).

## License

[MIT](LICENSE). Use it, change it and share it, as long as the copyright notice stays with it. The bundled Vazirmatn fonts keep their own license.

Live uses other people's work, under their own terms. The models are not part of this repository; the app downloads them when you ask for it.

| Part | From | License |
|---|---|---|
| Avatar | [visi](https://github.com/joshkim456/visi) | MIT |
| Hearing | [tinyasr](https://github.com/dkaraush/tinyasr), with its `en-fa` model | GPL-3.0-or-later |
| Persian voice | Powered by [tiny-ava](https://huggingface.co/mehdi-hf/tiny-ava) (Mehdi Allahyari / OncillaAI). `src/live/ava.worker.js` is adapted from its demo | Model CC BY 4.0, code Apache-2.0 |
| English voices | [Phonon 4.5m](https://huggingface.co/gradium/phonon-4.5m-en-9voices) by Gradium | CC BY-NC 4.0, not for commercial use |

AI Chat is an independent project. It is not made or endorsed by Anthropic, OpenAI or any other provider named here.

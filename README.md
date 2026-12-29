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

### Tools written for you

If nothing ready-made fits, the model writes its own React component. Open it at full size, read or copy the code, and save the good ones: every model can use them again by name.

<img src="docs/images/build.webp" alt="A pomodoro timer written by the model, open in the side panel">

### Several models, one question

Ask up to three models at once, read the answers side by side, and continue from the one you like.

<img src="docs/images/compare.webp" alt="Three models answering the same question next to each other">

### Persian and right-to-left, done properly

Direction, digits, charts and sliders all follow the language of the answer.

<img src="docs/images/persian.webp" alt="A Persian answer with an adjustable travel budget">

### On your phone too

Open it from any device on your [Tailscale](https://tailscale.com) network.

<img src="docs/images/phones.webp" alt="Three phone screens: a new chat, a decision tool and a Persian trip plan">

### And everything you expect from a chat app

| | |
|---|---|
| **Conversations** | Automatic names, search, pins, archive, temporary chats, export |
| **Editing** | Edit any message, retry, switch between versions, branch into a new chat |
| **Projects** | Group chats that share files and instructions |
| **Files** | Paste or drop pictures and files exactly where the cursor is |
| **Thinking** | Adjustable depth, with the model's reasoning in a block you can open |
| **Text** | Code highlighting, formulas, diagrams, web search |
| **Personal** | Memory, saved prompts, writing styles, your own instructions |
| **Look** | Light and dark, any accent colour, fonts, sizes, spacing, backgrounds, motion |

Answers keep going when you close the tab, and are there when you come back.

<img src="docs/images/components.webp" alt="The component library, with live examples and a switch for each one">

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
| **ChatGPT** | A ChatGPT plan and [Codex CLI](https://github.com/openai/codex) | **Settings → Models and sign-in → Sign in** |
| **Gemini, Grok, OpenRouter, Ollama and others** | An OpenAI-compatible address, and a key if it asks for one | **Settings → Models and sign-in → Other services** |

Use counts towards the limits of your own plan, and each provider's terms apply.

> [!NOTE]
> This is an early version. The Claude connection has been tested with real conversations. The ChatGPT connection and the other services are built, but have not yet been tested with real answers.

## Privacy and safety

- **Your data stays with you.** Chats, files and settings are stored on your computer. A message leaves it only to reach the model you picked.
- **Not open to the internet.** The app answers only the computer it runs on and devices on your Tailscale network. There is no login, so anyone on that network can use it.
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
| `npm test` | Checks every component example, the parsers and the styles |
| `npm run typecheck` | Checks the types |

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4850` | Where the app listens |
| `AICHAT_DATA` | `~/.local/share/weft` | Where chats and files are stored |

```text
server/        Hono server: models, answers, prompt, SQLite storage
shared/        Types used by both sides
src/ui/        Screens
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

AI Chat is an independent project. It is not made or endorsed by Anthropic, OpenAI or any other provider named here.

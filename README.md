# AI Chat

One private chat app for your own AI subscriptions. It runs on your computer, uses the Claude and ChatGPT plans you already pay for (through Claude Code and Codex), and can answer with live interfaces instead of plain text.

## Run

```bash
npm install      # first time only
npm run build    # after changing anything in src/
npm start        # http://localhost:4850
```

Needs Node 22.13 or newer. Another port: `PORT=4860 npm start`. The app answers only this computer and your own Tailscale devices.

## Connections

| Service | How | Notes |
|---|---|---|
| Claude | `claude auth login` once | Opus, Sonnet, Haiku, Fable |
| ChatGPT | Settings > Models and sign-in > Sign in | Model list comes from Codex |
| Gemini, Grok, OpenRouter, Ollama… | Settings > Other services | Any OpenAI-compatible address, with an API key if it needs one |

## How answers become interfaces

1. **Ready-made components**: 49 in `src/genui/` (see them live at `/components`), plus 52 smaller blocks from [OpenUI](https://github.com/thesysdev/open-intelligent-ui). The model writes openui-lang and it renders while it streams.
2. **Custom React**: the model writes a component. It runs in a sealed iframe with no network, storage or access to the app. Save the good ones and every model can use them by name.

To add a ready-made component: define it in one of the files in `src/genui/`, add it to that file's list, and add an example to `src/genui/samples.ts`. The prompt, the library page and the tests pick it up from there.

## Layout

- `server/`: Hono server. `providers.ts` (AI SDK models), `generate.ts` (answers keep going when the browser closes), `prompt.ts`, `db.ts` (SQLite).
- `src/ui/`: screens. `src/lib/store.ts`: state and streaming. `src/sandbox/`: runtime for custom React.
- Your data: `~/.local/share/weft/` (the app's first name; `weft.db` holds the chats, `uploads/` the attached files). Export it in Settings > Data.

`npm test` checks every component example; `npm run typecheck` checks types.

The Persian digit fonts in `src/assets/` come from [Vazirmatn](https://github.com/rastikerdar/vazirmatn), under the SIL Open Font License (`src/assets/OFL.txt`).

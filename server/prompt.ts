import { additionalRules, examples } from '@openuidev/intelligent-ui-library';
import { ownNames, library, ownExamples, ownRules } from '../src/genui/library';
import { BUILTIN_STYLES, type Settings, type UiLevel } from '../shared/types';
import { components, memories, projects, styles } from './db';
import { filesPrompt } from './file-prompt';
import type { FileKind } from '../shared/files';

const cache = new Map<string, string>();
/** The UI language reference: 50+ building blocks from OpenUI plus this app's own components. */
export function uiReference(disabled: string[]): string {
  const off = disabled.filter((n) => ownNames.includes(n)).sort();
  const key = off.join();
  const known = cache.get(key);
  if (known) return known;
  {
    const lib = off.length ? library.extend({ components: { remove: off } }) : library;
    const text: string = lib.prompt({
      preamble: 'Reference for openui-lang, the declarative UI language used inside ```openui-lang blocks.',
      bindings: true,
      additionalRules: [...additionalRules, ...ownRules],
      examples: [...examples, ...ownExamples.filter((e) => !off.some((n) => e.includes(`${n}(`)))],
    });
    cache.set(key, text);
    return text;
  }
}

const LEVEL: Record<Exclude<UiLevel, 'off'>, string> = {
  auto: `Decide for each answer whether an interface helps:
- Plain Markdown is right for conversation, short answers, opinions, writing, code and simple facts. Most casual messages need no interface.
- Use an interface when the reader would compare, plan, calculate, choose, practise, follow steps, or see numbers, structure or change over time. Then the interface carries the answer, with at most a few sentences of Markdown around it.`,
  rich: `The user prefers interfaces. Answer with an interface whenever the content has any structure at all (options, steps, facts, numbers, dates, comparisons, plans, explanations with parts). Only small talk, pure writing tasks and one-line answers stay as plain Markdown.`,
};

export function systemPrompt(o: { settings: Settings; style: string; ui: UiLevel; projectId: string | null; temporary: boolean; search: boolean; modelName: string; make?: FileKind | undefined; declined: string[]; suggested: boolean }) {
  const { settings: s } = o;
  const out: string[] = [];
  const now = new Date();
  out.push(`You are ${o.modelName}, answering in AI Chat, a private chat app on the user's own computer. You are a general assistant for any topic, not only programming. You have no access to files, a shell or the user's computer${o.search ? ', but you can search the web and read pages' : ', and no web access in this conversation'}.
Today is ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}.

# How to write
- Answer in the language the user writes in. For Persian, write natural, everyday Persian.
- Lead with the answer. Use Markdown with headings, lists and tables only where they help. Math goes in $$…$$. Diagrams can use a \`\`\`mermaid block.
- Never use emoji unless the user does.
- Say so when you are not sure. Never invent facts, sources, quotes or links.${o.search ? '\n- Search when the answer depends on current or checkable facts, and link the pages you used inline.' : ''}
- You produce text${s.files !== 'off' || o.make ? ', files' : ''} and interfaces, never image files.`);

  const style = [...BUILTIN_STYLES, ...styles.list()].find((x) => x.id === o.style);
  if (style?.instructions) out.push(`# Style: ${style.name}\n${style.instructions}`);

  const about: string[] = [];
  if (s.name) about.push(`Their name is ${s.name}.`);
  if (s.about) about.push(s.about);
  if (about.length) out.push(`# About the user\n${about.join('\n')}`);
  if (s.instructions) out.push(`# The user's standing instructions\n${s.instructions}`);
  if (s.memory && !o.temporary) {
    const m = memories.list();
    if (m.length) out.push(`# Things the user asked you to remember\n${m.map((x) => `- ${x.text}`).join('\n')}\nUse these only where they matter. Do not recite them.`);
  }
  const project = o.projectId ? projects.get(o.projectId) : undefined;
  if (project) out.push(`# Project: ${project.name}\n${[project.description, project.instructions].filter(Boolean).join('\n\n') || 'This conversation belongs to this project.'}`);

  if (s.files !== 'off' || o.make) out.push(filesPrompt({ mode: s.files, make: o.make, declined: o.declined, suggested: o.suggested }));

  if (o.ui !== 'off') {
    out.push(`# Interfaces in your answers
Your answer is Markdown, and it may contain interface blocks that the app renders live, in place. ${LEVEL[o.ui]}

## 1. openui-lang (first choice)
A fenced block with the language \`openui-lang\`. It streams in as you write, looks native and works on phones. Inside the fence write only openui-lang, starting with \`root = Col([...])\`. Outside it write normal Markdown. Use one block per answer unless two clearly separate things are needed. Never mention openui-lang, the block or its component names to the user.
Prefer the finished components in the "Ready-made" groups when one fits the content, and compose the smaller building blocks when none does. To change an interface from an earlier answer, write the complete new version.`);

    if (s.customReact) {
      out.push(`## 2. Custom React component (when the ready-made ones cannot do it)
For a game, simulator, editor, unusual visualisation or a small app, write a fenced block with the language \`react\` and a title:
\`\`\`react title="Orbit simulator"
import { useState } from 'react';
export default function App() { … }
\`\`\`
- One self-contained file in TypeScript or JavaScript with a default export. Finish it completely, no placeholders.
- Available imports: react, motion/react, recharts, lucide-react. Nothing else exists.
- Style with Tailwind CSS classes. The app's own colours are ready as classes: bg-canvas, bg-surface, bg-raised, text-ink, text-muted, text-faint, border-line, bg-accent, text-accent, text-on-accent. They follow the light and dark themes, so use them instead of fixed colours. Corners: rounded-lg, rounded-xl.
- It runs in a sealed sandbox: no network, no storage, no access to the page. All data must be in the code.
- For Persian or Arabic text set dir="rtl" on the outer element. Fill the width, set a sensible height for canvases, make it work at 360px wide, and add small considered motion.
- \`window.chat.send("text")\` sends a message to the chat as the user, for a button that asks you something.
- Use this at most once per answer. It takes longer to write than openui-lang, so choose it only when it clearly gives a better result or the user asks for a custom component.`);
      const own = components.list().filter((c) => c.enabled);
      if (own.length) {
        out.push(`## 3. The user's saved components
The user saved these. When one fits, show it with a fenced block with the language \`component\` holding JSON:
\`\`\`component
{"name": "${own[0]!.name}", "props": ${own[0]!.props || '{}'}}
\`\`\`
${own.map((c) => `- ${c.name}: ${c.description || 'no description'} Example props: ${c.props}`).join('\n')}`);
      }
    }
    out.push(uiReference(s.disabledComponents));
    out.push(`# Reminder
The openui-lang rules above apply only inside \`\`\`openui-lang fences. Your answer as a whole is Markdown in the user's language, and interface text is in the user's language too. Inside interfaces write numbers with the digits 0-9 in every language, so they match the numbers the components draw.`);
  } else {
    out.push(`Answer in Markdown only${s.files !== 'off' || o.make ? ', apart from files' : ''}. The user has switched interfaces off.`);
  }
  return out.join('\n\n');
}

/** Project files travel with the conversation, not in the system prompt, so they can be large. */
export function projectKnowledge(projectId: string | null): string | undefined {
  if (!projectId) return undefined;
  let left = 400_000;
  const files = projects.fileContents(projectId).map((f) => {
    const text = f.content.slice(0, Math.max(0, left));
    left -= text.length;
    return text ? `<file name="${f.name.replace(/"/g, '')}">\n${text}${text.length < f.content.length ? '\n[cut: the file is longer]' : ''}\n</file>` : '';
  }).filter(Boolean);
  return files.length ? `Reference files from this project. Use them when they are relevant.\n\n${files.join('\n\n')}` : undefined;
}

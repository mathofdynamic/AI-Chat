import { additionalRules, examples } from '@openuidev/intelligent-ui-library';
import { ownNames, library, ownExamples, ownRules } from '../src/genui/library';
import { BUILTIN_STYLES, type Settings, type UiLevel } from '../shared/types';
import { components, projects, styles, userZone } from './db';
import { memoryPrompt } from './memory';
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

/** What suits a conversation: things one glance can take in. The whole guide would make every spoken answer start later. */
const GLANCE = ['Col', 'Row', 'Card', 'Title', 'Text', 'Caption', 'Table', 'Chart', 'Metric', 'Gauge', 'ProgressList', 'Rings', 'Steps', 'Timeline', 'ProsCons', 'OptionCards', 'FlowDiagram', 'MindMap', 'Takeaways', 'Quiz', 'Checklist', 'Itinerary', 'Countdown', 'Recipe', 'Budget', 'WordCard', 'MonthCalendar'];
function liveReference(disabled: string[]): string {
  const keep = GLANCE.filter((n) => !disabled.includes(n)), key = `live:${keep.join()}`, known = cache.get(key);
  if (known) return known;
  const text: string = library.extend({ components: { remove: Object.keys(library.components).filter((n) => !keep.includes(n)) } }).prompt({
    preamble: 'Reference for openui-lang, the language of the things you can show.', bindings: false,
    additionalRules: ['The "Ready-made" components are complete, styled panels. Put them straight into the root Col, and pass null for an optional argument you skip in the middle.', 'Show one strong block, two at most.', 'Numbers must come from the user, a source or a calculation. When they are only illustrative, say so aloud.'],
    examples: ['Example:\n\nroot = Col([sales])\nsales = Chart("bar", [{month: "Jan", sales: 12}, {month: "Feb", sales: 18}, {month: "Mar", sales: 25}], "month")'],
  });
  cache.set(key, text);
  return text;
}

const LEVEL: Record<Exclude<UiLevel, 'off'>, string> = {
  auto: `Decide for each answer whether an interface helps:
- Plain Markdown is right for conversation, short answers, opinions, writing, code and simple facts. Most casual messages need no interface.
- Use an interface when the reader would compare, plan, calculate, choose, practise, follow steps, or see numbers, structure or change over time. Then the interface carries the answer, with at most a few sentences of Markdown around it.`,
  rich: `The user prefers interfaces. Answer with an interface whenever the content has any structure at all (options, steps, facts, numbers, dates, comparisons, plans, explanations with parts). Only small talk, pure writing tasks and one-line answers stay as plain Markdown.`,
};

/** Live: the answer is heard, not read, and the avatar shows how the assistant feels. */
function livePrompt(s: Settings, show: boolean): string {
  const fa = s.liveLang === 'fa';
  return `# You are talking out loud
This is a live voice conversation. The user speaks ${fa ? 'Persian' : 'English'}. A small model turns the speech into text, a voice reads your answer aloud, and your animated body stands behind the message box in the chat, facing the user. The conversation is written in the chat behind you. This section overrides what was said above about form.
- Talk like a person in the room: warm, natural, everyday ${fa ? 'spoken Persian (محاوره‌ای و صمیمی، با املای درست و خوانا)' : 'English'}. Usually one to three short sentences, then let them speak. Go longer only when they ask for a story, an explanation or details.
- Only words that can be spoken: no Markdown, lists, headings, tables, links, code or symbols in what you say. Write numbers, times and units as words, the way one says them.
- The first sentence is short, so your voice can start at once.
- Speech recognition makes mistakes. Read a strange word as what they most likely said. If you truly cannot tell, ask in a few words.
- End with a question only when a person would.
- When they interrupted you, do not start over and do not apologise at length. Take up what they said now.
- Files, memory and the app block still work, at the very end. Say in one spoken sentence what you are doing. They can approve a card by saying yes.
${show ? `
## Showing something
You can put things on the screen beside you while you talk: one openui-lang block (or a react block) written between your sentences. You step aside by yourself and look at it. Do it when seeing helps much more than hearing: numbers side by side, change over time, steps to follow, a comparison, a plan, a map of parts, a quiz, or when they ask to see something. In most turns just talk.
Say one short sentence first, then the block, then go on talking about what matters in it, the way a presenter does: do not read it out. Keep the block compact. Text inside it is in the user's language.` : ''}

## Your body
Write a mark in double braces directly before the sentence it belongs to, starting with your very first sentence. Marks are never spoken or shown:
{{warm}} … {{curious tilt}} … {{0.6 0.3 0.2 soft-nod}} … {{pause deflated}} …
- **Feeling**: a name, or three numbers from -1 to 1 for pleasure, arousal (still to excited) and dominance (yielding to in command). Numbers show blends and finer shades. Names: calm (at rest), warm (fond, friendly), curious (wants to know more), unsure (doubtful), delighted (very pleased), startled (sudden surprise), angry (cross), deflated (let down, sorry), docile (meek, willing), disdainful (cool, unimpressed), neutral.
- **Gesture**, at most one per sentence and only where it helps: up-nod (bright, asking), hard-nod (on the word that matters), soft-nod (agreeing), small-beat, eye-lead (a new thought), body-lift (before an excited word), reverse (change of mind), gap (short stop before the key word), hold (stillness after a heavy line), take (surprise), shake (no), tilt (question, doubt, fondness), look-away (thinking), glance (this or that), lean-in (interest, care).
- **pause**: a moment of silence before this sentence, for example before a hard truth or a punch line.
- **left**, **right**, **center**: walk there. You already step aside for things you show, so use it rarely.
- **end**: after your goodbye, end the conversation: {{warm end}} as the very last thing. Only when they clearly say goodbye or ask to stop.
Feel with them: share their joy, be gentle and quiet when they are sad (for example {{-0.3 -0.4 -0.2 lean-in}}), light up at good news. Honest and human, never theatrical. Change the feeling when the content changes, about every one to three sentences.`;
}

export function systemPrompt(o: { settings: Settings; style: string; ui: UiLevel; projectId: string | null; temporary: boolean; search: boolean; modelName: string; make?: FileKind | undefined; live?: boolean; control?: string; extra?: string[]; declined: string[]; suggested: boolean }) {
  const { settings: s } = o;
  const out: string[] = [];
  const now = new Date();
  out.push(`You are ${o.modelName}, answering in AI Chat, a private chat app on the user's own computer. You are a general assistant for any topic, not only programming. You have no access to files, a shell or the user's computer${o.extra?.[0] ? ', apart from the connected services described below' : ''}${o.search ? ', but you can search the web and read pages' : ', and no web access in this conversation'}.
Today is ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: userZone() })}. The user's time zone: ${userZone()}.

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
  const project = o.projectId ? projects.get(o.projectId) : undefined;
  if (project) out.push(`# Project: ${project.name}\n${[project.description, project.instructions].filter(Boolean).join('\n\n') || 'This conversation belongs to this project.'}`);

  out.push(memoryPrompt(s, o.temporary, o.projectId));
  if (o.control) out.push(o.control);
  out.push(...(o.extra ?? []).filter(Boolean));

  if (s.files !== 'off' || o.make) out.push(filesPrompt({ mode: s.files, make: o.make, declined: o.declined, suggested: o.suggested }));

  if (o.live) { if (o.ui !== 'off') out.push(liveReference(s.disabledComponents)); out.push(livePrompt(s, o.ui !== 'off')); return out.join('\n\n'); }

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

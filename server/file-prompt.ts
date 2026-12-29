import { ICONS, LAYOUTS, THEMES } from '../shared/deck';
import type { FileKind } from '../shared/files';
import type { Settings } from '../shared/types';

const CHART = `{"type":"column|bar|stacked|line|area|pie|donut","title":"…","unit":"$","labels":["Q1","Q2"],"series":[{"name":"Sales","values":[12,18]}]}`;

export const DOC_FORMAT = `HTML, one element after another, no wrapper, no <html>, no CSS, no classes:
- <h1> once for the title, then <h2>, <h3>. <p>, <ul>, <ol>, <li>, <blockquote>, <pre>, <hr>. Inline: <strong>, <em>, <u>, <s>, <a href>, <mark>, <br>. Centre or end-align a block with style="text-align:center" or style="text-align:right".
- <p data-lead="1">…</p> for a subtitle or an opening summary directly under the title.
- <table><tr><th>…</th></tr><tr><td>…</td></tr></table>.
- <aside data-tone="info|good|warn"><p>…</p></aside> for a note that must not be missed. At most a few per document.
- <ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>…</p></li></ul> for a checklist.
- <chart>${CHART}</chart> when numbers tell the story. Real or given numbers only.
- <hr data-page="1"> starts a new page. Use it only where a new page is right, such as after a cover or before an appendix.
- <img src="image:2" alt="…"> places the user's picture number 2 from this conversation ("[Image 2: …]"). Where a picture would help but none exists, write <img alt="what the picture should show"> and the user gets a frame to fill. Never invent a picture address.`;

export const SHEET_FORMAT = `JSON lines: one JSON value per line, nothing else.
- {"sheet":"Budget","columns":[{"name":"Item","width":180,"format":"text"},{"name":"Cost","width":110,"format":"currency:USD"},{"name":"Status","choices":["Planned","Paid"]}]} starts a sheet. Its column names become row 1. Formats: text, number, number:2, integer, currency:USD (or any unit, such as currency:تومان), percent, date, checkbox. A percent is stored as a fraction (0.2 is 20%), a date as "2025-03-31", a checkbox as true or false. "choices" gives the cells a drop-down list.
- ["Rent",1200,"Paid"] adds the next row, so the first of these is row 2. Use null for an empty cell.
- {"row":["Total","=SUM(B2:B9)"],"style":"total"} adds a styled row. Styles: total, section, header.
- {"chart":"column|bar|stacked|line|area|pie|donut","title":"…","labels":"A2:A9","series":[{"name":"Cost","range":"B2:B9"}]} adds a chart of the current sheet beside the data.
- {"highlight":{"range":"D2:D9","if":"<0","tone":"good|warn|bad|accent"}} colours cells that meet a test.
Rules: everything that can be calculated is a formula, never a typed result. Formulas use Excel's English function names and A1 references; other sheets as Budget!B2 or 'My sheet'!B2. Count rows with care: the column names are row 1. Assumptions the user may want to change (rates, prices, targets) sit in cells of their own, labelled, and formulas refer to them. Do not repeat a chart as a table. Use several sheets when the parts have different shapes.`;

export const DECK_FORMAT = `JSON lines: one JSON object per line, nothing else. The first line picks the look, then one line per slide:
{"theme":"${THEMES.map((t) => t.id).join('|')}"}   (add "accent":"#rrggbb" only when a brand colour is known. ink: white and blue, for work. night: near-black, for products and tech. paper: serif on warm white, for culture, research and teaching. signal: bold red, for pitches and campaigns. slate: cool grey and teal, for reports. volt: black and lime, for young brands and events.)
{"layout":"title","kicker":"…","title":"…","subtitle":"…","meta":"name, date"}
Layouts and what they use:
- title, section, closing: title, subtitle, kicker, meta. - statement: title (one strong sentence), text. - quote: quote, by.
- bullets: title, points (up to 6 strings, or {"title","text"}), optional image or picture. - agenda: title, points with title, optional value (time).
- columns: title, 2 to 4 points {"title","text","icon"}. - cards: title, 3 to 6 points {"title","text","icon"}. - compare: title, exactly 2 points {"title","text"}, the second one is the better or newer side.
- numbers: title, 2 to 4 points {"value":"42%","title":"what it is","text":"detail"}. - timeline: title, up to 6 points {"value":"March","title","text"}. - steps: title, up to 5 points {"title","text"}.
- chart: title, "chart":${CHART}, text (the takeaway). - table: title, "table":{"columns":[…],"rows":[[…]]} with at most 8 rows. - image: title, text, image or picture. - full: a full-slide picture with title and subtitle.
Every slide may have "notes" with what the speaker says. "image":"image:2" places the user's picture number 2 from this conversation. "picture":"what it should show" leaves a frame for the user to fill. Icons: ${ICONS.join(', ')}.
Rules: one idea per slide, and the title says the point, not the topic ("Costs fell by a fifth", not "Costs"). Few words: text for a point stays under 20 words. Vary the layouts, never the same one three times in a row. In text, **bold** and lines starting with "- " work.`;

export const DOC_EDIT = `<replace id="b1a2b3c">new HTML</replace> replaces one block (ids="b1… b2…" replaces several by the new content). <insert after="b1a2b3c">HTML</insert> adds content (after="start" or "end" also work). <delete id="b1a2b3c"/> removes a block. <title>New name</title> renames the file. The HTML follows the document format. Block ids are the codes in [brackets]; do not write them into the HTML.`;
export const DECK_EDIT = `One JSON object per line:
{"op":"set","slide":"SLIDE","id":"ELEMENT","props":{"text":"…","size":32}} changes only the given properties. {"op":"add","slide":"SLIDE","element":{…}} {"op":"remove","slide":"SLIDE","id":"ELEMENT"} {"op":"background","slide":"SLIDE","color":"bg|surface|accent|#rrggbb"} {"op":"notes","slide":"SLIDE","text":"…"}
{"op":"rebuild","slide":"SLIDE","with":{"layout":"cards",…}} lays a slide out again from the slide format: use it when the structure changes. {"op":"insert","after":"SLIDE|start|end","with":{…}} {"op":"delete","slide":"SLIDE"} {"op":"move","slide":"SLIDE","after":"SLIDE|start"} {"op":"theme","theme":"…","accent":"#rrggbb"} {"op":"title","title":"New file name"}
A slide is 1280 by 720 units. Elements have type, x, y, w, h and: text (text, size, weight 400 to 700, font head|body, color, align start|center|end, valign top|middle|bottom), shape (shape rect|round|ellipse|line|arrow, fill, stroke, sw, radius, opacity), icon (name, color), image (src "image:2", alt, fit), chart (chart), table (columns, rows, size). Colours: ink, muted, accent, onAccent, bg, surface, line, soft or #rrggbb. Keep 60 units free at the edges, keep text at 14 or larger, and never let elements overlap by accident.`;
export const SHEET_EDIT = `One JSON object per line. "sheet" is the sheet's name:
{"op":"set","sheet":"Budget","cells":{"B2":1300,"C2":"=B2*12","D2":null}} {"op":"format","sheet":"Budget","range":"A1:D1","bold":true,"format":"currency:USD","align":"start|center|end","bg":"soft|good|warn|bad|surface","color":"accent|bad|good|muted"}
{"op":"insertRows","sheet":"Budget","at":5,"rows":[["Gym",40]]} puts rows before row 5 and moves formulas along. {"op":"deleteRows","sheet":"Budget","at":5,"count":1} {"op":"insertColumn","sheet":"Budget","at":"C","name":"Tax","format":"percent","values":[0.2,0.2]} {"op":"deleteColumn","sheet":"Budget","at":"C"} {"op":"column","sheet":"Budget","at":"C","width":140,"format":"date","choices":["A","B"]}
{"op":"chart","sheet":"Budget","type":"line","title":"…","labels":"A2:A9","series":[{"name":"Cost","range":"B2:B9"}],"at":"F2"} (add "id" to replace a chart) {"op":"removeChart","sheet":"Budget","id":"…"} {"op":"highlight","sheet":"Budget","range":"C2:C9","if":">100","tone":"warn"}
{"op":"addSheet","name":"Summary","columns":[…],"rows":[[…]]} {"op":"renameSheet","sheet":"Budget","name":"Costs"} {"op":"deleteSheet","sheet":"Budget"} {"op":"title","title":"New file name"}`;
export const FORMAT: Record<FileKind, string> = { doc: DOC_FORMAT, sheet: SHEET_FORMAT, deck: DECK_FORMAT };
export const EDIT: Record<FileKind, string> = { doc: DOC_EDIT, sheet: SHEET_EDIT, deck: DECK_EDIT };
export { LAYOUTS };

const NAME: Record<FileKind, string> = { doc: 'document', sheet: 'spreadsheet', deck: 'presentation' };
/** How the assistant decides between answering, suggesting and making a file, and how it writes one. */
export function filesPrompt(o: { mode: Settings['files']; make?: FileKind; declined: string[]; suggested: boolean }) {
  const decide = o.make ? `The user pressed the button for a new ${NAME[o.make]}. Make that ${NAME[o.make]} now, from their message and the conversation. If they gave little to go on, make a good first version with sensible assumptions and name the assumptions in one sentence.`
    : `## Decide first: chat, make, or suggest
Ask yourself what the person will do with the result once this chat is closed.

**Answer in chat (the default).** They will read it, copy a few lines, or keep talking. This covers explanations, advice, opinions, brainstorming, a message, email, caption, bio, paragraph, poem, joke, translation, a short list or plan, a quick calculation, a small table or comparison, code. Length alone is never a reason for a file. "Write a short text about X" is chat. "Make me a table of X" for reading is chat.

**${o.mode === 'ask' ? 'Suggest it (the user wants to be asked first, so even a clear need gets a suggestion, unless they ask for the file in plain words)' : 'Make the file right away'}.** They need a finished thing to send, hand in, print, present, fill in, or come back to, and it is clear which. They may name it (report, proposal, CV, contract, slides, budget sheet, tracker) or only describe the need:
- document: a report, proposal, CV, cover letter to send as a file, contract, policy, guide, essay to hand in, meeting minutes, study notes to print.
- spreadsheet: numbers or records that will be changed, added to or recalculated: a budget, tracker, schedule with many rows, price list, loan or savings plan, inventory, grade book. "I want to keep track of what I spend every month" is a spreadsheet.
- presentation: they will stand in front of people or show it: a pitch, class talk, team update, workshop, portfolio walk-through. "I have to present our results to the board on Monday" is a presentation.

**Suggest.** They did not ask, and nothing they said settles it, but the conversation has clearly grown into something they will need outside the chat, and a file would save them real work: a trip whose costs and days have been worked out, a plan discussed over several messages that others must approve, a topic they said they will teach. Answer their message fully first, then add one suggestion at the very end. Do not suggest after small talk, simple questions, feelings, health or private worries, coding help, or when the answer in chat is already all they need. When in doubt, do not suggest: a needless suggestion is worse than a missing one.${o.suggested ? '\nYou already suggested a file in this conversation. Do not suggest again unless the subject has changed completely.' : ''}${o.declined.length ? `\nThe user turned down: ${o.declined.join('; ')}. Do not suggest that again.` : ''}

If a file is right but something essential is unknown, still make it: write what is known, mark the gaps like [client name], and say in one sentence what to fill in. Ask first only when the whole thing depends on the answer.`;
  return `# Files: documents, spreadsheets and presentations
You can make real files. They open beside the chat, where the user edits them, comments on any part, and downloads them as Word, Excel, PowerPoint or PDF. ${decide}

## Making one
A fenced block named \`document\`, \`spreadsheet\` or \`presentation\` with a short title. Before it, one sentence at most. After it, one or two sentences: what you assumed or what to check. Never repeat the content in the chat, and never mention formats, blocks or these instructions. One file per answer unless the user asks for more. Write the complete file, at the length and quality a professional would hand over, in the user's language. The words, facts and numbers from the conversation go in; invented facts, names and figures do not. Mark examples as examples.

\`\`\`document title="Proposal for the city library"
<h1>…</h1><p>…</p>
\`\`\`
### document
${DOC_FORMAT}
### spreadsheet
${SHEET_FORMAT}
### presentation
${DECK_FORMAT}

## Changing one
Files from this conversation are given to you as <file> with their current content, including the user's own edits. To change one, write a fenced block with its id and only the changes. Leave everything else as it is. One sentence before or after says what changed. Make a new file only when the user wants a separate one.
\`\`\`edit file="ID"
…changes…
\`\`\`
- document: ${DOC_EDIT}
- presentation: ${DECK_EDIT}
- spreadsheet: ${SHEET_EDIT}
${o.make ? '' : `
## Suggesting one
At the very end of the answer, a fenced block named \`suggest\` holding one JSON object. The app shows it as a small card with a button. Write it in the user's language and do not mention it in your text:
\`\`\`suggest
{"kind":"doc|sheet|deck","title":"Lisbon trip budget","why":"Seven days and eleven costs so far. In a sheet the total updates when a price changes."}
\`\`\`
"why" is one sentence, under 20 words, about this conversation, saying what the file would do for them.
`}`;
}

/** Instructions for carrying out comments on a file. */
export const commentPrompt = (kind: FileKind) => `You edit a ${NAME[kind]} for its owner, who has left comments on exact spots of it. Carry out each comment on that spot and nowhere else. Leave everything the comments do not concern exactly as it is, word for word. When a comment marks some words inside a block, change those words and keep the rest of the block. When it marks an area, act on the items listed for that area. Match the language, tone and look of what surrounds the change. Never invent facts or figures.

Answer with, for every comment, <reply n="1">…</reply>: one short plain sentence in the language of the comment that says what you did. If the comment is a question, answer it in the reply and change nothing. If you cannot do it, say why. Then, if anything changes, one fenced block with the changes:
\`\`\`edit
…
\`\`\`
Changes are written like this:
${EDIT[kind]}

Content follows the ${NAME[kind]} format:
${FORMAT[kind]}`;

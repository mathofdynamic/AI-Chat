import { library as base } from '@openuidev/intelligent-ui-library';
import { createLibrary, defineAction } from '@openuidev/react-lang';
import { z } from 'zod/v4';
import { Chart } from './chart';
import { dataComponents } from './data';
import { learnComponents, lifeComponents, planComponents } from './everyday';
import { explainComponents } from './explain';

const CopyToClipboard = defineAction({ name: 'CopyToClipboard', description: 'Copy text to the clipboard, e.g. a list built with @Join', params: z.object({ text: z.string() }) });

/** The app's own ready-made components, by group. The gallery and the prompt both read this list. */
export const groups = [
  { name: 'Ready-made: numbers and time', short: 'Numbers and time', components: dataComponents },
  { name: 'Ready-made: explain and compare', short: 'Explain and compare', components: explainComponents },
  { name: 'Ready-made: learn', short: 'Learn', components: learnComponents },
  { name: 'Ready-made: plan', short: 'Plan', components: planComponents },
  { name: 'Ready-made: everyday', short: 'Everyday', components: lifeComponents },
];
const own = groups.flatMap((g) => g.components as any[]);
export const ownNames: string[] = own.map((c) => c.name);
export const baseGroups = base.componentGroups as { name: string; components: string[] }[];

export const library = createLibrary({
  root: 'Col',
  components: [...Object.values(base.components).map((c: any) => (c.name === 'Chart' ? Chart : c)), ...own] as any,
  functions: Object.values(base.functions) as any,
  actions: [CopyToClipboard],
  componentGroups: [
    ...groups.map((g) => ({ name: g.name, components: g.components.map((c: any) => c.name as string) })),
    ...(base.componentGroups as any[]),
  ],
}) as any;

export const ownRules = [
  'The "Ready-made" components are complete, styled panels. Put them straight into the root Col, never inside a Card, and do not repeat their title in a Title above them. They take full arguments: pass null for an optional argument you skip in the middle.',
  'Compose an answer from 1 to 4 strong blocks. Do not stack many panels that say the same thing in different ways.',
  'Numbers shown in Metric, Gauge, Chart and the like must come from the user, a source or a calculation. When they are only illustrative, say so in a Caption.',
];

export const ownExamples = [
  `Example: Choosing between options with live weights:

root = Col([decide, cards])
decide = DecisionMatrix("Which laptop fits you?", [{name: "Battery", weight: 8}, {name: "Power", weight: 6}, {name: "Price", weight: 5}], [{name: "Air", scores: [9, 6, 7]}, {name: "Pro", scores: [8, 10, 3]}])
cards = OptionCards([{name: "Air", summary: "Light, silent and enough for most work.", good: ["All-day battery", "No fan noise"], bad: ["Slows under long loads"]}, {name: "Pro", summary: "For video, 3D and large builds.", good: ["Keeps full speed"], bad: ["Heavy", "Costs more"]}], "Air")`,
  `Example: Explaining a process, then checking understanding:

root = Col([flow, quiz])
flow = FlowDiagram("How a web page loads", [{id: "a", label: "You type an address", kind: "start"}, {id: "b", label: "DNS finds the server"}, {id: "c", label: "Server sends HTML"}, {id: "d", label: "Browser draws the page", kind: "end"}], [{from: "a", to: "b"}, {from: "b", to: "c", label: "request"}, {from: "c", to: "d"}])
quiz = Quiz("Check yourself", [{question: "What does DNS do?", options: ["Draws the page", "Turns a name into an address", "Stores cookies"], answer: 1, why: "DNS maps a readable name to the server's IP address."}])`,
];

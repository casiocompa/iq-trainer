// Sections (plan §2) and modes (plan §3). Ids only: titles come from i18n
// as sections.<id>.title / modes.<id>.title. Later sessions add generators
// and screens keyed by these ids.

export const SECTIONS = [
  { id: 'series', icon: 'series', kot: true },
  { id: 'arithmetic', icon: 'arithmetic', kot: true },
  { id: 'logic', icon: 'logic', kot: true },
  { id: 'verbal', icon: 'verbal', kot: true },
  { id: 'matrices', icon: 'matrices', kot: true },
  { id: 'attention', icon: 'attention', kot: false },
  { id: 'memory', icon: 'memory', kot: false },
];

export const MODES = [
  { id: 'kot', icon: 'kot', questions: 50, minutes: 15 },
  { id: 'matrices', icon: 'matrices', questions: 30, minutes: 20 },
  { id: 'training', icon: 'training', questions: null, minutes: null },
  { id: 'warmup', icon: 'warmup', questions: 10, minutes: null },
];

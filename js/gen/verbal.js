// Verbal questions built from the word bank (data/words-uk.js):
// analogies "a : b = c : ?", odd one out, antonyms.
import { t } from '../i18n.js';
import { buildQuestion, clampLevel } from './core.js';
import { ANTONYMS, SYNONYMS, ANALOGIES, CATEGORIES } from '../../data/words-uk.js';

const SECTION = 'verbal';
const V = 'gen.verbal';

// word → { other, pos, level, group }
const ANTONYM_OF = new Map();
for (const [a, b, pos, level, group] of ANTONYMS) {
  ANTONYM_OF.set(a, { other: b, pos, level, group });
  ANTONYM_OF.set(b, { other: a, pos, level, group });
}
const ANTONYM_WORDS = [...ANTONYM_OF.keys()];

const SYNONYM_OF = new Map();
for (const [a, b] of SYNONYMS) {
  if (!SYNONYM_OF.has(a)) SYNONYM_OF.set(a, []);
  if (!SYNONYM_OF.has(b)) SYNONYM_OF.set(b, []);
  SYNONYM_OF.get(a).push(b);
  SYNONYM_OF.get(b).push(a);
}
const synonyms = (word) => SYNONYM_OF.get(word) || [];

// Wrong options for "the opposite of `word`" (right answer: `answer`):
// a synonym of the word first (the classic trap), then words of the same
// part of speech that are neither close to the word nor to the answer.
function antonymWrong(rng, word, answer) {
  const info = ANTONYM_OF.get(word);
  const banned = new Set([word, answer, ...synonyms(answer)]);
  const pool = ANTONYM_WORDS.filter((w) => {
    const other = ANTONYM_OF.get(w);
    return other.pos === info.pos && !banned.has(w)
      && !(info.group && other.group === info.group);
  });
  const trap = synonyms(word).filter((w) => !banned.has(w));
  return { trap: trap.length ? rng.pick(trap) : null, pool: rng.shuffle(pool) };
}

function antonym(rng, level) {
  const pair = rng.pick(ANTONYMS.filter((p) => p[3] === level));
  const flip = rng.chance(0.5);
  const word = pair[flip ? 1 : 0];
  const answer = pair[flip ? 0 : 1];
  const { trap, pool } = antonymWrong(rng, word, answer);
  return buildQuestion({
    section: SECTION, kind: 'antonym', level, rng,
    prompt: t(`${V}.antonym.prompt`, { w: word }),
    correct: answer,
    wrong: trap ? [trap, ...pool] : pool,
    explanation: t(`${V}.antonym.explain`, { w: word, a: answer })
      + (trap ? ` ${t(`${V}.antonym.trap`, { w: word, s: trap })}` : ''),
    meta: { word, answer, trap },
  });
}

function analogyFromRelation(rng, level, relation) {
  const [first, second] = rng.sample(relation.pairs, 2);
  const others = relation.pairs.filter((p) => p !== first && p !== second).map((p) => p[1]);
  return buildQuestion({
    section: SECTION, kind: 'analogy', level, rng,
    prompt: `${t(`${V}.analogy.prompt`)}\n${t(`${V}.analogy.line`, { a: first[0], b: first[1], c: second[0] })}`,
    correct: second[1],
    // The right word of the sample pair is the most tempting wrong answer.
    wrong: [first[1], ...rng.shuffle(others)],
    explanation: t(`${V}.analogy.explain`, {
      a: first[0], b: first[1], c: second[0], d: second[1], rule: relation.rule,
    }),
    meta: { relation: relation.id },
  });
}

// An analogy whose relation is "opposites", built from the antonym list.
function analogyFromAntonyms(rng, level) {
  const pos = rng.pick(['adj', 'noun', 'verb']);
  const pairs = ANTONYMS.filter((p) => p[2] === pos && p[3] <= 2);
  const first = rng.pick(pairs);
  const second = rng.pick(pairs.filter((p) => p !== first && !(first[4] && p[4] === first[4])));
  const { trap, pool } = antonymWrong(rng, second[0], second[1]);
  const wrong = pool.filter((w) => w !== first[0] && w !== first[1]);
  return buildQuestion({
    section: SECTION, kind: 'analogy', level, rng,
    prompt: `${t(`${V}.analogy.prompt`)}\n${t(`${V}.analogy.line`, { a: first[0], b: first[1], c: second[0] })}`,
    correct: second[1],
    wrong: trap ? [trap, ...wrong] : wrong,
    explanation: t(`${V}.analogy.explain`, {
      a: first[0], b: first[1], c: second[0], d: second[1], rule: t(`${V}.analogy.ruleAntonym`),
    }),
    meta: { relation: 'antonym' },
  });
}

function analogy(rng, level) {
  const relations = ANALOGIES.filter((r) => r.level === level);
  if (level === 3 && rng.chance(0.25)) return analogyFromAntonyms(rng, level);
  return analogyFromRelation(rng, level, rng.pick(relations));
}

const CATEGORY = new Map(CATEGORIES.map((c) => [c.id, c]));

// Level 1: four words, the odd one from an unrelated category.
// Level 2: four words, the odd one from a look-alike category.
// Level 3: five words, the odd one from a look-alike category.
function odd(rng, level) {
  const count = level === 3 ? 5 : 4;
  const mains = CATEGORIES.filter((c) => c.words.length >= count - 1 && (level === 1 || c.near.length));
  const main = rng.pick(mains);
  const other = level === 1
    ? rng.pick(CATEGORIES.filter((c) => c !== main && !main.near.includes(c.id) && !c.near.includes(main.id)))
    : CATEGORY.get(rng.pick(main.near));
  const oddWord = rng.pick(other.words);
  return buildQuestion({
    section: SECTION, kind: 'odd', level, rng,
    prompt: t(`${V}.odd.prompt`),
    correct: oddWord,
    wrong: rng.sample(main.words, count - 1),
    count,
    explanation: t(`${V}.odd.explain`, { odd: oddWord, main: main.name, other: other.name }),
    meta: { main: main.id, other: other.id },
  });
}

const MAKERS = { analogy, odd, antonym };

export const KINDS = {
  1: ['analogy', 'odd', 'antonym'],
  2: ['analogy', 'odd', 'antonym'],
  3: ['analogy', 'odd', 'antonym'],
};

export function generate(rng, level) {
  level = clampLevel(level);
  return MAKERS[rng.pick(KINDS[level])](rng, level);
}

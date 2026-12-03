// Letters for the proofreading test and the "10 words" input (js/drills.js).

// The Ukrainian alphabet in lower case.
export const ALPHABET = 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя'.split('');

// Letters that can be targets (no rare ones).
export const TARGET_POOL = 'бвгдежзийклмнпрстхчшюя'.split('');

// Look-alikes of a target: they show up more often next to it, so the
// search is harder.
export const TWINS = {
  б: 'вд', в: 'бз', г: 'тп', д: 'бл', е: 'єс', ж: 'хк', з: 'вє', и: 'йн', й: 'иі',
  к: 'жн', л: 'дм', м: 'нл', н: 'ип', п: 'нг', р: 'вф', с: 'ео', т: 'гш', х: 'жк',
  ч: 'уц', ш: 'щт', ю: 'оь', я: 'юа',
};

// Latin letters typed by mistake on the other keyboard → the Cyrillic
// letter that looks the same.
export const LATIN_LOOKALIKES = {
  a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у', k: 'к', m: 'м', h: 'н', t: 'т', b: 'в',
};

import { expect, it } from 'vitest';
import { correctionAt } from '../../src/prediction/correction';

const lookup = { candidate: (word: string) => word === 'temperature' ? { word } : null };
const correct = (value: string, delimiter = ' ', protectedWords = new Set<string>()) =>
  correctionAt(value, value.length, delimiter, lookup, protectedWords);

it.each([
  ['teh ', 'the'], ['check temprature ', 'temperature'], ['please recieve,', 'receive'],
  ['improve effeciency ', 'efficiency'], ['the experiemnt ', 'experiment'], ['Recieve ', 'Receive'],
])('suggests an exact replacement range for %s', (value, replacement) => {
  const result = correct(value, value.at(-1)!);
  expect(result?.replacement).toBe(replacement);
  expect(value.slice(result?.start, result?.end)).toBe(result?.original);
  expect(result?.end).toBe(value.length - 1);
});

it.each(['https://site/teh ', 'teh@example.com ', 'x = teh ', 'x × teh ', 'foo_teh ', 'Teh ', 'the user Teh ', 'say TEH ', 'temperature ', 'teh.'])(
  'preserves uncertain or protected text %s', value => expect(correct(value, value.at(-1)!)).toBeNull(),
);

it('preserves custom and recognized dictionary words', () => {
  expect(correct('teh ', ' ', new Set(['teh']))).toBeNull();
  expect(correctionAt('teh ', 4, ' ', { candidate: () => true }, new Set())).toBeNull();
});

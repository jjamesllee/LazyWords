import { useState } from 'react';
import { version } from '../../package.json';
import { shippedVocabulary, vocabularySize } from '../prediction/ranking';
import { normalizedWord, type CustomWord } from '../shared/personalization';

const englishForms = vocabularySize(false);
const bundledForms = vocabularySize();

export function DictionaryStatistics({ customWords }: { customWords: readonly CustomWord[] | undefined }) {
  const [query, setQuery] = useState('');
  const word = normalizedWord(query.trim());
  const custom = customWords?.find(entry => entry.word === word);
  const bundled = word !== null && shippedVocabulary.candidate(word) !== null;
  const additionalForms = customWords?.filter(entry => !shippedVocabulary.candidate(entry.word)).length;
  const format = (count: number) => count.toLocaleString('en-CA');

  return <section aria-labelledby="dictionary-statistics">
    <h2 id="dictionary-statistics">Dictionary statistics</h2>
    <dl className="dictionary-stats">
      <div><dt>Bundled word forms</dt><dd>{format(bundledForms)}</dd></div>
      <div><dt>General English</dt><dd>{format(englishForms)}</dd></div>
      <div><dt>Additional specialist forms</dt><dd>{format(bundledForms - englishForms)}</dd></div>
      <div><dt>Custom words saved</dt><dd>{customWords === undefined ? 'Unavailable' : format(customWords.length)}</dd></div>
      <div><dt>Total unique word forms</dt><dd>{additionalForms === undefined ? 'Unavailable' : format(bundledForms + additionalForms)}</dd></div>
    </dl>
    <details className="developer-tools">
      <summary>Developer tools</summary>
      <p className="note">LazyWords v{version} · Offline dictionary lookup</p>
      <label htmlFor="dictionary-lookup">Check a word</label>
      <input id="dictionary-lookup" type="text" maxLength={64} autoComplete="off" spellCheck={false}
        value={query} onChange={event => setQuery(event.target.value)} />
      <p role="status" className="note">{query.trim() && (word === null ? 'Enter a single word.' : <>
        {bundled ? 'In the bundled dictionary.' : 'Absent from the bundled dictionary.'}{' '}
        {customWords === undefined ? 'Custom dictionary unavailable.' : custom ? (custom.protected ? 'Saved as a protected custom word.' : 'Saved as a custom word.') : 'Absent from the custom dictionary.'}
      </>)}</p>
    </details>
  </section>;
}

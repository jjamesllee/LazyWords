import { useState } from 'react';
import { completedContext, isQualifiedNextWord, NextWordPracticeLearning, rankNextWords } from '../prediction/next-word';
import { shippedVocabulary } from '../prediction/ranking';

export function NextWordPractice() {
  const [text, setText] = useState('');
  const [learning, setLearning] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [session] = useState(() => new NextWordPracticeLearning());
  const context = completedContext(text, 3);
  const choices = rankNextWords(context);
  const personal = learning ? session.predict(context.slice(-2)) : undefined;
  const qualified = choices[0] && isQualifiedNextWord(context, choices[0].word);
  const example = learning ? completedContext(text, 3) : [];
  const canRecord = example.length === 3 && shippedVocabulary.candidate(example[2]!);

  return <details>
    <summary>Next-word prediction preview</summary>
    <label className="setting-row" htmlFor="next-word-practice">Type a phrase ending in a space
      <input id="next-word-practice" value={text} maxLength={256} autoComplete="off" spellCheck={false}
        onChange={event => { setText(event.target.value); setRecorded(false); }} />
    </label>
    <p className="note" role="status">
      {personal ? <>Practice suggestion <strong>{personal}</strong></>
        : qualified ? <>Corpus suggestion <strong>{choices[0]!.word}</strong></>
        : 'No confident next-word suggestion.'}
      {!personal && !qualified && choices.length > 0 && <> Exploratory guesses {choices.map(choice => choice.word).join(', ')}.</>}
    </p>
    <label className="toggle"><span>Learn from examples I record in this practice session</span>
      <input type="checkbox" checked={learning} onChange={event => {
        session.clear();
        setRecorded(false);
        setLearning(event.target.checked);
      }} />
    </label>
    {learning && <>
      <p className="note">Enter three or more words and a trailing space. Record the last word as an example. Practice counts clear when you leave this panel.</p>
      <button disabled={!canRecord || recorded} onClick={() => {
        if (!canRecord || recorded) return;
        session.observe(example.slice(0, 2), example[2]!);
        setRecorded(true);
      }}>{recorded ? 'Example recorded' : 'Record example'}</button>
    </>}
  </details>;
}

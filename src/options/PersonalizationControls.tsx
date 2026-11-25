import { useEffect, useState } from 'react';
import { browserApi, subscribe } from '../storage/browser';
import {
  MAX_CUSTOM_WORDS, MAX_IMPORT_LENGTH, normalizedWord, parsePersonalization, PERSONALIZATION_KEY,
  PERSISTENT_LEARNING_KEY, readVocabularyImport,
} from '../shared/personalization';

export function PersonalizationControls({ section = 'all' }: { section?: 'all' | 'dictionary' | 'privacy' }) {
  const [state, setState] = useState(() => parsePersonalization(undefined));
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [word, setWord] = useState('');
  const [protection, setProtection] = useState(false);
  const [json, setJson] = useState('');

  async function refresh() {
    const raw = await browserApi().storage.local.get([PERSONALIZATION_KEY, PERSISTENT_LEARNING_KEY]);
    setState(parsePersonalization(raw[PERSONALIZATION_KEY]));
    setEnabled(raw[PERSISTENT_LEARNING_KEY] === true);
    setReady(true);
  }

  useEffect(() => {
    function load() { void refresh().catch(() => setMessage('Unable to load personalization settings.')); }
    load();
    try { return subscribe(load, changes => Object.hasOwn(changes, PERSONALIZATION_KEY) || Object.hasOwn(changes, PERSISTENT_LEARNING_KEY)); } catch { return undefined; }
  }, []);

  async function act(task: () => Promise<void>, success?: string) {
    setBusy(true);
    setMessage('');
    try {
      await task();
      await refresh();
      if (success) setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save personalization settings.');
    } finally { setBusy(false); }
  }

  async function send(message: Record<string, unknown>) {
    if (!await browserApi().runtime.sendMessage?.(message)) {
      const edit = message.type === 'lazywords:edit-word' || message.type === 'lazywords:import-vocabulary';
      throw new Error(edit ? 'Unable to save. The custom dictionary can hold up to 128 words.' : 'Unable to save learning settings.');
    }
  }

  const disabled = busy || !ready;
  return <section aria-label={section === 'dictionary' ? 'Custom words' : 'Personalization'}>
    {section !== 'dictionary' && <>
    <h2>Personalization</h2>
    <label className="toggle"><span>Remember word preferences between sessions</span>
      <input type="checkbox" checked={enabled} disabled={disabled} onChange={event => {
        const checked = event.target.checked;
        void act(() => send({ type: 'lazywords:set-persistent-learning', enabled: checked }));
      }} />
    </label>
    <p className="note">Stores word counts and site totals on this device for authorized editors. Recent choices carry more weight as you write. Turning this off pauses saved learning. Clearing learned data keeps your custom words.</p>
    <button type="button" disabled={disabled || Object.keys(state.words).length === 0} onClick={() =>
      void act(() => send({ type: 'lazywords:reset-learning' }), 'Learned data cleared.')}>Clear learned data</button>
    </>}
    {section !== 'privacy' && <>
    <h2>Custom words</h2>
    <form onSubmit={event => {
      event.preventDefault();
      void act(async () => {
        const normalized = normalizedWord(word);
        if (!normalized) throw new Error('Enter a single word with 2 to 64 letters.');
        await send({ type: 'lazywords:edit-word', word: normalized, protected: protection });
        setWord('');
        setProtection(false);
      }, 'Word saved.');
    }}>
      <label htmlFor="custom-word">Word</label>
      <input id="custom-word" type="text" value={word} maxLength={64} onChange={event => setWord(event.target.value)} />
      <label className="toggle"><span>Protect from autocorrection</span>
        <input type="checkbox" checked={protection} onChange={event => setProtection(event.target.checked)} /></label>
      <button disabled={disabled || !word.trim()}>Save word</button>
    </form>
    <p className="note">{state.custom.length} / {MAX_CUSTOM_WORDS} words</p>
    {state.custom.length > 0 && <ul className="custom-words">{state.custom.map(entry => <li key={entry.word}>
      <span>{entry.word}</span>
      <label><input type="checkbox" aria-label={'Protect ' + entry.word} checked={entry.protected} disabled={disabled} onChange={event => {
        const checked = event.target.checked;
        void act(() => send({ type: 'lazywords:edit-word', word: entry.word, protected: checked }));
      }} /> Protect</label>
      <button type="button" disabled={disabled} aria-label={'Remove ' + entry.word} onClick={() =>
        void act(() => send({ type: 'lazywords:edit-word', word: entry.word, protected: null }), 'Word removed.')}>Remove</button>
    </li>)}</ul>}
    <details>
      <summary>Import or export custom words</summary>
      <p className="note">Import merges words into your dictionary. Export includes custom words and their protection settings.</p>
      <label htmlFor="vocabulary-json">Vocabulary JSON</label>
      <textarea id="vocabulary-json" rows={5} maxLength={MAX_IMPORT_LENGTH} value={json} onChange={event => setJson(event.target.value)} />
      <div className="actions">
        <button type="button" disabled={disabled || !json.trim()} onClick={() => void act(async () => {
          await send({ type: 'lazywords:import-vocabulary', words: readVocabularyImport(json) });
        }, 'Vocabulary imported.')}>Import vocabulary</button>
        <button type="button" disabled={disabled} onClick={() => {
          setJson(JSON.stringify({ version: 1, words: state.custom }, null, 2));
          setMessage('Vocabulary copied to the text box.');
        }}>Export vocabulary</button>
      </div>
    </details>
    </>}
    <p role="status" className="note">{message}</p>
  </section>;
}

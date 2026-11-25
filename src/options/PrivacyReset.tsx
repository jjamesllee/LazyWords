import { useState } from 'react';
import { resetLocalData } from '../storage/browser';

export function PrivacyReset() {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function reset() {
    setBusy(true);
    setMessage('');
    try {
      await resetLocalData();
      setConfirm(false);
      setMessage('Local data and site permissions cleared.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to clear local data.');
    } finally { setBusy(false); }
  }
  return <section aria-label="Local data and privacy">
    <h2>Local data</h2>
    <p className="note">LazyWords runs on this device. When saved learning is enabled, it stores bounded word counts and site totals. It keeps surrounding writing in the active editor.</p>
    {!confirm ? <button onClick={() => { setConfirm(true); setMessage(''); }}>Reset all local data</button> : <>
      <p>This clears your preferences, custom words, learned counts, and website permissions.</p>
      <div className="actions">
        <button disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        <button disabled={busy} onClick={() => void reset()}>Delete local data and permissions</button>
      </div>
    </>}
    <p role="status" className="note">{message}</p>
  </section>;
}

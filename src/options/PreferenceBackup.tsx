import { useState } from 'react';
import { exportPreferences, importPreferences, MAX_BACKUP_LENGTH, resetPreferences } from '../storage/preferences';

export function PreferenceBackup() {
  const [source, setSource] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(task: () => Promise<void>, success: string) {
    setBusy(true);
    setMessage('');
    try { await task(); setMessage(success); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to update settings.'); }
    finally { setBusy(false); }
  }
  return <section aria-label="Settings backup">
    <h2>Settings backup</h2>
    <p className="note">Backups contain general and prediction preferences. Website permissions, learned data, and custom words are managed separately.</p>
    <label htmlFor="settings-json">Settings JSON</label>
    <textarea id="settings-json" rows={6} value={source} maxLength={MAX_BACKUP_LENGTH} onChange={event => setSource(event.target.value)} />
    <div className="actions">
      <button disabled={busy || !source.trim()} onClick={() => void act(() => importPreferences(source), 'Settings imported.')}>Import settings</button>
      <button disabled={busy} onClick={() => void act(async () => setSource(await exportPreferences()), 'Settings copied to the text box.')}>Export settings</button>
      <button disabled={busy} onClick={() => void act(() => resetPreferences(), 'Default preferences restored.')}>Restore default preferences</button>
    </div>
    <p role="status" className="note">{message}</p>
  </section>;
}

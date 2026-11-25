import { useState, type ReactNode } from 'react';

export function SettingsTabs({ panels }: { panels: Readonly<Record<string, ReactNode>> }) {
  const names = Object.keys(panels);
  const [selected, setSelected] = useState(names[0]!);
  const tabId = (name: string) => 'settings-tab-' + name.toLowerCase();
  const panelId = (name: string) => 'settings-panel-' + name.toLowerCase();
  return <>
    <div className="settings-tabs" role="tablist" aria-label="Settings sections">
      {names.map((name, index) => <button key={name} type="button" id={tabId(name)} role="tab"
        aria-selected={selected === name} aria-controls={panelId(name)} tabIndex={selected === name ? 0 : -1}
        onClick={() => setSelected(name)} onKeyDown={event => {
          const destinations: Record<string, number> = { ArrowLeft: (index + names.length - 1) % names.length,
            ArrowRight: (index + 1) % names.length, Home: 0, End: names.length - 1 };
          if (!Object.hasOwn(destinations, event.key)) return;
          event.preventDefault();
          const destination = names[destinations[event.key]!]!;
          setSelected(destination);
          document.getElementById(tabId(destination))?.focus();
        }}>{name}</button>)}
    </div>
    {names.map(name => <div key={name} role="tabpanel" id={panelId(name)} aria-labelledby={tabId(name)}
      hidden={selected !== name} tabIndex={0}>{selected === name ? panels[name] : null}</div>)}
  </>;
}

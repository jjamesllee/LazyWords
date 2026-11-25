import { lazy, Suspense, type ComponentProps } from 'react';
import { Controls } from '../shared/Controls';
import { ActivitySummary } from './ActivitySummary';
import { PersonalizationControls } from './PersonalizationControls';
import { PredictionPreferences } from './PredictionPreferences';
import { PreferenceBackup } from './PreferenceBackup';
import { PrivacyReset } from './PrivacyReset';

const PredictionDemo = lazy(async () => ({ default: (await import('../shared/PredictionDemo')).PredictionDemo }));

function Practice(props: ComponentProps<typeof PredictionDemo>) {
  return <Suspense fallback={<p role="status">Loading practice editor…</p>}><PredictionDemo {...props} /></Suspense>;
}

export function OptionsDashboard() {
  return <Controls Practice={Practice} panels={{
    predictions: <PredictionPreferences />,
    dictionary: <PersonalizationControls section="dictionary" />,
    statistics: <ActivitySummary />,
    privacy: <><PersonalizationControls section="privacy" /><PrivacyReset /></>,
    backup: <PreferenceBackup />,
  }} />;
}

import { createRoot } from 'react-dom/client';
import { OptionsDashboard } from './OptionsDashboard';
import '../shared/styles.css';
const root = document.getElementById('root');
if (root) createRoot(root).render(<OptionsDashboard />);

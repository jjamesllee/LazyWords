import { createRoot } from 'react-dom/client';
import { Controls } from '../shared/Controls';
import '../shared/styles.css';

const root = document.getElementById('root');
if (root) createRoot(root).render(<Controls />);

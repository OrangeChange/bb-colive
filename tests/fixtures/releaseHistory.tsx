import '../../src/shadcn.css';
import { createRoot } from 'react-dom/client';
import { SoftwareUpdateSettings } from '../../src/updates/SoftwareUpdateSettings';
createRoot(document.getElementById('root')!).render(<SoftwareUpdateSettings version="1.8.0" onOpenAbout={() => {}} />);

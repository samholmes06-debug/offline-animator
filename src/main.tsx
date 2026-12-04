import './platform/install';
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './ui/app.css';
import { App } from './ui/App';


createRoot(document.getElementById('root')!).render(<App />);

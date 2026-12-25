import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/rozha-one/400.css';
import '@fontsource/khand/500.css';
import '@fontsource/khand/600.css';
import '@fontsource/khand/700.css';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
import { Lock } from './Lock';
import './index.css';

// Loaded separately so the TV window never downloads the question bank.
const HostApp = lazy(() => import('./host/HostApp'));
const AudienceApp = lazy(() => import('./audience/AudienceApp'));

const BuzzerApp = lazy(() => import('./buzz/BuzzerApp'));

const isTv = window.location.hash.startsWith('#tv');
const isBuzzer = window.location.hash.startsWith('#buzz');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>{isBuzzer ? <BuzzerApp /> : <Lock>{isTv ? <AudienceApp /> : <HostApp />}</Lock>}</Suspense>
  </StrictMode>,
);

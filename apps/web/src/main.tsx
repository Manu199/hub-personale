import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { configureItalianZodMessages } from '@qg/shared';
import { AppProviders } from './app/providers';
import { createAppRouter } from './app/router';
import { UpdatePrompt } from './app/update-prompt';
import './index.css';

configureItalianZodMessages();

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element in index.html');

createRoot(container).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={createAppRouter()} />
      <UpdatePrompt />
    </AppProviders>
  </StrictMode>,
);

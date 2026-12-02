import { configure } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { configureItalianZodMessages } from '@qg/shared';

configureItalianZodMessages();

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.className = '';
});

// Lazy routes and the full suite running in parallel can take more than the default 1 s.
configure({ asyncUtilTimeout: 3000 });

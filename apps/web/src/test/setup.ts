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

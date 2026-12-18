import { configure } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach } from 'vitest';
import { configureItalianZodMessages } from '@qg/shared';
import { loadPrivacyState } from '@/lib/privacy';

configureItalianZodMessages();

afterEach(() => {
  cleanup();
  localStorage.clear();
  // Privacy mode lives in memory too: back to the (now empty) saved choice.
  loadPrivacyState();
  document.documentElement.className = '';
});

// Lazy routes and the full suite running in parallel can take more than the default 1 s.
configure({ asyncUtilTimeout: 3000 });

// Animations finish at once in tests: removed rows leave the DOM straight away.
MotionGlobalConfig.skipAnimations = true;

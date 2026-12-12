export const demoStatus = {
  persistent: 'Your demo changes stay in this browser session.',
  'memory-only': 'Your changes are temporary. Refreshing this page may reset the demo.',
  'write-blocked': 'Your changes could not be saved safely. Your previous demo data has been preserved.',
  'cleanup-unconfirmed': 'Demo mode has ended, but the browser prevented confirmation that stored demo data was removed.',
} as const;

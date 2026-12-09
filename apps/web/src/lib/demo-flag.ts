/**
 * Local role switcher. A production build compiles this to false, so the
 * variable cannot turn the switcher on in the deployed Worker.
 * Turn it on with NEXT_PUBLIC_DEMO_SWITCHER=1 while running `next dev`.
 * When GET /api/session succeeds, the shell uses that session and hides the switcher.
 */
export const demoSwitcher =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_SWITCHER === '1';

/** `next dev` keeps the book prototype when the API Worker is not running. */
export const demoOffline = process.env.NODE_ENV !== 'production';

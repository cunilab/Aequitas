/**
 * Asks before Back or Forward would drop unsaved text. The router's own listener redraws the page
 * before a listener added later can run, so this one is added when the app's code first loads: the
 * session provider imports this file.
 */
let ask: (() => boolean) | null = null;
let askedAt: number | undefined;
let returning = false;

// The place in the history, to go back the other way. Without it, Back is assumed.
const position = () => (window as { navigation?: { currentEntry?: { index: number } | null } }).navigation?.currentEntry?.index;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'popstate',
    (event) => {
      if (returning) {
        // Our own step back to the page: the router never saw the leaving, so it must not see this.
        returning = false;
        event.stopImmediatePropagation();
        return;
      }
      if (!ask || ask()) return;
      event.stopImmediatePropagation();
      returning = true;
      const now = position();
      window.history.go(askedAt !== undefined && now !== undefined ? askedAt - now : 1);
    },
    true,
  );
}

/** Asks, when there is something to lose, before an action that is not a link or a step in history. */
export const mayLeave = () => !ask || ask();

/** `next` answers whether leaving is fine; `null` stops asking. */
export function guardHistory(next: (() => boolean) | null) {
  ask = next;
  askedAt = next ? position() : undefined;
}

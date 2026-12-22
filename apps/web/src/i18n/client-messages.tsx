import type { ReactNode } from 'react';
import type { Messages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { MergeMessages } from './merge-messages';
import namespaces from './client-namespaces.json';

type Segment = keyof typeof namespaces;

/**
 * The namespaces the client components under an `app/` folder need. The list is generated
 * from their imports by `node scripts/check-i18n.mjs --write`; CI fails when it is stale.
 */
export function pickMessages(messages: Messages, segment: Segment): Partial<Messages> {
  return Object.fromEntries(namespaces[segment].map((name) => [name, messages[name as keyof Messages]]));
}

export function messagesLayout(segment: Segment) {
  return async function MessagesLayout({ children }: { children: ReactNode }) {
    return <MergeMessages messages={pickMessages(await getMessages(), segment)}>{children}</MergeMessages>;
  };
}

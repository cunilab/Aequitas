import { apiErrorText } from './api-errors';

export type SessionCompany = {
  id: string;
  name: string;
  status: string;
  membership_id: string;
  roles: string[];
  seat_limit: number;
};

export type SessionMember = {
  membership_id: string;
  row_version: string;
  email: string;
  name: string;
  status: string;
  roles: string[];
};

export type Session = {
  identity: { id: string; email: string; name: string; kind: string; locale: 'id' | 'en' };
  company: SessionCompany | null;
  companies: SessionCompany[];
  members: SessionMember[];
  /** A pending ownership transfer, sent only to its owner and its named successor. */
  transfer?: {
    from_membership_id: string;
    to_membership_id: string;
    from_name: string;
    to_name: string;
    reason: string | null;
    keep_outgoing: boolean;
  } | null;
};

export class ApiError extends Error {
  status: number;
  code: string;
  /** The request's line (from 1) that has the problem, when one line has it. */
  line?: number;
  constructor(status: number, code: string, line?: number) {
    super(apiErrorText(code));
    this.status = status;
    this.code = code;
    this.line = line;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const text = await response.text();
  let body: (T & { error?: string; line?: number }) | { error?: string; line?: number } = {};
  if (text) {
    try {
      body = JSON.parse(text) as T & { error?: string; line?: number };
    } catch {
      body = {};
    }
  }
  if (!response.ok) {
    const code = body.error ?? 'unavailable';
    throw new ApiError(response.status, code, body.line);
  }
  return body as T;
}

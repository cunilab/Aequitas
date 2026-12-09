import { apiErrorText } from './api-errors';

export type SessionCompany = {
  id: string;
  name: string;
  status: string;
  membership_id: string;
  roles: string[];
};

export type SessionMember = {
  membership_id: string;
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
};

const OTHER_DEVICE_MARK = 'aequitas-other-device';

export function otherDevicePending() {
  try {
    return sessionStorage.getItem(OTHER_DEVICE_MARK) === '1';
  } catch {
    return false;
  }
}

export function clearOtherDeviceMark() {
  try {
    sessionStorage.removeItem(OTHER_DEVICE_MARK);
  } catch {
    // The query string still carries the notice when storage is blocked.
  }
}

function rememberOtherDevice() {
  try {
    sessionStorage.setItem(OTHER_DEVICE_MARK, '1');
  } catch {
    // A private window can refuse storage. The replaced cookie still returns other_device.
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(apiErrorText(code));
    this.status = status;
    this.code = code;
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
  let body: (T & { error?: string }) | { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as T & { error?: string };
    } catch {
      body = {};
    }
  }
  if (!response.ok) {
    const code = body.error ?? 'unavailable';
    if (response.status === 401 && code === 'other_device') rememberOtherDevice();
    throw new ApiError(response.status, code);
  }
  return body as T;
}

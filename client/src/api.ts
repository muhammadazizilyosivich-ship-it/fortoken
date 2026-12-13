import type {
  AdminSession,
  AdminStadium,
  EventInfo,
  OrderResponse,
  StadiumDetail,
  StadiumSummary,
} from './types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.body) headers['content-type'] = 'application/json';

  const response = await fetch(path, { credentials: 'same-origin', ...init, headers });
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export const api = {
  stadiums: () => request<{ stadiums: StadiumSummary[] }>('/api/stadiums'),

  stadium: (id: string, eventId?: string | null) =>
    request<StadiumDetail>(
      `/api/stadiums/${encodeURIComponent(id)}${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`,
    ),

  createOrder: (body: {
    stadiumId: string;
    eventId: string;
    seatIds: string[];
    buyer: { name: string; email: string };
  }) => request<OrderResponse>('/api/orders', { method: 'POST', body: JSON.stringify(body) }),

  order: (id: string) => request<OrderResponse>(`/api/orders/${encodeURIComponent(id)}`),

  adminSession: () => request<AdminSession>('/api/admin/session'),

  adminLogin: (password: string) =>
    request<{ ok: boolean }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  adminSetup: (password: string) =>
    request<{ ok: boolean }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  adminLogout: () => request<{ ok: boolean }>('/api/admin/logout', { method: 'POST' }),

  adminStadiums: () => request<{ stadiums: AdminStadium[] }>('/api/admin/stadiums'),

  createStadium: (input: unknown) =>
    request<{ stadium: StadiumSummary }>('/api/admin/stadiums', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  addEvent: (stadiumId: string, event: { name: string; date: string; priceMultiplier: number }) =>
    request<{ event: EventInfo }>(`/api/admin/stadiums/${encodeURIComponent(stadiumId)}/events`, {
      method: 'POST',
      body: JSON.stringify(event),
    }),

  deleteStadium: (stadiumId: string) =>
    request<{ ok: boolean }>(`/api/admin/stadiums/${encodeURIComponent(stadiumId)}`, {
      method: 'DELETE',
    }),
};

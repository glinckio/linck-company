import {
  type CalendarProvider,
  NeedsReconnect,
  NeedsWriteAccess,
  plainText,
  type RawCalendarEvent,
  safeLink,
} from './types.ts';

/**
 * Google Calendar through Google Identity Services (token model). Reads the agenda and, since
 * ADR-0019, lets the receptionist create (and remove) the meetings the director schedules. The GIS
 * script is loaded from Google only when the director connects. The access token lives in
 * memory (about 1 h); after that a click on "sincronizar" asks Google again (usually
 * without a prompt).
 */
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/calendar/v3';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  callback: (r: TokenResponse) => void;
  error_callback?: (e: { type: string }) => void;
  requestAccessToken(overrides?: { prompt?: string }): void;
}
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type: string }) => void;
      }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}

let gisPromise: Promise<Gis> | null = null;
function loadGis(): Promise<Gis> {
  const w = window as unknown as { google?: Gis };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  gisPromise ??= new Promise<Gis>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => (w.google ? resolve(w.google) : reject(new Error('GIS indisponível')));
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Não foi possível carregar o login do Google.'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

export function createGoogleProvider(clientId: string | undefined): CalendarProvider {
  let token: { value: string; expiresAt: number } | null = null;
  let client: TokenClient | null = null;

  const requestToken = async (prompt: string): Promise<string> => {
    if (!clientId) throw new Error('VITE_GOOGLE_CLIENT_ID não configurado.');
    const gis = await loadGis();
    return new Promise<string>((resolve, reject) => {
      const onToken = (r: TokenResponse) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || 'Acesso negado.'));
          return;
        }
        token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      };
      const onError = (e: { type: string }) =>
        reject(
          new Error(
            e.type === 'popup_closed' ? 'Janela do Google fechada.' : 'Popup do Google bloqueado.',
          ),
        );
      client ??= gis.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: onToken,
        error_callback: onError,
      });
      client.callback = onToken;
      client.error_callback = onError;
      client.requestAccessToken({ prompt });
    });
  };

  const validToken = async (interactive: boolean): Promise<string> => {
    if (token && token.expiresAt - 60_000 > Date.now()) return token.value;
    if (!interactive) throw new NeedsReconnect();
    return requestToken('');
  };

  const get = async (url: string, accessToken: string) => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (res.status === 401) {
      token = null;
      throw new NeedsReconnect();
    }
    if (!res.ok) throw new Error(`Google Calendar respondeu ${res.status}.`);
    return res.json() as Promise<Record<string, unknown>>;
  };

  return {
    id: 'GOOGLE',
    label: 'Google Agenda (pessoal)',
    configured: Boolean(clientId),
    async connect() {
      const accessToken = await requestToken('consent');
      const cal = await get(`${API}/calendars/primary`, accessToken);
      return typeof cal.id === 'string' ? cal.id : 'Google';
    },
    async fetchEvents(from, to, interactive) {
      const accessToken = await validToken(interactive);
      const out: RawCalendarEvent[] = [];
      let pageToken: string | null = null;
      do {
        const q = new URLSearchParams({
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '250',
        });
        if (pageToken) q.set('pageToken', pageToken);
        const page = await get(`${API}/calendars/primary/events?${q}`, accessToken);
        for (const item of (page.items as Record<string, unknown>[] | undefined) ?? []) {
          const e = toRaw(item);
          if (e) out.push(e);
        }
        pageToken = typeof page.nextPageToken === 'string' ? page.nextPageToken : null;
      } while (pageToken && out.length < 500);
      return out;
    },
    async createEvent(event) {
      const accessToken = await validToken(true);
      const res = await fetch(`${API}/calendars/primary/events`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          summary: event.title,
          description: event.description,
          start: { dateTime: event.start.toISOString() },
          end: { dateTime: event.end.toISOString() },
        }),
      });
      if (res.status === 401) {
        token = null;
        throw new NeedsReconnect();
      }
      if (res.status === 403) throw new NeedsWriteAccess();
      if (!res.ok) throw new Error(`Google Calendar respondeu ${res.status}.`);
      const body = (await res.json()) as { id?: unknown; htmlLink?: unknown };
      if (typeof body.id !== 'string') throw new Error('O Google não devolveu o evento.');
      return { id: body.id, link: safeLink(body.htmlLink) };
    },
    async deleteEvent(id) {
      const accessToken = await validToken(true);
      const res = await fetch(`${API}/calendars/primary/events/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 403) throw new NeedsWriteAccess();
      if (!res.ok && res.status !== 404 && res.status !== 410) {
        throw new Error(`Google Calendar respondeu ${res.status}.`);
      }
    },
    async disconnect() {
      const current = token;
      token = null;
      if (current) {
        const gis = await loadGis().catch(() => null);
        gis?.accounts.oauth2.revoke(current.value);
      }
    },
  };
}

type When = { dateTime?: string; date?: string };

function parseWhen(w: When | undefined): { date: Date; allDay: boolean } | null {
  if (w?.dateTime) {
    const d = new Date(w.dateTime);
    return Number.isNaN(d.getTime()) ? null : { date: d, allDay: false };
  }
  if (w?.date) {
    const [y, m, d] = w.date.split('-').map(Number);
    if (!y || !m || !d) return null;
    return { date: new Date(y, m - 1, d), allDay: true };
  }
  return null;
}

function toRaw(item: Record<string, unknown>): RawCalendarEvent | null {
  if (item.status === 'cancelled' || typeof item.id !== 'string') return null;
  const start = parseWhen(item.start as When);
  const end = parseWhen(item.end as When);
  if (!start || !end) return null;
  const conference = (
    item.conferenceData as { entryPoints?: { uri?: string; entryPointType?: string }[] }
  )?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri;
  return {
    id: item.id,
    title: typeof item.summary === 'string' ? item.summary : '',
    start: start.date,
    end: end.date,
    allDay: start.allDay,
    location: typeof item.location === 'string' ? item.location : null,
    link: safeLink(item.hangoutLink) ?? safeLink(conference) ?? safeLink(item.htmlLink),
    notes: plainText(item.description),
  };
}

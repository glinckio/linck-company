import type { IPublicClientApplication } from '@azure/msal-browser';
import {
  type CalendarProvider,
  NeedsReconnect,
  plainText,
  type RawCalendarEvent,
  safeLink,
} from './types.ts';

/**
 * Microsoft 365 / Outlook calendar (where Teams meetings live), read-only, through MSAL
 * (auth code + PKCE, no secret) and Microsoft Graph `calendarView`. MSAL is loaded only
 * when used. The login popup lands on `/redirect.html` (MSAL v5 redirect bridge).
 */
const SCOPES = ['User.Read', 'Calendars.Read'];
const GRAPH = 'https://graph.microsoft.com/v1.0';

export function createMicrosoftProvider(
  clientId: string | undefined,
  tenant = 'common',
): CalendarProvider {
  let appPromise: Promise<IPublicClientApplication> | null = null;
  const app = () => {
    if (!clientId) throw new Error('VITE_MS_CLIENT_ID não configurado.');
    appPromise ??= import('@azure/msal-browser').then((msal) =>
      msal.createStandardPublicClientApplication({
        auth: {
          clientId,
          authority: `https://login.microsoftonline.com/${tenant}`,
          redirectUri: `${window.location.origin}/redirect.html`,
        },
        cache: { cacheLocation: 'localStorage' },
      }),
    );
    return appPromise;
  };

  const token = async (interactive: boolean): Promise<string> => {
    const pca = await app();
    const msal = await import('@azure/msal-browser');
    const account = pca.getActiveAccount() ?? pca.getAllAccounts()[0] ?? null;
    if (account) {
      try {
        const r = await pca.acquireTokenSilent({ scopes: SCOPES, account });
        return r.accessToken;
      } catch (error) {
        if (!(error instanceof msal.InteractionRequiredAuthError)) throw error;
      }
    }
    if (!interactive) throw new NeedsReconnect();
    const r = await pca.acquireTokenPopup({ scopes: SCOPES });
    if (r.account) pca.setActiveAccount(r.account);
    return r.accessToken;
  };

  const get = async (url: string, accessToken: string) => {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Prefer: 'outlook.timezone="UTC"' },
    });
    if (res.status === 401) throw new NeedsReconnect();
    if (!res.ok) throw new Error(`Microsoft Graph respondeu ${res.status}.`);
    return res.json() as Promise<Record<string, unknown>>;
  };

  return {
    id: 'MICROSOFT',
    label: 'Microsoft Teams (trabalho)',
    configured: Boolean(clientId),
    async connect() {
      const pca = await app();
      const r = await pca.loginPopup({ scopes: SCOPES, prompt: 'select_account' });
      pca.setActiveAccount(r.account);
      return r.account.username || r.account.name || 'Microsoft';
    },
    async fetchEvents(from, to, interactive) {
      const accessToken = await token(interactive);
      const q = new URLSearchParams({
        startDateTime: from.toISOString(),
        endDateTime: to.toISOString(),
        $top: '100',
        $orderby: 'start/dateTime',
        $select:
          'id,subject,start,end,isAllDay,isCancelled,location,onlineMeeting,webLink,bodyPreview',
      });
      const out: RawCalendarEvent[] = [];
      let url: string | null = `${GRAPH}/me/calendarView?${q}`;
      while (url && out.length < 500) {
        const page = await get(url, accessToken);
        for (const item of (page.value as Record<string, unknown>[] | undefined) ?? []) {
          const e = toRaw(item);
          if (e) out.push(e);
        }
        const next = page['@odata.nextLink'];
        url = typeof next === 'string' && next.startsWith(GRAPH) ? next : null;
      }
      return out;
    },
    async disconnect() {
      if (!clientId) return;
      const pca = await app();
      // Forget the cached account locally (no sign-out page of the whole Microsoft session).
      await pca.clearCache();
    },
  };
}

type When = { dateTime?: string };

/** Graph returns naive UTC date-times (Prefer: outlook.timezone="UTC"). */
function parseUtc(w: When | undefined): Date | null {
  if (!w?.dateTime) return null;
  const d = new Date(`${w.dateTime.replace(/\.\d+$/, '')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** All-day events: keep the calendar date, local midnight. */
function parseAllDay(w: When | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(w?.dateTime ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function toRaw(item: Record<string, unknown>): RawCalendarEvent | null {
  if (item.isCancelled === true || typeof item.id !== 'string') return null;
  const allDay = item.isAllDay === true;
  const start = allDay ? parseAllDay(item.start as When) : parseUtc(item.start as When);
  const end = allDay ? parseAllDay(item.end as When) : parseUtc(item.end as When);
  if (!start || !end) return null;
  const location = (item.location as { displayName?: string } | undefined)?.displayName;
  const join = (item.onlineMeeting as { joinUrl?: string } | null | undefined)?.joinUrl;
  return {
    id: item.id,
    title: typeof item.subject === 'string' ? item.subject : '',
    start,
    end,
    allDay,
    location: location || null,
    link: safeLink(join) ?? safeLink(item.webLink),
    notes: plainText(item.bodyPreview),
  };
}

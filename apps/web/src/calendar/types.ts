import type { ExternalAgendaSource } from '@empresa/core';

/** An event read from a real calendar, before conversion to simulation minutes. */
export interface RawCalendarEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location: string | null;
  /** Video call (Meet) or the event's web page. */
  link: string | null;
  notes: string;
}

export interface CalendarProvider {
  readonly id: ExternalAgendaSource;
  readonly label: string;
  /** False when the client id is missing from the environment (.env.local). */
  readonly configured: boolean;
  /** Interactive sign-in (must run from a click). Returns the account label. */
  connect(): Promise<string>;
  /** Reads events in [from, to). `interactive` may open a popup to refresh consent. */
  fetchEvents(from: Date, to: Date, interactive: boolean): Promise<RawCalendarEvent[]>;
  disconnect(): Promise<void>;
  /** Creates an event in the director's calendar (the receptionist scheduling a meeting). */
  createEvent(event: NewCalendarEvent): Promise<{ id: string; link: string | null }>;
  deleteEvent(id: string): Promise<void>;
}

export interface NewCalendarEvent {
  title: string;
  start: Date;
  end: Date;
  description: string;
}

/** The saved consent only covers reading: the director must connect again. */
export class NeedsWriteAccess extends Error {
  constructor() {
    super('Reconecte o Google em Conexões para a recepcionista poder marcar eventos.');
    this.name = 'NeedsWriteAccess';
  }
}

export class NeedsReconnect extends Error {
  constructor() {
    super('Sessão expirada. Clique em sincronizar para entrar de novo.');
    this.name = 'NeedsReconnect';
  }
}

/** Keeps only http(s) links (anything else is dropped). */
export function safeLink(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > 500) return null;
  return /^https?:\/\/\S+$/.test(url) ? url : null;
}

/** Plain text from an HTML-ish description, bounded. */
export function plainText(s: unknown, max = 2000): string {
  if (typeof s !== 'string') return '';
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

import type { ContentCycle } from './types.ts';

/** The ElevenLabs plan, as the account reports it. */
export interface VoiceCredits {
  tier: string;
  status: string;
  used: number;
  limit: number;
  remaining: number;
  /** When the plan's credits come back. */
  resetsAt: string | null;
  /** The account may go past the plan, paying by use. */
  canExceed: boolean;
  /** What one credit costs, from the plan's next invoice. Null when it cannot be told. */
  unitPrice: { amount: number; currency: string } | null;
}

export interface VoiceView {
  configured: boolean;
  credits: VoiceCredits | null;
  /** Why the balance is unknown (pt-BR). */
  error: string | null;
  checkedAt: string | null;
  perVideo: {
    credits: number;
    /** False until a real narration was paid for. */
    measured: boolean;
    price: { amount: number; currency: string } | null;
  };
  videosLeft: number | null;
  /** Time to add credits. */
  low: boolean;
}

/** A script at the top of the accepted size (850 characters) at the 0.4 credit each really cost. */
export const EXPECTED_CREDITS = 350;
const LOW_VIDEOS = 3;
const FRESH_MS = 10 * 60_000;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseSubscription(raw: unknown): VoiceCredits | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as Record<string, unknown>;
  const used = num(s.character_count);
  const limit = num(s.character_limit);
  if (used === null || limit === null) return null;
  const reset = num(s.next_character_count_reset_unix);
  const extra = s.max_credit_limit_extension;
  const invoice = (s.next_invoice ?? null) as Record<string, unknown> | null;
  const cents = num(invoice?.subtotal_cents);
  // An invoice only prices the credits when both cover the same period.
  const priced =
    cents !== null &&
    cents > 0 &&
    limit > 0 &&
    typeof s.currency === 'string' &&
    typeof s.billing_period === 'string' &&
    s.billing_period === s.character_refresh_period;
  return {
    tier: typeof s.tier === 'string' ? s.tier : '',
    status: typeof s.status === 'string' ? s.status : '',
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsAt: reset ? new Date(reset * 1000).toISOString() : null,
    canExceed: extra === 'unlimited' || (num(extra) ?? 0) > 0,
    unitPrice: priced
      ? { amount: cents / 100 / limit, currency: (s.currency as string).toUpperCase() }
      : null,
  };
}

/** Average of the last narrated videos (all takes of each one counted). */
export function creditsPerVideo(cycles: readonly ContentCycle[]) {
  const paid = cycles
    .map((c) => c.usage.voiceCredits ?? 0)
    .filter((n) => n > 0)
    .slice(0, 10);
  if (paid.length === 0) return { credits: EXPECTED_CREDITS, measured: false };
  return { credits: Math.round(paid.reduce((a, b) => a + b, 0) / paid.length), measured: true };
}

/** Reads the balance at most every ten minutes; the key never leaves the runner. */
export class VoiceAccount {
  private readonly apiKey: string | null;
  private readonly apiUrl: string;
  private readonly now: () => number;
  private credits: VoiceCredits | null = null;
  private error: string | null = null;
  private checkedAt = 0;
  private reading: Promise<void> | null = null;

  constructor(apiKey: string | null, apiUrl: string, now: () => number = Date.now) {
    this.apiKey = apiKey;
    this.apiUrl = apiUrl;
    this.now = now;
  }

  /** After a narration the balance changed: the next refresh asks again. */
  expire(): void {
    this.checkedAt = 0;
  }

  async refresh(): Promise<void> {
    if (!this.apiKey || this.now() - this.checkedAt < FRESH_MS) return;
    this.reading ??= this.read(this.apiKey).finally(() => {
      this.reading = null;
    });
    await this.reading;
  }

  private async read(apiKey: string): Promise<void> {
    try {
      const res = await fetch(`${this.apiUrl}/v1/user/subscription`, {
        headers: { 'xi-api-key': apiKey },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 401 || res.status === 403) {
        this.credits = null;
        this.error =
          'a chave do ElevenLabs não pode ler o saldo; libere a permissão de leitura do usuário (User) nela';
      } else {
        const credits = res.ok ? parseSubscription(await res.json()) : null;
        if (credits) {
          this.credits = credits;
          this.error = null;
        } else this.error = `o ElevenLabs respondeu ${res.status} ao consultar o saldo`;
      }
    } catch {
      this.error = 'não consegui consultar o saldo do ElevenLabs agora';
    }
    this.checkedAt = this.now();
  }

  /** What is known now, without waiting for the network. */
  view(cycles: readonly ContentCycle[]): VoiceView {
    const { credits } = this;
    const per = creditsPerVideo(cycles);
    const videosLeft = credits ? Math.floor(credits.remaining / per.credits) : null;
    return {
      configured: this.apiKey !== null,
      credits,
      error: this.error,
      checkedAt: this.checkedAt ? new Date(this.checkedAt).toISOString() : null,
      perVideo: {
        ...per,
        price: credits?.unitPrice
          ? { ...credits.unitPrice, amount: credits.unitPrice.amount * per.credits }
          : null,
      },
      videosLeft,
      low: videosLeft !== null && videosLeft < LOW_VIDEOS,
    };
  }
}

import type { AgendaItem, DirectorTask, Employee } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { avatarPalette, mix } from './avatar/AvatarSvg.tsx';
import { type RendererClock, SvgAvatarRenderer } from './avatar/svg-renderer.ts';
import { buildCallContext, buildClockContext } from './context.ts';
import { canCall, conversationProfileFor } from './profiles.ts';
import { pickVoice, splitSentences } from './speech.ts';

describe('call context (ADR-0020)', () => {
  const startDate = '2026-12-20T00:00:00.000Z';
  const item = (over: Partial<AgendaItem>): AgendaItem =>
    ({
      id: 'a1',
      title: 'Dentista',
      kind: 'EVENT',
      startMinute: 14 * 60,
      durationMinutes: 60,
      roomId: null,
      location: 'Centro',
      meetingId: null,
      notes: '',
      link: null,
      source: 'MANUAL',
      externalId: null,
      status: 'PLANNED',
      createdAtMinute: 0,
      remindedAtMinute: null,
      ...over,
    }) as AgendaItem;

  it('lists the week agenda and open tasks as plain text', () => {
    const task: DirectorTask = {
      id: 't1',
      title: 'Ligar para o contador',
      priority: 'HIGH',
      dueMinute: null,
      status: 'TODO',
      createdAtMinute: 0,
      completedAtMinute: null,
    };
    const text = buildCallContext({
      directorName: 'Gabriel Linck',
      startDate,
      minute: 10 * 60,
      agenda: [
        item({}),
        item({ id: 'a2', title: 'Cancelado', status: 'CANCELLED' }),
        item({
          id: 'a3',
          title: 'Daily',
          startMinute: 1440 + 9 * 60,
          source: 'GOOGLE',
          location: null,
        }),
        item({ id: 'a4', title: 'Longe demais', startMinute: 1440 * 9 }),
      ],
      meetings: [],
      directorTasks: [task, { ...task, id: 't2', title: 'Feita', status: 'DONE' }],
    });
    expect(text).toContain('Agora: 2026-12-20 (domingo), 10:00.');
    expect(text).toContain('Diretor: Gabriel Linck.');
    expect(text).toContain('- 14:00 Dentista (60 min, Centro, escritório)');
    expect(text).toContain('2026-12-21 (segunda):');
    expect(text).toContain('- 09:00 Daily (60 min, Google)');
    expect(text).not.toContain('Cancelado');
    expect(text).not.toContain('Longe demais');
    expect(text).toContain('- Ligar para o contador (prioridade HIGH)');
    expect(text).not.toContain('Feita');
  });

  it('says when nothing is planned', () => {
    const text = buildCallContext({
      directorName: '',
      startDate,
      minute: 0,
      agenda: [],
      meetings: [],
      directorTasks: [],
    });
    expect(text).toContain('- nada marcado');
    expect(text).toContain('- nenhuma');
  });
});

describe('call profiles (ADR-0020)', () => {
  const danielly = {
    id: 'emp_1',
    name: 'Danielly Laise',
    role: 'EXECUTIVE_ASSISTANT',
    employment: 'STAFF',
    appearance: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#2a211c' },
  } as unknown as Employee;

  it('the accountant takes calls with only the clock from the browser (ADR-0021)', () => {
    expect(canCall({ role: 'ACCOUNTANT', employment: 'STAFF' })).toBe(true);
    expect(canCall({ role: 'ACCOUNTANT', employment: 'CANDIDATE' as never })).toBe(false);
    const ctx = buildClockContext({
      startDate: '2026-12-21',
      minute: 600,
      directorName: 'Gabriel',
    });
    expect(ctx).toContain('Agora: 2026-12-21');
    expect(ctx).not.toContain('Agenda');
  });

  it('only roles with a profile take calls; a new role is one entry', () => {
    expect(canCall(danielly)).toBe(true);
    expect(canCall({ ...danielly, role: 'QA_ENGINEER' })).toBe(false);
    expect(canCall({ ...danielly, employment: 'CANDIDATE' })).toBe(false);
    expect(conversationProfileFor(danielly, '#a855f7')).toMatchObject({
      profileId: 'receptionist',
      employeeId: 'emp_1',
      displayName: 'Danielly Laise',
      voice: { language: 'pt-BR' },
    });
  });
});

describe('browser speech helpers (ADR-0020)', () => {
  it('splits replies into short sentences', () => {
    expect(splitSentences('Oi!  Você tem dentista às 14h. Quer que eu lembre?')).toEqual([
      'Oi!',
      'Você tem dentista às 14h.',
      'Quer que eu lembre?',
    ]);
    const long = `${'palavra '.repeat(60)}fim.`;
    const parts = splitSentences(long, 100);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join(' ')).toBe(long.trim());
    expect(splitSentences('   ')).toEqual([]);
  });

  it('picks a pt-BR voice: preferred name, then local and gender', () => {
    const v = (name: string, lang: string, localService = true) => ({ name, lang, localService });
    const voices = [
      v('Google US English', 'en-US'),
      v('Microsoft Daniel - Portuguese (Brazil)', 'pt-BR'),
      v('Microsoft Maria - Portuguese (Brazil)', 'pt-BR'),
      v('Google português do Brasil', 'pt-BR', false),
    ];
    expect(
      pickVoice(voices, { language: 'pt-BR', preferredVoiceNames: ['Francisca', 'Maria'] })?.name,
    ).toContain('Maria');
    expect(pickVoice(voices, { language: 'pt-BR', gender: 'female' })?.name).toContain('Maria');
    expect(pickVoice([v('Joana', 'pt_PT')], { language: 'pt-BR' })?.name).toBe('Joana');
    expect(pickVoice([v('Alex', 'en-US')], { language: 'pt-BR' })).toBeNull();
  });
});

describe('SVG avatar renderer (ADR-0020)', () => {
  function fakeRoot() {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    return {
      attrs,
      classes,
      el: {
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
      } as unknown as Element,
    };
  }
  function fakeClock(randoms = [0.1, 0.5, 0.9]) {
    let now = 0;
    let i = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    let seq = 0;
    const clock: RendererClock = {
      set: (fn, ms) => {
        timers.set(++seq, { at: now + ms, fn });
        return seq;
      },
      clear: (id) => timers.delete(id as number),
      random: () => randoms[i++ % randoms.length] as number,
    };
    const advance = (ms: number) => {
      const end = now + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = end;
    };
    return { clock, advance, timers };
  }

  it('blinks on its own and moves the mouth only while speaking', () => {
    const root = fakeRoot();
    const { clock, advance, timers } = fakeClock();
    const r = new SvgAvatarRenderer(root.el, { clock });
    expect(root.attrs.get('data-mouth')).toBe('closed');
    let blinked = false;
    for (let t = 0; t < 8000; t += 50) {
      advance(50);
      if (root.classes.has('av-blink')) blinked = true;
    }
    expect(blinked).toBe(true);

    r.setState('speaking');
    const poses = new Set<string>();
    for (let t = 0; t < 2000; t += 20) {
      advance(20);
      poses.add(root.attrs.get('data-mouth') ?? '');
    }
    expect([...poses].sort()).toEqual(['closed', 'open', 'small']);
    r.setState('idle');
    expect(root.attrs.get('data-mouth')).toBe('closed');
    r.setState('error');
    expect(root.attrs.get('data-state')).toBe('idle');

    r.dispose();
    expect(timers.size).toBe(0);
  });

  it('follows the real voice loudness while it arrives', () => {
    const root = fakeRoot();
    const { clock, advance } = fakeClock([0.9]);
    const r = new SvgAvatarRenderer(root.el, { clock });
    r.setLevel(0.8);
    expect(root.attrs.get('data-mouth')).toBe('closed'); // not speaking: ignored
    r.setState('speaking');
    r.setLevel(0.02);
    expect(root.attrs.get('data-mouth')).toBe('closed');
    r.setLevel(0.1);
    expect(root.attrs.get('data-mouth')).toBe('small');
    r.setLevel(0.6);
    expect(root.attrs.get('data-mouth')).toBe('open');
    r.setLevel(0.02);
    advance(200); // fresh level: random lip-sync stays off
    expect(root.attrs.get('data-mouth')).toBe('closed');
    r.dispose();
  });

  it('builds a calm palette from the 3D look', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    const p = avatarPalette(
      { body: 'BODY_B', skinTone: 9, hairStyle: 'LONG', hairColor: 'not-a-color' },
      '#ff00ff',
    );
    expect(p.hair).toBe('#2a211c');
    expect(p.skin).toMatch(/^#[0-9a-f]{6}$/);
    expect(p.outfit).not.toBe('#ff00ff');
  });
});

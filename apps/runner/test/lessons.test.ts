import { describe, expect, it } from 'vitest';
import type { ChannelVideo } from '../src/youtube/insights.ts';
import { lessonsFrom } from '../src/youtube/lessons.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const video = (
  title: string,
  daysAgo: number,
  views: number,
  watchedPercent: number | null = null,
  subscribers = 0,
): ChannelVideo => ({
  ...{ id: title, title, thumbnail: null, privacy: 'public', publishAt: null },
  ...{ uploadStatus: 'processed', processing: 'succeeded', seconds: 40, likes: 0, comments: 0 },
  ...{ views, watchedPercent, subscribers },
  publishedAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
});

describe('lessons from the channel', () => {
  it('reads what went well, what did not and the trend', () => {
    const text = lessonsFrom(
      [
        video('hoje', 0, 0),
        video('novo', 4, 2, 200),
        video('outro', 11, 2, 112),
        video('chatbot', 20, 182, 38),
        video('typeof', 25, 385, 62),
        video('soma', 32, 490, 51),
        video('strawberry', 34, 1196, 60),
        video('igual', 36, 440, 55, 4),
      ],
      NOW,
    ).join('\n');
    expect(text).toContain('385 visualizações (7 vídeos)');
    expect(text).toContain('Bem acima disso: “strawberry”.');
    expect(text).toContain('Bem abaixo: “novo”, “outro”.');
    // 200% of two views is not an audience held.
    expect(text).toContain('Quem mais segurou o público: “typeof” (62% assistido)');
    expect(text).toContain('Quem menos segurou: “chatbot” (38%)');
    expect(text).toContain('mais inscritos: “igual” (+4)');
    expect(text).toContain('caíram: 2 visualizações, contra 465 antes');
    expect(text).toContain('pistas, não regras');
    expect(text).not.toContain('hoje');
  });

  it('concludes nothing from too few videos', () => {
    expect(lessonsFrom([video('a', 9, 900), video('b', 1, 5)], NOW)).toEqual([
      'Ainda há poucos vídeos com 3 dias ou mais (1) para tirar conclusões.',
    ]);
  });
});

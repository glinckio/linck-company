import { YouTubeAccount, type YouTubeConfig } from './account.ts';
import { YouTubeClient } from './client.ts';
import { YouTubeInsights } from './insights.ts';
import { YouTubePublisher } from './publisher.ts';

export { type AccountView, YouTubeError } from './account.ts';
export type { UploadRecord } from './publisher.ts';

/** Everything the content house does with YouTube, behind one object. */
export class YouTube {
  readonly account: YouTubeAccount;
  readonly insights: YouTubeInsights;
  readonly publisher: YouTubePublisher;

  constructor(
    dataDir: string,
    config: YouTubeConfig | null,
    opts: { now?: () => number; waits?: readonly number[] } = {},
  ) {
    this.account = new YouTubeAccount(dataDir, config, opts.now);
    const client = new YouTubeClient(this.account);
    this.insights = new YouTubeInsights(client, opts.now);
    this.publisher = new YouTubePublisher(client, opts.waits, opts.now);
  }
}

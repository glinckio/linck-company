import { type CalculateMetadataFunction, Composition } from 'remotion';
import { BoardThumb, BoardVideo } from './board/BoardVideo.tsx';
import { SAMPLE } from './board/sample.ts';
import { framesOf } from './board/timing.ts';
import type { VideoInput } from './board/types.ts';
import { SHORT } from './lib/theme.ts';
import { SORT_FRAMES, SortVideo } from './videos/sort/SortVideo.tsx';

const byNarration: CalculateMetadataFunction<VideoInput & Record<string, unknown>> = ({
  props,
}) => ({ durationInFrames: framesOf(props.words) });

export const Root: React.FC = () => (
  <>
    <Composition id="Sort" component={SortVideo} durationInFrames={SORT_FRAMES} {...SHORT} />
    <Composition
      id="Board"
      component={BoardVideo as React.FC<VideoInput & Record<string, unknown>>}
      durationInFrames={framesOf(SAMPLE.words)}
      calculateMetadata={byNarration}
      defaultProps={{ ...SAMPLE }}
      {...SHORT}
    />
    <Composition
      id="Thumb"
      component={BoardThumb as React.FC<VideoInput & Record<string, unknown>>}
      durationInFrames={framesOf(SAMPLE.words)}
      calculateMetadata={byNarration}
      defaultProps={{ ...SAMPLE }}
      {...SHORT}
    />
  </>
);

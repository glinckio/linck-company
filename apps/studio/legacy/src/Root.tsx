import React from "react";
import { Composition, Still } from "remotion";
import { FPS, H, LH, LW, W } from "./theme";
import { LongVideo, buildLong } from "./long/LongVideo";
import { FDE } from "./long/fde";
import { FdeThumb } from "./long/fde/Thumb";
import { TS7Video, buildTimeline as buildTS7 } from "./ts7/Video";
import { ReelVideo, buildTimeline, type ReelDef } from "./components/ReelVideo";
import { FLOAT } from "./jsb/01-float";
import { EQUALS } from "./jsb/02-equals";
import { CONST } from "./jsb/03-const";
import { TYPEOF_NULL } from "./jsb/04-typeof-null";
import { STRING_MATH } from "./jsb/05-string-math";
import { NAN } from "./jsb/06-nan";
import { SORT } from "./jsb/07-sort";
import { PARSEINT } from "./jsb/08-parseint";
import { BANANA } from "./jsb/09-banana";
import { MATH_MAX } from "./jsb/10-math-max";
import { IA_TOKENS } from "./ia/01-tokens";
import { IA_STRAWBERRY } from "./ia/02-strawberry";
import { IA_AGENT } from "./ia/03-agent";
import { IA_HALLUCINATION } from "./ia/04-hallucination";
import { IA_CONTEXT } from "./ia/05-context";
import { IA_TEMPERATURE } from "./ia/06-temperature";
import { IA_PROMPT } from "./ia/07-prompt";
import { IA_EMBEDDINGS } from "./ia/08-embeddings";
import { IA_CUTOFF } from "./ia/09-cutoff";
import { IA_TRAINING } from "./ia/10-training";

const REELS = ([FLOAT, EQUALS, CONST, TYPEOF_NULL, STRING_MATH, NAN, SORT, PARSEINT, BANANA, MATH_MAX, IA_TOKENS, IA_STRAWBERRY, IA_AGENT, IA_HALLUCINATION, IA_CONTEXT, IA_TEMPERATURE, IA_PROMPT, IA_EMBEDDINGS, IA_CUTOFF, IA_TRAINING] as ReelDef[]).map((def) => {
  const Comp: React.FC = () => <ReelVideo def={def} />;
  return { def, Comp };
});

const FdeComp: React.FC = () => <LongVideo def={FDE} />;

export const Root: React.FC = () => (
  <>
    <Composition id="TS7" component={TS7Video} width={W} height={H} fps={FPS} durationInFrames={buildTS7().total} />
    {REELS.map(({ def, Comp }) => (
      <Composition
        key={def.id}
        id={def.id}
        component={Comp}
        width={W}
        height={H}
        fps={FPS}
        durationInFrames={buildTimeline(def).total}
      />
    ))}
    <Composition id={FDE.id} component={FdeComp} width={LW} height={LH} fps={FPS} durationInFrames={buildLong(FDE).total} />
    <Still id="LONG01-FDE-Thumb" component={FdeThumb} width={1280} height={720} />
  </>
);

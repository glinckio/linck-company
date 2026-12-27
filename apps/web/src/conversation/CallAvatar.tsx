import { useEffect, useRef } from 'react';
import { AvatarSvg } from './avatar/AvatarSvg.tsx';
import { SvgAvatarRenderer } from './avatar/svg-renderer.ts';
import './avatar/avatar.css';
import type { AvatarRenderer, ConversationState, EmployeeConversationProfile } from './types.ts';

const STATE_LABEL: Record<ConversationState, string> = {
  idle: 'aguardando',
  listening: 'ouvindo',
  thinking: 'pensando',
  speaking: 'falando',
  interrupted: 'interrompida',
  error: 'aguardando',
};

/** The character on the call: SVG art + a renderer driven by the session state. */
export function CallAvatar({
  profile,
  state,
  wordTick,
  subscribeLevel,
}: {
  profile: EmployeeConversationProfile;
  state: ConversationState;
  wordTick: number;
  /** Real voice loudness (ElevenLabs audio), outside React renders. */
  subscribeLevel?: (fn: (level: number) => void) => () => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const renderer = useRef<AvatarRenderer | null>(null);

  useEffect(() => {
    if (!svg.current) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const r = new SvgAvatarRenderer(svg.current, { reducedMotion: reduced });
    renderer.current = r;
    return () => {
      r.dispose();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    renderer.current?.setState(state);
  }, [state]);

  useEffect(() => {
    if (wordTick > 0) renderer.current?.pulse?.();
  }, [wordTick]);

  useEffect(
    () => subscribeLevel?.((level) => renderer.current?.setLevel?.(level)),
    [subscribeLevel],
  );

  return (
    <AvatarSvg
      ref={svg}
      profile={profile}
      label={`${profile.displayName}, ${STATE_LABEL[state]}`}
    />
  );
}

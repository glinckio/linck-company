import type { EmployeeAppearance, HairStyle } from '@empresa/core';
import { forwardRef, useId } from 'react';
import type { EmployeeConversationProfile } from '../types.ts';

/**
 * The call avatar (ADR-0020): a semi-realistic 2D bust drawn in layers — background, body,
 * head, eyes and lids, brows, three mouth poses and hair. Built from the same appearance data
 * as the 3D avatar (body, skin tone, hairstyle, hair color, department color), so every
 * employee gets one without new artwork. Original vector art made in code (no assets).
 */

const SKINS = [
  { base: '#f3d2b8', shade: '#dcae90', lip: '#c9827a', blush: '#ef9d8f' },
  { base: '#e2b48f', shade: '#c48f6a', lip: '#b66f63', blush: '#e08a76' },
  { base: '#b77f58', shade: '#94603f', lip: '#8a4b40', blush: '#c46a52' },
  { base: '#7e5139', shade: '#613b28', lip: '#5e3128', blush: '#9a5040' },
] as const;

/** Mixes two #rrggbb colors (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => Number.parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => Number.parseInt(b.slice(i, i + 2), 16));
  return `#${pa
    .map((v, i) => Math.round(v + ((pb[i] ?? 0) - v) * t))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

const HEX = /^#[0-9a-f]{6}$/i;
const safe = (c: string, fallback: string) => (HEX.test(c) ? c : fallback);

export interface AvatarPalette {
  skin: string;
  skinShade: string;
  lip: string;
  blush: string;
  hair: string;
  hairShade: string;
  hairLight: string;
  brow: string;
  outfit: string;
  outfitShade: string;
  shirt: string;
}

export function avatarPalette(look: EmployeeAppearance, outfit: string): AvatarPalette {
  const s = SKINS[look.skinTone] ?? SKINS[0];
  const hair = safe(look.hairColor, '#2a211c');
  // Department colors are bright neon: a jacket wants a calmer, darker version.
  const jacket = mix(safe(outfit, '#3b4a6b'), '#1b2233', 0.55);
  return {
    skin: s.base,
    skinShade: s.shade,
    lip: s.lip,
    blush: s.blush,
    hair,
    hairShade: mix(hair, '#000000', 0.35),
    hairLight: mix(hair, '#ffffff', 0.18),
    brow: mix(hair, '#000000', 0.2),
    outfit: jacket,
    outfitShade: mix(jacket, '#000000', 0.35),
    shirt: '#eef1f6',
  };
}

// --- Hair (back layer behind the head, front layer over the forehead) ------------------------

const HAIR_BACK: Partial<Record<HairStyle, string>> = {
  LONG: 'M268 142C262 92 296 70 322 71C352 72 381 94 374 150C376 200 385 240 396 268C372 278 350 268 344 252L296 252C290 268 268 278 244 268C256 238 265 198 268 142Z',
  BUNS: 'M276 128C278 96 298 80 320 80C344 80 364 96 366 128Z',
};

const HAIR_FRONT: Record<HairStyle, string> = {
  LONG: 'M269 160C264 112 289 84 322 84C354 84 376 108 371 160C368 134 357 116 341 107C327 121 302 128 284 132C277 139 272 149 269 160Z',
  BUNS: 'M271 152C268 110 292 86 321 86C351 86 373 108 369 152C364 128 352 112 334 106C318 108 300 112 288 122C279 130 274 140 271 152Z',
  SHORT:
    'M270 152C265 106 292 82 322 82C354 82 375 104 370 150C367 130 359 116 345 110C330 104 302 107 286 118C277 126 272 138 270 152Z',
  BUZZED:
    'M272 140C272 104 295 89 320 89C346 89 368 104 368 140C361 117 343 104 320 104C298 104 280 117 272 140Z',
  BUZZED_SOFT:
    'M271 146C270 106 294 88 320 88C347 88 370 106 369 146C362 120 344 105 320 105C297 105 278 120 271 146Z',
  SHORT_BEARD:
    'M270 152C265 106 292 82 322 82C354 82 375 104 370 150C367 130 359 116 345 110C330 104 302 107 286 118C277 126 272 138 270 152Z',
  BUZZED_BEARD:
    'M272 140C272 104 295 89 320 89C346 89 368 104 368 140C361 117 343 104 320 104C298 104 280 117 272 140Z',
};

const BEARD =
  'M276 162C278 190 296 215 320 217C344 215 362 190 364 162C359 181 347 197 335 201C327 197 313 197 305 201C293 197 281 181 276 162Z';
const MUSTACHE =
  'M305 184C311 180 317 181 320 183C323 181 329 180 335 184C330 186 324 186 320 185C316 186 310 186 305 184Z';

// --- Bodies ---------------------------------------------------------------------------------

const BODY = {
  BODY_B: {
    jacket:
      'M214 360C214 296 234 262 274 249C290 245 298 243 303 240L337 240C342 243 350 245 366 249C406 262 426 296 426 360Z',
    shirt: 'M298 236L320 300L342 236C334 246 306 246 298 236Z',
    lapelL: 'M296 232L320 300L306 308L282 250Z',
    lapelR: 'M344 232L320 300L334 308L358 250Z',
  },
  BODY_A: {
    jacket:
      'M196 360C196 292 220 258 268 246C288 242 298 240 303 238L337 238C342 240 352 242 372 246C420 258 444 292 444 360Z',
    shirt: 'M298 234L320 296L342 234C336 242 304 242 298 234Z',
    lapelL: 'M298 234L320 296L304 306L280 250Z',
    lapelR: 'M342 234L320 296L336 306L360 250Z',
  },
} as const;

const FACE =
  'M320 92C352 92 368 118 367 148C366 176 356 196 338 208C330 213 310 213 302 208C284 196 274 176 273 148C272 118 288 92 320 92Z';
const EYE_L = 'M291 151C295 145 309 145 313 151C309 155 295 155 291 151Z';
const EYE_R = 'M327 151C331 145 345 145 349 151C345 155 331 155 327 151Z';

function Background({
  id,
  kind,
}: {
  id: string;
  kind: EmployeeConversationProfile['backgroundId'];
}) {
  return (
    <g>
      <rect x="80" y="60" width="480" height="280" fill={`url(#${id}-wall)`} />
      <g filter={`url(#${id}-dof)`}>
        {/* Window with the city at dusk. */}
        <rect x="96" y="86" width="140" height="190" rx="6" fill="#0d1a30" />
        <rect x="96" y="86" width="140" height="190" rx="6" fill={`url(#${id}-sky)`} />
        {[
          [100, 186, 24, 90],
          [128, 160, 20, 116],
          [152, 200, 26, 76],
          [182, 170, 22, 106],
          [208, 196, 24, 80],
        ].map(([x, y, w, h]) => (
          <rect key={x} x={x} y={y} width={w} height={h} fill="#13233d" />
        ))}
        {[
          [106, 196],
          [112, 212],
          [132, 170],
          [138, 188],
          [160, 210],
          [186, 182],
          [192, 204],
          [212, 206],
          [216, 222],
        ].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="4" height="5" fill="#ffd58a" opacity="0.55" />
        ))}
        <rect x="164" y="86" width="4" height="190" fill="#1d2b44" />
        <rect x="96" y="178" width="140" height="4" fill="#1d2b44" />
        <rect x="92" y="272" width="148" height="7" rx="2" fill="#24324d" />

        {kind === 'reception' ? (
          <>
            {/* Company sign with a soft neon line. */}
            <rect x="412" y="96" width="128" height="76" rx="10" fill="#18243b" />
            <rect x="426" y="128" width="100" height="3" rx="1.5" fill="#22d3ee" opacity="0.8" />
            <rect x="426" y="139" width="66" height="3" rx="1.5" fill="#8b5cf6" opacity="0.6" />
            <circle
              cx="440"
              cy="112"
              r="7"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="2"
              opacity="0.8"
            />
            <rect x="454" y="109" width="56" height="6" rx="3" fill="#2a3a5a" />
          </>
        ) : (
          <>
            {/* Shelf with books. */}
            <rect x="412" y="104" width="130" height="6" fill="#2a3a5a" />
            <rect x="412" y="170" width="130" height="6" fill="#2a3a5a" />
            {[418, 430, 440, 454, 468, 492, 504, 518].map((x, i) => (
              <rect
                key={x}
                x={x}
                y={i % 2 ? 70 : 78}
                width="10"
                height={i % 2 ? 34 : 26}
                fill={['#3b4f78', '#5b3f6e', '#2f5d64', '#6b5a3a'][i % 4]}
              />
            ))}
          </>
        )}
        {/* Plant. */}
        <g transform="translate(-50 20)">
          <path d="M560 250C556 220 566 205 572 200C574 220 570 238 566 250Z" fill="#2f6b4f" />
          <path d="M566 250C580 222 600 214 610 214C602 232 586 244 570 252Z" fill="#3a7d5c" />
          <path d="M562 252C548 226 528 220 518 222C526 238 542 248 560 254Z" fill="#2a5e46" />
          <rect x="548" y="250" width="40" height="40" rx="6" fill="#2a3349" />
        </g>
        {/* Warm lamp glow. */}
        <circle cx="470" cy="200" r="110" fill={`url(#${id}-glow)`} />
      </g>
    </g>
  );
}

export interface AvatarSvgProps {
  profile: EmployeeConversationProfile;
  label: string;
}

export const AvatarSvg = forwardRef<SVGSVGElement, AvatarSvgProps>(function AvatarSvg(
  { profile, label },
  ref,
) {
  const raw = useId();
  const id = `av${raw.replace(/[^A-Za-z0-9]/g, '')}`;
  const look = profile.look;
  const p = avatarPalette(look, profile.outfit);
  const body = BODY[look.body] ?? BODY.BODY_B;
  const back = HAIR_BACK[look.hairStyle];
  const front = HAIR_FRONT[look.hairStyle] ?? HAIR_FRONT.SHORT;
  const bearded = look.hairStyle === 'SHORT_BEARD' || look.hairStyle === 'BUZZED_BEARD';
  const iris = mix(p.hair, '#3b2a1e', 0.5);

  return (
    <svg
      ref={ref}
      viewBox="79 56 482 271"
      role="img"
      aria-label={label}
      className="av-root"
      preserveAspectRatio="xMidYMid slice"
      data-state="idle"
      data-mouth="closed"
    >
      <defs>
        <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a2741" />
          <stop offset="1" stopColor="#0e1628" />
        </linearGradient>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3f6b" />
          <stop offset="0.7" stopColor="#5a4a78" />
          <stop offset="1" stopColor="#c27a6a" stopOpacity="0.8" />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor="#ffcf8a" stopOpacity="0.16" />
          <stop offset="1" stopColor="#ffcf8a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-face`} cx="0.42" cy="0.38" r="0.75">
          <stop offset="0" stopColor={mix(p.skin, '#ffffff', 0.12)} />
          <stop offset="0.65" stopColor={p.skin} />
          <stop offset="1" stopColor={p.skinShade} />
        </radialGradient>
        <linearGradient id={`${id}-neck`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.skinShade} />
          <stop offset="0.6" stopColor={p.skin} />
        </linearGradient>
        <linearGradient id={`${id}-jacket`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={mix(p.outfit, '#ffffff', 0.1)} />
          <stop offset="1" stopColor={p.outfitShade} />
        </linearGradient>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p.hairLight} />
          <stop offset="1" stopColor={p.hairShade} />
        </linearGradient>
        <linearGradient id={`${id}-desk`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a465f" />
          <stop offset="0.08" stopColor="#263048" />
          <stop offset="1" stopColor="#161d2e" />
        </linearGradient>
        <radialGradient id={`${id}-blush`}>
          <stop offset="0" stopColor={p.blush} stopOpacity="0.35" />
          <stop offset="1" stopColor={p.blush} stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}-dof`} x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        <filter id={`${id}-soft`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <clipPath id={`${id}-eyeL`}>
          <path d={EYE_L} />
        </clipPath>
        <clipPath id={`${id}-eyeR`}>
          <path d={EYE_R} />
        </clipPath>
      </defs>

      <Background id={id} kind={profile.backgroundId} />

      {/* Soft shadow of the person on the wall. */}
      <ellipse
        cx="334"
        cy="250"
        rx="120"
        ry="110"
        fill="#000"
        opacity="0.18"
        filter={`url(#${id}-soft)`}
      />

      <g className="av-breathe">
        {back && <path d={back} fill={`url(#${id}-hair)`} />}
        {/* Neck. */}
        <path d="M304 196L303 240C312 248 328 248 337 240L336 196Z" fill={`url(#${id}-neck)`} />
        {/* Body: jacket, shirt, lapels. */}
        <path d={body.jacket} fill={`url(#${id}-jacket)`} />
        <path d={body.shirt} fill={p.shirt} />
        <path d={body.lapelL} fill={p.outfitShade} opacity="0.85" />
        <path d={body.lapelR} fill={p.outfitShade} opacity="0.85" />
        {look.body === 'BODY_B' && (
          <circle cx="320" cy="262" r="2.2" fill="#e9d9b0" opacity="0.9" />
        )}

        <g className="av-sway">
          <g className="av-head">
            {/* Ears. */}
            <ellipse cx="272" cy="152" rx="6" ry="11" fill={p.skinShade} />
            <ellipse cx="368" cy="152" rx="6" ry="11" fill={p.skinShade} />
            {/* Face. */}
            <path d={FACE} fill={`url(#${id}-face)`} />
            <ellipse cx="296" cy="172" rx="14" ry="9" fill={`url(#${id}-blush)`} />
            <ellipse cx="344" cy="172" rx="14" ry="9" fill={`url(#${id}-blush)`} />
            {bearded && <path d={BEARD} fill={p.hair} opacity="0.88" />}

            {/* Eyes: white, iris (moves with the state), lash line, lid (blink). */}
            {[
              { d: EYE_L, cx: 302, clip: `${id}-eyeL` },
              { d: EYE_R, cx: 338, clip: `${id}-eyeR` },
            ].map((eye) => (
              <g key={eye.cx}>
                <path
                  d={`M${eye.cx - 10} 147C${eye.cx - 5} 142.5 ${eye.cx + 5} 142.5 ${eye.cx + 10} 147`}
                  fill="none"
                  stroke={p.skinShade}
                  strokeWidth="1.1"
                  opacity="0.8"
                />
                <path d={eye.d} fill="#f6f3ef" />
                <g clipPath={`url(#${eye.clip})`}>
                  <g className="av-iris">
                    <circle cx={eye.cx} cy="150.5" r="5.4" fill={iris} />
                    <circle cx={eye.cx} cy="150.5" r="2.5" fill="#15100c" />
                    <circle cx={eye.cx - 1.6} cy="148.8" r="1.2" fill="#ffffff" opacity="0.9" />
                  </g>
                </g>
                <path
                  d={eye.d.split('C').slice(0, 2).join('C')}
                  fill="none"
                  stroke="#2a1d18"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <g className="av-lid">
                  <path d={eye.d} fill={p.skin} stroke={p.skin} strokeWidth="1.6" />
                  <path
                    d={`M${eye.cx - 11} 152C${eye.cx - 5} 155 ${eye.cx + 5} 155 ${eye.cx + 11} 152`}
                    fill="none"
                    stroke="#2a1d18"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </g>
              </g>
            ))}

            {/* Brows. */}
            <g className="av-brows">
              <path
                className="av-brow-l"
                d="M290 138C296 133 305 133 312 136"
                fill="none"
                stroke={p.brow}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                className="av-brow-r"
                d="M328 136C335 133 344 133 350 138"
                fill="none"
                stroke={p.brow}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </g>

            {/* Nose. */}
            <path
              d="M321 154C319 164 316 171 316 175C318 178 323 179 327 176"
              fill="none"
              stroke={p.skinShade}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {bearded && <path d={MUSTACHE} fill={p.hairShade} />}

            {/* Mouth poses. */}
            <g className="av-mouth">
              <g className="av-m-closed">
                <path
                  d="M309 190C314 192.5 326 192.5 331 190"
                  fill="none"
                  stroke={p.lip}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M313 194C318 196 322 196 327 194"
                  fill="none"
                  stroke={p.lip}
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  opacity="0.5"
                />
              </g>
              <g className="av-m-small">
                <path
                  d="M310 189C316 187 324 187 330 189C326 196 314 196 310 189Z"
                  fill="#5a2a2a"
                  stroke={p.lip}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </g>
              <g className="av-m-open">
                <path
                  d="M309 188C316 185 324 185 331 188C328 201 312 201 309 188Z"
                  fill="#4a2020"
                  stroke={p.lip}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M312 189C317 188 323 188 328 189L327 191.5C322 192 318 192 313 191.5Z"
                  fill="#f4efe8"
                />
                <ellipse cx="320" cy="197" rx="5" ry="2" fill="#b4545a" opacity="0.8" />
              </g>
            </g>

            {/* Front hair. */}
            <path d={front} fill={`url(#${id}-hair)`} />
            {look.hairStyle === 'BUNS' && (
              <>
                <circle cx="292" cy="86" r="15" fill={`url(#${id}-hair)`} />
                <circle cx="348" cy="86" r="15" fill={`url(#${id}-hair)`} />
              </>
            )}
          </g>
        </g>
      </g>

      {/* Desk in the foreground. */}
      <path d="M0 318H640V360H0Z" fill={`url(#${id}-desk)`} />
      <rect x="0" y="316" width="640" height="3" fill="#4a5878" opacity="0.7" />
      {/* Laptop back and a mug. */}
      <path d="M430 318L446 278H520L528 318Z" fill="#2c3550" />
      <circle cx="487" cy="298" r="4" fill="#22d3ee" opacity="0.35" />
      <rect x="138" y="296" width="22" height="22" rx="4" fill="#d9dee8" />
      <path d="M160 302C168 302 168 312 160 312" fill="none" stroke="#d9dee8" strokeWidth="3" />
    </svg>
  );
});

import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg';

/**
 * The user's own avatar: a flat illustrated person (`h:<id>`). Anything else (nothing chosen, or a value
 * from an older version) shows a neutral silhouette.
 */

const SKIN = { light: '#F6D3B3', fair: '#EBBE97', tan: '#C98C60', deep: '#8A5A3C' } as const;
const HAIR = { black: '#231B15', brown: '#5E3A22', blonde: '#D4A04C', auburn: '#9A3D27', grey: '#B9B9C0' } as const;

type Hair = 'short' | 'long' | 'bun' | 'curly' | 'bob' | 'buzz' | 'beard' | 'pony' | 'wavy';
type Person = {
  id: string; bg: string; skin: string; hair: string; style: Hair; shirt: string; glasses?: boolean;
};

export const PEOPLE: Person[] = [
  { id: 'anna', bg: '#E3EBFF', skin: SKIN.light, hair: HAIR.brown, style: 'long', shirt: '#2F5BEA' },
  { id: 'max', bg: '#FDE8DC', skin: SKIN.fair, hair: HAIR.black, style: 'short', shirt: '#111114' },
  { id: 'lena', bg: '#DDF6F2', skin: SKIN.tan, hair: HAIR.black, style: 'curly', shirt: '#1E8C7E' },
  { id: 'ivan', bg: '#FFF4CC', skin: SKIN.light, hair: HAIR.auburn, style: 'beard', shirt: '#3C9A5A' },
  { id: 'sofia', bg: '#F1E6FF', skin: SKIN.fair, hair: HAIR.blonde, style: 'bun', shirt: '#7A3FD1' },
  { id: 'timur', bg: '#E6E8EC', skin: SKIN.tan, hair: HAIR.black, style: 'buzz', shirt: '#C8364A', glasses: true },
  { id: 'maya', bg: '#FDE3E7', skin: SKIN.deep, hair: HAIR.black, style: 'pony', shirt: '#E8590C' },
  { id: 'oleg', bg: '#E6F5EA', skin: SKIN.fair, hair: HAIR.grey, style: 'short', shirt: '#2B2F36', glasses: true },
  { id: 'kira', bg: '#E3EBFF', skin: SKIN.light, hair: HAIR.black, style: 'bob', shirt: '#111114' },
  { id: 'david', bg: '#FFF4CC', skin: SKIN.deep, hair: HAIR.black, style: 'beard', shirt: '#2F5BEA' },
  { id: 'vera', bg: '#DDF6F2', skin: SKIN.fair, hair: HAIR.auburn, style: 'wavy', shirt: '#C9971F' },
  { id: 'artem', bg: '#FDE8DC', skin: SKIN.light, hair: HAIR.blonde, style: 'short', shirt: '#1E8C7E' },
  { id: 'nina', bg: '#F1E6FF', skin: SKIN.tan, hair: HAIR.brown, style: 'bob', shirt: '#3C9A5A', glasses: true },
  { id: 'emil', bg: '#E6E8EC', skin: SKIN.deep, hair: HAIR.black, style: 'curly', shirt: '#7A3FD1' },
  { id: 'dana', bg: '#FDE3E7', skin: SKIN.light, hair: HAIR.grey, style: 'bun', shirt: '#2B2F36' },
];

const SHOULDERS = 'M5 50 C5 38 13.5 33 24 33 C34.5 33 43 38 43 50 Z';

/** Hair drawn behind the head (long styles). */
function HairBack({ p }: { p: Person }) {
  switch (p.style) {
    case 'long':
      return <Path d="M13.5 21 C13 10.5 18.5 7.5 24 7.5 C29.5 7.5 35 10.5 34.5 21 L35 36 C30 38 18 38 13 36 Z" fill={p.hair} />;
    case 'wavy':
      return <Path d="M13.5 21 C13 10.5 18.5 7.5 24 7.5 C29.5 7.5 35 10.5 34.5 21 C36 25 33.5 28 35.5 32 C31 35.5 17 35.5 12.5 32 C14.5 28 12 25 13.5 21 Z" fill={p.hair} />;
    case 'bob':
      return <Path d="M14 22 C13.5 11 18.5 8 24 8 C29.5 8 34.5 11 34 22 L34 28.5 C30 29.5 18 29.5 14 28.5 Z" fill={p.hair} />;
    case 'pony':
      return <Path d="M31 12 C38 12 39.5 20 37 28 C35.5 24 34 20 31 18 Z" fill={p.hair} />;
    default:
      return null;
  }
}

/** Hair drawn over the head. */
function HairFront({ p }: { p: Person }) {
  const top = 'M15.2 20 C14.8 11.5 19.5 8.6 24 8.6 C29 8.6 33.4 11.6 32.8 19.5 C30.5 15.6 27 14 22.5 14.3 C19.2 14.6 16.8 16.6 15.2 20 Z';
  switch (p.style) {
    case 'short':
    case 'beard':
      return <Path d={top} fill={p.hair} />;
    case 'buzz':
      return <Path d="M15.6 18.5 C15.8 11.8 19.8 9.6 24 9.6 C28.4 9.6 32.4 11.8 32.4 18.5 C29.8 15.6 18.2 15.6 15.6 18.5 Z" fill={p.hair} opacity={0.9} />;
    case 'bun':
      return (
        <G fill={p.hair}>
          <Circle cx={24} cy={6.8} r={4.4} />
          <Path d={top} />
        </G>
      );
    case 'curly':
      return (
        <G fill={p.hair}>
          {[[16.5, 15], [19, 11], [23.5, 9.2], [28.5, 10.5], [31.5, 14.5], [15.5, 19], [32.5, 19]].map(([x, y]) => (
            <Circle key={`${x}${y}`} cx={x} cy={y} r={4.2} />
          ))}
        </G>
      );
    case 'pony':
      return <Path d="M15.2 20 C14.8 11.5 19.5 8.6 24 8.6 C29 8.6 33.4 11.6 32.8 19.5 C31.5 15 28 13 23.5 13.2 C19.5 13.5 16.6 16.2 15.2 20 Z" fill={p.hair} />;
    default: // long, wavy, bob: a side-swept fringe
      return <Path d="M15 21 C14.6 11.8 19.2 8.8 24 8.8 C29 8.8 33.6 11.8 33 21 C31.6 16.5 29.5 14.4 26 13.6 C23 15.8 19 17.6 15 21 Z" fill={p.hair} />;
  }
}

function Face({ p }: { p: Person }) {
  return (
    <G>
      <Circle cx={20.8} cy={21} r={1} fill="#2A211B" />
      <Circle cx={27.2} cy={21} r={1} fill="#2A211B" />
      <Path d="M21.6 25 Q24 26.8 26.4 25" stroke="#2A211B" strokeWidth={1.1} strokeLinecap="round" fill="none" opacity={0.75} />
      {p.style === 'beard' && (
        <Path d="M15.6 21 C15.6 28.5 19.6 32 24 32 C28.4 32 32.4 28.5 32.4 21 C31 24.8 28.2 27.4 24 27.4 C19.8 27.4 17 24.8 15.6 21 Z" fill={p.hair} />
      )}
      {p.glasses && (
        <G stroke="#2A211B" strokeWidth={1.1} fill="none">
          <Circle cx={20.6} cy={21} r={2.7} />
          <Circle cx={27.4} cy={21} r={2.7} />
          <Path d="M23.3 21 L24.7 21" />
        </G>
      )}
    </G>
  );
}

export function AvatarArt({ value, size }: { value: string | null | undefined; size: number }) {
  const p = value?.startsWith('h:') ? PEOPLE.find((x) => x.id === value.slice(2)) : undefined;
  const clip = `av-${p?.id ?? 'none'}-${size}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Defs>
        <ClipPath id={clip}>
          <Circle cx={24} cy={24} r={24} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clip})`}>
        {p ? (
          <>
            <Rect width={48} height={48} fill={p.bg} />
            <HairBack p={p} />
            <Path d={SHOULDERS} fill={p.shirt} />
            <Rect x={20.5} y={27} width={7} height={8} rx={3} fill={p.skin} />
            <Path d="M20.5 33 Q24 36 27.5 33" fill="none" stroke="#000" strokeOpacity={0.12} strokeWidth={1.2} />
            <Ellipse cx={24} cy={20.5} rx={8.6} ry={9.6} fill={p.skin} />
            <HairFront p={p} />
            <Face p={p} />
          </>
        ) : (
          <>
            <Rect width={48} height={48} fill="#E5E5EA" />
            <Path d={SHOULDERS} fill="#C7C7CC" />
            <Ellipse cx={24} cy={20.5} rx={8.6} ry={9.6} fill="#C7C7CC" />
          </>
        )}
      </G>
    </Svg>
  );
}

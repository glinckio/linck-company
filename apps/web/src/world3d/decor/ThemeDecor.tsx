import { useUiStore } from '../../bridge/ui-store.ts';
import type { ThemeId } from '../../theme/themes.ts';
import { FuturistaDecor } from './themes/futurista.tsx';
import { HalloweenDecor } from './themes/halloween.tsx';

const DECOR: Partial<Record<ThemeId, () => React.JSX.Element>> = {
  halloween: HalloweenDecor,
  futurista: FuturistaDecor,
};

/**
 * Themed decorations of the floor being shown (ADR-0012). The default theme stays clean.
 * Keyed by floor so the anchors are recomputed when the floor changes.
 */
export function ThemeDecor() {
  const themeId = useUiStore((s) => s.themeId);
  const floor = useUiStore((s) => s.floor);
  const Decor = DECOR[themeId];
  return Decor ? (
    <group key={`${themeId}:${floor}`} name="theme-decor">
      <Decor />
    </group>
  ) : null;
}

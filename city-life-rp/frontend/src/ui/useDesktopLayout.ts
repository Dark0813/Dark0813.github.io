import { useEffect, useState } from 'react';

const QUERY = '(pointer: fine) and (min-width: 640px) and (min-height: 520px)';

/**
 * The HUD has two layouts: a keyboard-and-mouse one and the compact touch one. Keying that on
 * width alone broke phones in landscape (844px wide but no mouse and only ~390px tall), so the
 * decision also looks at the pointer type and the available height.
 */
export function useDesktopLayout() {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(QUERY).matches);

  useEffect(() => {
    const mql = window.matchMedia(QUERY);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  return matches;
}

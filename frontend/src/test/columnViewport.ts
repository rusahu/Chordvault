import { act } from '@testing-library/react';

const original = window.matchMedia;
afterEach(() => { window.matchMedia = original; });

export function columnViewport(width: number) {
  const queries = new Map<string, MediaQueryList>();
  const matches = (media: string) => {
    const match = media.match(/^\((min|max)-width: (\d+)px\)$/);
    if (!match) return false;
    return match[1] === 'min' ? width >= Number(match[2]) : width <= Number(match[2]);
  };
  window.matchMedia = (media) => {
    if (!queries.has(media)) {
      const query = Object.assign(new EventTarget(), { media, matches: matches(media) });
      queries.set(media, query as MediaQueryList);
    }
    return queries.get(media)!;
  };

  return (nextWidth: number) => act(() => {
    width = nextWidth;
    for (const query of queries.values()) {
      const next = matches(query.media);
      if (query.matches === next) continue;
      Object.assign(query, { matches: next });
      query.dispatchEvent(Object.assign(new Event('change'), { matches: next }));
    }
  });
}

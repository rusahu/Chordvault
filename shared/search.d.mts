export declare function normalizeSearchText(text: string): string;
export declare function pinyinKey(text: string): string;
export declare const SEARCH_SCORE: { title: number; artist: number; pinyin: number; lyrics: number };
export declare function songQuery(text: string): { terms: string[]; pinyin: string };
export declare function includesTerm(forms: string[], term: string): boolean;

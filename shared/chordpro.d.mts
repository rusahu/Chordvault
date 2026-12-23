export declare function extractDirective(content: string, name: string): string | null;
export declare function parseBpm(value: string | null | undefined, min: number, max: number): number | null;

type Field<Directive extends string, Column extends string = Directive> = {
  readonly directive: Directive;
  readonly column: Column;
};
export declare const SONG_FIELDS: {
  title: Field<'title'>;
  artist: Field<'artist'>;
  bpm: Field<'tempo', 'bpm'>;
  youtubeUrl: Field<'x_youtube', 'youtube_url'>;
  tags: Field<'x_tags', 'tags'>;
  language: Field<'x_language', 'language'>;
  key: Field<'key'>;
};
export declare function readSongMetadata(content: string): Record<keyof typeof SONG_FIELDS, string | null>;

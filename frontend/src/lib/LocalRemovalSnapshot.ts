import { shallowEqual } from '@mantine/hooks';
import type { LocalSetlist, LocalSetlistEntry } from '../types';

/** Local entries have positions, not stable IDs. Compare the raw rows the user saw. */
export class LocalRemovalSnapshot {
  private readonly id: string;
  private readonly entries: readonly Readonly<LocalSetlistEntry>[];
  readonly index: number;

  constructor(setlist: LocalSetlist, index: number) {
    this.id = setlist.id;
    this.entries = setlist.entries.map(entry => ({ ...entry }));
    this.index = index;
  }

  matches(current: LocalSetlist): boolean {
    return current.id === this.id && Number.isInteger(this.index) && this.index >= 0 && this.index < this.entries.length &&
      current.entries.length === this.entries.length && this.entries.every((entry, i) => shallowEqual(entry, current.entries[i]));
  }
}

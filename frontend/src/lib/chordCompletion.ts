import { startCompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { Command } from '@codemirror/view';
import { ALL_KEYS, ALL_KEYS_MINOR } from './keys';
import { chordAt } from './chordTokens';
import { suggestChords } from './chordSuggestions';

const MAX_BOOST = 99;

function typedChordRange(context: CompletionContext) {
  const before = context.matchBefore(/\[[^\]\s[]*$/);
  if (!before) return null;
  const after = /^[^\]\s[]*/.exec(context.state.sliceDoc(context.pos, context.state.doc.lineAt(context.pos).to))![0];
  return { from: before.from + 1, to: context.pos + after.length };
}

/** Suggests chord names while the cursor is inside `[...]`, closed or not. */
export function chordCompletionSource(context: CompletionContext): CompletionResult | null {
  const token = context.explicit && chordAt(context.state, context.pos);
  const range = token && context.pos > token.from && context.pos < token.to
    ? { from: token.from + 1, to: token.to - 1 }
    : typedChordRange(context);
  if (!range) return null;
  const suggestions = suggestChords(context.state.doc.toString());
  const names = token && !suggestions.length ? [...ALL_KEYS, ...ALL_KEYS_MINOR] : suggestions;
  return {
    ...range,
    // Boost keeps the order (song chords first); CodeMirror would otherwise sort ties alphabetically.
    options: names.map((label, i) => ({ label, type: 'keyword', boost: Math.max(MAX_BOOST - i, -MAX_BOOST) })),
    // Change (an explicit request) shows every option, not only names matching the current one.
    filter: context.explicit ? false : undefined,
  };
}

/** Opens the chord list for the chord at the cursor, to replace it. */
export const startChordChange: Command = (view) => {
  const token = chordAt(view.state, view.state.selection.main.head);
  if (!token) return false;
  view.dispatch({ selection: { anchor: token.to - 1 } });
  return startCompletion(view);
};

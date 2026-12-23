import { useRef, useEffect, useState } from 'react';
import { useCallbackRef } from '@mantine/hooks';
import { useComputedColorScheme } from '@mantine/core';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
import { forEachDiagnostic } from '@codemirror/lint';
import { chordEditorExtensions, colorTheme } from '../lib/chordEditorExtensions';
import { chordAt, type ChordToken } from '../lib/chordTokens';
import { describeProblem } from '../lib/chordProblems';
import { useI18n } from '../context/I18nContext';
import { ChordBar } from './ChordBar';

interface CodeMirrorEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  onViewReady?: (view: EditorView | null) => void;
}

function problemAt(state: EditorState, pos: number): string | null {
  let message: string | null = null;
  forEachDiagnostic(state, (d, from, to) => { if (pos >= from && pos <= to) message = d.message; });
  return message;
}

export function CodeMirrorEditor({ value, onChange, placeholder, ariaLabel, autoFocus, onViewReady }: CodeMirrorEditorProps) {
  const dark = useComputedColorScheme('dark') === 'dark';
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [chord, setChord] = useState<ChordToken | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { tReplace } = useI18n();
  const translate = useCallbackRef(tReplace);
  const [theme] = useState(() => new Compartment());
  const reportChange = useCallbackRef(onChange);
  const reportView = useCallbackRef(onViewReady);
  const initial = useRef({ value, placeholder, ariaLabel, autoFocus });

  useEffect(() => {
    if (!containerRef.current) return;
    const { value: doc, placeholder: hint, ariaLabel: label, autoFocus: focus } = initial.current;

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        reportChange(update.state.doc.toString());
      }
      const head = update.state.selection.main.head;
      if (update.docChanged || update.selectionSet) setChord(chordAt(update.state, head));
      setProblem(problemAt(update.state, head));
    });

    const extensions = [...chordEditorExtensions((p) => describeProblem(p, translate)), theme.of([]), updateListener];
    if (hint) extensions.push(cmPlaceholder(hint));
    if (label) extensions.push(EditorView.contentAttributes.of({ 'aria-label': label }));

    const view = new EditorView({ state: EditorState.create({ doc, extensions }), parent: containerRef.current });
    viewRef.current = view;
    setView(view);
    setChord(chordAt(view.state, view.state.selection.main.head));
    if (focus) view.focus();
    reportView(view);

    return () => { view.destroy(); viewRef.current = null; setView(null); reportView(null); };
  }, [theme, reportChange, reportView, translate]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: theme.reconfigure(colorTheme(dark)) });
  }, [dark, theme]);

  // Sync external value changes (OCR import, initial load) into CodeMirror
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    // Skip if value matches what's already in the editor (avoids cursor jump on typing)
    if (value === currentDoc) return;
    view.dispatch({ changes: { from: 0, to: currentDoc.length, insert: value } });
  }, [value]);

  return (
    <>
      {view && <ChordBar view={view} chord={chord} problem={problem} />}
      <div ref={containerRef} className="cm-editor-container" />
    </>
  );
}

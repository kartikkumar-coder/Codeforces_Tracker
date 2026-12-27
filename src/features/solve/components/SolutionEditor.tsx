import { useEffect, useId, useRef, useState } from 'react';
import { basicSetup } from 'codemirror';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { oneDark } from '@codemirror/theme-one-dark';
import { loadSolutionSyntax } from '@/features/solve/model/solutionSyntax';

import type { SolutionLanguage } from '@/features/solve/model/solutionLanguage';

interface SolutionEditorProps {
  language: SolutionLanguage;
  value: string;
  onChange: (value: string) => void;
}

const editorTheme = EditorView.theme({
  '&': { minHeight: '28rem', height: '100%', backgroundColor: '#191c2b !important', color: '#e4e7f3' },
  '.cm-scroller': { fontFamily: "'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: '13px', lineHeight: '1.7' },
  '.cm-content': { minHeight: '28rem', padding: '1rem 0' },
  '.cm-gutters': { backgroundColor: '#191c2b !important', color: '#aeb8cc !important', border: 'none' },
  '.cm-activeLineGutter, .cm-activeLine': { backgroundColor: '#202334 !important' },
  '&.cm-focused': { outline: '2px solid rgb(var(--primary) / 0.55)', outlineOffset: '-2px' },
});

export function SolutionEditor({ language, value, onChange }: SolutionEditorProps) {
  const helpId = useId();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const initialValueRef = useRef(value);
  const [syntaxSlot] = useState(() => new Compartment());
  const [syntaxResult, setSyntaxResult] = useState<{ language: SolutionLanguage; failed: boolean } | null>(null);
  const [syntaxAttempt, setSyntaxAttempt] = useState(0);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!hostRef.current) return;
    const view = new EditorView({
      state: EditorState.create({
        doc: initialValueRef.current,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          syntaxSlot.of([]),
          oneDark,
          editorTheme,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'Solution code editor', 'aria-describedby': helpId, spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          }),
        ],
      }),
      parent: hostRef.current,
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [helpId, syntaxSlot]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let active = true;
    view.dispatch({ effects: syntaxSlot.reconfigure([]) });
    loadSolutionSyntax(language).then(extension => {
      if (!active || viewRef.current !== view) return;
      view.dispatch({ effects: syntaxSlot.reconfigure(extension) });
      setSyntaxResult({ language, failed: false });
    }).catch(() => {
      if (active) setSyntaxResult({ language, failed: true });
    });
    return () => { active = false; };
  }, [language, syntaxSlot, syntaxAttempt]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value]);

  return <div>
    <div ref={hostRef} className="solution-editor min-h-[28rem] overflow-hidden rounded-xl border border-[#34394f] bg-[#191c2b]" />
    <p id={helpId} className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">Press Esc, then Tab to move focus out of the editor.</p>
    {syntaxResult?.language === language && syntaxResult.failed && <p role="status" className="mt-1 text-xs">
      Syntax highlighting could not load. You can still edit.{' '}
      <button type="button" className="underline" onClick={() => {
        setSyntaxResult(null);
        setSyntaxAttempt(value => value + 1);
      }}>Retry highlighting</button>
      {syntaxAttempt > 0 && <> · Copy your code before <button type="button" className="underline"
        onClick={() => window.location.reload()}>reloading the page</button>.</>}
    </p>}
  </div>;
}

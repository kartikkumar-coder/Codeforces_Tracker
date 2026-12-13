import { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { python } from '@codemirror/lang-python';

export type SolutionLanguage = 'cpp17' | 'python3' | 'java17';

interface SolutionEditorProps {
  language: SolutionLanguage;
  value: string;
  onChange: (value: string) => void;
}

function languageExtension(language: SolutionLanguage) {
  if (language === 'python3') return python();
  if (language === 'java17') return java();
  return cpp();
}

const editorTheme = EditorView.theme({
  '&': { minHeight: '28rem', height: '100%', backgroundColor: 'rgb(var(--background))', color: 'rgb(var(--foreground))' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: '1.65' },
  '.cm-content': { minHeight: '28rem', padding: '1rem 0' },
  '.cm-gutters': { backgroundColor: 'rgb(var(--card))', color: 'rgb(var(--muted-foreground))', border: 'none' },
  '.cm-activeLineGutter, .cm-activeLine': { backgroundColor: 'rgb(var(--muted) / 0.5)' },
  '&.cm-focused': { outline: '2px solid rgb(var(--primary) / 0.55)', outlineOffset: '-2px' },
});

export function SolutionEditor({ language, value, onChange }: SolutionEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const initialValueRef = useRef(value);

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
          languageExtension(language),
          editorTheme,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'Solution code editor', spellcheck: 'false' }),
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
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value]);

  return <div ref={hostRef} className="min-h-[28rem] overflow-hidden rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--background))]" />;
}

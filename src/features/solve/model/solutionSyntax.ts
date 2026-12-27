import type { Extension } from '@codemirror/state';
import type { SolutionLanguage } from '@/features/solve/model/solutionLanguage';

/** Load only the syntax package selected in the editor. */
export async function loadSolutionSyntax(language: SolutionLanguage): Promise<Extension> {
  switch (language) {
    case 'python3': return (await import('@codemirror/lang-python')).python();
    case 'java17': return (await import('@codemirror/lang-java')).java();
    default: return (await import('@codemirror/lang-cpp')).cpp();
  }
}

import type { MasteryLevel } from '@/features/practice/model/mastery';

export interface StudyChapter {
  title: string;
  theory: readonly string[];
  steps: readonly string[];
  example: readonly string[];
  complexity: string;
  pitfalls: readonly string[];
  practice: string;
  code?: string;
}

export type StudyTrack = Readonly<Record<MasteryLevel, StudyChapter>>;
export type StudyTracks = Readonly<Record<string, StudyTrack>>;

export interface DeepDive {
  title: string;
  theory: readonly string[];
  example: readonly string[];
  takeaway: string;
}

export function deep(title: string, theory: readonly string[], example: readonly string[], takeaway: string): DeepDive {
  return { title, theory, example, takeaway };
}

export function chapter(
  title: string, theory: readonly string[], steps: readonly string[], example: readonly string[],
  complexity: string, pitfalls: readonly string[], practice: string, code?: string,
): StudyChapter {
  return { title, theory, steps, example, complexity, pitfalls, practice, code };
}

export function track(foundation: StudyChapter, developing: StudyChapter, proficient: StudyChapter, advanced: StudyChapter): StudyTrack {
  return { foundation, developing, proficient, advanced };
}

import { useState } from 'react';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import type { ProblemSortKey } from '@/components/problems/types';
import { Grid2X2, List, X } from 'lucide-react';
import { ProblemsShortcuts } from '@/components/ProblemsShortcuts';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { SkeletonCard, SkeletonTable, SkeletonChart } from '@/components/ui/Skeleton';
import { ProblemsFilters } from '@/components/problems/ProblemsFilters';
import { ProblemsTable } from '@/components/problems/ProblemsTable';
import { ProblemsCards } from '@/components/problems/ProblemsCards';
import { useProblemsExplorer } from '@/components/problems/useProblemsExplorer';
import type { CFProblemStats, CFSubmission } from '@/types';
import { requestNavigation } from '@/lib/navigation';
import type { Page } from '@/lib/navigation';

const SOLVING_PAGE = 'solving' as Page;
const DRAFT_STORAGE_KEY = 'cf-tracker-solution-drafts';
const SOLUTION_LANGUAGES = [
  { value: 'cpp17', label: 'C++17' },
  { value: 'python3', label: 'Python 3' },
  { value: 'java17', label: 'Java 17' },
] as const;

type SolutionLanguage = (typeof SOLUTION_LANGUAGES)[number]['value'];
type SolutionDrafts = Record<string, string>;

function isSolutionLanguage(value: string): value is SolutionLanguage {
  return SOLUTION_LANGUAGES.some((language) => language.value === value);
}

function getDraftKey(problemId: string, language: SolutionLanguage): string {
  return JSON.stringify([problemId, language]);
}

function loadDrafts(): SolutionDrafts {
  if (typeof window === 'undefined') return {};

  try {
    const storedDrafts = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!storedDrafts) return {};

    const parsedDrafts: unknown = JSON.parse(storedDrafts);
    if (!parsedDrafts || typeof parsedDrafts !== 'object' || Array.isArray(parsedDrafts)) return {};

    return Object.fromEntries(
      Object.entries(parsedDrafts).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    );
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof DOMException) return {};
    throw error;
  }
}

function saveDrafts(drafts: SolutionDrafts): boolean {
  if (typeof window === 'undefined') return false;

  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
    return true;
  } catch (error) {
    if (error instanceof DOMException) return false;
    throw error;
  }
}

interface ProblemsProps {
  submissions: CFSubmission[] | null;
  stats: CFProblemStats | null;
}

export function Problems({ submissions, stats }: ProblemsProps) {
  const compact = useCompactLayout();
  const [preferredView, setViewMode] = useState<'table' | 'cards' | null>(null);
  const viewMode = preferredView ?? (compact ? 'cards' : 'table');
  const [selectedProblemId, setSelectedProblemId] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<SolutionLanguage>('cpp17');
  const [drafts, setDrafts] = useState<SolutionDrafts>(loadDrafts);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const explorer = useProblemsExplorer(submissions, stats);
  const activeProblemId = explorer.rows.some((row) => row.key === selectedProblemId)
    ? selectedProblemId
    : (explorer.rows[0]?.key ?? '');
  const selectedProblem = explorer.rows.find((row) => row.key === activeProblemId)?.problem;
  const activeDraftKey = activeProblemId ? getDraftKey(activeProblemId, selectedLanguage) : '';
  const draft = activeDraftKey ? (drafts[activeDraftKey] ?? '') : '';

  const handleDraftChange = (code: string) => {
    if (!activeDraftKey) return;

    const nextDrafts = { ...drafts, [activeDraftKey]: code };
    setDrafts(nextDrafts);
    setDraftSaveFailed(!saveDrafts(nextDrafts));
  };

  if (!submissions || !stats) {
    return (
      <div className="space-y-6 animate-in stagger-1">
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonCard className="lg:col-span-2" padding="lg">
            <SkeletonTable rows={10} cols={6} />
          </SkeletonCard>
          <SkeletonCard padding="lg">
            <div className="space-y-6">
              <SkeletonChart height={250} />
              <SkeletonChart height={250} />
              <SkeletonChart height={250} />
            </div>
          </SkeletonCard>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <SkeletonCard padding="lg">
            <SkeletonChart height={280} />
          </SkeletonCard>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6 animate-in stagger-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[rgb(var(--muted-foreground))] mt-1">
              {explorer.rows.length} of {explorer.totalProblems} problems • {stats.solvedCount} solved
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                className={viewMode === 'table' ? 'bg-primary-500/10 border-primary-500/30' : ''}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewMode('cards')}
                aria-label="Card view"
                aria-pressed={viewMode === 'cards'}
                className={viewMode === 'cards' ? 'bg-primary-500/10 border-primary-500/30' : ''}
              >
                <Grid2X2 className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
            {explorer.hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={explorer.clearFilters}
                className="text-destructive hover:text-destructive"
              >
                <X className="w-4 h-4 mr-1" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => requestNavigation(SOLVING_PAGE)}
          >
            Solving analytics
          </Button>
        </div>

        <ProblemsFilters
          state={explorer.state}
          allTags={explorer.allTags}
          onSearchChange={explorer.setSearchQuery}
          onRatingChange={explorer.setSelectedRating}
          onVerdictChange={explorer.setSelectedVerdict}
          onTagsChange={explorer.setSelectedTags}
          onToggleTagDropdown={explorer.toggleTagDropdown}
        />

        <Card padding="lg">
          <CardHeader>
            <CardTitle>Solution draft</CardTitle>
          </CardHeader>
          <CardContent>
            {explorer.rows.length === 0 ? (
              <p className="text-sm text-[rgb(var(--muted-foreground))]">
                No problems are available to edit.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="solution-problem"
                      className="mb-1.5 block text-sm font-medium text-[rgb(var(--foreground))]"
                    >
                      Problem
                    </label>
                    <select
                      id="solution-problem"
                      value={activeProblemId}
                      onChange={(event) => setSelectedProblemId(event.target.value)}
                      className="input-field bg-[rgb(var(--background))]"
                    >
                      {explorer.rows.map((row) => (
                        <option key={row.key} value={row.key}>
                          {row.problem.contestId ?? 'Unknown contest'}{row.problem.index} - {row.problem.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="solution-language"
                      className="mb-1.5 block text-sm font-medium text-[rgb(var(--foreground))]"
                    >
                      Language
                    </label>
                    <select
                      id="solution-language"
                      value={selectedLanguage}
                      onChange={(event) => {
                        if (isSolutionLanguage(event.target.value)) {
                          setSelectedLanguage(event.target.value);
                        }
                      }}
                      className="input-field bg-[rgb(var(--background))]"
                    >
                      {SOLUTION_LANGUAGES.map((language) => (
                        <option key={language.value} value={language.value}>
                          {language.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedProblem && (
                  <div className="rounded-xl border border-[rgb(var(--card-border))]/50 bg-[rgb(var(--muted))]/30 px-4 py-3">
                    <p className="text-sm font-medium text-[rgb(var(--foreground))]">
                      Problem {selectedProblem.index}: {selectedProblem.name}
                    </p>
                    <p className="mt-1 font-mono text-xs text-[rgb(var(--muted-foreground))]">
                      {selectedProblem.contestId ?? 'Unknown contest'}{selectedProblem.index}
                    </p>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="solution-code"
                    className="mb-1.5 block text-sm font-medium text-[rgb(var(--foreground))]"
                  >
                    Solution code
                  </label>
                  <textarea
                    id="solution-code"
                    value={draft}
                    onChange={(event) => handleDraftChange(event.target.value)}
                    placeholder="Write your solution here..."
                    spellCheck={false}
                    className="input-field min-h-64 resize-y font-mono text-sm leading-6"
                  />
                  {draftSaveFailed ? (
                    <p role="alert" className="mt-1.5 text-xs text-[rgb(var(--destructive-text))]">
                      The draft could not be saved to this browser. Copy your code before leaving the page.
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-[rgb(var(--muted-foreground))]">
                      Drafts are saved automatically in this browser for each problem and language.
                    </p>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-6">
          <Card className="lg:col-span-1" padding="lg">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Results</CardTitle>
              {viewMode === 'cards' && (
                <div className="flex min-w-0 items-center gap-1.5">
                  <select
                    aria-label="Sort problems by"
                    className="input-field w-auto min-w-0 py-2"
                    value={explorer.sortConfig.key}
                    onChange={event => explorer.toggleSort(event.target.value as ProblemSortKey)}
                  >
                    <option value="name">Name</option>
                    <option value="rating">Rating</option>
                    <option value="submissions">Attempts</option>
                    <option value="acRate">AC rate</option>
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 px-3"
                    aria-label={explorer.sortConfig.direction === 'asc' ? 'Sort problems descending' : 'Sort problems ascending'}
                    onClick={() => explorer.toggleSort(explorer.sortConfig.key)}
                  >
                    {explorer.sortConfig.direction === 'asc' ? '↑' : '↓'}
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {viewMode === 'table' ? (
                <ProblemsTable rows={explorer.rows} onSort={explorer.toggleSort} />
              ) : (
                <ProblemsCards rows={explorer.rows} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <ProblemsShortcuts />
    </>
  );
}

import { ChevronDown, Filter, Search } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { Card } from '@/shared/components/ui/Card';
import type { ProblemStatusFilter } from '@/features/problems/components/explorerHistory';

export interface ProblemsFiltersState {
  readonly searchQuery: string;
  readonly selectedRating: string;
  readonly selectedVerdict: string;
  readonly selectedStatus: ProblemStatusFilter;
  readonly selectedTags: string[];
  readonly showTagDropdown: boolean;
}

export interface ProblemsFiltersProps {
  readonly state: ProblemsFiltersState;
  readonly allTags: string[];
  readonly onSearchChange: (value: string) => void;
  readonly onRatingChange: (value: string) => void;
  readonly onVerdictChange: (value: string) => void;
  readonly onStatusChange: (value: ProblemStatusFilter) => void;
  readonly onTagsChange: (tags: string[]) => void;
  readonly onToggleTagDropdown: () => void;
}

export function ProblemsFilters({
  state,
  allTags,
  onSearchChange,
  onRatingChange,
  onVerdictChange,
  onStatusChange,
  onTagsChange,
  onToggleTagDropdown,
}: ProblemsFiltersProps) {
  return (
    <Card padding="lg">
      <div className="grid gap-3 lg:grid-cols-[minmax(12rem,1fr)_auto] lg:items-start">
        <div className="relative flex min-w-0 items-center">
          <Search
            className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[rgb(var(--muted-foreground))]"
            aria-hidden="true"
          />
          <input
            type="text"
            maxLength={200}
            value={state.searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Name, ID, or tag"
            aria-label="Search problems"
            className="input-field pl-12 max-sm:py-2.5"
          />
        </div>

        <div className="grid min-w-0 grid-cols-2 items-start gap-2 sm:flex sm:flex-wrap">
          <select
            value={state.selectedRating}
            onChange={(event) => onRatingChange(event.target.value)}
            aria-label="Filter by problem rating"
            className="input-field min-w-0 bg-[rgb(var(--background))] max-sm:py-2.5 sm:w-auto"
          >
            <option value="all">All Ratings</option>
            <option value="800-1000">800-1000</option>
            <option value="1100-1300">1100-1300</option>
            <option value="1400-1600">1400-1600</option>
            <option value="1700-1900">1700-1900</option>
            <option value="2000-2200">2000-2200</option>
            <option value="2300-2500">2300-2500</option>
            <option value="2600-2900">2600-2900</option>
            <option value="3000-3500">3000+</option>
          </select>

          <select
            value={state.selectedVerdict}
            onChange={(event) => onVerdictChange(event.target.value)}
            aria-label="Filter by latest verdict"
            className="input-field min-w-0 bg-[rgb(var(--background))] max-sm:py-2.5 sm:w-auto"
          >
            <option value="all">All latest verdicts</option>
            <option value="OK">Accepted</option>
            <option value="WRONG_ANSWER">Wrong Answer</option>
            <option value="TIME_LIMIT_EXCEEDED">TLE</option>
            <option value="MEMORY_LIMIT_EXCEEDED">MLE</option>
            <option value="RUNTIME_ERROR">Runtime Error</option>
            <option value="COMPILATION_ERROR">Compilation Error</option>
          </select>

          <select value={state.selectedStatus} onChange={event => onStatusChange(event.target.value as ProblemStatusFilter)}
            aria-label="Filter by solved status" className="input-field min-w-0 bg-[rgb(var(--background))] max-sm:py-2.5 sm:w-auto">
            <option value="all">All solve statuses</option>
            <option value="solved">Ever solved</option>
            <option value="unsolved">No acceptance</option>
          </select>

          <div className="relative col-span-2">
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 gap-2"
              onClick={onToggleTagDropdown}
              aria-expanded={state.showTagDropdown}
            >
              <Filter className="w-4 h-4" aria-hidden="true" />
              Tags
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
              <span className="w-5 h-5 rounded-full bg-primary-500/20 text-primary-400 text-xs font-medium flex items-center justify-center">
                {state.selectedTags.length}
              </span>
            </Button>
            {state.showTagDropdown && (
              <div
                className="absolute inset-x-0 top-full z-20 mt-2 max-h-60 overflow-y-auto rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-2 shadow-xl sm:inset-x-auto sm:right-0 sm:w-64"
                onClick={(event) => event.stopPropagation()}
              >
                {allTags.map((tag) => (
                  <label
                    key={tag}
                    className="flex min-h-10 items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[rgb(var(--muted))] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={state.selectedTags.includes(tag)}
                      onChange={(event) =>
                        onTagsChange(
                          event.target.checked
                            ? [...state.selectedTags, tag]
                            : state.selectedTags.filter((entry) => entry !== tag)
                        )
                      }
                      className="w-4 h-4 rounded border-[rgb(var(--card-border))] text-primary-500 focus:ring-primary-500"
                    />
                    <span className="text-sm text-[rgb(var(--foreground))] truncate">{tag}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-[rgb(var(--muted-foreground))]">Solve status uses all loaded submissions. The verdict filter uses the latest submission. Selected tags match any tag.</p>
    </Card>
  );
}

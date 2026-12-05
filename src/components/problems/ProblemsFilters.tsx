import { ChevronDown, Filter, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

export interface ProblemsFiltersState {
  readonly searchQuery: string;
  readonly selectedRating: string;
  readonly selectedVerdict: string;
  readonly selectedTags: string[];
  readonly showTagDropdown: boolean;
}

export interface ProblemsFiltersProps {
  readonly state: ProblemsFiltersState;
  readonly allTags: string[];
  readonly onSearchChange: (value: string) => void;
  readonly onRatingChange: (value: string) => void;
  readonly onVerdictChange: (value: string) => void;
  readonly onTagsChange: (tags: string[]) => void;
  readonly onToggleTagDropdown: () => void;
}

export function ProblemsFilters({
  state,
  allTags,
  onSearchChange,
  onRatingChange,
  onVerdictChange,
  onTagsChange,
  onToggleTagDropdown,
}: ProblemsFiltersProps) {
  return (
    <Card padding="lg">
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex items-center flex-1 max-w-md">
          <Search
            className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[rgb(var(--muted-foreground))]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={state.searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search problems by name, ID, or tag..."
            aria-label="Search problems"
            className="input-field pl-12"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={state.selectedRating}
            onChange={(event) => onRatingChange(event.target.value)}
            aria-label="Filter by problem rating"
            className="input-field w-auto min-w-[140px] bg-[rgb(var(--background))]"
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
            aria-label="Filter by verdict"
            className="input-field w-auto min-w-[160px] bg-[rgb(var(--background))]"
          >
            <option value="all">All Verdicts</option>
            <option value="OK">Accepted</option>
            <option value="WRONG_ANSWER">Wrong Answer</option>
            <option value="TIME_LIMIT_EXCEEDED">TLE</option>
            <option value="MEMORY_LIMIT_EXCEEDED">MLE</option>
            <option value="RUNTIME_ERROR">Runtime Error</option>
            <option value="COMPILATION_ERROR">Compilation Error</option>
          </select>

          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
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
                className="absolute bottom-full left-0 mb-2 w-64 glass-strong rounded-xl shadow-xl border border-[rgb(var(--card-border))] p-2 max-h-60 overflow-auto z-10"
                onClick={(event) => event.stopPropagation()}
              >
                {allTags.map((tag) => (
                  <label
                    key={tag}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[rgb(var(--muted))] cursor-pointer"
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
    </Card>
  );
}

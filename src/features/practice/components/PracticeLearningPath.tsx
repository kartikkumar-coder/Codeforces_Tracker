import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AsyncErrorBoundary } from '@/shared/components/errors/AsyncErrorBoundary';
import { focusPracticeSection } from '@/features/practice/components/revealPracticeSection';
import { CheckCircle2, ChevronRight, Lightbulb, Play, Route } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { TopicProblemBank } from '@/features/practice/components/TopicProblemBank';
import { TopicMasteryPanel } from '@/features/practice/components/TopicMasteryPanel';
import { TrainingDashboard } from '@/features/practice/components/TrainingDashboard';
import { PracticeHome } from '@/features/practice/components/PracticeHome';
import { ReturnPracticePanel } from '@/features/practice/components/ReturnPracticePanel';
import { FirstSessionMeasurement } from '@/features/practice/components/FirstSessionMeasurement';
import { useFirstSessionMeasurement } from '@/features/practice/model/useFirstSessionMeasurement';
import { PracticeExperiment } from '@/features/practice/components/PracticeExperiment';
import { usePracticeExperiment } from '@/features/practice/model/usePracticeExperiment';
import { DeferredPracticeSection } from '@/features/practice/components/DeferredPracticeSection';
import { UpcomingOpportunityDeadlines } from '@/features/practice/components/UpcomingOpportunityDeadlines';
import { buildDailyPlan, syncAcceptedReviews, suggestionReason } from '@/features/practice/model/dailyTraining';
import { completionContinuation } from '@/features/practice/model/returnPractice';
import { fetchTopicCatalog } from '@/features/practice/model/topicCatalog';
import { createReview, gradeReview, reviewKey, updateReviewSchedule, type ReviewGrade, type ReviewProblem, type ReviewSource, type ReviewScheduleAction } from '@/features/practice/model/reviewScheduler';
import { recordReview } from '@/features/practice/model/reviewHistory';
import { localDay, mergeTrainingProgress, readTrainingState, trainingStorageKey, type MistakeEntry } from '@/features/practice/model/trainingStore';
import { useTrainingState } from '@/features/practice/model/useTrainingState';
import { useLearningPreferences } from '@/features/practice/model/useLearningPreferences';
import { useAdaptivePreference } from '@/features/practice/model/useAdaptivePreference';
import { usePracticeTaskMeasurement } from '@/features/practice/model/usePracticeTaskMeasurement';
import { getAdaptiveRecommendation, type AdaptiveRecommendation } from '@/features/practice/model/adaptiveTraining';
import { isTrainingSyncOff, useTrainingSync } from '@/features/practice/model/useTrainingSync';
import { normalizeBackupProfile, parseTrainingBackup, previewTrainingBackup, type TrainingBackup } from '@/features/practice/model/trainingBackup';
import { pathGoal, useLearningGoal } from '@/features/practice/model/learningGoal';
import { getGoalLearningPath } from '@/features/practice/model/goalLearningPath';
import type { TrainingSyncSnapshot } from '@/features/practice/model/useTrainingSync';
import {
  applyPracticeSync, hasSyncApplyJournal, isPracticeSyncLocalCurrent, onSyncApplyRecovery, recoverSyncApply, syncApplyJournalKey,
} from '@/features/practice/model/practiceSyncApply';
import { notifyPracticeTargetsChanged } from '@/features/practice/model/usePracticeTargets';
import { readJournalDraft, writeJournalDraft } from '@/features/practice/model/journalDraft';
import { clearReflectionHandoff, readReflectionHandoff } from '@/features/solve/model/solveGuidance';
import { MASTERY_LEVELS, masteryBand, masteryRatingOptions, masteryTarget, milestoneRankLabel, studyKey, type MasteryLevel } from '@/features/practice/model/mastery';
import { PRACTICE_TOPICS, type PracticeTopic } from '@/features/practice/model/curriculum';
import { updateTopicRequest } from '@/features/practice/model/topicRequest';
import {
  chooseNextTopic, getAvailableTopicIds, getLearningProblems, getTopicMastery, getTopicProgress, indexTopicSubmissions, latestTopicAcceptance, topicSelfReportDates, learningStorageKey, mergeLearningPreferences,
  readLearningPreferences, topicTarget,
  type TopicProgress,
} from '@/features/practice/model/learning';
import { requestSolveNavigation, solvePath } from '@/app/navigation';
import type { CFProblem, CFSubmission } from '@/shared/types';

interface PracticeLearningPathProps {
  initialTopic?: string | null;
  initialLevel?: MasteryLevel | null;
  accountId: string | null;
  handle: string;
  hasProfile: boolean;
  target: number;
  customTarget: boolean;
  onTargetChange: (target: number | null) => void;
  problems: readonly CFProblem[];
  problemsLoading: boolean;
  problemsFailed: boolean;
  problemsStale?: boolean;
  problemsFetching?: boolean;
  problemError?: string | null;
  onRetryProblems?: () => Promise<boolean>;
  submissions: readonly CFSubmission[] | null;
  submissionsLoading: boolean;
  onRetryHistory?: () => void;
  onRefreshHistory?: () => Promise<boolean>;
  historyStale?: boolean;
  canLoadOlder?: boolean;
  queued: readonly (Pick<CFProblem, 'contestId' | 'index'> & { solved?: boolean })[];
  onSave: (problem: CFProblem) => void;
  saving: boolean;
  topicScoped?: boolean;
  catalogTopicId?: string | null;
  catalogLevelId?: MasteryLevel | null;
  reviewProblems?: readonly CFProblem[];
  reviewCatalogError?: boolean;
  onRetryReviewCatalog?: () => void;
  onTopicNeeded?: (topicId: string, level: MasteryLevel, fullTopic: boolean) => void;
  onRequestFullBank?: () => void;
  fullBankFailed?: boolean;
  onRetryFullBank?: () => void;
}

const stages = [...new Set(PRACTICE_TOPICS.map(topic => topic.stage))];
const EMPTY_PROBLEMS: readonly CFProblem[] = [];
const CheckpointReviewQueue = lazy(() => import('@/features/practice/components/CheckpointReviewQueue'));
const TransferQueue = lazy(() => import('@/features/practice/components/TransferQueue'));
const ContestPreparation = lazy(() => import('@/features/practice/components/ContestPreparation').then(m => ({ default: m.ContestPreparation })));
const OpportunityPlanner = lazy(() => import('@/features/practice/components/OpportunityPlanner').then(m => ({ default: m.OpportunityPlanner })));
const ProgressInsightsPanel = lazy(() => import('@/features/practice/components/ProgressInsights').then(m => ({ default: m.ProgressInsightsPanel })));
const TrainingSyncPanel = lazy(() => import('@/features/practice/components/TrainingSyncPanel').then(m => ({ default: m.TrainingSyncPanel })));
const TrainingBackupPanel = lazy(() => import('@/features/practice/components/TrainingBackupPanel').then(m => ({ default: m.TrainingBackupPanel })));
const GoalPathPanel = lazy(() => import('@/features/practice/components/GoalPathPanel').then(m => ({ default: m.GoalPathPanel })));
const loadWeeklyDashboard = () => import('@/features/practice/components/WeeklyDashboard').then(m => ({ default: m.WeeklyDashboard }));
const loadTrainingJournal = () => import('@/features/practice/components/TrainingJournal').then(m => ({ default: m.TrainingJournal }));
const TOOL_SECTIONS = new Set(['opportunity-planner-title', 'contest-preparation-title', 'goal-path-title',
  'training-sync-heading', 'training-backup-title', 'opportunity-backup-title']);

function FocusOpenedTool() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (TOOL_SECTIONS.has(id) && focusPracticeSection(id)) {
      document.getElementById(id)?.scrollIntoView?.({ block: 'start' });
    }
  }, []);
  return null;
}


function ProblemDifficulty({ topic, level, target, levelTarget, customTarget, adaptive, recommendation, savedTarget, onModeChange }: {
  topic: PracticeTopic; level: MasteryLevel; target: number; levelTarget: number;
  customTarget: boolean; adaptive: boolean; recommendation: AdaptiveRecommendation; savedTarget: number | null;
  onModeChange: (mode: 'auto' | 'adaptive' | number) => void;
}) {
  const ratingOptions = masteryRatingOptions(topic, level, levelTarget);
  return (
    <details className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
      <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Adjust problem difficulty</summary>
      <p className="mt-2 text-[rgb(var(--muted-foreground))]">
        Problems are ordered near {levelTarget.toLocaleString()} for this level. Automatic difficulty uses your profile
        and the topic. Adaptive difficulty uses recent results. Other levels use the nearest rating in their range.
      </p>
      <label htmlFor="practice-target" className="mt-3 block font-medium text-[rgb(var(--foreground))]">Preferred problem rating</label>
      <select id="practice-target" value={customTarget ? String(levelTarget) : adaptive ? 'adaptive' : 'auto'}
        onChange={event => onModeChange(event.target.value === 'auto' || event.target.value === 'adaptive'
          ? event.target.value : event.target.value === 'restore' ? savedTarget! : Number(event.target.value))}
        className="mt-1 min-h-11 w-full max-w-xs rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-base text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
        <option value="auto">Automatic</option>
        <option value="adaptive">Adaptive</option>
        {adaptive && savedTarget !== null && <option value="restore">Restore saved target ({savedTarget.toLocaleString()})</option>}
        {ratingOptions.map(value => <option key={value} value={value}>{value.toLocaleString()}</option>)}
      </select>
      {customTarget && target !== levelTarget && <div className="mt-2 text-[rgb(var(--muted-foreground))]">
        <p>Your saved preference is {target.toLocaleString()}. This level uses {levelTarget.toLocaleString()} within its rating range.</p>
        <button type="button" onClick={() => onModeChange(levelTarget)}
          className="mt-1 min-h-11 text-[rgb(var(--primary))] underline">
          Save {levelTarget.toLocaleString()} as preference
        </button>
      </div>}
      {adaptive && <p className="mt-2 text-[rgb(var(--muted-foreground))]" role="status">
        Suggested target {recommendation.target.toLocaleString()} · {recommendation.confidence} confidence. {recommendation.reason}
      </p>}
    </details>
  );
}

function openProblem(event: MouseEvent<HTMLAnchorElement>, contestId: number, index: string, topicId: string, level: MasteryLevel) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  requestSolveNavigation(contestId, index, topicId, undefined, level);
}

function sameEntry(a: MistakeEntry | undefined, b: MistakeEntry | null): boolean {
  if (!a || !b) return !a && !b;
  const fields = (entry: MistakeEntry) => [entry.id, entry.topicId, entry.problem?.contestId, entry.problem?.index,
    entry.problem?.name, entry.problem?.rating, entry.category, entry.note, entry.resolved, entry.createdAt, entry.updatedAt];
  return JSON.stringify(fields(a)) === JSON.stringify(fields(b));
}

function journalId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function PracticeLearningPath(props: PracticeLearningPathProps) {
  const key = learningStorageKey(props.accountId, props.handle);
  return <SyncRecoveryBoundary key={key} storageKey={key} {...props} />;
}

function SyncRecoveryBoundary(props: PracticeLearningPathProps & { storageKey: string }) {
  const trainingKey = trainingStorageKey(props.accountId, props.handle);
  const [blocked, setBlocked] = useState(() => hasSyncApplyJournal(trainingKey));
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  useEffect(() => {
    const check = () => setBlocked(hasSyncApplyJournal(trainingKey));
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === syncApplyJournalKey(trainingKey)) check();
    };
    const unsubscribe = onSyncApplyRecovery(check);
    window.addEventListener('storage', onStorage);
    return () => { unsubscribe(); window.removeEventListener('storage', onStorage); };
  }, [trainingKey]);
  if (blocked) return <section role="alert" className="space-y-3 rounded-xl border p-4">
    <h2 className="font-semibold">Practice storage recovery required</h2>
    <p>A previous sync stopped while applying data to this browser. Recover the previous local copy before syncing again.</p>
    <button type="button" className="underline" onClick={() => {
      if (recoverSyncApply(trainingKey)) { setBlocked(false); setRecoveryFailed(false); }
      else setRecoveryFailed(true);
    }}>Recover local copy</button>
    {recoveryFailed && <p>Recovery could not finish safely. Close other Practice tabs and retry after 30 seconds. If it persists, contact support.</p>}
    <a className="underline" href="/support">Get help with storage recovery</a>
  </section>;
  return <LearningPath {...props} />;
}

function LearningPath({
  storageKey, initialTopic = null, initialLevel = null, target, customTarget, onTargetChange, problems: providedProblems, problemsLoading: providedLoading, problemsFailed,
  problemsStale = false, problemsFetching = false, problemError, onRetryProblems, submissions,
  submissionsLoading, onRetryHistory, onRefreshHistory, historyStale = false, canLoadOlder = false, queued, onSave, saving, accountId, handle, hasProfile,
  topicScoped = false, catalogTopicId, catalogLevelId = null, reviewProblems, reviewCatalogError = false, onRetryReviewCatalog, onTopicNeeded, onRequestFullBank, fullBankFailed = false, onRetryFullBank,
}: PracticeLearningPathProps & { storageKey: string }) {
  const { preferences, setPreferences, error: preferenceError, retry: retryPreferences } = useLearningPreferences(storageKey, initialTopic);
  const trainingKey = trainingStorageKey(accountId, handle);
  const training = useTrainingState(trainingKey);
  const updateTraining = training.update;
  const goals = useLearningGoal(trainingKey + ':goals-v1');
  const [now, setNow] = useState(() => Date.now());
  const [initialDraft] = useState(() => readJournalDraft(trainingKey));
  const [draft, setDraft] = useState<MistakeEntry | null>(initialDraft?.entry ?? null);
  const [reflection, setReflection] = useState(() => readReflectionHandoff(accountId, handle));
  const [reflectionError, setReflectionError] = useState<string | null>(null);
  const adaptivePreference = useAdaptivePreference(trainingKey + ':adaptive-v1');
  const updateAdaptivePreference = adaptivePreference.update;
  const adaptive = adaptivePreference.preference.enabled && !customTarget;
  const applySync = useCallback((snapshot: TrainingSyncSnapshot, previous: TrainingSyncSnapshot) => {
    if (!accountId || draft || training.dirty || training.error || goals.error || adaptivePreference.error) return false;
    if (!applyPracticeSync(accountId, handle, snapshot, previous)) return false;
    training.reload();
    goals.reload();
    adaptivePreference.reload();
    notifyPracticeTargetsChanged();
    return true;
  }, [accountId, handle, draft, training, goals, adaptivePreference]);
  const sync = useTrainingSync({
    accountId, handle, state: training.state,
    target: customTarget ? target : adaptive ? adaptivePreference.preference.manualTarget : null,
    adaptive, goal: goals.goal, onApply: applySync,
    isLocalCurrent: snapshot => !!accountId && isPracticeSyncLocalCurrent(accountId, handle, snapshot),
    paused: training.dirty || !!training.error || !!goals.error || !!adaptivePreference.error,
  });
  const restoreTraining = (backup: TrainingBackup, baseline: string): { ok: boolean; message: string } => {
    if (draft || training.dirty || training.error) return { ok: false, message: 'Finish the journal draft and resolve browser storage before merging.' };
    if (sync.enabled || sync.status === 'loading' || sync.status === 'saving' || !isTrainingSyncOff(accountId, handle)) {
      return { ok: false, message: 'Disable training sync before merging a local backup.' };
    }
    const profile = normalizeBackupProfile({ accountId, handle });
    const validated = parseTrainingBackup(JSON.stringify(backup), { accountId, handle });
    if (!profile || validated.error !== null) return { ok: false, message: validated.error ?? 'The current profile could not be identified safely.' };
    let failure: string | null = null;
    let changed = false;
    const saved = training.update(current => {
      if (JSON.stringify(current) !== baseline) { failure = 'Training changed. Review the updated preview before merging.'; return current; }
      const preview = previewTrainingBackup(current, validated.value);
      if (preview.error !== null) { failure = preview.error; return current; }
      const summary = preview.value.summary;
      changed = summary.cardsAdded + summary.journalAdded + summary.reviewsAdded > 0;
      return changed ? preview.value.merged : current;
    }, true);
    if (failure) return { ok: false, message: failure };
    if (!saved) return { ok: false, message: 'The merge could not be saved. Resolve browser storage and review the preview again.' };
    return { ok: true, message: changed ? 'Training records merged locally. Your plan and settings were kept.' : 'No new records were added.' };
  };
  const changeDifficulty = (mode: 'auto' | 'adaptive' | number) => {
    if (mode === 'adaptive') {
      if (!adaptivePreference.update({ enabled: true, manualTarget: customTarget ? target : adaptivePreference.preference.manualTarget })) return;
      onTargetChange(null);
    } else {
      if (!adaptivePreference.update({ enabled: false, manualTarget: null })) return;
      onTargetChange(mode === 'auto' ? null : mode);
    }
  };
  const draftBaseline = useRef<MistakeEntry | null>(initialDraft?.baseline ?? null);
  const [journalError, setJournalError] = useState<string | null>(null);
  const [trainingFeedback, setTrainingFeedback] = useState('');
  const [practiceFeedback, setPracticeFeedback] = useState<{ source: 'recommendation' | 'bank'; message: string } | null>(null);
  const [trainingImported, setTrainingImported] = useState(false);
  const initialPracticeRequest = Boolean(initialTopic && window.location.hash === '#practice-topic-problems');
  const focusPractice = useRef(initialPracticeRequest);
  const focusLesson = useRef(Boolean(initialTopic && !window.location.hash));
  const lessonHeading = useRef<HTMLHeadingElement>(null);
  const [guestImported, setGuestImported] = useState(false);
  const [toolsOpened, setToolsOpened] = useState(false);
  const toolsDetails = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (toolsOpened && goals.goal && topicScoped) onRequestFullBank?.();
  }, [toolsOpened, goals.goal, topicScoped, onRequestFullBank]);
  useEffect(() => {
    const reveal = () => {
      const id = window.location.hash.slice(1);
      if (!TOOL_SECTIONS.has(id)) return;
      if (toolsDetails.current) toolsDetails.current.open = true;
      setToolsOpened(true);
      if (focusPracticeSection(id)) document.getElementById(id)?.scrollIntoView?.({ block: 'start' });
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    window.addEventListener('popstate', reveal);
    return () => {
      window.removeEventListener('hashchange', reveal);
      window.removeEventListener('popstate', reveal);
    };
  }, []);
  const [levelChoice, setLevelChoice] = useState<{ topicId: string; level: MasteryLevel } | null>(
    () => initialTopic && initialLevel ? { topicId: initialTopic, level: initialLevel } : null);
  const guestPreferences = useMemo(() => hasProfile ? readLearningPreferences(learningStorageKey(null, '')) : null, [hasProfile]);
  const hasGuestProgress = guestPreferences && (guestPreferences.selectedTopic !== null
    || guestPreferences.read.length > 0 || guestPreferences.skipped.length > 0 || guestPreferences.practiced.length > 0
    || (guestPreferences.studied?.length ?? 0) > 0);
  const practiceHeading = useRef<HTMLHeadingElement>(null);
  const retryProblemButton = useRef<HTMLButtonElement>(null);
  const retryProblemFocus = useRef(false);
  const [problemRetryResult, setProblemRetryResult] = useState<'success' | 'failure' | null>(null);
  useEffect(() => {
    if (!retryProblemFocus.current || !problemRetryResult || problemsFetching) return;
    retryProblemFocus.current = false;
    if (problemRetryResult === 'success') practiceHeading.current?.focus();
    else (retryProblemButton.current ?? practiceHeading.current)?.focus();
  }, [problemRetryResult, problemsFetching]);
  const retryProblems = async () => {
    if (!onRetryProblems || problemsFetching) return;
    retryProblemFocus.current = true;
    setProblemRetryResult(null);
    try { setProblemRetryResult(await onRetryProblems() ? 'success' : 'failure'); }
    catch { setProblemRetryResult('failure'); }
  };
  const topicEvidence = useMemo(() => indexTopicSubmissions(submissions ?? []), [submissions]);
  const masteries = useMemo(() => new Map(PRACTICE_TOPICS.map(topic => [topic.id,
    getTopicMastery(topic, topicEvidence.get(topic.id) ?? [], preferences.practiced)])), [topicEvidence, preferences.practiced]);
  const availableTopicIds = useMemo(() => {
    if (topicScoped || providedLoading || problemsFailed) return undefined;
    return getAvailableTopicIds(providedProblems, submissions ?? [], preferences.practiced, masteries);
  }, [topicScoped, providedProblems, providedLoading, problemsFailed, masteries, submissions, preferences.practiced]);
  const progress = useMemo(() => getTopicProgress(submissions ?? [], target, preferences.practiced, customTarget, topicEvidence)
    .map(item => ({ ...item, complete: masteries.get(item.topic.id)?.completedLevels === 4 })),
  [submissions, target, preferences.practiced, customTarget, masteries, topicEvidence]);
  const recommended = useMemo(() => {
    if (goals.goal) {
      const steps = getGoalLearningPath({ goal: pathGoal(goals.goal), masteries, diagnostic: goals.diagnostic,
        availableTopicIds, skipped: preferences.skipped });
      const next = steps.find(step => step.ready && step.available) ?? steps.find(step => step.ready);
      if (next) return progress.find(item => item.topic.id === next.topicId);
    }
    return chooseNextTopic(progress, preferences.skipped, masteries);
  }, [goals.goal, goals.diagnostic, masteries, availableTopicIds, progress, preferences.skipped]);
  const selected = progress.find(item => item.topic.id === preferences.selectedTopic) ?? recommended ?? progress[0];
  const topic = selected.topic;

  const mastery = masteries.get(topic.id)!;
  const level = levelChoice?.topicId === topic.id ? levelChoice.level : mastery.nextLevel;
  // Review follow-ups can use other levels, so request the full topic separately.
  const needsFullTopic = training.state.cards.length > 0;
  const catalogMatches = !topicScoped || (catalogTopicId === topic.id && catalogLevelId === level);
  const problems = catalogMatches ? providedProblems : EMPTY_PROBLEMS;
  const problemsLoading = !catalogMatches || providedLoading;
  useEffect(() => { if (topicScoped) onTopicNeeded?.(topic.id, level, needsFullTopic); }, [topicScoped, onTopicNeeded, topic.id, level, needsFullTopic]);
  const adaptiveRecommendation = useMemo(() => getAdaptiveRecommendation({
    topic, baseline: adaptivePreference.preference.manualTarget ?? target, submissions: submissions ?? [],
    records: preferences.practiced, cards: training.state.cards, now,
  }), [topic, adaptivePreference.preference.manualTarget, target, submissions, preferences.practiced, training.state.cards, now]);
  const planTarget = adaptive ? adaptiveRecommendation.target : target;
  const effectiveTarget = topicTarget(topic, planTarget, customTarget || adaptive);
  const levelTarget = masteryTarget(topic, level, effectiveTarget);
  const levelProblems = useMemo(() => problems.filter(problem => problem.rating !== undefined
    && masteryBand(topic, problem.rating) === level), [problems, topic, level]);
  const suggestions = useMemo(
    () => getLearningProblems(topic, levelTarget, levelProblems, submissions ?? [], queued, preferences.practiced, true, true),
    [topic, levelTarget, levelProblems, submissions, queued, preferences.practiced]
  );
  const dailySuggestions = useMemo(
    () => getLearningProblems(topic, levelTarget, levelProblems, submissions ?? [], queued, preferences.practiced, true),
    [topic, levelTarget, levelProblems, submissions, queued, preferences.practiced]
  );
  const previewPlan = useMemo(() => buildDailyPlan({ topicId: topic.id, level, target: planTarget, suggestionTarget: levelTarget, minutes: training.state.minutes,
    now, suggestions: dailySuggestions, cards: training.state.cards }),
  [topic.id, level, planTarget, levelTarget, training.state.minutes, training.state.cards, now, dailySuggestions]);
  const activePlan = training.state.plan?.date === localDay(now) ? training.state.plan : null;
  const plan = activePlan ?? previewPlan;
  const automatic = useMemo(() => activePlan ? plan.tasks.filter(task => {
    if (task.kind === 'study') return preferences.studied?.includes(studyKey(task.topicId, task.level));
    if (!task.problem) return false;
    const key = reviewKey(task.problem);
    if (task.kind === 'review') return training.state.cards.some(card => reviewKey(card.problem) === key
      && card.lastReviewedAt !== null && card.lastReviewedAt >= plan.createdAt);
    return preferences.practiced.some(record => record.topicId === task.topicId && reviewKey(record) === key)
      || (submissions ?? []).some(submission => submission.verdict === 'OK'
        && reviewKey({ contestId: submission.contestId ?? submission.problem.contestId ?? 0, index: submission.problem.index }) === key);
  }).map(task => task.id) : [], [activePlan, plan, preferences.studied, preferences.practiced, training.state.cards, submissions]);
  const completedTasks = useMemo(() => activePlan ? [...new Set([...plan.done, ...automatic])] : [], [activePlan, plan, automatic]);
  // The saved plan can belong to a different topic from the one currently
  // selected. Its continuation must use that topic's catalog.
  const continuationTopic = activePlan && topicScoped && (activePlan.topicId !== topic.id || activePlan.level !== level)
    ? PRACTICE_TOPICS.find(item => item.id === activePlan.topicId) : undefined;
  const continuationCatalog = useQuery({
    queryKey: ['practice-topic-catalog', continuationTopic?.id, activePlan?.level],
    queryFn: ({ signal }) => fetchTopicCatalog(continuationTopic!, signal, activePlan!.level),
    enabled: !!continuationTopic && !!activePlan && activePlan.tasks.every(task => completedTasks.includes(task.id)),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const continuationProblems = continuationTopic ? continuationCatalog.data?.problems ?? EMPTY_PROBLEMS : problems;
  const continuationUnavailable = (continuationTopic
    ? continuationCatalog.isPending || continuationCatalog.isError || !!continuationCatalog.data?.stale
    : problemsLoading || problemsFailed || problemsStale) || submissionsLoading
    || (hasProfile && (submissions === null || historyStale));
  const continuation = useMemo(() => activePlan && !continuationUnavailable
    ? completionContinuation(activePlan, completedTasks, continuationProblems, submissions ?? [], queued, preferences.practiced) : null,
  [activePlan, continuationUnavailable, completedTasks, continuationProblems, submissions, queued, preferences.practiced]);
  const measurementEligible = accountId === null && !handle && !hasProfile;
  const measurement = useFirstSessionMeasurement(measurementEligible, activePlan?.createdAt ?? null,
    !!activePlan && activePlan.tasks.length > 0 && activePlan.tasks.every(task => completedTasks.includes(task.id)));
  const experiment = usePracticeExperiment(measurementEligible, activePlan?.createdAt ?? null,
    !!activePlan && activePlan.tasks.length > 0 && activePlan.tasks.every(task => completedTasks.includes(task.id)));
  const canStartFull = !problemsLoading && !problemsFailed && !submissionsLoading && dailySuggestions.length > 0;
  usePracticeTaskMeasurement(activePlan ? 'skip' : problemsLoading || submissionsLoading ? 'pending'
    : canStartFull ? 'ready' : 'unavailable');
  const lessonOnlyAvailable = !activePlan && !problemsLoading && !submissionsLoading && (problemsFailed || !dailySuggestions.length);
  const canUpgrade = !!activePlan && canStartFull && !activePlan.tasks.some(task => task.kind === 'practice' || task.kind === 'stretch');
  const planChanged = !!activePlan && (plan.topicId !== topic.id || plan.level !== level || plan.target !== planTarget
    || (plan.effectiveTarget ?? masteryTarget(topic, plan.level, plan.target)) !== levelTarget || plan.minutes !== training.state.minutes);
  const guestTraining = useMemo(() => hasProfile ? readTrainingState(trainingStorageKey(null, '')) : null, [hasProfile]);
  const hasGuestTraining = !!guestTraining && (guestTraining.state.cards.length > 0 || guestTraining.state.journal.length > 0
    || !!guestTraining.state.reviewHistory);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 60_000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', tick); };
  }, []);
  useEffect(() => {
    if (submissions && !submissionsLoading && submissions.length) {
      updateTraining(current => syncAcceptedReviews(current, submissions, topic.id, now));
    }
  }, [submissions, submissionsLoading, topic.id, now, updateTraining]);
  useEffect(() => {
    writeJournalDraft(trainingKey, draft ? { entry: draft, baseline: draftBaseline.current } : null);
  }, [trainingKey, draft]);
  useEffect(() => {
    if (focusPractice.current) {
      focusPractice.current = false;
      practiceHeading.current?.focus();
      practiceHeading.current?.scrollIntoView?.({ block: 'start' });
    } else if (focusLesson.current) {
      focusLesson.current = false;
      lessonHeading.current?.focus();
      lessonHeading.current?.scrollIntoView?.({ block: 'start' });
    }
  });
  const completed = progress.filter(item => item.complete).length;
  const skipped = preferences.skipped.includes(topic.id);
  const reviewKeys = useMemo(() => new Set(training.state.cards.map(card => reviewKey(card.problem))), [training.state.cards]);

  const selectTopic = (id: string | null) => {
    setPracticeFeedback(null);
    updateTopicRequest(id, null);
    setLevelChoice(null);
    setPreferences(current => ({ ...current, selectedTopic: id }));
  };
  const studyMark = studyKey(topic.id, level);
  const toggleStudied = () => {
    const wasStudied = (preferences.studied ?? []).includes(studyMark);
    return setPreferences(current => {
      const studied = (current.studied ?? []).filter(key => key !== studyMark);
      return { ...current, studied: wasStudied ? studied : [...studied, studyMark] };
    });
  };
  const toggleSkipped = () => {
    updateTopicRequest(null);
    setPreferences(current => ({
      ...current,
      selectedTopic: null,
      skipped: skipped ? current.skipped.filter(id => id !== topic.id) : [...new Set([...current.skipped, topic.id])],
    }));
  };
  const recordPractice = (problem: CFProblem & { contestId: number; rating: number }) => {
    const recordedAt = Date.now();
    return setPreferences(current => ({
    ...current,
    selectedTopic: topic.id,
    practiced: [...current.practiced.filter(record => !(record.topicId === topic.id
      && record.contestId === problem.contestId && record.index === problem.index)),
    { topicId: topic.id, contestId: problem.contestId, index: problem.index, name: problem.name, rating: problem.rating, recordedAt }],
    }));
  };
  const undoPractice = (contestId: number, index: string) => {
    setPreferences(current => ({ ...current,
      practiced: current.practiced.filter(record => !(record.topicId === topic.id && record.contestId === contestId && record.index === index)),
    }));
    const key = reviewKey({ contestId, index });
    updateTraining(current => ({ ...current, cards: current.cards.filter(card => !(reviewKey(card.problem) === key
      && card.topicId === topic.id && card.source === 'self-reported' && card.revision === 0)) }));
  };
  const goToPractice = () => {
    practiceHeading.current?.focus();
    practiceHeading.current?.scrollIntoView?.({ block: 'start' });
  };

  const addReview = (problem: ReviewProblem, source: ReviewSource, topicId = topic.id) => {
    const key = reviewKey(problem);
    if (!key) return;
    return training.update(current => {
      if (current.cards.some(card => reviewKey(card.problem) === key)) return current;
      return { ...current, dismissed: current.dismissed.filter(item => item !== key),
        cards: [...current.cards, createReview({ ...problem, name: problem.name.slice(0, 200) || key }, topicId, source, Date.now())] };
    });
  };
  const markPracticed = (problem: CFProblem & { contestId: number; rating: number }, source: 'recommendation' | 'bank') => {
    const practiceSaved = recordPractice(problem);
    const key = reviewKey(problem);
    const reviewSaved = training.update(current => {
      if (!key || current.dismissed.includes(key) || current.cards.some(card => reviewKey(card.problem) === key)) return current;
      return { ...current, cards: [...current.cards, createReview({ ...problem, name: problem.name.slice(0, 200) || key }, topic.id, 'self-reported', Date.now())] };
    });
    const label = `${problem.contestId}${problem.index}`;
    setPracticeFeedback({ source, message: !practiceSaved
      ? `${label} could not be saved to browser practice. Retry learning storage.`
      : !reviewSaved ? `${label} was marked practiced, but review storage needs a retry.`
        : `${label} marked practiced in this browser.` });
    if (source === 'recommendation') practiceHeading.current?.focus();
  };
  const beginJournal = (problem?: ReviewProblem, topicId = topic.id) => {
    if (draft) {
      setTrainingFeedback('Finish or cancel the open journal entry first.');
      document.getElementById('training-journal-title')?.closest('section')?.querySelector('textarea')?.focus();
      return;
    }
    const time = Date.now();
    const id = journalId();
    draftBaseline.current = null;
    setJournalError(null);
    setTrainingFeedback('');
    setDraft({ id, topicId, ...(problem ? { problem: { contestId: problem.contestId, index: problem.index,
      name: problem.name.slice(0, 200) || reviewKey(problem), rating: problem.rating } } : {}),
      category: 'Understanding', note: '', resolved: false, createdAt: time, updatedAt: time });
  };
  const openReflection = () => {
    if (!reflection) return;
    if (draft) { setReflectionError('Finish or cancel the open journal draft first.'); return; }
    const time = Date.now();
    const entry: MistakeEntry = { id: journalId(), topicId: reflection.topicId, problem: reflection.problem,
      category: 'Understanding', note: reflection.note, resolved: false, createdAt: time, updatedAt: time };
    if (!writeJournalDraft(trainingKey, { entry, baseline: null })) {
      setReflectionError('The journal draft could not be saved in this tab. Your reflection is still pending.');
      return;
    }
    draftBaseline.current = null;
    setJournalError(null);
    setDraft(entry);
    clearReflectionHandoff(accountId, handle);
    setReflection(null);
    setReflectionError(null);
  };
  const grade = (key: string, value: ReviewGrade, revision: number, expectedDueAt?: number) => {
    const time = Date.now();
    setNow(time);
    let applied = false;
    const saved = training.update(current => {
      const card = current.cards.find(item => reviewKey(item.problem) === key);
      if (!card || card.revision !== revision || card.pausedAt != null || (expectedDueAt !== undefined && card.dueAt !== expectedDueAt)) return current;
      applied = true;
      const plan = current.plan;
      const task = plan?.tasks.find(item => item.kind === 'review' && item.problem && reviewKey(item.problem) === key);
      return { ...current, cards: current.cards.map(item => item === card ? gradeReview(item, value, time, revision) : item),
        reviewHistory: recordReview(current.reviewHistory, card, value, time),
        plan: plan && task && !plan.done.includes(task.id) ? { ...plan, done: [...plan.done, task.id] } : plan };
    }, true);
    return applied && saved;
  };
  const scheduleReview = (key: string, action: ReviewScheduleAction, revision: number) => {
    const time = Date.now();
    setNow(time);
    let applied = false;
    const saved = training.update(current => {
      const cards = current.cards.map(card => {
        if (reviewKey(card.problem) !== key) return card;
        const next = updateReviewSchedule(card, action, time, revision);
        applied = next !== card;
        return next;
      });
      return applied ? { ...current, cards } : current;
    }, true);
    return applied && saved;
  };
  const removeReview = (key: string, revision: number) => {
    let applied = false;
    const saved = training.update(current => {
      if (!current.cards.some(card => reviewKey(card.problem) === key && card.revision === revision)) return current;
      applied = true;
      return { ...current, cards: current.cards.filter(card => reviewKey(card.problem) !== key),
        dismissed: [...new Set([...current.dismissed, key])] };
    }, true);
    return applied && saved;
  };
  const startPlan = (lessonOnly: boolean) => {
    const time = Date.now();
    setNow(time);
    let hasPractice = false;
    const saved = training.update(current => {
      const currentPlan = current.plan?.date === localDay(time) ? current.plan : null;
      if ((currentPlan?.createdAt ?? null) !== (activePlan?.createdAt ?? null)) return current;
      const next = buildDailyPlan({ topicId: topic.id, level, target: planTarget, suggestionTarget: levelTarget,
        minutes: current.minutes, now: time, suggestions: lessonOnly ? [] : dailySuggestions, cards: lessonOnly ? [] : current.cards });
      hasPractice = next.tasks.some(task => task.kind === 'practice' || task.kind === 'stretch');
      return { ...current, plan: next };
    });
    if (saved && !activePlan) {
      measurement.start(time, hasPractice);
      experiment.start(time, hasPractice);
    }
  };
  const toggleTask = (id: string) => training.update(current => {
    if (!current.plan || !activePlan || current.plan.createdAt !== activePlan.createdAt || !current.plan.tasks.some(task => task.id === id)) return current;
    return { ...current, plan: { ...current.plan, done: current.plan.done.includes(id)
      ? current.plan.done.filter(item => item !== id) : [...current.plan.done, id] } };
  });
  const completeTask = (id: string) => {
    let applied = false;
    const saved = training.update(current => {
      const currentPlan = current.plan;
      const task = currentPlan?.tasks.find(item => item.id === id);
      if (!currentPlan || !activePlan || currentPlan.createdAt !== activePlan.createdAt || currentPlan.date !== activePlan.date
        || !task || task.kind === 'review' || currentPlan.done.includes(id)) return current;
      applied = true;
      return { ...current, plan: { ...currentPlan, done: [...currentPlan.done, id] } };
    }, true);
    return applied && saved;
  };
  const openLesson = (topicId: string, nextLevel: MasteryLevel) => {
    setPracticeFeedback(null);
    updateTopicRequest(topicId, nextLevel);
    setPreferences(current => ({ ...current, selectedTopic: topicId }));
    setLevelChoice({ topicId, level: nextLevel });
    focusLesson.current = true;
  };

  return (
    <section className="space-y-5" aria-labelledby="learning-path-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-[rgb(var(--primary))]">
            <Route aria-hidden="true" className="size-4" /> Guided learning path
          </div>
          <h2 id="learning-path-title" className="mt-2 font-display text-2xl font-semibold text-[rgb(var(--foreground))]">Your next lesson</h2>
          <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
            Study a technique, check your understanding, then solve problems in order.
          </p>
        </div>
        <div className="min-w-40 text-sm text-[rgb(var(--muted-foreground))]">
          {completed} of {progress.length} topics with all milestones recorded
          <div role="progressbar" aria-label="Topics with all milestones recorded" aria-valuemin={0}
            aria-valuemax={progress.length} aria-valuenow={completed}
            className="mt-2 h-2 overflow-hidden rounded-full bg-[rgb(var(--muted))]">
            <div className="h-full rounded-full bg-[rgb(var(--success))]" style={{ width: `${completed / progress.length * 100}%` }} />
          </div>
        </div>
      </div>
      {preferenceError && <div role="alert" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
        <p>{preferenceError}</p>
        <button type="button" className="min-h-11 text-[rgb(var(--primary))] underline" onClick={retryPreferences}>Retry learning storage</button>
      </div>}
      <PracticeHome plan={plan} started={!!activePlan} completed={completedTasks}
        continuation={continuation} continuationUnavailable={continuationUnavailable} partialHistory={hasProfile && canLoadOlder}
        onExperimentExposure={experiment.session?.protocol === 2 && experiment.session.arm && !experiment.paused
          && !experiment.expired && !experiment.session.revoking && canStartFull && !activePlan ? experiment.expose : undefined}
        experimentGuidance={experiment.processing && !experiment.paused && !experiment.expired
          && !experiment.session?.revoking && experiment.session?.arm === 'variant'}
        canStart={canStartFull} onStart={() => startPlan(false)} onLesson={openLesson} onComplete={completeTask}
        lessonOnlyAvailable={lessonOnlyAvailable} canUpgrade={canUpgrade} onStartLessonOnly={() => startPlan(true)}
        blockedReason={lessonOnlyAvailable ? problemsFailed
          ? 'Problem recommendations are unavailable. Retry problems or study the lesson now.'
          : 'No matching problems are available for this level. You can study the lesson now.' : undefined} />
      {continuationTopic && (continuationCatalog.isError || continuationCatalog.data?.stale) &&
        <div role="alert" className="space-y-2 text-sm">
          <p>The saved session’s problem catalog could not be refreshed.</p>
          <Button type="button" variant="outline" onClick={() => { void continuationCatalog.refetch(); }}>Retry session suggestions</Button>
        </div>}
      <UpcomingOpportunityDeadlines accountId={accountId} handle={handle} now={now} />
      <PracticeExperiment experiment={experiment} started={!!activePlan} />
      {measurementEligible && <FirstSessionMeasurement measurement={measurement} started={!!activePlan} />}
      <ReturnPracticePanel training={training.state} plan={plan} completed={completedTasks} submissions={submissions}
        continuation={continuation} continuationUnavailable={continuationUnavailable} partialHistory={hasProfile && canLoadOlder}
        now={now} canUsePreview={!!activePlan || (!problemsLoading && !problemsFailed && !submissionsLoading)}
        onLesson={openLesson} onGrade={grade} />
      <AsyncErrorBoundary fallback={<p role="status" className="text-sm">Recall suggestions are unavailable. You can still open any topic.</p>}>
        <Suspense fallback={null}>
          <TransferQueue key={'transfer:' + storageKey} learningKey={storageKey} />
          <CheckpointReviewQueue key={storageKey} learningKey={storageKey} skippedTopicIds={preferences.skipped}
            onOpen={id => openLesson(id, masteries.get(id)?.nextLevel ?? 'foundation')} />
        </Suspense>
      </AsyncErrorBoundary>
      {topicScoped && needsFullTopic && catalogMatches && !reviewProblems && (reviewCatalogError
        ? <div role="alert" className="space-y-2 text-sm"><p>Related review suggestions could not be loaded.</p>
          <Button type="button" variant="outline" onClick={onRetryReviewCatalog}>Retry review suggestions</Button></div>
        : <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">Loading related review suggestions...</p>)}
      <TrainingDashboard plan={plan} started={!!activePlan} changed={planChanged || canUpgrade} minutes={training.state.minutes}
        canStart={canStartFull} cards={training.state.cards} now={now}
        completed={completedTasks} automatic={automatic} onMinutes={minutes => training.update(current => ({ ...current, minutes }))}
        onStart={() => startPlan(false)} onToggle={toggleTask} onLesson={openLesson} onGrade={grade} onRemove={removeReview}
        problems={topicScoped ? (catalogMatches ? reviewProblems : undefined) : problems} submissions={submissions} onSchedule={scheduleReview} />
      <DeferredPracticeSection label="Weekly dashboard" anchorId="weekly-dashboard" load={loadWeeklyDashboard}
        componentProps={{ accountId, handle, training: training.state, goal: goals.goal, submissions,
          historyQuality: submissionsLoading ? 'loading' : historyStale ? 'stale' : submissions === null ? 'unavailable' : canLoadOlder ? 'partial' : 'complete',
          storageError: training.error || goals.error,
          onOpenReflectionTopic: id => openLesson(id, masteries.get(id)?.nextLevel ?? 'foundation'),
          onBeginReflection: (id, problem) => beginJournal(problem, id) }} />
      <details ref={toolsDetails} onToggle={event => {
        if (event.currentTarget.open) setToolsOpened(true);
      }}
        className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
      <summary className="cursor-pointer font-semibold text-[rgb(var(--foreground))]">Goals, insights and tools</summary>
      {toolsOpened && <AsyncErrorBoundary fallback={<div role="alert" className="space-y-2">
        <p>These tools could not be loaded. Your daily plan remains available.</p>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>Reload tools</Button>
      </div>}>
        <Suspense fallback={<p role="status">Loading goals, insights and tools...</p>}>
      {topicScoped && goals.goal && (fullBankFailed
        ? <div role="alert" className="space-y-2 text-sm">
          <p>The full problem bank is unavailable. Topic suggestions remain available.</p>
          <Button type="button" variant="outline" onClick={onRetryFullBank}>Retry full problem bank</Button>
        </div>
        : <p role="status" className="text-xs text-[rgb(var(--muted-foreground))]">Checking problem availability for your goal…</p>)}
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Training is saved in this browser for this profile. Signed-in learners can optionally sync it across devices.</p>
      <TrainingSyncPanel accountAvailable={!!accountId && !!handle} sync={sync} />
      <TrainingBackupPanel key={trainingKey} profile={{ accountId, handle }} state={training.state} storageKey={trainingKey}
        blockedReason={draft ? 'Finish or cancel the journal draft before backing up or restoring.'
          : training.dirty || training.error ? 'Resolve browser training storage before backing up or restoring.' : null}
        syncBlocked={sync.enabled || sync.status === 'loading' || sync.status === 'saving'} onMerge={restoreTraining} />
      <ProgressInsightsPanel storageKey={trainingKey + ':insights-v1'} now={now} submissions={submissions}
        quality={submissionsLoading ? 'loading' : historyStale ? 'stale' : submissions === null ? 'unavailable' : canLoadOlder ? 'partial' : 'complete'}
        records={preferences.practiced} training={training.state} topic={topic} level={level} baseline={levelTarget}
        onTarget={next => {
          if (!updateAdaptivePreference({ enabled: false, manualTarget: null })) return false;
          onTargetChange(next); return true;
        }}
        onFocus={id => openLesson(id, masteries.get(id)?.nextLevel ?? 'foundation')}
        onResetHistory={() => {
          const time = Date.now();
          setNow(time);
          return training.update(current => ({ ...current, reviewHistory: { since: time, events: [] } }));
        }} />
      <ContestPreparation onRequestProblems={onRequestFullBank} onRetryProblems={onRetryFullBank}
        accountId={accountId} handle={handle} problems={topicScoped ? EMPTY_PROBLEMS : problems} problemsLoading={topicScoped ? !fullBankFailed : problemsLoading}
        problemsFailed={fullBankFailed || problemsFailed} submissions={submissions} submissionsLoading={submissionsLoading} canLoadOlder={canLoadOlder} historyStale={historyStale}
        onRefreshHistory={onRefreshHistory} reviewKeys={reviewKeys}
        onReview={(problem, topicId) => { if (addReview(problem, 'manual', topicId)) setTrainingFeedback('Problem added to the review schedule.'); }}
        onLog={(problem, topicId) => beginJournal(problem, topicId)} />
      <OpportunityPlanner accountId={accountId} handle={handle} onOpenTopic={id => openLesson(id, masteries.get(id)?.nextLevel ?? 'foundation')} />
      <GoalPathPanel goal={goals.goal} diagnostic={goals.diagnostic} masteries={masteries} skippedTopicIds={preferences.skipped}
        availableTopicIds={availableTopicIds} onGoal={goals.setGoal} onDiagnostic={goals.setDiagnostic} onOpen={openLesson} />
      <FocusOpenedTool />
        </Suspense>
      </AsyncErrorBoundary>}
      </details>
      {goals.error && <p role="alert" className="text-sm">{goals.error}</p>}
      {adaptivePreference.error && <p role="alert" className="text-sm">{adaptivePreference.error}</p>}
      {training.error && <div role="alert" className="space-y-2 rounded-xl border border-[rgb(var(--warning))]/40 p-4 text-sm">
        <p>{training.error}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" size="sm" onClick={training.retry}>Retry storage</Button>
          {training.dirty && <Button type="button" variant="outline" size="sm" onClick={() => {
            if (window.confirm('Discard unsaved training changes and load the saved copy?')) training.reload();
          }}>Load saved copy</Button>}
        </div>
      </div>}
      {hasGuestTraining && !trainingImported && guestTraining && <div className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
        <p>Guest reviews or journal entries are available in this browser.</p>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => {
          training.update(current => mergeTrainingProgress(current, guestTraining.state));
          setTrainingImported(true);
          setTrainingFeedback('Guest reviews, review history and journal entries imported.');
        }}>Import guest training</Button>
      </div>}
      {trainingFeedback && <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">{trainingFeedback}</p>}
      {(submissionsLoading || (hasProfile && submissions === null)) && <p className="text-sm text-[rgb(var(--muted-foreground))]">
        {submissionsLoading ? 'Loading profile history. Training suggestions may change.' : 'Profile history is unavailable. Suggestions may include previously solved problems.'}{' '}
        {!submissionsLoading && onRetryHistory && <button type="button" className="underline text-[rgb(var(--primary))]" onClick={onRetryHistory}>Retry history</button>}
      </p>}
      {reflection && <section aria-label="Pending solver reflection" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
        <h3 className="font-semibold">Pending solver reflection</h3>
        <p className="text-sm">{reflection.problem.contestId}{reflection.problem.index} · {reflection.problem.name}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={openReflection}>Open pending solver reflection</Button>
          <Button type="button" variant="outline" onClick={() => {
            if (window.confirm('Discard this pending reflection?')) {
              clearReflectionHandoff(accountId, handle); setReflection(null); setReflectionError(null);
            }
          }}>Discard reflection</Button>
        </div>
        {reflectionError && <p role="alert">{reflectionError}</p>}
      </section>}
      <DeferredPracticeSection label="Mistake journal" anchorId="training-journal-title" force={!!draft} load={loadTrainingJournal}
        componentProps={{ entries: training.state.journal, draft, error: journalError, onBegin: () => beginJournal(),
        onDraft: next => {
          if (!next) { draftBaseline.current = null; setJournalError(null); }
          else if (!draft) draftBaseline.current = training.state.journal.find(entry => entry.id === next.id) ?? null;
          setDraft(next);
        }, onSaveAsNew: () => {
          if (!draft) return;
          const time = Date.now();
          draftBaseline.current = null;
          setDraft({ ...draft, id: journalId(), createdAt: time, updatedAt: time });
          setJournalError(null);
        },
        onSave: entry => {
          let saved = false;
          const persisted = training.update(current => {
            const latest = current.journal.find(item => item.id === entry.id);
            if (!sameEntry(latest, draftBaseline.current)) return current;
            saved = true;
            return { ...current, journal: [...current.journal.filter(item => item.id !== entry.id), entry] };
          });
          if (saved && persisted) { setDraft(null); draftBaseline.current = null; setJournalError(null); setTrainingFeedback('Journal entry saved.'); }
          else if (saved) {
            draftBaseline.current = entry;
            setDraft(entry);
            setJournalError(null);
            setTrainingFeedback('The journal entry is kept in this tab. Retry browser storage before leaving.');
          }
          else setJournalError('This entry changed in another tab. Keep your draft as a new entry or cancel to view the saved version.');
        }, onDelete: id => {
          const shown = training.state.journal.find(entry => entry.id === id);
          let deleted = false;
          training.update(current => {
            if (!shown || !sameEntry(current.journal.find(entry => entry.id === id), shown)) return current;
            deleted = true;
            return { ...current, journal: current.journal.filter(entry => entry.id !== id) };
          });
          setJournalError(deleted ? null : 'This entry changed in another tab. Review the saved version before deleting.');
          if (deleted) setTrainingFeedback('Journal entry deleted.');
        }, onToggle: id => {
          const shown = training.state.journal.find(entry => entry.id === id);
          training.update(current => ({ ...current, journal: current.journal.map(entry => entry.id === id && sameEntry(entry, shown ?? null)
            ? { ...entry, resolved: !entry.resolved, updatedAt: Date.now() } : entry) }));
        } }} />
      {hasGuestProgress && !guestImported && guestPreferences && <div className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
        <p className="text-[rgb(var(--muted-foreground))]">This browser has guest learning progress.</p>
        <button type="button" className="mt-2 font-medium text-[rgb(var(--primary))] underline" onClick={() => {
          setPreferences(current => mergeLearningPreferences(current, guestPreferences));
          setGuestImported(true);
        }}>Import guest progress</button>
      </div>}
      {guestImported && <p role="status" className="text-sm text-[rgb(var(--success))]">Guest progress imported into this browser’s profile.</p>}

      <div className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-[rgb(var(--muted-foreground))]">{topic.stage}</p>
            <h3 ref={lessonHeading} tabIndex={-1} className="mt-1 scroll-mt-24 font-display text-2xl font-semibold text-[rgb(var(--foreground))]">{topic.title}</h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[rgb(var(--foreground))]">{topic.goal}</p>
          </div>
          <div className="min-w-48">
            <label htmlFor="learning-topic" className="text-sm font-semibold text-[rgb(var(--foreground))]">Choose a topic</label>
            <select id="learning-topic" value={topic.id} onChange={event => selectTopic(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
              {stages.map(stage => <optgroup key={stage} label={stage}>
                {progress.filter(item => item.topic.stage === stage).map(item =>
                  <option key={item.topic.id} value={item.topic.id}>{item.topic.title}{item.complete ? ' · milestones recorded' : ''}</option>)}
              </optgroup>)}
            </select>
          </div>
        </div>
        <p className="mt-4 text-sm text-[rgb(var(--muted-foreground))]">
          {!hasProfile ? 'Connect a profile to use Codeforces history for recommendations. Browser practice records count now.'
            : submissionsLoading ? 'Loading Codeforces history. Suggestions may change when it arrives.'
            : submissions === null ? 'Codeforces history is unavailable. Browser practice records still count.'
            : !recommended ? 'Every topic has its milestones recorded or is skipped. Revisit a topic or add a skipped topic back.'
            : recommended?.topic.id === topic.id ? 'Recommended next based on prerequisites and your loaded submissions.'
              : selected.complete ? 'All practice milestones are recorded for this topic. Try a fresh problem to check your understanding.'
                : 'You can study any topic at your own pace.'}
        </p>
        {hasProfile && submissions === null && !submissionsLoading && onRetryHistory &&
          <button type="button" className="mt-2 text-sm text-[rgb(var(--primary))] underline" onClick={onRetryHistory}>Retry loading history</button>}
        {preferences.selectedTopic && recommended && <button type="button" onClick={() => selectTopic(null)}
          className="mt-2 text-sm text-[rgb(var(--primary))] underline">Return to recommended topic</button>}

        <div className="mt-6">
          <TopicMasteryPanel topic={topic} learningKey={storageKey} allowLegacyLabRecovery={!accountId && !handle} mastery={mastery} level={level}
            latestAccepted={latestTopicAcceptance(topic, topicEvidence.get(topic.id) ?? [])}
            selfReportDates={topicSelfReportDates(topic, preferences.practiced)}
            historyQuality={submissionsLoading ? 'loading' : historyStale ? 'stale' : submissions === null ? 'unavailable' : canLoadOlder ? 'partial' : 'complete'}
            studiedLevels={MASTERY_LEVELS.filter(item => preferences.studied?.includes(studyKey(topic.id, item.id))).map(item => item.id)}
            onLevel={next => { setPracticeFeedback(null); updateTopicRequest(topic.id, next); setLevelChoice({ topicId: topic.id, level: next }); }} onStudied={toggleStudied} onPractice={goToPractice} />
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" onClick={goToPractice}>
              <Play aria-hidden="true" className="size-4" /> Go to practice
            </Button>
            <button type="button" onClick={toggleSkipped} className="rounded-lg px-3 py-2 text-sm text-[rgb(var(--muted-foreground))] underline">
              {skipped ? 'Add back to path' : 'Skip for now'}
            </button>
            {(selected.complete || skipped) && recommended && <button type="button" onClick={() => selectTopic(null)}
              className="rounded-lg px-3 py-2 text-sm text-[rgb(var(--primary))] underline">Next recommended topic</button>}
        </div>
        <p className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">Lesson reading and topic choices are saved in this browser.</p>
      </div>

      <section aria-labelledby="practice-topic-problems" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 ref={practiceHeading} tabIndex={-1} id="practice-topic-problems" className="text-xl font-semibold text-[rgb(var(--foreground))]">Practice this topic</h3>
            <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">
              {topic.title} · {MASTERY_LEVELS.find(item => item.id === level)?.label} practice · {mastery.bands[level]} distinct problems completed in this level.
            </p>
          </div>
        </div>
        <ProblemDifficulty topic={topic} level={level} target={target} levelTarget={levelTarget}
          customTarget={customTarget} adaptive={adaptive} recommendation={adaptiveRecommendation}
          savedTarget={adaptivePreference.preference.manualTarget} onModeChange={changeDifficulty} />
        <p role="status" aria-live="polite" className="text-sm">{practiceFeedback?.source === 'recommendation' ? practiceFeedback.message : ''}</p>
        {problemsFailed && <div role="alert" className="space-y-2 rounded-xl border border-[rgb(var(--destructive))]/30 p-4 text-sm">
          <p>Practice problems could not be loaded. {problemError ?? 'Try again or continue with the lesson.'}</p>
          {onRetryProblems && <Button ref={retryProblemButton} type="button" variant="outline" size="sm" disabled={problemsFetching}
            onClick={() => void retryProblems()}>{problemsFetching ? 'Retrying problems…' : 'Retry problems'}</Button>}
        </div>}
        {problemsStale && <div role="status" className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
          <p>Showing a previously cached problem list. Recent problems may be missing.</p>
          {onRetryProblems && <Button ref={retryProblemButton} type="button" variant="outline" size="sm" disabled={problemsFetching}
            onClick={() => void retryProblems()}>{problemsFetching ? 'Retrying problems…' : 'Retry problems'}</Button>}
        </div>}
        <p role="status" className="text-sm">{problemRetryResult === 'success' && !problemsStale && !problemsFailed ? 'Practice problems refreshed.' : ''}</p>
        {problemsLoading && <p role="status" className="text-sm text-[rgb(var(--muted-foreground))]">Loading practice problems…</p>}
        {!problemsLoading && !problemsFailed && suggestions.length === 0 && <p className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm text-[rgb(var(--muted-foreground))]">
          No unsolved recommendations match this level near the target. Browse the bank below or choose another level.
        </p>}
        {!problemsLoading && !problemsFailed && suggestions.map(pick => {
          const { problem, step, prior } = pick;
          const inReview = reviewKeys.has(reviewKey(problem));
          return (
          <article key={problem.contestId + '/' + problem.index} className="rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[rgb(var(--primary))]">{step}{prior === 'saved' ? ' · Saved' : prior === 'attempted' ? ' · Retry an attempt' : ''}</p>
                <a href={solvePath(problem.contestId, problem.index, topic.id, undefined, level)} target="_blank" rel="noreferrer"
                  onClick={event => openProblem(event, problem.contestId, problem.index, topic.id, level)}
                  className="mt-1 inline-flex items-center gap-1 font-semibold text-[rgb(var(--foreground))] underline underline-offset-4">
                  {problem.index}. {problem.name} <ChevronRight aria-hidden="true" className="size-4" />
                </a>
                <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{problem.contestId}{problem.index} · Rating {problem.rating.toLocaleString()}</p>
                <p className="mt-1 text-sm text-[rgb(var(--muted-foreground))]">{suggestionReason(pick, topic.title, levelTarget)}</p>
              </div>
              {accountId && <Button type="button" variant="outline" size="sm" disabled={prior === 'saved' || saving}
                onClick={() => onSave(problem)}>{prior === 'saved' ? 'In your queue' : 'Save to practice'}</Button>}
            </div>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-[rgb(var(--primary))]"><Lightbulb aria-hidden="true" className="mr-1 inline size-4" /> Topic hints</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-[rgb(var(--muted-foreground))]">
                {topic.hints.map(hint => <li key={hint}>{hint}</li>)}
              </ol>
            </details>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" onClick={() => markPracticed(problem, 'recommendation')}
                className="min-h-11 text-sm text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">Mark practiced in this browser</button>
              <button type="button" disabled={inReview} onClick={() => addReview(problem, 'manual')}
                aria-label={'Add ' + problem.contestId + problem.index + ' to review'} className="min-h-11 text-sm text-[rgb(var(--primary))] underline disabled:opacity-60">{inReview ? 'In review' : 'Add to review'}</button>
              <button type="button" onClick={() => beginJournal(problem)} aria-label={'Log mistake for ' + problem.contestId + problem.index}
                className="min-h-11 text-sm text-[rgb(var(--primary))] underline">Log mistake</button>
            </div>
          </article>
          );
        })}
        {!problemsLoading && !problemsFailed && <TopicProblemBank
          key={topic.id + ':' + level}
          topic={topic}
          level={level}
          target={levelTarget}
          problems={problems}
          submissions={submissions}
          historyIncomplete={canLoadOlder || historyStale}
          queued={queued}
          records={preferences.practiced}
          canSave={accountId !== null}
          saving={saving}
          onSave={onSave}
          onRecord={problem => markPracticed(problem, 'bank')}
          practiceFeedback={practiceFeedback?.source === 'bank' ? practiceFeedback.message : ''}
          reviewKeys={reviewKeys}
          onReview={addReview}
          onLog={beginJournal}
        />}
        {preferences.practiced.some(record => record.topicId === topic.id) && <details className="rounded-xl border border-[rgb(var(--card-border))] p-4 text-sm">
          <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Your browser practice records</summary>
          <p className="mt-2 text-[rgb(var(--muted-foreground))]">These are self reported. Codeforces acceptance is tracked separately.</p>
          <ul className="mt-2 space-y-2">
            {preferences.practiced.filter(record => record.topicId === topic.id).map(record =>
              <li key={record.contestId + '/' + record.index} className="flex flex-wrap items-center gap-3">
                <a href={solvePath(record.contestId, record.index, topic.id, undefined, level)} target="_blank" rel="noreferrer"
                  onClick={event => openProblem(event, record.contestId, record.index, topic.id, level)}
                  className="text-[rgb(var(--foreground))] underline">{record.contestId}{record.index}. {record.name}</a>
                <button type="button" onClick={() => undoPractice(record.contestId, record.index)}
                  className="text-[rgb(var(--primary))] underline">Undo record</button>
              </li>)}
          </ul>
        </details>}
      </section>

      <details className="rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-4 sm:p-5">
        <summary className="cursor-pointer font-semibold text-[rgb(var(--foreground))]">Browse the full learning path</summary>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {stages.map(stage => <div key={stage}>
            <h3 className="font-semibold text-[rgb(var(--foreground))]">{stage}</h3>
            <ul className="mt-2 space-y-1">
              {progress.filter(item => item.topic.stage === stage).map((item: TopicProgress) => <li key={item.topic.id}>
                <button type="button" onClick={() => selectTopic(item.topic.id)} aria-current={topic.id === item.topic.id ? 'step' : undefined}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-[rgb(var(--foreground))] hover:bg-[rgb(var(--muted))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
                  {item.complete && <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-[rgb(var(--success))]" />}
                  <span className="flex-1">{item.topic.title}</span>
                  <span className="text-xs text-[rgb(var(--muted-foreground))]">{preferences.skipped.includes(item.topic.id) ? 'Skipped' : `${milestoneRankLabel(masteries.get(item.topic.id)!.rank)} · ${masteries.get(item.topic.id)?.total} recorded`}</span>
                </button>
              </li>)}
            </ul>
          </div>)}
        </div>
      </details>
    </section>
  );
}

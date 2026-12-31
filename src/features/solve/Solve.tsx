import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, CircleAlert, Code2, ExternalLink, LoaderCircle, Play, Plus, Send, Trash2, X } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { Badge } from '@/shared/components/ui/Badge';
import { SolutionEditor } from '@/features/solve/components/SolutionEditor';
import { SolveDraftTransfer } from '@/features/solve/components/SolveDraftTransfer';
import { mergeDraftTests, type CustomTest, type PortableSolveDraft } from '@/features/solve/model/portableDraft';
import { SolveGuidance } from '@/features/solve/components/SolveGuidance';
import { TestCaseCoach } from '@/features/solve/components/TestCaseCoach';
import { LanguageStudy } from '@/features/solve/components/LanguageStudy';
import { diagnosticHint, LANGUAGE_NOTES, SOLUTION_LANGUAGES, starterSource, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';
import { hasPendingLocalRecord, readLocalRecord, readLocalRecordRecovery, readLocalRecordStatus, retryPendingLocalRecords, subscribeLocalRecordStatus, writeLocalRecord } from '@/features/solve/model/localRecords';
import { cfApi } from '@/shared/api/api';
import { ApiError } from '@/shared/api/apiError';
import { fetchProblemStatementFromReader } from '@/features/solve/model/statementReader';
import { clearPendingSubmission, getPendingSubmission, isCodeforcesExtensionMessage, probeCodeforcesExtension, queueCodeforcesSubmission, rememberPendingSubmission } from '@/features/solve/model/codeforcesExtension';
import { ProblemStatement } from '@/features/solve/components/ProblemStatement';
import { describeTestResult, runLocalTests, type LocalTestCase, type LocalTestResult } from '@/features/solve/model/solutionRunner';
import { nextTestExperiment } from '@/features/solve/model/testExperiment';
import { requestNavigation, type SolveTarget } from '@/app/navigation';

const DRAFT_STORAGE_KEY = 'cf-tracker-solution-drafts';
const CUSTOM_TEST_STORAGE_KEY = 'cf-tracker-custom-tests';

const LANGUAGE_OPTIONS = SOLUTION_LANGUAGES;

interface SolveProps {
  target: SolveTarget;
  handle: string;
  accountId?: string | null;
  onBack: (reflection?: boolean) => void;
  onRefreshSubmissions: () => void;
}

function problemId(target: SolveTarget): string {
  return `${target.contestId}-${target.index}`;
}

function draftKey(target: SolveTarget, language: SolutionLanguage): string {
  return JSON.stringify([problemId(target), language]);
}

function readStorageRecord(key: string): Record<string, unknown> {
  return readLocalRecord(key);
}

function readDraft(target: SolveTarget, language: SolutionLanguage): string {
  const value = readStorageRecord(DRAFT_STORAGE_KEY)[draftKey(target, language)];
  if (typeof value === 'string') return value;
  return starterSource(language);
}

function loadCustomTests(target: SolveTarget): CustomTest[] {
  const stored = readStorageRecord(CUSTOM_TEST_STORAGE_KEY)[problemId(target)];
  if (!Array.isArray(stored)) return [{ id: crypto.randomUUID(), input: '', expected: '' }];
  const tests = stored.filter((test): test is CustomTest => Boolean(
    test && typeof test === 'object' && typeof (test as CustomTest).id === 'string'
    && typeof (test as CustomTest).input === 'string' && typeof (test as CustomTest).expected === 'string'
  ));
  return tests.length ? tests : [{ id: crypto.randomUUID(), input: '', expected: '' }];
}

function testCases(samples: readonly { input: string; output: string }[], customTests: readonly CustomTest[], comparison: 'tokens' | 'exact'): LocalTestCase[] {
  const sampleCases = samples.map((sample, index) => ({ id: `sample-${index + 1}`, label: `Sample ${index + 1}`, input: sample.input, expected: sample.output }));
  const customCases = customTests.flatMap((test, index) => test.input || test.expected
    ? [{ id: test.id, label: `Custom ${index + 1}`, input: test.input, expected: test.expected }]
    : []);
  return [...sampleCases, ...customCases].map(test => ({ ...test, comparison }));
}

/** Summarize every verdict and point learners to the first case to inspect. */
function summarizeRun(results: readonly LocalTestResult[]): string {
  const count = (verdict: LocalTestResult['verdict']) => results.filter(result => result.verdict === verdict).length;
  const failed = count('failed');
  const errors = count('error');
  const outputOnly = count('ran');
  const counts = [
    `${count('passed')} passed`,
    ...(failed ? [`${failed} failed`] : []),
    ...(errors ? [`${errors} runtime ${errors === 1 ? 'error' : 'errors'}`] : []),
    ...(outputOnly ? [`${outputOnly} ran without expected output`] : []),
  ];
  const issue = results.find(result => result.verdict === 'failed' || result.verdict === 'error');
  if (!issue) return counts.join(' · ') + '.';
  const experiment = nextTestExperiment(issue);
  const next = experiment ? ' Next experiment: ' + experiment : '';
  return `${counts.join(' · ')}. Review ${issue.label} in Tests. ${describeTestResult(issue)}${next}`;
}

function isCanceledStatementRequest(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = 'code' in error ? error.code : undefined;
  return error.name === 'CanceledError' || code === 'ERR_CANCELED' || error.message.toLowerCase() === 'canceled';
}

function canUseStatementReader(error: unknown): boolean {
  return error instanceof ApiError && ['server', 'unreachable', 'timeout', 'rate-limited'].includes(error.kind);
}

export function Solve(props: SolveProps) {
  return <SolveWorkspace key={JSON.stringify([props.target.contestId, props.target.index, props.handle.toLowerCase()])} {...props} />;
}

function SolveWorkspace({ target, handle, accountId = null, onBack, onRefreshSubmissions }: SolveProps) {
  const [restoredSubmission] = useState(() => getPendingSubmission(handle, target.contestId, target.index));
  const hasUnsavedLocalChanges = useSyncExternalStore(subscribeLocalRecordStatus, hasPendingLocalRecord, hasPendingLocalRecord);
  const [language, setLanguage] = useState<SolutionLanguage>('cpp17');
  const [source, setSource] = useState(() => readDraft(target, 'cpp17'));
  const [exportMessage, setExportMessage] = useState('');
  const [customTests, setCustomTests] = useState(() => loadCustomTests(target));
  const [comparison, setComparison] = useState<'tokens' | 'exact'>('tokens');
  const customTestsRef = useRef(customTests);
  const editedDrafts = useRef(new Set<string>());
  const editedTests = useRef(false);
  const [storageUnreadable, setStorageUnreadable] = useState(() =>
    !readLocalRecordStatus(DRAFT_STORAGE_KEY).readable || !readLocalRecordStatus(CUSTOM_TEST_STORAGE_KEY).readable);
  const updateCustomTests = (update: (current: CustomTest[]) => CustomTest[]) => {
    const next = update(customTestsRef.current);
    customTestsRef.current = next;
    editedTests.current = true;
    setCustomTests(next);
    const allTests = readStorageRecord(CUSTOM_TEST_STORAGE_KEY);
    allTests[problemId(target)] = next;
    writeLocalRecord(CUSTOM_TEST_STORAGE_KEY, allTests);
  };
  const changeSource = (next: string) => {
    editedDrafts.current.add(draftKey(target, language));
    setSource(next);
    const drafts = readStorageRecord(DRAFT_STORAGE_KEY);
    drafts[draftKey(target, language)] = next;
    writeLocalRecord(DRAFT_STORAGE_KEY, drafts);
  };
  const exportSource = () => {
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = language === 'java17' ? 'Main.java' : language === 'python3' ? 'solution.py' : 'solution.cpp';
      link.click();
      setExportMessage('Draft download requested. Keep the file private if it contains sensitive code.');
    } catch {
      setExportMessage('The draft could not be downloaded. Copy the editor contents to a local file.');
    } finally {
      if (url) { const created = url; window.setTimeout(() => URL.revokeObjectURL(created), 1000); }
    }
  };
  const applyDraftBundle = (bundle: PortableSolveDraft) => {
    const key = draftKey(target, bundle.language);
    editedDrafts.current.add(key);
    const drafts = readStorageRecord(DRAFT_STORAGE_KEY);
    drafts[key] = bundle.source;
    writeLocalRecord(DRAFT_STORAGE_KEY, drafts);
    updateCustomTests(current => mergeDraftTests(current, bundle.tests, () => crypto.randomUUID()));
    setLanguage(bundle.language);
    setSource(bundle.source);
    setComparison(bundle.comparison);
    setRunInputs(null);
    setResults([]);
    setRunnerMessage('');
    setRunnerError('');
  };
  const retryLoadingLocalRecords = () => {
    retryPendingLocalRecords();
    const drafts = readLocalRecordStatus(DRAFT_STORAGE_KEY);
    const tests = readLocalRecordStatus(CUSTOM_TEST_STORAGE_KEY);
    setStorageUnreadable(!drafts.readable || !tests.readable);
    if (drafts.readable && !editedDrafts.current.has(draftKey(target, language))) setSource(readDraft(target, language));
    if (tests.readable && !editedTests.current) {
      const next = loadCustomTests(target);
      customTestsRef.current = next;
      setCustomTests(next);
    }
  };
  const testFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!testFocus.current) return;
    document.getElementById('custom-input-' + testFocus.current)?.focus();
    testFocus.current = null;
  }, [customTests]);
  const addGuidedTest = () => {
    const id = crypto.randomUUID();
    testFocus.current = id;
    updateCustomTests(current => [...current, { id, input: '', expected: '' }]);
  };
  const [storedResults, setResults] = useState<LocalTestResult[]>([]);
  const [storedMessage, setRunnerMessage] = useState('');
  const [storedError, setRunnerError] = useState('');
  const [running, setIsRunning] = useState(false);
  const [isExtensionAvailable, setIsExtensionAvailable] = useState(false);
  const [isExtensionSetupOpen, setIsExtensionSetupOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(Boolean(restoredSubmission));
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState(restoredSubmission ? 'The previous submission result is unknown. Check Codeforces submissions before retrying.' : '');
  const [submissionUncertain, setSubmissionUncertain] = useState(Boolean(restoredSubmission));
  const activeSubmissionRef = useRef<string | null>(restoredSubmission);
  const submissionTimer = useRef<number | null>(null);
  const abortRunRef = useRef<AbortController | null>(null);
  const [useReader, setUseReader] = useState(false);
  const primaryQuery = useQuery({
    queryKey: ['problem-statement', target.contestId, target.index],
    // Let this small statement/fallback request finish if React Query briefly
    // drops its observer while the editor mounts or navigation settles.
    queryFn: () => cfApi.getProblemStatement(target.contestId, target.index),
    retry: false,
    staleTime: 24 * 60 * 60 * 1000,
  });
  const readerQuery = useQuery({
    queryKey: ['third-party-problem-statement', target.contestId, target.index],
    queryFn: () => fetchProblemStatementFromReader(target.contestId, target.index),
    enabled: useReader,
    retry: false,
    staleTime: 24 * 60 * 60 * 1000,
  });
  const problemQuery = useReader ? readerQuery : primaryQuery;
  const statementRequestCanceled = isCanceledStatementRequest(problemQuery.error);

  useEffect(() => {
    let mounted = true;
    void probeCodeforcesExtension().then((available) => {
      if (mounted) setIsExtensionAvailable(available);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const receiveStatus = (event: MessageEvent<unknown>) => {
      if (event.source !== window || event.origin !== window.location.origin || !isCodeforcesExtensionMessage(event.data)) return;
      if (event.data.requestId !== activeSubmissionRef.current) return;
      if (event.data.type === 'submission-result') {
        if (submissionTimer.current !== null) window.clearTimeout(submissionTimer.current);
        submissionTimer.current = null;
        clearPendingSubmission(handle, target.contestId, target.index, event.data.requestId!);
        activeSubmissionRef.current = null;
        setSubmissionUncertain(false);
        setIsSubmitting(false);
        setSubmitError('');
        setSubmitMessage(event.data.submissionId
          ? 'Codeforces received submission ' + event.data.submissionId + '. Refreshing tracked submissions for its official verdict.'
          : 'Codeforces received the submission. Refresh tracked submissions to check its official verdict.');
        onRefreshSubmissions();
      } else if (event.data.type === 'submission-failed') {
        if (submissionTimer.current !== null) window.clearTimeout(submissionTimer.current);
        submissionTimer.current = null;
        setSubmissionUncertain(true);
        setSubmitMessage('');
        setSubmitError((event.data.message || 'The companion lost the submission result.') + ' Check Codeforces submissions before retrying.');
      }
    };
    window.addEventListener('message', receiveStatus);
    return () => window.removeEventListener('message', receiveStatus);
  }, [handle, onRefreshSubmissions, target.contestId, target.index]);

  useEffect(() => () => {
    if (submissionTimer.current !== null) window.clearTimeout(submissionTimer.current);
  }, []);

  const cases = useMemo(() => testCases(problemQuery.data?.samples ?? [], customTests, comparison), [customTests, problemQuery.data?.samples, comparison]);
  const inputs = useMemo(() => ({ language, source, cases }), [language, source, cases]);
  const [runInputs, setRunInputs] = useState<typeof inputs | null>(null);
  const matchesRun = runInputs === inputs;
  const results = matchesRun ? storedResults : [];
  const runnerError = matchesRun ? storedError : '';
  const runnerMessage = matchesRun ? storedMessage : running ? 'Run stopped because the solution or tests changed.' : '';
  const isRunning = matchesRun && running;

  // Release the external runtime when its inputs change or the editor unmounts.
  // Results are rendered only for the input snapshot that produced them.
  useLayoutEffect(() => () => {
    const active = abortRunRef.current;
    abortRunRef.current = null;
    active?.abort();
  }, [inputs]);

  const stopRun = () => {
    const active = abortRunRef.current;
    abortRunRef.current = null;
    active?.abort();
    setIsRunning(false);
    setRunnerMessage('Run stopped.');
  };

  const changeLanguage = (value: string) => {
    if (!LANGUAGE_OPTIONS.some((item) => item.value === value)) return;
    const nextLanguage = value as SolutionLanguage;
    const drafts = readStorageRecord(DRAFT_STORAGE_KEY);
    setLanguage(nextLanguage);
    setSource(typeof drafts[draftKey(target, nextLanguage)] === 'string'
      ? drafts[draftKey(target, nextLanguage)] as string
      : readDraft(target, nextLanguage));
    setResults([]);
  };

  const handleRun = async () => {
    setRunInputs(inputs);
    if (!source.trim()) {
      setIsRunning(false);
      setResults([]);
      setRunnerMessage('');
      setRunnerError('Write a solution before running it.');
      return;
    }
    abortRunRef.current?.abort();
    const controller = new AbortController();
    abortRunRef.current = controller;
    setIsRunning(true);
    setRunnerError('');
    setRunnerMessage('Starting the browser runtime…');
    setResults([]);
    try {
      const runResults = await runLocalTests(language, source, cases, message => {
        if (abortRunRef.current === controller) setRunnerMessage(message);
      }, controller.signal);
      if (abortRunRef.current !== controller) return;
      setResults(runResults);
      setRunnerMessage(summarizeRun(runResults));
    } catch (error) {
      if (abortRunRef.current !== controller) return;
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        const message = error instanceof Error ? error.message : 'The browser runtime failed.';
        const hint = diagnosticHint(language, message);
        setRunnerError(hint ? `${message}\n${hint}` : message);
      }
      setRunnerMessage('');
    } finally {
      if (abortRunRef.current === controller) {
        abortRunRef.current = null;
        setIsRunning(false);
      }
    }
  };

  const handleSubmit = async () => {
    if (activeSubmissionRef.current || !source.trim() || !problemQuery.data) return;
    if (!handle) {
      setSubmitError('Connect a Codeforces profile before submitting officially.');
      return;
    }
    if (!isExtensionAvailable) {
      setIsExtensionSetupOpen(true);
      setSubmitError('Enable the optional Chrome/Edge companion to submit officially. Local practice works without it.');
      return;
    }
    const compiler = LANGUAGE_OPTIONS.find((item) => item.value === language)?.label ?? language;
    const confirmed = window.confirm('Submit ' + target.contestId + target.index + ' as ' + handle + ' using ' + compiler + '? This sends your current code to Codeforces.');
    if (!confirmed) return;

    const requestId = crypto.randomUUID();
    activeSubmissionRef.current = requestId;
    rememberPendingSubmission(handle, target.contestId, target.index, requestId);
    setSubmissionUncertain(false);
    setIsSubmitting(true);
    setSubmitError('');
    setSubmitMessage('Opening the signed-in Codeforces session…');
    submissionTimer.current = window.setTimeout(() => {
      if (activeSubmissionRef.current !== requestId) return;
      submissionTimer.current = null;
      setSubmissionUncertain(true);
      setSubmitMessage('');
      setSubmitError('The submission result is unknown. Check Codeforces submissions before retrying.');
    }, 90_000);
    try {
      await queueCodeforcesSubmission({ requestId, contestId: target.contestId, index: target.index, language, source, expectedHandle: handle });
      if (activeSubmissionRef.current === requestId && submissionTimer.current !== null) {
        setSubmitMessage('Code sent to Codeforces through your browser session. Waiting for its official submission result…');
      }
    } catch (error) {
      if (activeSubmissionRef.current !== requestId) return;
      if (submissionTimer.current !== null) window.clearTimeout(submissionTimer.current);
      submissionTimer.current = null;
      setSubmissionUncertain(true);
      setSubmitMessage('');
      setSubmitError((error instanceof Error ? error.message : 'The companion did not confirm the submission.') + ' Check Codeforces submissions before retrying.');
    }
  };

  const releaseSubmission = () => {
    if (!window.confirm('Have you checked your Codeforces submissions and confirmed another submission is needed? The earlier request may still complete.')) return;
    if (submissionTimer.current !== null) window.clearTimeout(submissionTimer.current);
    submissionTimer.current = null;
    if (activeSubmissionRef.current) clearPendingSubmission(handle, target.contestId, target.index, activeSubmissionRef.current);
    activeSubmissionRef.current = null;
    setSubmissionUncertain(false);
    setIsSubmitting(false);
    setSubmitError('');
    setSubmitMessage('');
  };

  const changeCustomTest = (id: string, field: 'input' | 'expected', value: string) => {
    updateCustomTests((current) => current.map((test) => test.id === id ? { ...test, [field]: value } : test));
  };

  return (
    <div className="solve-workspace space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" size="sm" leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />} onClick={() => onBack()}>
          {target.returnTo === 'problems' ? 'Back to Problems' : 'Back to Practice'}
        </Button>
        <a href={'https://codeforces.com/problemset/problem/' + target.contestId + '/' + target.index} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-[rgb(var(--muted-foreground))] underline underline-offset-4 hover:text-[rgb(var(--foreground))]">Original statement <ExternalLink className="size-3.5" aria-hidden="true" /></a>
      </div>

      {problemQuery.isPending && <div role="status" className="rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--muted-foreground))]">Loading the public Codeforces statement…</div>}
      {problemQuery.error && <div role="alert" className="rounded-2xl border border-[rgb(var(--destructive-text))]/40 bg-[rgb(var(--card))] p-5 text-sm text-[rgb(var(--destructive-text))]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{statementRequestCanceled
            ? 'Statement loading was interrupted.'
            : problemQuery.error instanceof ApiError && problemQuery.error.status === 404
              ? `The public statement for ${target.contestId}${target.index} was not found. Check that this is a standard public Codeforces problem.`
              : problemQuery.error instanceof Error ? problemQuery.error.message : 'The problem statement could not be loaded.'}</span>
          {!(problemQuery.error instanceof ApiError && problemQuery.error.status === 404) && (
            <Button type="button" size="sm" variant="outline" onClick={() => {
              setUseReader(false);
              void primaryQuery.refetch();
            }}>Retry statement</Button>
          )}
        </div>
        {!useReader && canUseStatementReader(primaryQuery.error) && <div className="mt-3 space-y-2">
          <p>Alternatively, request this public problem from codewithsathya.github.io and, if needed, r.jina.ai. These services receive the problem URL.</p>
          <Button type="button" size="sm" variant="outline" onClick={() => setUseReader(true)}>Load third-party statement</Button>
        </div>}
      </div>}

      {problemQuery.data && (
        <>
          {problemQuery.data.stale && <p role="status" className="rounded-xl border border-[rgb(var(--warning))]/30 bg-[rgb(var(--warning))]/10 px-4 py-3 text-xs text-[rgb(var(--warning))]">Codeforces is unavailable, so this is the last cached copy of the statement.</p>}
          <Card padding="none" className="solve-summary">
            <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
              <div className="min-w-0">
                <p className="font-mono text-xs text-[rgb(var(--primary))]">{target.contestId}{target.index}</p>
                <h1 className="mt-1 text-xl font-semibold text-[rgb(var(--foreground))] sm:text-2xl">{problemQuery.data.name}</h1>
                <div className="mt-3 flex flex-wrap gap-2">
                  {problemQuery.data.samples.length > 0 && <Badge variant="outline">{problemQuery.data.samples.length} public samples</Badge>}
                  <Badge variant="outline">Tests run in this browser</Badge>
                </div>
              </div>
              <p className="max-w-xs text-sm leading-6 text-[rgb(var(--muted-foreground))]">
                Write and test your solution here. Official judging is available with the optional companion.
              </p>
            </CardContent>
          </Card>

          <div className="solve-panes grid items-start gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="min-w-0 space-y-5">
            <Card className="min-w-0">
              <CardHeader><CardTitle>Problem statement</CardTitle></CardHeader>
              <CardContent>
                <ProblemStatement html={problemQuery.data.statement_html} className="cf-problem-statement max-h-[72vh] min-h-80 overflow-auto rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] p-4 sm:p-6" />
              </CardContent>
            </Card>

            <SolveGuidance key={JSON.stringify([accountId, handle.toLowerCase(), problemId(target), target.topicId])} target={target} name={problemQuery.data.name}
              accountId={accountId} handle={handle} onBack={() => onBack(true)} />
            </div>

            <div className="min-w-0 space-y-5">
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2"><Code2 className="size-4 text-[rgb(var(--primary))]" aria-hidden="true" />Solution</CardTitle>
                  <label className="flex items-center gap-2 text-xs text-[rgb(var(--muted-foreground))]" htmlFor="solve-language">
                    Language
                    <select id="solve-language" value={language} onChange={(event) => changeLanguage(event.target.value)} className="input-field min-h-9 bg-[rgb(var(--background))] px-2 py-1 text-sm text-[rgb(var(--foreground))]">
                      {LANGUAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="solve-toolbar flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[rgb(var(--muted-foreground))]">Local draft</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={exportSource}>Download draft</Button>
                      {isRunning
                        ? <Button type="button" variant="outline" size="sm" leftIcon={<X className="size-4" aria-hidden="true" />} onClick={stopRun}>Stop run</Button>
                        : <Button type="button" size="sm" leftIcon={<Play className="size-4" aria-hidden="true" />} onClick={() => void handleRun()}>Run tests</Button>}
                      <Button type="button" variant="outline" size="sm" disabled={!handle || isSubmitting || !source.trim()} leftIcon={isSubmitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />} onClick={() => void handleSubmit()}>
                        {submissionUncertain ? 'Submission status unknown' : isSubmitting ? 'Submitting…' : 'Submit to Codeforces'}
                      </Button>
                    </div>
                  </div>
                  <SolveDraftTransfer draft={{
                    format: 'cf-tracker-solve-draft', version: 1, contestId: target.contestId, index: target.index,
                    language, source, comparison, tests: customTests.map(({ input, expected }) => ({ input, expected })),
                  }} disabled={running || isSubmitting} onApply={applyDraftBundle} />
                  <SolutionEditor language={language} value={source} onChange={changeSource} />
                  {exportMessage && <p role="status" className="text-xs text-[rgb(var(--muted-foreground))]">{exportMessage}</p>}
                  <p className="text-xs text-[rgb(var(--muted-foreground))]">
                    The first local run may download the {language === 'java17' ? 'Java runtime from cjrtnc.leaningtech.com' : 'compiler or runtime from cdn.jsdelivr.net'}.
                    {' '}Code runs in a browser worker. Local results do not predict the official verdict.
                  </p>
                  <LanguageStudy key={language + ':' + problemId(target)} target={target} language={language} />
                  {hasUnsavedLocalChanges && <div role="alert" className="space-y-1 text-sm text-[rgb(var(--destructive))]">
                    <p>Browser storage is unavailable. Drafts and tests are held in this tab until saving succeeds.</p>
                    <button type="button" className="underline" onClick={retryPendingLocalRecords}>Retry saving locally</button>
                  </div>}
                  {storageUnreadable && <div role="alert" className="space-y-1 text-sm text-[rgb(var(--destructive-text))]">
                    <p>Saved drafts or tests could not be read. Retry to load them. Any edits made here will be preserved.</p>
                    <button type="button" className="underline" onClick={retryLoadingLocalRecords}>Retry loading locally</button>
                  </div>}
                  {[
                    ...((readLocalRecordRecovery(DRAFT_STORAGE_KEY)[draftKey(target, language)] ?? []).filter((value): value is string => typeof value === 'string').map(value => ({ label: 'Previous saved solution', value }))),
                    ...((readLocalRecordRecovery(CUSTOM_TEST_STORAGE_KEY)[problemId(target)] ?? []).map(value => ({ label: 'Previous saved custom tests', value: JSON.stringify(value, null, 2) }))),
                  ].map((entry, index) => <details key={index} className="text-xs text-[rgb(var(--muted-foreground))]">
                    <summary className="cursor-pointer">{entry.label} {index + 1}</summary>
                    <textarea readOnly aria-label={entry.label} value={entry.value} className="input-field mt-2 min-h-24 w-full font-mono" />
                  </details>)}
                  {!handle && <p className="text-xs text-[rgb(var(--muted-foreground))]">
                    Local editing and tests work as a guest.{' '}
                    <button type="button" onClick={() => requestNavigation('search')} className="text-[rgb(var(--primary))] underline">Connect a profile to submit</button>
                  </p>}
                  {runnerMessage && <p role="status" className="text-xs text-[rgb(var(--muted-foreground))]">{runnerMessage}</p>}
                  {runnerError && <p role="alert" className="flex items-start gap-2 text-xs text-[rgb(var(--destructive-text))]"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{runnerError}</p>}
                  {submitMessage && <p role="status" className="text-xs text-[rgb(var(--success))]">{submitMessage}</p>}
                  {submitError && <p role="alert" className="text-xs text-[rgb(var(--destructive-text))]">{submitError}</p>}
                  {submissionUncertain && <div className="flex flex-wrap gap-3 text-xs">
                    <a className="underline" href={'https://codeforces.com/submissions/' + encodeURIComponent(handle)} target="_blank" rel="noreferrer">Check Codeforces submissions</a>
                    <button type="button" className="underline" onClick={releaseSubmission}>I checked, allow another submission</button>
                  </div>}
                  {!isExtensionAvailable ? (
                    <details
                      open={isExtensionSetupOpen}
                      onToggle={(event) => setIsExtensionSetupOpen(event.currentTarget.open)}
                      className="rounded-xl border border-[rgb(var(--card-border))] px-3 py-2 text-xs text-[rgb(var(--muted-foreground))]"
                    >
                      <summary className="cursor-pointer font-medium text-[rgb(var(--foreground))]">Optional: set up official Codeforces submissions</summary>
                      <p className="mt-2 leading-5">The editor and local tests work without this companion. Set it up only if you want to submit to Codeforces and receive official verdicts.</p>
                      <ol className="ml-4 mt-2 list-decimal space-y-1.5 leading-5">
                        <li>Load the project’s <code>browser-extension</code> folder as an unpacked extension in Chrome or Edge.</li>
                        <li>Open its popup on this tracker site and allow access to this site, then refresh the editor.</li>
                        <li>Sign in to Codeforces in the same browser. Submitting asks for confirmation before sending your code.</li>
                        <li>To revoke tracker access, open the popup and choose Remove access. Refresh the tracker tab afterwards.</li>
                      </ol>
                    </details>
                  ) : <p role="status" className="text-xs text-[rgb(var(--success))]">Optional Codeforces companion detected. Official submissions will use the signed-in Codeforces account in this browser.</p>}
                  {language === 'cpp17' && <p className="text-[11px] text-[rgb(var(--muted-foreground))]">{LANGUAGE_NOTES.cpp17.runtime} Official submissions use Codeforces’ full runtime.</p>}
                  {language === 'java17' && <p className="text-[11px] text-[rgb(var(--muted-foreground))]">Java 17 runs with CheerpJ Community. <a href="https://cheerpj.com" target="_blank" rel="noreferrer" className="underline underline-offset-2">Built with CheerpJ</a>.</p>}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                  <div><CardTitle>Tests</CardTitle><p className="mt-1 text-xs text-[rgb(var(--muted-foreground))]">Sample and custom input/output pairs only.</p></div>
                  <Button type="button" variant="outline" size="sm" leftIcon={<Plus className="size-4" aria-hidden="true" />} onClick={() => updateCustomTests((current) => [...current, { id: crypto.randomUUID(), input: '', expected: '' }])}>Add custom test</Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  <label className="block text-sm">Output comparison
                    <select className="input-field mt-1 block min-h-11 w-full" value={comparison}
                      onChange={event => setComparison(event.target.value as 'tokens' | 'exact')}>
                      <option value="tokens">Tokens (ignore whitespace differences)</option>
                      <option value="exact">Exact output (normalize line endings)</option>
                    </select>
                  </label>
                  <p className="text-xs text-[rgb(var(--muted-foreground))]">
                    {comparison === 'tokens' ? 'Spaces and line breaks are treated as separators. Use exact output for formatting-sensitive exercises.'
                      : 'Spaces and line breaks must match, with Windows and Unix line endings treated alike.'}
                  </p>
                  {problemQuery.data.samples.map((sample, index) => (
                    <div key={`sample-${index}`} className="space-y-2">
                      <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-medium text-[rgb(var(--muted-foreground))]">Sample {index + 1} input<textarea readOnly value={sample.input} className="input-field mt-1.5 min-h-24 resize-y font-mono text-xs leading-5" /></label>
                      <label className="text-xs font-medium text-[rgb(var(--muted-foreground))]">Expected output<textarea readOnly value={sample.output} className="input-field mt-1.5 min-h-24 resize-y font-mono text-xs leading-5" /></label>
                      </div>
                      <button type="button" className="text-xs text-[rgb(var(--primary))] underline" onClick={() =>
                        updateCustomTests(current => [...current, { id: crypto.randomUUID(), input: sample.input, expected: sample.output }])}>
                        Copy sample {index + 1} to a custom test
                      </button>
                    </div>
                  ))}
                  <TestCaseCoach onAddTest={addGuidedTest} />
                  {customTests.map((test, index) => (
                    <div key={test.id} className="rounded-xl border border-dashed border-[rgb(var(--card-border))] p-3">
                      <div className="mb-2 flex items-center justify-between gap-3"><p className="text-xs font-medium text-[rgb(var(--foreground))]">Custom test {index + 1}</p>{customTests.length > 1 && <button type="button" aria-label={`Remove custom test ${index + 1}`} className="rounded p-1 text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--destructive-text))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]" onClick={() => updateCustomTests((current) => current.filter((item) => item.id !== test.id))}><Trash2 className="size-4" aria-hidden="true" /></button>}</div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-xs text-[rgb(var(--muted-foreground))]">Input<textarea id={'custom-input-' + test.id} value={test.input} onChange={(event) => changeCustomTest(test.id, 'input', event.target.value)} placeholder="Paste custom input" className="input-field mt-1.5 min-h-24 resize-y font-mono text-xs leading-5" /></label>
                        <label className="text-xs text-[rgb(var(--muted-foreground))]">Expected output<textarea value={test.expected} onChange={(event) => changeCustomTest(test.id, 'expected', event.target.value)} placeholder="Optional expected output" className="input-field mt-1.5 min-h-24 resize-y font-mono text-xs leading-5" /></label>
                      </div>
                    </div>
                  ))}
                  {results.length > 0 && <div className="space-y-3 border-t border-[rgb(var(--card-border))] pt-4">
                    {results.map((result) => {
                      const experiment = nextTestExperiment(result);
                      return (
                      <div key={result.id} className={`rounded-xl border border-[rgb(var(--card-border))] p-3 ${result.verdict === 'passed' ? 'motion-feedback' : ''}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium text-sm text-[rgb(var(--foreground))]">{result.label}</p>
                          <span className={`inline-flex items-center gap-1 text-xs ${result.verdict === 'passed' ? 'text-[rgb(var(--success))]' : result.verdict === 'failed' ? 'text-[rgb(var(--destructive-text))]' : result.verdict === 'ran' ? 'text-[rgb(var(--muted-foreground))]' : 'text-[rgb(var(--warning))]'}`}>
                            {result.verdict === 'passed' ? <Check className="size-3.5" aria-hidden="true" /> : result.verdict === 'ran' ? <Play className="size-3.5" aria-hidden="true" /> : <CircleAlert className="size-3.5" aria-hidden="true" />}
                            {result.verdict === 'ran' ? 'output captured' : result.verdict} · {result.durationMs} ms
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">{describeTestResult(result)}</p>
                        {experiment && <p className="mt-2 text-xs">Next experiment · {experiment}</p>}
                        {result.verdict === 'error' && diagnosticHint(language, result.stderr) && <p className="text-xs">{diagnosticHint(language, result.stderr)}</p>}
                        <pre tabIndex={0} aria-label="Program output" className="mt-2 max-h-48 overflow-auto rounded-lg bg-[rgb(var(--muted))]/30 p-3 font-mono text-xs leading-5 text-[rgb(var(--foreground))]">{result.actual || '(no output)'}</pre>
                        {result.stderr && <pre tabIndex={0} aria-label="Standard error" className="mt-2 max-h-32 overflow-auto rounded-lg bg-[rgb(var(--muted))]/30 p-3 font-mono text-xs leading-5 text-[rgb(var(--warning-text))]">{result.stderr}</pre>}
                      </div>
                    ); })}
                  </div>}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

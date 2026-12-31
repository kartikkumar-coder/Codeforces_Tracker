import { useState } from 'react';
import { DEEP_STUDY, MASTERY_STUDY } from '@/features/practice/model/masteryStudy';
import { MASTERY_LEVELS, type MasteryLevel } from '@/features/practice/model/mastery';
import { STUDY_REASONING } from '@/features/practice/study/reasoning';
import { STUDY_LABS } from '@/features/practice/study/labs';
import { STUDY_REFERENCES } from '@/features/practice/study/references';
import { INTERACTIVE_LESSONS } from '@/features/practice/study/interactive';
import { InteractiveStudy } from '@/features/practice/components/InteractiveStudy';
import { GuidedReasoning } from '@/features/practice/components/GuidedReasoning';
import { AlgorithmWalkthrough } from '@/features/practice/components/AlgorithmWalkthrough';
import { StudyLabWorkspace } from '@/features/practice/components/StudyLabWorkspace';
import { TransferPractice } from '@/features/practice/components/TransferPractice';
import { TransferChallenge } from '@/features/practice/components/TransferChallenge';
import { SolutionCompletion } from '@/features/practice/components/SolutionCompletion';
import { SOLUTION_COMPLETIONS } from '@/features/practice/study/solutionCompletions';
import { isTransferTopic } from '@/features/practice/model/transferTask';
import type { RunnableLabTopic } from '@/features/practice/model/studyLab';
import labCases from '@/features/practice/study/labCases.json';
import { WALKTHROUGH_TOPICS } from '@/features/practice/study/walkthroughs';

interface TopicStudyReaderProps {
  learningKey?: string;
  allowLegacyLabRecovery?: boolean;
  topicId: string;
  level: MasteryLevel;
  studied: boolean;
  onStudied: () => void;
  onPractice: () => void;
}

export default function TopicStudyReader({ learningKey = 'guest', allowLegacyLabRecovery = false, topicId, level, studied, onStudied, onPractice }: TopicStudyReaderProps) {
  const [copyStatus, setCopyStatus] = useState('');
  const chapter = MASTERY_STUDY[topicId]?.[level];
  const deepDives = level === 'advanced' ? DEEP_STUDY[topicId] : [];
  const reasoning = STUDY_REASONING[topicId];
  const check = reasoning?.checks[level];
  const interactive = INTERACTIVE_LESSONS[topicId]?.[level];
  const walkthrough = WALKTHROUGH_TOPICS.find(topic => topic === topicId);
  const lab = level === 'advanced' ? STUDY_LABS[topicId] : undefined;
  const reference = level === 'advanced' ? STUDY_REFERENCES[topicId] : undefined;
  const completion = level === 'foundation' ? SOLUTION_COMPLETIONS[topicId] : undefined;
  const copyReference = async () => {
    if (!reference) return;
    try {
      await navigator.clipboard.writeText(reference);
      setCopyStatus('Reference copied.');
    } catch {
      setCopyStatus('Could not copy. Select the code to copy it manually.');
    }
  };
  if (!chapter) return <p role="status">Study material is unavailable for this topic.</p>;

  return (
    <article className="space-y-5 text-sm leading-6 text-[rgb(var(--foreground))]">
      <div>
        <h5 className="text-xs font-semibold text-[rgb(var(--muted-foreground))]">
          {MASTERY_LEVELS.find(item => item.id === level)?.label} study material
        </h5>
        <h6 className="mt-1 text-xl font-semibold leading-7">{chapter.title}</h6>
      </div>
      {reasoning && <aside className="space-y-2 border-l-2 border-[rgb(var(--primary))] pl-4" aria-label="Choosing the technique">
        <p><strong>When to use it.</strong> {reasoning.decision}</p>
        <p><strong>Boundary to check.</strong> {reasoning.limit}</p>
      </aside>}
      <div className="max-w-3xl space-y-2">
        {chapter.theory.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <section>
        <h6 className="font-semibold">Algorithm steps</h6>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          {chapter.steps.map(step => <li key={step}>{step}</li>)}
        </ol>
      </section>
      {walkthrough && <AlgorithmWalkthrough key={walkthrough} topic={walkthrough} />}
      {interactive || !check ? <section className="rounded-lg border border-[rgb(var(--card-border))] p-4">
        <h6 className="font-semibold">Worked example</h6>
        <p className="mt-1">{chapter.example[0]}</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 text-[rgb(var(--muted-foreground))]">
          {chapter.example.slice(1).map(step => <li key={step}>{step}</li>)}
        </ol>
      </section> : <GuidedReasoning key={topicId + ':' + level} example={chapter.example} check={check} />}
      {interactive && <InteractiveStudy key={topicId + ':' + level} lesson={interactive} />}
      {completion && <SolutionCompletion key={'completion:' + topicId + ':' + level} exercise={completion} />}
      {level === 'foundation' && <TransferPractice key={'transfer:' + topicId} topicId={topicId} onPractice={onPractice} />}
      {level === 'foundation' && isTransferTopic(topicId) && <TransferChallenge key={learningKey + ':' + topicId} learningKey={learningKey} topic={topicId} />}
      {chapter.code && <section>
        <h6 className="font-semibold">Implementation outline</h6>
        <p className="text-[rgb(var(--muted-foreground))]">Language-neutral pseudocode</p>
        <pre tabIndex={0} aria-label="Implementation pseudocode"
          className="mt-2 overflow-x-auto rounded-lg bg-[rgb(var(--background))] p-3 text-xs leading-5 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
          <code>{chapter.code}</code>
        </pre>
      </section>}
      <section>
        <h6 className="font-semibold">Complexity</h6>
        <p className="mt-1">{chapter.complexity}</p>
      </section>
      <section>
        <h6 className="font-semibold">Common mistakes</h6>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {chapter.pitfalls.map(pitfall => <li key={pitfall}>{pitfall}</li>)}
        </ul>
      </section>
      {deepDives && deepDives.length > 0 && <section className="space-y-4 border-t border-[rgb(var(--card-border))] pt-4">
        <h6 className="text-base font-semibold">Advanced study</h6>
        {deepDives.map(dive => <div key={dive.title} className="space-y-2">
          <p className="font-semibold">{dive.title}</p>
          <div className="max-w-3xl space-y-2">
            {dive.theory.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <p className="font-medium">Worked example</p>
          <ol className="list-decimal space-y-1 pl-5 text-[rgb(var(--muted-foreground))]">
            {dive.example.map(step => <li key={step}>{step}</li>)}
          </ol>
          <p className="text-[rgb(var(--muted-foreground))]">{dive.takeaway}</p>
        </div>)}
      </section>}
      {check && interactive && <section className="space-y-2 rounded-lg border border-[rgb(var(--card-border))] p-4">
        <h6 className="font-semibold">Check your reasoning</h6>
        <p>{check.prompt}</p>
        <p className="text-[rgb(var(--muted-foreground))]">Work out your answer before opening the explanation.</p>
        <details>
          <summary className="cursor-pointer text-[rgb(var(--primary))]">Show a hint</summary>
          <p className="mt-1">{check.hint}</p>
        </details>
        <details>
          <summary className="cursor-pointer text-[rgb(var(--primary))]">Show reasoning</summary>
          <p className="mt-1">{check.explanation}</p>
        </details>
      </section>}
      {lab && <section className="space-y-2 rounded-lg border border-[rgb(var(--card-border))] p-4">
        <h6 className="font-semibold">Practice lab</h6>
        <p className="font-medium">{lab.title}</p>
        <p>{lab.task}</p>
        <p className="text-[rgb(var(--muted-foreground))]"><strong>Constraints.</strong> {lab.limits}</p>
        <p><strong>Example.</strong> {lab.example}</p>
        {Object.hasOwn(labCases, topicId) && <StudyLabWorkspace scope={learningKey} allowLegacyRecovery={allowLegacyLabRecovery} topic={topicId as RunnableLabTopic} />}
        <details>
          <summary className="cursor-pointer text-[rgb(var(--primary))]">Show a lab hint</summary>
          <p className="mt-1">{lab.hint}</p>
        </details>
        <details>
          <summary className="cursor-pointer text-[rgb(var(--primary))]">Review the solution</summary>
          <div className="mt-2 space-y-2">
            <p><strong>Approach.</strong> {lab.solution}</p>
            <p><strong>Why it works.</strong> {lab.justification}</p>
            <p><strong>Test cases.</strong> {lab.test}</p>
          </div>
        </details>
        {reference && <details>
          <summary className="cursor-pointer text-[rgb(var(--primary))]">View GNU C++17 reference</summary>
          <p className="mt-2 text-[rgb(var(--muted-foreground))]">
            This function reference implements the lab. Add input parsing and a main function for a submission.
          </p>
          <button type="button" onClick={() => void copyReference()}
            className="mt-2 min-h-11 rounded-lg px-2 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            Copy C++ reference
          </button>
          <span role="status" className="ml-2 text-[rgb(var(--muted-foreground))]">{copyStatus}</span>
          <pre tabIndex={0} aria-label="GNU C++17 lab reference"
            className="mt-2 overflow-x-auto rounded-lg bg-[rgb(var(--background))] p-3 text-xs leading-5 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            <code>{reference}</code>
          </pre>
        </details>}
      </section>}
      {!lab && STUDY_LABS[topicId] && Object.hasOwn(labCases, topicId) &&
        <section className="space-y-2 rounded-lg border border-[rgb(var(--card-border))] p-4">
          <h6 className="font-semibold">Optional coding challenge</h6>
          <p className="font-medium">{STUDY_LABS[topicId].title}</p>
          <p>This advanced lab is available whenever you want an extra challenge.</p>
          <details>
            <summary className="cursor-pointer text-[rgb(var(--primary))]">Read the challenge</summary>
            <p className="mt-2">{STUDY_LABS[topicId].task}</p>
            <p><strong>Constraints.</strong> {STUDY_LABS[topicId].limits}</p>
            <p><strong>Example.</strong> {STUDY_LABS[topicId].example}</p>
          </details>
          <StudyLabWorkspace scope={learningKey} allowLegacyRecovery={allowLegacyLabRecovery} topic={topicId as RunnableLabTopic} />
        </section>}
      <section className="border-t border-[rgb(var(--card-border))] pt-4">
        <h6 className="font-semibold">Apply this chapter</h6>
        <p className="mt-1">{chapter.practice}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" onClick={onPractice}
            className="min-h-11 rounded-lg px-2 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            Practice this level
          </button>
          <button type="button" onClick={onStudied} aria-pressed={studied}
            className="min-h-11 rounded-lg px-2 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            {studied ? 'Studied · undo' : 'Mark this study material complete'}
          </button>
        </div>
      </section>
    </article>
  );
}

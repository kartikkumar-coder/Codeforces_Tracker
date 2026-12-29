import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { beginnerTopics, parseTopicRoute, publicTopic, topicGroups, topicPath, topicPracticePath } from '@/features/public/topics/publicTopics';
import { WORKED_QUESTIONS } from '@/features/public/topics/workedQuestions';

export function PublicTopicSite({ pathname }: { pathname: string }) {
  const route = parseTopicRoute(pathname);
  const lesson = route?.kind === 'topic' ? publicTopic(route.id) : null;
  const prerequisites = lesson?.topic.prerequisites.flatMap(id => {
    const topic = PRACTICE_TOPICS.find(item => item.id === id);
    return topic ? [topic] : [];
  }) ?? [];
  const next = lesson ? PRACTICE_TOPICS[PRACTICE_TOPICS.findIndex(item => item.id === lesson.topic.id) + 1] : undefined;
  return (
    <div className="topic-site">
      <a className="topic-skip" href="#topic-main">Skip to lesson content</a>
      <header className="topic-header">
        <nav className="topic-header-inner" aria-label="Public navigation">
          <a className="topic-brand" href="/">CF Tracker</a>
          <a href="/topics/" aria-current={route?.kind === 'index' ? 'page' : undefined}>Topics</a>
          <a className="topic-header-practice" href="/practice">Practice</a>
        </nav>
      </header>
      <main id="topic-main" className="topic-main" tabIndex={-1}>
        {route?.kind === 'index' ? <>
          <h1>Competitive programming topics</h1>
          <p className="topic-intro">Explore the curriculum by stage. Each lesson includes an explanation, a worked example and a way to continue into Practice.</p>
          <section className="topic-starter" id="start-here" aria-labelledby="topic-starter-title">
            <h2 id="topic-starter-title">Start here if you’re new</h2>
            <p>Try these foundations in order. Each lesson links to matching practice problems.</p>
            <ol>{beginnerTopics().map(topic => <li key={topic.id}>
              <a href={topicPath(topic.id)}>{topic.title}</a><span>{topic.goal}</span>
            </li>)}</ol>
          </section>
          <section className="topic-starter" aria-labelledby="worked-questions-title">
            <h2 id="worked-questions-title">Questions with worked answers</h2>
            <ul>{WORKED_QUESTIONS.map(question => <li key={question.topicId}>
              <a href={topicPath(question.topicId) + '#worked-question'}>{question.question}</a>
            </li>)}</ul>
          </section>
          {topicGroups().map(({ stage, topics }) => <section className="topic-group" key={stage} aria-label={stage}>
            <h2>{stage}</h2>
            <ul className="topic-grid">{topics.map(topic => <li key={topic.id}>
              <a href={topicPath(topic.id)}><strong>{topic.title}</strong><span>{topic.goal}</span></a>
            </li>)}</ul>
          </section>)}
        </> : lesson ? <>
          <nav className="topic-breadcrumb" aria-label="Breadcrumb"><a href="/topics/">All topics</a><span aria-hidden="true">/</span><span aria-current="page">{lesson.topic.title}</span></nav>
          <article>
            <p className="topic-stage">{lesson.topic.stage}</p>
            <h1>{lesson.topic.title}</h1>
            <p className="topic-intro">{lesson.topic.goal}</p>
            <section><h2>Recognize the pattern</h2><p>{lesson.topic.recognition}</p></section>
            <section><h2>Foundation lesson</h2><h3>{lesson.study.foundation.title}</h3>
              {lesson.study.foundation.theory.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
              <ol>{lesson.study.foundation.steps.map(step => <li key={step}>{step}</li>)}</ol>
            </section>
            <section><h2>Worked example</h2>
              <ol>{lesson.study.foundation.example.map(step => <li key={step}>{step}</li>)}</ol>
              <p><strong>Complexity.</strong> {lesson.study.foundation.complexity}</p>
            </section>
            {lesson.workedQuestion && <section id="worked-question" aria-labelledby="worked-question-title">
              <h2 id="worked-question-title">{lesson.workedQuestion.question}</h2>
              <p>{lesson.workedQuestion.setup}</p>
              <ol>{lesson.workedQuestion.steps.map(step => <li key={step}>{step}</li>)}</ol>
              <p><strong>Complexity.</strong> {lesson.workedQuestion.complexity}</p>
              <p><strong>Watch for.</strong> {lesson.workedQuestion.limitation}</p>
              <details><summary>Try a related check</summary><p>{lesson.workedQuestion.check}</p>
                <details><summary>Show the answer</summary><p>{lesson.workedQuestion.answer}</p></details>
              </details>
              <p>Continue with <a href={topicPath(lesson.workedQuestion.relatedTopicId)}>
                {PRACTICE_TOPICS.find(topic => topic.id === lesson.workedQuestion?.relatedTopicId)?.title}
              </a>. {lesson.workedQuestion.relatedReason}</p>
              <a className="topic-cta" href={topicPracticePath(lesson.topic.id, 'foundation')}>Practice this question's topic</a>
            </section>}
            <section><h2>Common mistakes</h2><ul>{lesson.study.foundation.pitfalls.map(item => <li key={item}>{item}</li>)}</ul></section>
            {lesson.check && <section><h2>Check your reasoning</h2><p>{lesson.check.prompt}</p>
              <details><summary>Show a hint</summary><p>{lesson.check.hint}</p></details>
              <details><summary>Show the explanation</summary><p>{lesson.check.explanation}</p></details>
            </section>}
            <section><h2>Apply the foundation lesson</h2>
              <p><strong>Try this first.</strong> {lesson.study.foundation.practice}</p>
              <p>Try problems at the Foundation level for this topic.</p>
              <a className="topic-cta" href={topicPracticePath(lesson.topic.id, 'foundation')}>Practice {lesson.topic.title}</a>
            </section>
            <section><h2>Continue learning</h2><h3>{lesson.study.developing.title}</h3>
              {lesson.study.developing.theory.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
              <p><strong>Try it.</strong> {lesson.study.developing.practice}</p>
              <a className="topic-cta" href={topicPracticePath(lesson.topic.id, 'developing')}>Practice developing {lesson.topic.title}</a>
            </section>
          </article>
          {(prerequisites.length > 0 || next) && <nav className="topic-related" aria-label="Related topics">
            {prerequisites.length > 0 && <div><h2>Prerequisites</h2><ul>{prerequisites.map(topic => <li key={topic.id}><a href={topicPath(topic.id)}>{topic.title}</a></li>)}</ul></div>}
            {next && <div><h2>Next in the curriculum</h2><a href={topicPath(next.id)}>{next.title}</a></div>}
          </nav>}
        </> : <><h1>Topic not found</h1><p>This topic is not in the public curriculum.</p><a href="/topics/">Browse all topics</a></>}
      </main>
      <footer className="topic-footer"><a href="/">CF Tracker home</a><a href="/topics/">All topics</a></footer>
    </div>
  );
}

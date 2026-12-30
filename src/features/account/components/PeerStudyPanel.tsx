import { useEffect, useRef, useState, type FormEvent } from 'react';
import { requestPracticeTopic } from '@/app/navigation';
import { peerStudyApi, type InvitationPreview, type SharedGoal, type StudyChallenge } from '@/features/account/peerStudyApi';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { isPracticeTopicId } from '@/features/practice/model/topicIds';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';

const fieldClass = 'rounded-lg border border-[rgb(var(--outline-border))] bg-[rgb(var(--background))] px-3 py-2 text-sm';
const buttonClass = 'rounded-lg border border-[rgb(var(--outline-border))] px-3 py-2 text-sm font-medium disabled:opacity-50 focus-visible:outline-2';
const initialGoal: SharedGoal = { target: 3, completed: 0 };
const topicTitle = (id: string) => PRACTICE_TOPICS.find(topic => topic.id === id)?.title ?? id;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The request failed. Please retry.';

function displayTime(seconds: number | null | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

function GoalFields({ goal, onChange }: { goal: SharedGoal; onChange: (goal: SharedGoal) => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Problems to solve
        <input className={fieldClass + ' w-28'} type="number" min={1} max={20} required value={goal.target}
          onChange={event => {
            const target = Number(event.target.value);
            onChange({ target, completed: Math.min(goal.completed, target) });
          }} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Completed
        <input className={fieldClass + ' w-28'} type="number" min={0} max={goal.target} required value={goal.completed}
          onChange={event => onChange({ ...goal, completed: Number(event.target.value) })} />
      </label>
    </div>
  );
}

function FriendSelect({ friends, value, onChange }: { friends: string[]; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      Saved friend
      <select className={fieldClass} required value={friends.includes(value) ? value : ''} onChange={event => onChange(event.target.value)}>
        <option value="">Choose a friend</option>
        {friends.map(friend => <option key={friend} value={friend}>{friend}</option>)}
      </select>
    </label>
  );
}

function ChallengeRow({ challenge, disabled, onUpdate, onRevoke }: {
  challenge: StudyChallenge;
  disabled: boolean;
  onUpdate: (goal: SharedGoal) => void;
  onRevoke: () => void;
}) {
  const [goal, setGoal] = useState(challenge.ownGoal);
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="space-y-3 rounded-xl border border-[rgb(var(--outline-border))] p-4">
      <h4 className="font-semibold">{topicTitle(challenge.topicId)} · {challenge.otherHandle}</h4>
      <p className="text-sm">
        {challenge.status === 'pending' ? 'Invitation pending' : `Friend shared ${challenge.otherGoal?.completed} of ${challenge.otherGoal?.target} problems completed.`}
      </p>
      {challenge.status === 'pending' && displayTime(challenge.expiresAt) &&
        <p className="text-sm">Invitation expires {displayTime(challenge.expiresAt)}.</p>}
      <p className="text-sm">Your goal last updated {displayTime(challenge.ownGoalUpdatedAt) ?? 'at an unknown time'}.</p>
      {challenge.status === 'active' &&
        <p className="text-sm">Friend’s goal last updated {displayTime(challenge.otherGoalUpdatedAt) ?? 'at an unknown time'}.</p>}
      {isPracticeTopicId(challenge.topicId) && <div className="space-y-1 text-sm">
        <a className="inline-flex min-h-11 items-center text-[rgb(var(--primary-text))] underline"
          href={'/practice?topic=' + encodeURIComponent(challenge.topicId)} onClick={event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            requestPracticeTopic(challenge.topicId);
          }}>Open {topicTitle(challenge.topicId)} in Practice</a>
        <p className="text-[rgb(var(--muted-foreground))]">Return here to update your shared goal when you choose.</p>
      </div>}
      <form className="space-y-2" onSubmit={event => { event.preventDefault(); onUpdate(goal); }}>
        <GoalFields goal={goal} onChange={setGoal} />
        <button className={buttonClass} disabled={disabled} type="submit">Save shared goal</button>
      </form>
      {confirm ? (
        <div className="flex flex-wrap gap-2">
          <button className={buttonClass} type="button" disabled={disabled} onClick={onRevoke}>Confirm revoke</button>
          <button className={buttonClass} type="button" onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      ) : (
        <button className={buttonClass} type="button" disabled={disabled} onClick={() => setConfirm(true)}>Revoke challenge</button>
      )}
    </li>
  );
}

/** Remount with the account ID as key whenever the signed-in account changes. */
export function PeerStudyPanel({ account, friends }: { account: string; friends: string[] }) {
  const [challenges, setChallenges] = useState<StudyChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [friend, setFriend] = useState('');
  const [topic, setTopic] = useState('implementation');
  const [goal, setGoal] = useState<SharedGoal>(initialGoal);
  const [token, setToken] = useState('');
  const [createdToken, setCreatedToken] = useState('');
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [joinFriend, setJoinFriend] = useState('');
  const [joinGoal, setJoinGoal] = useState<SharedGoal>(initialGoal);
  const controller = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);

  async function copyCode() {
    if (!createdToken) return;
    try {
      await navigator.clipboard.writeText(createdToken);
      setNotice('Invitation code copied. Send it privately to your intended friend.');
    } catch {
      codeInput.current?.focus();
      codeInput.current?.select();
      setNotice('Copy is unavailable. Select and copy the invitation code manually.');
    }
  }

  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    inFlight.current = false;
    void peerStudyApi.list(account, current.signal).then(result => {
      if (!current.signal.aborted) setChallenges(result);
    }).catch((cause: unknown) => {
      if (!current.signal.aborted) setError(errorText(cause));
    }).finally(() => {
      if (!current.signal.aborted) setLoading(false);
    });
    return () => current.abort();
  }, [account, retry]);

  async function perform(action: (signal: AbortSignal) => Promise<void>, refresh: boolean) {
    const current = controller.current;
    if (!current || current.signal.aborted || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action(current.signal);
      if (refresh) {
        try {
          const result = await peerStudyApi.list(account, current.signal);
          if (!current.signal.aborted) setChallenges(result);
        } catch {
          if (!current.signal.aborted) setError('The change was saved, but the list could not be refreshed. Retry the list.');
        }
      }
    } catch (cause) {
      if (!current.signal.aborted) setError(errorText(cause));
    } finally {
      if (!current.signal.aborted) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!friends.includes(friend)) return;
    void perform(async signal => {
      const result = await peerStudyApi.create(account, friend, topic, goal, signal);
      if (signal.aborted) return;
      setCreatedToken(result.token);
      setNotice('Invitation created. Share the code only with your intended friend.');
    }, true);
  }

  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreview(null);
    void perform(async signal => {
      const result = await peerStudyApi.preview(account, token.trim(), signal);
      if (!signal.aborted) setPreview(result);
    }, false);
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || !friends.includes(joinFriend)) return;
    void perform(async signal => {
      await peerStudyApi.accept(account, token.trim(), joinFriend, joinGoal, signal);
      if (signal.aborted) return;
      setPreview(null);
      setToken('');
      setNotice('Challenge joined and your goal shared.');
    }, true);
  }

  const disabled = busy || loading;
  return (
    <Card padding="lg" className="relative z-10">
      <CardHeader><CardTitle>Peer study</CardTitle></CardHeader>
      <CardContent>
        <section aria-label="Optional peer study" className="space-y-5">
          <p className="text-sm">Choose what to share with one friend. Your topic, problem goal, completion count and last update time are shared. Journal entries, code and notes stay private.</p>
          <p className="text-sm">Friend handles are labels from your own list. They do not verify identity or establish a reciprocal friendship. Confirm the invitation with your friend before sharing. Goals are updated manually.</p>
          {error && <p role="alert" className="text-sm text-[rgb(var(--destructive-text))]">{error}</p>}
          {notice && <p role="status" className="text-sm">{notice}</p>}
          {loading && <p role="status">Loading study challenges…</p>}
          <button className={buttonClass} type="button" disabled={disabled} onClick={() => {
            setLoading(true); setError(''); setRetry(value => value + 1);
          }}>Refresh challenges</button>
          {createdToken && (
            <div className="space-y-2">
              <label className="flex flex-col gap-1 text-sm">
                Single-use invitation code
                <input ref={codeInput} className={fieldClass} readOnly value={createdToken} onFocus={event => event.target.select()} />
              </label>
              <p className="text-sm">Copy this code and send it privately. It expires after seven days.</p>
              <button className={buttonClass} type="button" onClick={() => void copyCode()}>Copy invitation code</button>
              <button className={buttonClass} type="button" onClick={() => setCreatedToken('')}>Dismiss code</button>
            </div>
          )}
          {friends.length === 0 && <p className="text-sm">Add a friend to your list before creating or joining a challenge.</p>}
          <form className="space-y-3" onSubmit={create}>
            <h3 className="font-semibold">Create an invitation</h3>
            <fieldset disabled={disabled || friends.length === 0} className="space-y-3">
              <FriendSelect friends={friends} value={friend} onChange={setFriend} />
              <label className="flex flex-col gap-1 text-sm">
                Study topic
                <select className={fieldClass} value={topic} onChange={event => setTopic(event.target.value)}>
                  {PRACTICE_TOPICS.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              </label>
              <GoalFields goal={goal} onChange={setGoal} />
              <button className={buttonClass} type="submit">Share goal and create invitation</button>
            </fieldset>
          </form>
          <form className="space-y-3" onSubmit={inspect}>
            <h3 className="font-semibold">Join an invitation</h3>
            <label className="flex flex-col gap-1 text-sm">
              Invitation code
              <input className={fieldClass} required autoComplete="off" spellCheck={false} value={token} disabled={disabled}
                onChange={event => { setToken(event.target.value); setPreview(null); }} />
            </label>
            <button className={buttonClass} disabled={disabled} type="submit">Preview invitation</button>
          </form>
          {preview && (
            <form className="space-y-3" onSubmit={join}>
              <p className="text-sm">{topicTitle(preview.topicId)} · Inviter shared {preview.goal.completed} of {preview.goal.target} problems completed.</p>
              <fieldset disabled={disabled || friends.length === 0} className="space-y-3">
                <FriendSelect friends={friends} value={joinFriend} onChange={setJoinFriend} />
                <GoalFields goal={joinGoal} onChange={setJoinGoal} />
                <button className={buttonClass} type="submit">Share goal and join</button>
              </fieldset>
            </form>
          )}
          <div className="space-y-3">
            <h3 className="font-semibold">Your challenges</h3>
            {!loading && challenges.length === 0 && <p className="text-sm">No study challenges yet.</p>}
            <ul className="space-y-3">
              {challenges.map(challenge => (
                <ChallengeRow key={`${challenge.id}:${challenge.ownGoal.target}:${challenge.ownGoal.completed}`}
                  challenge={challenge} disabled={disabled}
                  onUpdate={next => void perform(async signal => {
                    await peerStudyApi.update(account, challenge.id, next, signal);
                    if (!signal.aborted) setNotice('Shared goal updated.');
                  }, true)}
                  onRevoke={() => void perform(async signal => {
                    await peerStudyApi.revoke(account, challenge.id, signal);
                    if (!signal.aborted) { setCreatedToken(''); setNotice('Challenge revoked for both participants.'); }
                  }, true)} />
              ))}
            </ul>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}

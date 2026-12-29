import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Mail, Send } from 'lucide-react';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { useAccountStore } from '@/shared/state/accountStore';
import { cfApi } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';
import type { NotificationPreferences, NotificationSettings as SettingsData } from '@/shared/types/notificationTypes';
import { browserAlertsEnabled, inboxKey, notificationSettingsKey, setBrowserAlerts } from '@/shared/hooks/useNotifications';
import { formatDeviceTime, nextMondayTarget } from '@/features/notifications/nextReminder';

const options = [
  { key: 'contest_reminder', label: 'Contest reminders', description: 'An in-app alert up to one hour before a Codeforces contest.' },
  { key: 'rating_change', label: 'Rating changes', description: 'An alert when a recent contest updates your rating.' },
  { key: 'streak_reminder', label: 'Streak reminders', description: 'A daily reminder when yesterday’s solving streak is at risk.' },
  { key: 'weekly_summary', label: 'Weekly summary', description: 'A weekly summary of recent submissions and accepted problems.' },
  { key: 'practice_reminder', label: 'Weekly practice reminder', description: 'An in-app link to your weekly practice dashboard.' },
  { key: 'new_features', label: 'New features', description: 'Occasional announcements about tracker updates.' },
] as const;

function SettingsForm({ initial, accountId, suggestedHandle }: {
  initial: SettingsData; accountId: string; suggestedHandle: string;
}) {
  const client = useQueryClient();
  const [settings, setSettings] = useState(initial);
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    ...initial.preferences, handle: initial.preferences.handle || suggestedHandle,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [browserEnabled, setBrowserEnabled] = useState(browserAlertsEnabled);
  const [browserPending, setBrowserPending] = useState(false);
  const browserRequest = useRef(false);
  const [token, setToken] = useState(() => {
    const match = window.location.hash.match(/^#notification-verify=([A-Za-z0-9_-]+)$/);
    return match?.[1] ?? '';
  });
  function reportError(err: unknown) { setError(toApiError(err).message); setMessage(null); }
  function reportSuccess(text: string) { setError(null); setMessage(text); }
  const save = useMutation({
    mutationFn: () => cfApi.saveNotificationSettings(accountId, prefs),
    onSuccess: data => {
      setSettings(data);
      setPrefs(data.preferences);
      client.setQueryData(notificationSettingsKey(accountId), data);
      reportSuccess('Notification preferences saved.');
    },
    onError: reportError,
  });
  const test = useMutation({
    mutationFn: () => cfApi.testNotification(accountId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: inboxKey(accountId) });
      reportSuccess('Test notification added to your inbox.');
    },
    onError: reportError,
  });
  const requestEmail = useMutation({
    mutationFn: () => cfApi.requestNotificationEmail(accountId),
    onSuccess: () => reportSuccess('Verification email sent. Open its link while signed in.'),
    onError: reportError,
  });
  const retryEmail = useMutation({
    mutationFn: () => cfApi.retryNotificationEmail(accountId),
    onSuccess: () => {
      setSettings(previous => ({ ...previous, email_failures: 0 }));
      reportSuccess('Failed emails queued for the next scheduled check.');
    },
    onError: reportError,
  });
  const verify = useMutation({
    mutationFn: () => cfApi.verifyNotificationEmail(accountId, token),
    onSuccess: () => {
      setToken('');
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setSettings(previous => ({ ...previous, email_verified: true }));
      void client.invalidateQueries({ queryKey: notificationSettingsKey(accountId) });
      reportSuccess('Email verified. You can now enable weekly emails.');
    },
    onError: reportError,
  });
  const update = <K extends keyof NotificationPreferences>(key: K, value: NotificationPreferences[K]) => {
    setPrefs(previous => ({ ...previous, [key]: value }));
    setMessage(null);
    setError(null);
  };
  const dirty = JSON.stringify(prefs) !== JSON.stringify(settings.preferences);
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setOpenedAt(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const windows = useMemo(() => ({
    summary: nextMondayTarget(openedAt, 'UTC', prefs.reminder_hour),
    practice: nextMondayTarget(openedAt, prefs.time_zone, prefs.practice_hour),
  }), [openedAt, prefs.reminder_hour, prefs.time_zone, prefs.practice_hour]);
  return (
    <form className="notification-settings" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
      <div className="notification-settings__field">
        <label htmlFor="notification-handle">Codeforces handle</label>
        <input id="notification-handle" value={prefs.handle} maxLength={24} placeholder="Enter your handle"
          onChange={event => update('handle', event.target.value)} />
        <p>Activity alerts follow this public Codeforces profile across your devices.</p>
      </div>
      <div className="notification-settings__options">
        {options.map(option => (
          <label key={option.key} className="notification-option">
            <span><strong>{option.label}</strong><small>{option.description}</small></span>
            <input type="checkbox" role="switch" checked={prefs[option.key]}
              onChange={event => {
                update(option.key, event.target.checked);
                if (option.key === 'weekly_summary' && !event.target.checked) update('weekly_email', false);
              }} />
          </label>
        ))}
      </div>
      <div className="notification-settings__field">
        <label htmlFor="notification-hour">Reminder and summary time</label>
        <select id="notification-hour" value={prefs.reminder_hour}
          onChange={event => update('reminder_hour', Number(event.target.value))}>
          {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00 UTC</option>)}
        </select>
        <p>Existing activity reminders and summaries use UTC. Scheduled checks run every 15 minutes.</p>
        {prefs.weekly_summary && windows.summary !== null &&
          <p>Next Monday summary target in your device’s time zone: {formatDeviceTime(windows.summary)}.</p>}
      </div>
      <details className="notification-settings__delivery">
        <summary className="cursor-pointer font-semibold">Preview weekly summary</summary>
        <div className="mt-3 space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
          <p className="text-sm text-[rgb(var(--muted-foreground))]">Example only. Your summary uses the selected handle’s recent activity.</p>
          <p className="font-semibold">Your weekly activity summary</p>
          <p>8 submissions and 3 distinct accepted problems in the last 7 days (up to 1,000 recent submissions).</p>
          <a href="/practice" target="_blank" rel="noopener noreferrer" className="inline-block text-[rgb(var(--primary))] underline">
            Open Practice <span className="text-sm">(opens in a new tab)</span>
          </a>
        </div>
        <p className="mt-2 text-sm text-[rgb(var(--muted-foreground))]">Opening this preview does not enable or send notifications.</p>
      </details>
      {prefs.practice_reminder && <fieldset className="notification-settings__field">
        <legend>Weekly practice reminder</legend>
        <label htmlFor="practice-reminder-zone">Time zone</label>
        <input id="practice-reminder-zone" value={prefs.time_zone} maxLength={64}
          onChange={event => update('time_zone', event.target.value)} />
        <Button type="button" variant="outline" size="sm" onClick={() => {
          const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
          if (zone) update('time_zone', zone);
        }}>Use this device’s time zone</Button>
        {([
          ['practice_hour', 'Monday reminder time'], ['quiet_start', 'Quiet hours start'], ['quiet_end', 'Quiet hours end'],
        ] as const).map(([key, label]) => <div key={key}>
          <label htmlFor={'practice-' + key}>{label}</label>
          <select id={'practice-' + key} value={prefs[key]} onChange={event => update(key, Number(event.target.value))}>
            {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>)}
          </select>
        </div>)}
        <p>Times use the selected zone. Equal quiet hours turn quiet hours off. A delayed reminder is sent after quiet hours.</p>
        {windows.practice !== null
          ? <p>Next Monday target in your device’s time zone: {formatDeviceTime(windows.practice)}. Quiet hours and scheduled checks can delay delivery.</p>
          : <p role="status">Enter a valid time zone to preview the next Monday target.</p>}
      </fieldset>}
      <section className="notification-settings__delivery">
        <h3><Mail size={17} aria-hidden="true" /> Weekly email</h3>
        {!settings.email_available ? <p>Email delivery is unavailable until the server’s email provider is configured.</p> :
          !settings.email_verified ? (
            <>
              <p>Verify your account email to receive weekly summaries.</p>
              <Button type="button" variant="outline" size="sm" disabled={requestEmail.isPending}
                onClick={() => requestEmail.mutate()}>Send verification email</Button>
              {token && <Button type="button" variant="outline" size="sm" disabled={verify.isPending}
                onClick={() => verify.mutate()}>Confirm email verification</Button>}
            </>
          ) : (
            <label className="notification-option">
              <span><strong>Email weekly summaries</strong><small>Send summaries to your verified account email.</small></span>
              <input type="checkbox" role="switch" disabled={!prefs.weekly_summary} checked={prefs.weekly_email}
                onChange={event => update('weekly_email', event.target.checked)} />
            </label>
          )}
        {settings.email_failures > 0 && <div role="alert">
          <p>Some email deliveries failed. Check the server’s email configuration.</p>
          <Button type="button" variant="outline" size="sm" disabled={retryEmail.isPending || !settings.email_available}
            onClick={() => retryEmail.mutate()}>Retry failed emails</Button>
        </div>}
      </section>
      <section className="notification-settings__delivery">
        <h3><Bell size={17} aria-hidden="true" /> This browser</h3>
        <label className="notification-option">
          <span><strong>Browser alerts while the tracker is open</strong><small>
            {typeof Notification === 'undefined' ? 'This browser does not support notifications.' :
              Notification.permission === 'denied' ? 'Permission is blocked. Change the notification permission in your browser settings.' :
                'Permission is managed by this browser.'}
          </small></span>
          <input type="checkbox" role="switch" checked={browserEnabled} disabled={typeof Notification === 'undefined' || browserPending}
            onChange={async event => {
              if (browserRequest.current) return;
              browserRequest.current = true;
              setBrowserPending(true);
              const checked = event.target.checked;
              try {
                const enabled = await setBrowserAlerts(checked);
                setBrowserEnabled(enabled);
                if (checked && !enabled) reportError(new Error('Browser notification permission was denied or is unavailable.'));
                else reportSuccess(enabled ? 'Browser alerts enabled.' : 'Browser alerts disabled.');
              } catch (err) { reportError(err); }
              finally { browserRequest.current = false; setBrowserPending(false); }
            }} />
        </label>
      </section>
      {error && <p role="alert" className="notification-message">{error}</p>}
      {message && <p role="status" className="notification-message">{message}</p>}
      <div className="notification-settings__actions">
        <Button type="submit" disabled={!dirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save preferences'}</Button>
        <Button type="button" variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>
          <Send size={16} aria-hidden="true" /> Send test notification
        </Button>
      </div>
    </form>
  );
}

export function NotificationSettings({ suggestedHandle }: { suggestedHandle: string }) {
  const accountId = useAccountStore(state => state.account?.id ?? null);
  const query = useQuery({
    queryKey: notificationSettingsKey(accountId),
    queryFn: () => cfApi.getNotificationSettings(accountId!),
    enabled: accountId !== null,
  });
  return (
    <Card padding="lg">
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Choose which activity reaches your inbox and email.</CardDescription>
      </CardHeader>
      <CardContent>
        {!accountId ? <div className="notification-settings__delivery">
          <p>Sign in to save notification preferences and receive account alerts.</p>
          <Button type="button" variant="outline" onClick={openAuthDialog}>Sign in</Button>
        </div> : query.isPending ? <p role="status">Loading notification preferences…</p> :
          query.error ? <div role="alert">Could not load preferences. <Button type="button" onClick={() => void query.refetch()}>Retry</Button></div> :
            query.data && <SettingsForm key={accountId} initial={query.data} accountId={accountId} suggestedHandle={suggestedHandle} />}
      </CardContent>
    </Card>
  );
}

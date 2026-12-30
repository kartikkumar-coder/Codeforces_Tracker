import { useEffect, useState } from 'react';
import { User, Palette, Bell, Shield, Database, Download, RefreshCw, Key, ExternalLink, LogOut } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/Card';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/Input';
import { Badge } from '@/shared/components/ui/Badge';
import { Avatar } from '@/shared/components/ui/Avatar';
import { RankBadge } from '@/shared/components/RankBadge';
import type { CFUser } from '@/shared/types';
import { downloadJSON } from '@/shared/lib/utils';
import { AppearanceStudio } from '@/features/appearance/components/AppearanceStudio';
import { openAuthDialog } from '@/shared/events/authDialogEvents';
import { useAccountStore } from '@/shared/state/accountStore';
import { NotificationSettings } from '@/features/notifications/components/NotificationSettings';
import { PublicLink } from '@/features/public/PublicLink';
import { requestNavigation } from '@/app/navigation';
import { AccountDeletionControl } from '@/features/account/components/AccountDeletionControl';
import { AccountExportControl } from '@/features/account/components/AccountExportControl';
import { PerformanceDiagnosticsSettings } from '@/shared/performance/PerformanceDiagnosticsSettings';

interface SettingsProps {
  user: CFUser | null;
  onLogout: () => void;
  onClearCache: () => void;
}

type SettingsSection = 'profile' | 'appearance' | 'notifications' | 'privacy' | 'data';

function sectionFromHash(hash: string): SettingsSection {
  if (/^#notification-verify=[A-Za-z0-9_-]+$/.test(hash)) return 'notifications';
  const section = hash.slice(1);
  return section === 'profile' || section === 'appearance' || section === 'notifications'
    || section === 'privacy' || section === 'data' ? section : 'profile';
}

function openPracticeDataControl(fragment: string) {
  requestNavigation('practice');
  window.history.replaceState(window.history.state, '', '/practice#' + fragment);
}

function DataInventory() {
  return <section aria-labelledby="data-inventory-title" className="space-y-3">
    <h3 id="data-inventory-title" className="font-medium">Where your data lives</h3>
    <ul className="space-y-3 text-sm text-[rgb(var(--muted-foreground))]">
      <li><strong>Viewed Codeforces profile</strong> — Download public profile information from Privacy. This export does not include your tracker account or training records.</li>
      <li><strong>Practice training</strong> — Plans, reviews, goals and journal entries can be synced to your account. Manage sync and the server copy in{' '}
        <PublicLink className="underline" href="/practice#training-sync-heading" destination="practice" onNavigate={() => openPracticeDataControl('training-sync-heading')}>Manage training sync</PublicLink>.
        {' '}Turning sync off leaves the existing server copy in place.</li>
      <li><strong>Local backups</strong> — The <PublicLink className="underline" href="/practice#training-backup-title" destination="practice" onNavigate={() => openPracticeDataControl('training-backup-title')}>training backup</PublicLink> excludes goals, diagnostics, transfer tasks, drafts and preferences. Use the separate <PublicLink className="underline" href="/practice#opportunity-backup-title" destination="practice" onNavigate={() => openPracticeDataControl('opportunity-backup-title')}>competition plan backup</PublicLink> for opportunities. Lab code can be downloaded separately. Keep these files private.</li>
      <li><strong>Tracker account</strong> — Download account-owned server data or delete the account under Data. Browser-local records and provider records have separate retention policies.</li>
    </ul>
    <PublicLink className="public-back-link" href="/privacy" destination="privacy" onNavigate={() => requestNavigation('privacy')}>Read the full data inventory</PublicLink>
  </section>;
}

export function Settings({ user, onLogout, onClearCache }: SettingsProps) {
  const [activeTab, setActiveTab] = useState<SettingsSection>(() => sectionFromHash(window.location.hash));
  const account = useAccountStore((state) => state.account);
  useEffect(() => {
    const selectSection = () => setActiveTab(sectionFromHash(window.location.hash));
    window.addEventListener('hashchange', selectSection);
    window.addEventListener('popstate', selectSection);
    return () => {
      window.removeEventListener('hashchange', selectSection);
      window.removeEventListener('popstate', selectSection);
    };
  }, []);

  const handleExportData = () => {
    if (user) {
      downloadJSON({
        user,
        exportedAt: new Date().toISOString(),
      }, 'cf-tracker-' + user.handle + '-' + new Date().toISOString().split('T')[0] + '.json');
    }
  };

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy', icon: Shield },
    { id: 'data', label: 'Data', icon: Database },
  ];

  return (
    <div className={activeTab === 'appearance' ? 'settings-appearance mx-auto space-y-6' : 'max-w-4xl mx-auto space-y-6 animate-in stagger-1'}>
      <div className='flex flex-col gap-6'>
        <Card className='flex-shrink-0' padding='sm'>
          <nav aria-label='Settings sections' className='settings-sections'>
            {tabs.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                variant={activeTab === id ? 'primary' : 'ghost'}
                className='min-h-11 shrink-0 justify-start gap-2 px-3 text-sm sm:text-base'
                aria-pressed={activeTab === id}
                onClick={() => {
                  const section = id as SettingsSection;
                  if (section !== activeTab) {
                    // Do not leave a verification token in the previous history entry.
                    if (window.location.hash.startsWith('#notification-verify=')) {
                      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#notifications');
                    }
                    window.history.pushState(window.history.state, '', window.location.pathname + window.location.search + '#' + section);
                    setActiveTab(section);
                  }
                }}
              >
                <Icon className='w-4 h-4' />
                {label}
              </Button>
            ))}
          </nav>
        </Card>

        <div className='min-w-0 flex-1 space-y-6'>
            <div key={activeTab} className='motion-page w-full'>
                {activeTab === 'profile' && !user && (
                  <Card padding='lg'>
                    <CardHeader><CardTitle>Account profile</CardTitle></CardHeader>
                    <CardContent className='space-y-3'>
                      <p>{account ? 'Signed in as ' + account.email : 'Sign in to manage your account.'}</p>
                      {!account && <Button type='button' variant='outline' onClick={openAuthDialog}>Sign in</Button>}
                      <p className='text-sm text-[rgb(var(--muted-foreground))]'>Search for a Codeforces handle to view its profile.</p>
                    </CardContent>
                  </Card>
                )}
                {activeTab === 'profile' && user && (
                <Card padding='lg'>
                  <CardHeader>
                    <CardTitle>Profile Information</CardTitle>
                    <CardDescription>Your Codeforces profile details</CardDescription>
                  </CardHeader>
                  <CardContent className='space-y-6'>
                <div className='flex items-start gap-3 sm:items-center sm:gap-6'>
                  <Avatar src={user.avatar} name={user.handle} size='2xl' className='size-12 shrink-0 sm:size-24' />
                  <div className='min-w-0'>
                    <h3 className='wrap-anywhere text-xl sm:text-2xl font-bold text-[rgb(var(--foreground))]'>{user.handle}</h3>
                    <div className='mt-2 flex flex-wrap items-center gap-2 sm:gap-4'>
                      {user.rank.toLowerCase() !== 'unrated' && <RankBadge rating={user.rating} size='lg' />}
                      <Badge variant='outline' className='text-sm'>
                        {user.rank.charAt(0).toUpperCase() + user.rank.slice(1)}
                      </Badge>
                    </div>
                    <p className='text-[rgb(var(--muted-foreground))] mt-2'>
                      Member since {new Date(user.registrationTimeSeconds * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'long' })}
                    </p>
                  </div>
                </div>

                <div className='grid gap-4 sm:grid-cols-2'>
                  <div>
                    <label htmlFor='profile-first-name' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>First Name</label>
                    <Input id='profile-first-name' value={user.firstName || 'Not set'} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-last-name' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Last Name</label>
                    <Input id='profile-last-name' value={user.lastName || 'Not set'} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-country' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Country</label>
                    <Input id='profile-country' value={user.country || 'Not set'} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-city' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>City</label>
                    <Input id='profile-city' value={user.city || 'Not set'} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-organization' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Organization</label>
                    <Input id='profile-organization' value={user.organization || 'Not set'} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-contribution' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Contribution</label>
                    <Input id='profile-contribution' value={user.contribution.toLocaleString()} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-friends' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Codeforces friend count</label>
                    <Input id='profile-friends' value={user.friendOfCount.toLocaleString()} disabled />
                  </div>
                  <div>
                    <label htmlFor='profile-max-rating' className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Max Rating</label>
                    <Input id='profile-max-rating' value={user.maxRank.toLowerCase() !== 'unrated' ? user.maxRating.toLocaleString() : 'Unrated'} disabled />
                  </div>
                </div>

                <div className='flex flex-wrap items-center gap-3 pt-4 border-t border-[rgb(var(--card-border))]'>
                  <Button variant='outline' onClick={() => window.open('https://codeforces.com/profile/' + user.handle, '_blank')}>
                    <ExternalLink className='w-4 h-4 mr-2' />
                    View on Codeforces
                  </Button>
                  <Button variant='outline' onClick={() => window.open('https://codeforces.com/settings/social', '_blank')}>
                    <Key className='w-4 h-4 mr-2' />
                    Social Settings
                  </Button>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-1'>Account</h4>
                  {account ? (
                    <div className='flex items-center gap-3'>
                      <div className='flex-1 min-w-0'>
                        <p className='text-sm text-[rgb(var(--muted-foreground))]'>Signed in as</p>
                        <p className='truncate font-medium text-[rgb(var(--foreground))]'>{account.email}</p>
                      </div>
                    </div>
                  ) : (
                    <div className='flex items-center justify-between gap-4'>
                      <p className='text-sm text-[rgb(var(--muted-foreground))]'>
                        Sign in to keep your saved handles and preferences on every device.
                      </p>
                      <Button variant='outline' onClick={() => openAuthDialog()}>
                        <User className='w-4 h-4 mr-2' />
                        Sign in
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === 'appearance' && (
            <div>
              <header className="settings-appearance__heading">
                <h2>Appearance</h2>
                <p>Shape the look and feel of your workspace.</p>
              </header>
              <AppearanceStudio />
            </div>
          )}

          {activeTab === 'notifications' && <NotificationSettings suggestedHandle={user?.handle ?? ''} />}

          {activeTab === 'privacy' && (
            <Card padding='lg'>
              <CardHeader>
                <CardTitle>Privacy & Security</CardTitle>
                <CardDescription>Understand profile visibility and manage local data</CardDescription>
              </CardHeader>
              <CardContent className='space-y-6'>
                <div>
                  <h3 className='text-sm font-medium text-[rgb(var(--foreground))]'>Help and support</h3>
                  <PublicLink className='public-back-link' href='/support' destination='support' onNavigate={() => requestNavigation('support')}>
                    Open support conversations and help
                  </PublicLink>
                </div>

                <DataInventory />
                <PerformanceDiagnosticsSettings />
                <div>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-2'>Codeforces profile visibility</h4>
                  <p className='text-sm text-[rgb(var(--muted-foreground))]'>
                    Profile information comes from Codeforces. Manage its visibility in your Codeforces settings. Practice sync is optional and managed in Practice.
                  </p>
                  <a className='public-back-link mt-3 inline-block' href='https://codeforces.com/settings/social' target='_blank' rel='noopener noreferrer'>
                    Open Codeforces social settings
                  </a>
                  <div className='mt-3'>
                    <PublicLink className='public-back-link' href='/privacy' destination='privacy' onNavigate={() => requestNavigation('privacy')}>
                      Read about data and privacy
                    </PublicLink>
                  </div>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-4'>Data Management</h4>
                  <div className='space-y-3'>
                    <div className='flex items-center justify-between p-3 rounded-lg bg-[rgb(var(--secondary))]/50'>
                      <div>
                        <p className='font-medium text-[rgb(var(--foreground))]'>Clear Local Cache</p>
                        <p className='text-sm text-[rgb(var(--muted-foreground))]'>Remove cached API responses</p>
                      </div>
                      <Button variant='outline' size='sm' onClick={onClearCache}>
                        <RefreshCw className='w-4 h-4 mr-2' />
                        Clear Cache
                      </Button>
                    </div>
                    <div className='flex items-center justify-between p-3 rounded-lg bg-[rgb(var(--secondary))]/50'>
                      <div>
                        <p className='font-medium text-[rgb(var(--foreground))]'>Download viewed profile</p>
                        <p className='text-sm text-[rgb(var(--muted-foreground))]'>Download the Codeforces profile as JSON</p>
                      </div>
                      <Button variant='outline' size='sm' onClick={handleExportData} disabled={!user}>
                        <Download className='w-4 h-4 mr-2' />
                        Export viewed profile
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === 'data' && (
            <Card padding='lg'>
              <CardHeader>
                <CardTitle>Data & Cache</CardTitle>
                <CardDescription>Manage stored data and API cache</CardDescription>
              </CardHeader>
              <CardContent className='space-y-6'>
                <DataInventory />
                <div className='space-y-3'>
                  <p className='text-sm text-[rgb(var(--muted-foreground))]'>Clear cached API responses without removing your Practice records.</p>
                  <Button variant='outline' onClick={onClearCache}><RefreshCw className='w-4 h-4 mr-2' />Clear cache</Button>
                  <p className='text-sm text-[rgb(var(--muted-foreground))]'>Use Practice sync controls to manage your synced training copy.</p>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <div className='flex items-center justify-between'>
                    <div>
                      <p className='font-medium text-[rgb(var(--foreground))]'>Sign Out</p>
                      <p className='text-sm text-[rgb(var(--muted-foreground))]'>Ends this session and clears the current profile view and API cache</p>
                    </div>
                    <Button variant='destructive' onClick={onLogout}>
                      <LogOut className='w-4 h-4 mr-2' />
                      Sign Out
                    </Button>
                  </div>
                </div>
                <AccountExportControl />
                <AccountDeletionControl />
              </CardContent>
            </Card>
              )}
            </div>
        </div>
      </div>
    </div>
  );
}

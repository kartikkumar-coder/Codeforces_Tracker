import { useState } from 'react';
import { User, Palette, Bell, Shield, Database, Download, Trash2, RefreshCw, Code2, MessageSquare, Mail, Globe, Key, ExternalLink, LogOut } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { RankBadge } from '@/components/RankBadge';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { AnimatePresence, motion } from 'framer-motion';
import type { CFUser } from '@/types';
import { downloadJSON } from '@/lib/utils';
import { AppearanceStudio } from '@/components/appearance/AppearanceStudio';
import { openAuthDialog } from '@/components/account/authDialogEvents';
import { useAccountStore } from '@/stores/accountStore';

interface SettingsProps {
  user: CFUser | null;
  onLogout: () => void;
  onClearCache: () => void;
}

export function Settings({ user, onLogout, onClearCache }: SettingsProps) {
  const [activeTab, setActiveTab] = useState<'profile' | 'appearance' | 'notifications' | 'privacy' | 'data'>('profile');
  const reducedMotion = useReducedMotion();
  const account = useAccountStore((state) => state.account);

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
                onClick={() => setActiveTab(id as typeof activeTab)}
              >
                <Icon className='w-4 h-4' />
                {label}
              </Button>
            ))}
          </nav>
        </Card>

        <div className='min-w-0 flex-1 space-y-6'>
          <AnimatePresence mode='wait' initial={false}>
            <motion.div
              key={activeTab}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 20, filter: 'blur(4px)' }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -20, filter: 'blur(4px)' }}
              transition={reducedMotion 
                ? { duration: 0.01 } 
                : { 
                    type: 'spring', 
                    stiffness: 280, 
                    damping: 30, 
                    duration: 0.35 
                  }
              }
              className='w-full'
            >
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
                      <RankBadge rating={user.rating} size='lg' />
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
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>First Name</label>
                    <Input value={user.firstName || 'Not set'} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Last Name</label>
                    <Input value={user.lastName || 'Not set'} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Country</label>
                    <Input value={user.country || 'Not set'} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>City</label>
                    <Input value={user.city || 'Not set'} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Organization</label>
                    <Input value={user.organization || 'Not set'} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Contribution</label>
                    <Input value={user.contribution.toLocaleString()} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Codeforces friend count</label>
                    <Input value={user.friendOfCount.toLocaleString()} disabled />
                  </div>
                  <div>
                    <label className='text-sm font-medium text-[rgb(var(--muted-foreground))]'>Max Rating</label>
                    <Input value={user.maxRating.toLocaleString()} disabled />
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

          {activeTab === 'notifications' && (
            <Card padding='lg'>
              <CardHeader>
                <CardTitle>Notifications</CardTitle>
                <CardDescription>Configure notification preferences</CardDescription>
              </CardHeader>
              <CardContent className='space-y-4'>
                {[
                  { id: 'contest_reminder', label: 'Contest Reminders', description: 'Get notified before contests start' },
                  { id: 'rating_change', label: 'Rating Changes', description: 'Notify when rating updates' },
                  { id: 'streak_reminder', label: 'Streak Reminders', description: 'Daily reminders to maintain streak' },
                  { id: 'weekly_summary', label: 'Weekly Summary', description: 'Weekly activity summary email' },
                  { id: 'new_features', label: 'New Features', description: 'Updates about new tracker features' },
                ].map(item => (
                  <div key={item.id} className='flex items-center justify-between gap-3 p-4 rounded-xl bg-[rgb(var(--secondary))]/50'>
                    <div>
                      <p className='font-medium text-[rgb(var(--foreground))]'>{item.label}</p>
                      <p className='text-sm text-[rgb(var(--muted-foreground))]'>{item.description}</p>
                    </div>
                    <Button variant='outline' size='sm'>Configure</Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {activeTab === 'privacy' && (
            <Card padding='lg'>
              <CardHeader>
                <CardTitle>Privacy & Security</CardTitle>
                <CardDescription>Control your data and visibility</CardDescription>
              </CardHeader>
              <CardContent className='space-y-6'>
                <div>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-4'>Profile Visibility</h4>
                  <div className='space-y-3'>
                    {[
                      { id: 'show_rating', label: 'Show Rating', description: 'Display current and max rating' },
                      { id: 'show_contests', label: 'Show Contest History', description: 'Display participated contests' },
                      { id: 'show_heatmap', label: 'Show Activity Heatmap', description: 'Display submission activity' },
                      { id: 'show_problems', label: 'Show Problem Stats', description: 'Display solved problems' },
                    ].map(item => (
                      <div key={item.id} className='flex items-center justify-between p-3 rounded-lg bg-[rgb(var(--secondary))]/50'>
                        <div>
                          <p className='font-medium text-[rgb(var(--foreground))]'>{item.label}</p>
                          <p className='text-sm text-[rgb(var(--muted-foreground))]'>{item.description}</p>
                        </div>
                        <Button variant='outline' size='sm'>Public</Button>
                      </div>
                    ))}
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
                        <p className='font-medium text-[rgb(var(--foreground))]'>Export Data</p>
                        <p className='text-sm text-[rgb(var(--muted-foreground))]'>Download your data as JSON</p>
                      </div>
                      <Button variant='outline' size='sm' onClick={handleExportData}>
                        <Download className='w-4 h-4 mr-2' />
                        Export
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
                <div className='grid gap-4 sm:grid-cols-3'>
                  <div className='p-4 rounded-xl bg-[rgb(var(--secondary))]/50 text-center'>
                    <Database className='w-10 h-10 mx-auto mb-2 text-primary-400' />
                    <p className='font-medium text-[rgb(var(--foreground))]'>API Cache</p>
                    <p className='text-2xl font-bold font-mono text-[rgb(var(--foreground))]'>5 min</p>
                    <p className='text-sm text-[rgb(var(--muted-foreground))]'>Auto-refresh interval</p>
                  </div>
                  <div className='p-4 rounded-xl bg-[rgb(var(--secondary))]/50 text-center'>
                    <Download className='w-10 h-10 mx-auto mb-2 text-success' />
                    <p className='font-medium text-[rgb(var(--foreground))]'>Data Export</p>
                    <p className='text-2xl font-bold font-mono text-[rgb(var(--foreground))]'>JSON</p>
                    <p className='text-sm text-[rgb(var(--muted-foreground))]'>Available formats</p>
                  </div>
                  <div className='p-4 rounded-xl bg-[rgb(var(--secondary))]/50 text-center'>
                    <Trash2 className='w-10 h-10 mx-auto mb-2 text-destructive' />
                    <p className='font-medium text-[rgb(var(--foreground))]'>Clear All Data</p>
                    <p className='text-2xl font-bold font-mono text-[rgb(var(--foreground))]'>Local</p>
                    <p className='text-sm text-[rgb(var(--muted-foreground))]'>Removes local storage</p>
                  </div>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-4'>Connected Accounts</h4>
                  <div className='flex flex-wrap gap-3'>
                    {[
                      { label: 'GitHub', icon: Code2, connected: false },
                      { label: 'Twitter', icon: MessageSquare, connected: false },
                      { label: 'Website', icon: Globe, connected: false },
                      { label: 'Email', icon: Mail, connected: false },
                    ].map(item => (
                      <Button key={item.label} variant='outline' className='gap-2' disabled>
                        <item.icon className='w-4 h-4' />
                        {item.label}
                        <Badge variant='outline' size='sm' className='text-destructive'>Not Connected</Badge>
                      </Button>
                    ))}
                  </div>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <div className='flex items-center justify-between'>
                    <div>
                      <p className='font-medium text-[rgb(var(--foreground))]'>Sign Out</p>
                      <p className='text-sm text-[rgb(var(--muted-foreground))]'>Ends this session and clears local data on this device</p>
                    </div>
                    <Button variant='destructive' onClick={onLogout}>
                      <LogOut className='w-4 h-4 mr-2' />
                      Sign Out
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

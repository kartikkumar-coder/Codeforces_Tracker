import { useState } from 'react';
import { User, Palette, Bell, Shield, Database, Download, Trash2, RefreshCw, Sun, Moon, Code2, MessageSquare, Mail, Globe, Key, ExternalLink, Check, LogOut } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { RankBadge } from '@/components/RankBadge';
import { useTheme } from '@/hooks/useTheme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { AnimatePresence, motion } from 'framer-motion';
import type { CFUser } from '@/types';
import { downloadJSON } from '@/lib/utils';
import { colorSchemeList, ColorSchemeName } from '@/lib/colorSchemes';
import { BackgroundSection, MotionSection } from '@/components/appearance/AppearancePanel';
import { openAuthDialog } from '@/components/account/authDialogEvents';
import { useAccountStore } from '@/stores/accountStore';

interface SettingsProps {
  user: CFUser | null;
  onLogout: () => void;
  onClearCache: () => void;
}

export function Settings({ user, onLogout, onClearCache }: SettingsProps) {
  const { theme, setLightTheme, setDarkTheme, colorScheme, setColorScheme } = useTheme();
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
    <div className='max-w-4xl mx-auto space-y-6 animate-in stagger-1'>
      <div>
        <h1 className='text-3xl font-bold bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent'>
          Settings
        </h1>
        <p className='text-[rgb(var(--muted-foreground))] mt-1'>Manage your account and preferences</p>
      </div>

      <div className='flex flex-col lg:flex-row gap-6'>
        <Card className='lg:w-64 flex-shrink-0' padding='md'>
          <nav className='flex flex-col gap-1'>
            {tabs.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                variant={activeTab === id ? 'primary' : 'ghost'}
                className='w-full justify-start gap-3'
                onClick={() => setActiveTab(id as typeof activeTab)}
              >
                <Icon className='w-4 h-4' />
                {label}
              </Button>
            ))}
          </nav>
        </Card>

        <div className='flex-1 space-y-6'>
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
                <div className='flex items-center gap-6'>
                  <Avatar src={user.avatar} name={user.handle} size='2xl' />
                  <div>
                    <h3 className='text-2xl font-bold text-[rgb(var(--foreground))]'>{user.handle}</h3>
                    <div className='flex items-center gap-4 mt-2'>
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

                <div className='flex items-center gap-3 pt-4 border-t border-[rgb(var(--card-border))]'>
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
            <Card padding='lg'>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Customize how the tracker looks</CardDescription>
              </CardHeader>
              <CardContent className='space-y-6'>
                <BackgroundSection />
                <MotionSection />

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-4'>Theme</h4>
                  <div className='grid gap-3 sm:grid-cols-3'>
                    <Button
                      variant={theme === 'light' ? 'primary' : 'outline'}
                      className='h-24 flex-col items-start justify-start gap-3 p-4'
                      onClick={setLightTheme}
                    >
                      <Sun className='w-8 h-8 text-warning' />
                      <span className='font-medium'>Light</span>
                      <span className='text-sm text-[rgb(var(--muted-foreground))]'>Clean and bright</span>
                    </Button>
                    <Button
                      variant={theme === 'dark' ? 'primary' : 'outline'}
                      className='h-24 flex-col items-start justify-start gap-3 p-4'
                      onClick={setDarkTheme}
                    >
                      <Moon className='w-8 h-8 text-primary-400' />
                      <span className='font-medium'>Dark</span>
                      <span className='text-sm text-[rgb(var(--muted-foreground))]'>Easy on the eyes</span>
                    </Button>
                  </div>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-4'>Color Scheme</h4>
                  <p className='text-sm text-[rgb(var(--muted-foreground))] mb-4'>Choose a color scheme that matches your style. Works with both light and dark themes.</p>
                  <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'>
                    {colorSchemeList.map((scheme) => (
                      <button
                        key={scheme.name}
                        onClick={() => setColorScheme(scheme.name as ColorSchemeName)}
                        className={'relative group p-3 rounded-xl border-2 transition-all duration-200 ' + (colorScheme === scheme.name 
                          ? 'border-primary-500 bg-[rgb(var(--primary))/10] shadow-[0_0_0_2px_rgb(var(--primary))]' 
                          : 'border-[rgb(var(--card-border))] hover:border-[rgb(var(--primary))]/50')}
                        style={{
                          background: 'linear-gradient(135deg, ' + scheme.preview.primary + '15, ' + scheme.preview.accent + '15)'
                        }}
                      >
                        <div className='flex items-center justify-between mb-3'>
                          <div>
                            <h5 className='font-medium text-[rgb(var(--foreground))]'>{scheme.label}</h5>
                            <p className='text-xs text-[rgb(var(--muted-foreground))]'>{scheme.description}</p>
                          </div>
                          {colorScheme === scheme.name && (
                            <Check className='w-5 h-5 text-primary-500' />
                          )}
                        </div>
                        <div className='flex items-center gap-1.5'>
                          <div 
                            className='w-7 h-7 rounded-lg' 
                            style={{ backgroundColor: scheme.preview.primary }}
                            title='Primary'
                          />
                          <div 
                            className='w-7 h-7 rounded-lg' 
                            style={{ backgroundColor: scheme.preview.accent }}
                            title='Accent'
                          />
                          <div 
                            className='w-7 h-7 rounded-lg' 
                            style={{ backgroundColor: scheme.preview.success }}
                            title='Success'
                          />
                          <div 
                            className='w-7 h-7 rounded-lg' 
                            style={{ backgroundColor: scheme.preview.warning }}
                            title='Warning'
                          />
                          <div 
                            className='w-7 h-7 rounded-lg' 
                            style={{ backgroundColor: scheme.preview.destructive }}
                            title='Destructive'
                          />
                        </div>
                        <div className='absolute inset-0 bg-gradient-to-br from-primary-500/10 to-accent-500/10 opacity-0 group-hover:opacity-100 transition-opacity rounded-xl pointer-events-none' />
                      </button>
                    ))}
                  </div>
                </div>

                <div className='pt-4 border-t border-[rgb(var(--card-border))]'>
                  <h4 className='text-sm font-medium text-[rgb(var(--foreground))] mb-4'>Current Color Palette</h4>
                  <div className='flex flex-wrap gap-2'>
                    {['primary', 'accent', 'success', 'warning', 'destructive'].map(color => (
                      <div key={color} className='flex items-center gap-3 p-3 rounded-xl bg-[rgb(var(--secondary))]/50 min-w-[150px]'>
                        <div className='w-8 h-8 rounded-lg' style={{ backgroundColor: 'var(--' + color + ')' }} />
                        <span className='text-sm font-medium capitalize'>{color}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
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
                  <div key={item.id} className='flex items-center justify-between p-4 rounded-xl bg-[rgb(var(--secondary))]/50'>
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

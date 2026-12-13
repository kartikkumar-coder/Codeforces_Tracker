import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, Menu, X, Sun, Moon, User, Users, Settings, Trophy, BarChart2, Calendar, Flame, Zap, Target, Activity, ExternalLink, ChevronRight, ClipboardCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MagneticButton } from './MagneticButton';
import { HolographicCard } from './HolographicCard';
import { useTheme } from '@/hooks/useTheme';
import { RankBadge } from './RankBadge';
import { Avatar } from './ui/Avatar';
import { Tooltip } from './ui/Tooltip';
import { AppearanceTrigger } from './appearance/AppearanceTrigger';
import { AccountControl } from './account/AccountControl';
import type { CFUser } from '@/types';

interface SciFiHeaderProps {
  user: CFUser | null;
  onSearch: (handle: string) => void;
  onNavigate: (page: string) => void;
  currentPage: string;
  isLoading: boolean;
}

const navItems = [
  { id: 'overview', label: 'Standing', icon: BarChart2, desc: 'Standing: rating & rank summary' },
  { id: 'solving', label: 'Solving', icon: Target, desc: 'Solving: problems, tags & languages' },
  { id: 'consistency', label: 'Consistency', icon: Activity, desc: 'Consistency: streaks & activity rhythm' },
  { id: 'practice', label: 'Practice', icon: ClipboardCheck, desc: 'Personalized problems and saved practice' },
  { id: 'problems', label: 'Problems', icon: Trophy, desc: 'Solved & attempted problems' },
  { id: 'contests', label: 'Contests', icon: Calendar, desc: 'Contest history & performance' },
  { id: 'heatmap', label: 'Activity', icon: Flame, desc: 'Submission heatmap calendar' },
  { id: 'friends', label: 'Friends', icon: Users, desc: 'Application-level friend list' },
  { id: 'settings', label: 'Settings', icon: Settings, desc: 'Preferences & account' },
] as const;

export function SciFiHeader({ user, onSearch, onNavigate, currentPage, isLoading }: SciFiHeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const trimmedQuery = searchQuery.trim();
  const suggestedHandles = [...new Set([trimmedQuery, ...['tourist', 'Benq', 'jiangly', 'Um_nik', 'ecnerwal']
    .filter(handle => handle.toLowerCase().startsWith(trimmedQuery.toLowerCase()))])].slice(0, 5);
  const searchRef = useRef<HTMLFormElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchInputRect, setSearchInputRect] = useState<DOMRect | null>(null);
  const [userMenuRect, setUserMenuRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (searchRef.current && !searchRef.current.contains(target) && !target.closest('#header-search-results')) {
        setShowSearchResults(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target) && !target.closest('#header-profile-menu, [data-header-profile-actions]')) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      onSearch(searchQuery.trim());
      setShowSearchResults(false);
    }
  };

  const handleNavigate = (page: string) => {
    onNavigate(page);
    setShowMobileMenu(false);
  };

  useLayoutEffect(() => {
    if (!showSearchResults) return;
    const measure = () => setSearchInputRect(searchInputRef.current?.getBoundingClientRect() ?? null);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [showSearchResults, searchQuery]);

  useLayoutEffect(() => {
    if (!showUserMenu) return;
    const measure = () => setUserMenuRect(userMenuRef.current?.getBoundingClientRect() ?? null);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [showUserMenu]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        const input = searchInputRef.current;
        if (input?.offsetParent) {
          input.focus();
          setShowSearchResults(true);
        } else {
          document.getElementById('cf-handle-search')?.focus();
        }
      }
      if (e.key === 'Escape') {
        setShowSearchResults(false);
        setShowUserMenu(false);
        setShowMobileMenu(false);
        (document.activeElement as HTMLElement)?.blur();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-50 border-b border-[rgb(var(--card-border))]/50 bg-[rgb(var(--background))]/95 backdrop-blur-xl">
          <div className="rounded-b-3xl">
            <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className={cn('flex h-16 items-start justify-between gap-2 sm:gap-4 lg:h-20 lg:items-center', currentPage !== 'search' && 'max-lg:h-[7.25rem]')}>
                <div className="flex h-16 shrink-0 items-center gap-2 sm:gap-6 lg:h-auto lg:min-w-0 lg:flex-1">
                  <MagneticButton
                    variant="ghost"
                    size="lg"
                    className="size-11 min-h-0 p-0 lg:hidden"
                    onClick={() => setShowMobileMenu(!showMobileMenu)}
                    aria-label="Toggle menu"
                    aria-expanded={showMobileMenu}
                    aria-controls="mobile-navigation"
                    magnetic={false}
                  >
                    {showMobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                  </MagneticButton>

                  <button type="button" className="min-h-11 whitespace-nowrap text-sm font-bold sm:hidden" onClick={() => handleNavigate('search')} aria-label="CF Tracker home">CF Tracker</button>
                  <div className="hidden items-center gap-3 sm:flex">
                    <div className="relative group">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[rgb(var(--primary))] via-[rgb(var(--accent))] to-[rgb(var(--success))] flex items-center justify-center animate-pulse-slow group-hover:scale-110 transition-transform duration-300">
                        <Trophy className="w-7 h-7 text-white" />
                      </div>
                      <div className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-[rgb(var(--primary))]/60 group-hover:border-[rgb(var(--primary))] transition-colors" />
                      <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-[rgb(var(--accent))]/60 group-hover:border-[rgb(var(--accent))] transition-colors" />
                      <div className="absolute inset-0 rounded-2xl border border-[rgb(var(--primary))]/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    </div>
                    <span className="hidden xl:inline text-xl font-bold bg-gradient-to-r from-[rgb(var(--foreground))] via-[rgb(var(--primary))] to-[rgb(var(--accent))] bg-clip-text text-transparent">
                      CF Tracker
                    </span>
                  </div>

                  <nav className="hidden lg:flex min-w-0 shrink items-center gap-0.5 overflow-x-auto bg-gradient-to-r from-[rgb(var(--secondary))]/80 to-[rgb(var(--card))]/60 backdrop-blur-2xl rounded-2xl p-1 border border-[rgb(var(--card-border))]/50 glass-premium">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = currentPage === item.id;
                      return (
                        <Tooltip key={item.id} content={item.desc} position="bottom" delay={300}>
                          <MagneticButton
                            variant={isActive ? 'premium' : 'glass'}
                            size="sm"
                            className={cn(
                              'shrink-0 h-11! px-5 py-3 rounded-xl transition-all duration-300 font-medium',
                              isActive && 'shadow-[var(--shadow-glow-brand)]'
                            )}
                            onClick={() => handleNavigate(item.id)}
                            magnetic={!isActive}
                            glow={isActive}
                            shimmer={isActive}
                          >
                            <Icon className="w-4 h-4" />
                            <span className="sr-only">{item.label}</span>
                            {isActive && <ChevronRight className="w-3 h-3 animate-pulse" />}
                          </MagneticButton>
                        </Tooltip>
                      );
                    })}
                  </nav>
                </div>

                <div className="flex h-16 min-w-0 max-w-xl flex-1 items-center justify-end gap-2 sm:gap-3 lg:relative lg:h-auto">
                  <form onSubmit={handleSearch} ref={searchRef} className={cn('group flex h-11 min-w-0 flex-1 items-center lg:relative lg:h-[52px] lg:max-w-md', currentPage === 'search' ? 'hidden lg:flex' : 'max-lg:absolute max-lg:inset-x-4 max-lg:top-16 sm:max-lg:inset-x-6')}>
                    <div className="relative flex h-full w-full min-w-0 items-center">
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setShowSearchResults(e.target.value.length > 0);
                        }}
                        onFocus={() => setShowSearchResults(searchQuery.length > 0)}
                        onBlur={() => setTimeout(() => setShowSearchResults(false), 200)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && searchQuery.trim()) {
                            e.preventDefault();
                            handleSearch(e);
                          }
                        }}
                        placeholder="Search Codeforces handle"
                        className="w-full min-w-0 py-2.5 pl-3 pr-18 text-base sm:py-3.5 sm:pl-4 sm:pr-18 sm:text-sm bg-[rgb(var(--background))]/80 backdrop-blur-xl border border-[rgb(var(--card-border))]/50 focus:border-[rgb(var(--primary))]/50 focus:ring-2 focus:ring-[rgb(var(--primary))]/20 focus:ring-offset-0 rounded-2xl text-[rgb(var(--foreground))] placeholder-[rgb(var(--muted-foreground))] transition-[border-color,box-shadow,background-color] duration-300"
                        disabled={isLoading}
                        aria-label="Search user"
                        autoComplete="off"
                      />
                      {searchQuery && (
                        <MagneticButton
                          variant="ghost"
                          size="sm"
                          type="button"
                          className="absolute right-10 top-1/2 size-9 min-h-0 -translate-y-1/2 p-0"
                          onClick={() => setSearchQuery('')}
                          magnetic={false}
                          aria-label="Clear search"
                        >
                          <X className="w-4 h-4" />
                        </MagneticButton>
                      )}
                      <button
                        type="submit"
                        className="absolute right-0.5 top-1/2 grid h-9 w-8 -translate-y-1/2 place-items-center p-0 text-[rgb(var(--muted-foreground))] sm:right-2 sm:w-9 hover:text-[rgb(var(--primary))] transition-colors"
                        aria-label="Search"
                      >
                        <Search className="w-5 h-5" />
                      </button>
                    </div>
                  </form>
             
                  {/* Search results dropdown - rendered via portal to prevent layout shift */}
                  {showSearchResults && trimmedQuery.length > 1 && searchInputRect && searchInputRect.width > 0 && createPortal(
                    <HolographicCard
                      variant="bordered"
                      intensity="subtle"
                      padding="none"
                      className="fixed z-50 animate-in slide-down w-full max-w-md glass-premium"
                      interactive={false}
                      style={{
                        top: searchInputRect.bottom + 8,
                        left: searchInputRect.left,
                        width: searchInputRect.width,
                      }}
                    >
                      <div id="header-search-results" className="space-y-2 p-3">
                        <p className="px-2 text-xs font-medium text-[rgb(var(--muted-foreground))]">Open profile</p>
                        {suggestedHandles.map((handle) => (
                          <button
                            key={handle}
                            onClick={() => { setSearchQuery(handle); onSearch(handle); setShowSearchResults(false); }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[rgb(var(--muted))] transition-all duration-200 text-left magnetic-lift"
                          >
                            <User className="w-4 h-4 text-[rgb(var(--muted-foreground))]" />
                            <span className="min-w-0 wrap-anywhere font-mono text-sm">{handle}</span>
                            <ExternalLink className="w-3 h-3 text-[rgb(var(--muted-foreground))] ml-auto" />
                          </button>
                        ))}
                      </div>
                    </HolographicCard>,
                    document.body
                  )}

                  <Tooltip content="Appearance" position="bottom">
                    <AppearanceTrigger />
                  </Tooltip>

                  <Tooltip content={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} position="bottom">
                    <MagneticButton
                      variant="glass"
                      size="sm"
                      className="hidden size-11 shrink-0 p-0 sm:inline-flex"
                      onClick={toggleTheme}
                      magnetic
                      glow={false}
                      shimmer
                      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                    >
                      {theme === 'dark' ? (
                        <Sun className="w-5 h-5 animate-rotate-slow" style={{ animationDuration: '30s' }} />
                      ) : (
                        <Moon className="w-5 h-5" />
                      )}
                    </MagneticButton>
                  </Tooltip>

                  <AccountControl />

                  {user ? (
                    <>
                      <div ref={userMenuRef} className="relative">
                        <button
                          className="min-h-11 min-w-11 gap-2 px-2 py-2 sm:px-4 hover:bg-[rgb(var(--muted))] inline-flex items-center justify-center font-semibold rounded-2xl transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 magnetic-lift"
                          onClick={() => setShowUserMenu(!showUserMenu)}
                          aria-label="User menu"
                          aria-expanded={showUserMenu}
                          aria-haspopup="true"
                        >
                          <Avatar src={user.avatar} name={user.handle} size="xs" status="online" />
                          <span className="hidden sm:block font-medium text-sm">{user.handle}</span>
                          <span className="hidden sm:inline-flex"><RankBadge rating={user.rating} size="sm" showText={false} animated /></span>
                        </button>
                      </div>
                  
                      {/* User menu dropdown - rendered via portal to prevent layout shift */}
                      {showUserMenu && createPortal(
                        <HolographicCard
                          variant="elevated"
                          intensity="normal"
                          padding="none"
                          className="fixed z-50 max-h-[calc(100dvh_-_5rem)] w-60 max-w-[calc(100vw_-_2rem)] overflow-y-auto glass-premium"
                          interactive={false}
                          style={userMenuRect ? {
                            top: userMenuRect.bottom + 8,
                            right: window.innerWidth - userMenuRect.right,
                          } : {}}
                        >
                          <div id="header-profile-menu" className="p-4 border-b border-[rgb(var(--card-border))]/50 bg-gradient-to-r from-[rgb(var(--primary))]/5 to-[rgb(var(--accent))]/5">
                            <div className="flex items-center gap-3">
                              <Avatar src={user.avatar} name={user.handle} size="md" />
                              <div>
                                <p className="wrap-anywhere font-semibold text-[rgb(var(--foreground))]">{user.handle}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <RankBadge rating={user.rating} size="sm" />
                                  <p className="text-sm font-mono text-[rgb(var(--muted-foreground))]">{user.rating.toLocaleString()}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="p-2 space-y-1" data-header-profile-actions>
                            <MagneticButton
                              variant="ghost"
                              size="sm"
                              className="w-full justify-start gap-3 px-3 py-2.5 magnetic-lift"
                              onClick={() => window.open(`https://codeforces.com/profile/${user.handle}`, '_blank')}
                              magnetic={false}
                              leftIcon={<User className="w-4 h-4" />}
                            >
                              View on Codeforces
                            </MagneticButton>
                            <MagneticButton
                              variant="ghost"
                              size="sm"
                              className="w-full justify-start gap-3 px-3 py-2.5 magnetic-lift"
                              onClick={() => window.open(`https://codeforces.com/submissions/${user.handle}`, '_blank')}
                              magnetic={false}
                              leftIcon={<Trophy className="w-4 h-4" />}
                            >
                              Submissions
                            </MagneticButton>
                            <MagneticButton
                              variant="ghost"
                              size="sm"
                              className="w-full justify-start gap-3 px-3 py-2.5 magnetic-lift"
                              onClick={() => window.open(`https://codeforces.com/problemset`, '_blank')}
                              magnetic={false}
                              leftIcon={<Target className="w-4 h-4" />}
                            >
                              Problemset
                            </MagneticButton>
                            <MagneticButton
                              variant="ghost"
                              size="sm"
                              className="w-full justify-start gap-3 px-3 py-2.5 magnetic-lift"
                              onClick={() => window.open(`https://codeforces.com/contests`, '_blank')}
                              magnetic={false}
                              leftIcon={<Zap className="w-4 h-4" />}
                            >
                              Upcoming Contests
                            </MagneticButton>
                          </div>
                        </HolographicCard>,
                        document.body
                      )}
                    </>
                  ) : currentPage !== 'search' && (
                    <MagneticButton
                      variant="premium"
                      size="sm"
                      onClick={() => handleNavigate('search')}
                      className="hidden shrink-0 whitespace-nowrap sm:flex"
                      magnetic
                      glow
                      shimmer
                      leftIcon={<Search className="w-4 h-4 mr-2" />}
                    >
                      Search User
                    </MagneticButton>
                  )}
                </div>
              </div>

              {showMobileMenu && (
                <div className="border-t border-[rgb(var(--card-border))]/50 py-3 lg:hidden">
                  <nav id="mobile-navigation" aria-label="Main navigation" className="grid grid-cols-2 gap-2">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = currentPage === item.id;
                      return (
                        <MagneticButton
                          key={item.id}
                          variant={isActive ? 'premium' : 'outline'}
                          size="sm"
                          className="min-h-11 w-full justify-start gap-2 px-3"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => handleNavigate(item.id)}
                          magnetic={!isActive}
                          glow={isActive}
                          shimmer={isActive}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{item.label}</span>
                          {isActive && <ChevronRight className="w-4 h-4 ml-auto animate-pulse" />}
                        </MagneticButton>
                      );
                    })}
                  </nav>
                </div>
              )}
            </div>
          </div>
        </header>
  );
}

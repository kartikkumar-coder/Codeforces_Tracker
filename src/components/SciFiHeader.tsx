import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, Menu, X, Sun, Moon, User, Users, Settings, Trophy, BarChart2, Calendar, Flame, Zap, Target, Activity, ExternalLink, ChevronRight } from 'lucide-react';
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
  const searchRef = useRef<HTMLFormElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchInputRect, setSearchInputRect] = useState<DOMRect | null>(null);
  const [userMenuRect, setUserMenuRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowSearchResults(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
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
    const rect = searchInputRef.current?.getBoundingClientRect();
    setSearchInputRect(rect ?? null);
  }, [showSearchResults, searchQuery]);

  useLayoutEffect(() => {
    const rect = userMenuRef.current?.getBoundingClientRect();
    setUserMenuRect(rect ?? null);
  }, [showUserMenu]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setShowSearchResults(true);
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
    <header className="sticky top-0 z-50 relative bg-[rgb(var(--background))]/95 backdrop-blur-xl">
          <div className="rounded-b-3xl">
            <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="flex h-16 items-center justify-between gap-2 sm:h-20 sm:gap-4">
                <div className="flex shrink-0 items-center gap-4 sm:gap-6 lg:min-w-0 lg:flex-1">
                  <MagneticButton
                    variant="ghost"
                    size="lg"
                    className="h-11! w-11 p-0! lg:hidden"
                    onClick={() => setShowMobileMenu(!showMobileMenu)}
                    aria-label="Toggle menu"
                    magnetic={false}
                  >
                    {showMobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                  </MagneticButton>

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

                <div className="relative flex min-w-0 max-w-xl flex-1 items-center justify-end gap-2 sm:gap-3">
                  <form onSubmit={handleSearch} ref={searchRef} className="group relative flex h-11 min-w-0 max-w-md flex-1 items-center sm:h-[52px]">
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
                        placeholder="Handle"
                        className="w-full min-w-0 py-2.5 pl-3 pr-8 text-sm sm:py-3.5 sm:pl-4 sm:pr-14 bg-[rgb(var(--background))]/80 backdrop-blur-xl border border-[rgb(var(--card-border))]/50 focus:border-[rgb(var(--primary))]/50 focus:ring-2 focus:ring-[rgb(var(--primary))]/20 focus:ring-offset-0 rounded-2xl text-[rgb(var(--foreground))] placeholder-[rgb(var(--muted-foreground))] transition-[border-color,box-shadow,background-color] duration-300"
                        disabled={isLoading}
                        aria-label="Search user"
                        autoComplete="off"
                      />
                      {searchQuery && (
                        <MagneticButton
                          variant="ghost"
                          size="sm"
                          type="button"
                          className="absolute! right-10 top-1/2 hidden h-9! w-9 -translate-y-1/2 p-0! sm:inline-flex"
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
                  {showSearchResults && searchQuery.length > 1 && searchInputRect && createPortal(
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
                      <div className="p-3 space-y-2">
                        <p className="text-xs font-medium text-[rgb(var(--muted-foreground))] px-2 text-gradient-subtle">Suggestions</p>
                        {['tourist', 'Benq', 'jiangly', 'Um_nik', 'ecnerwal', searchQuery].slice(0, 5).map((handle) => (
                          <button
                            key={handle}
                            onClick={() => { setSearchQuery(handle); onSearch(handle); setShowSearchResults(false); }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[rgb(var(--muted))] transition-all duration-200 text-left magnetic-lift"
                          >
                            <User className="w-4 h-4 text-[rgb(var(--muted-foreground))]" />
                            <span className="font-mono text-sm text-gradient-brand">{handle}</span>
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
                      className="h-11! w-11 shrink-0 p-0!"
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
                          className="gap-2 px-2 py-2 sm:px-4 hover:bg-[rgb(var(--muted))] inline-flex items-center justify-center font-semibold rounded-2xl transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 magnetic-lift"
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
                          className="fixed z-50 animate-in slide-in-right w-60 glass-premium"
                          interactive={false}
                          style={userMenuRect ? {
                            top: userMenuRect.bottom + 8,
                            right: window.innerWidth - userMenuRect.right,
                          } : {}}
                        >
                          <div className="p-4 border-b border-[rgb(var(--card-border))]/50 bg-gradient-to-r from-[rgb(var(--primary))]/5 to-[rgb(var(--accent))]/5">
                            <div className="flex items-center gap-3">
                              <Avatar src={user.avatar} name={user.handle} size="md" />
                              <div>
                                <p className="font-semibold text-[rgb(var(--foreground))] text-gradient-brand">{user.handle}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <RankBadge rating={user.rating} size="sm" />
                                  <p className="text-sm font-mono text-[rgb(var(--muted-foreground))]">{user.rating.toLocaleString()}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="p-2 space-y-1">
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
                <div className="lg:hidden animate-in slide-down border-t border-[rgb(var(--card-border))]/50 pt-4 mt-4">
                  <nav className="flex flex-col gap-2">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = currentPage === item.id;
                      return (
                        <MagneticButton
                          key={item.id}
                          variant={isActive ? 'premium' : 'outline'}
                          size="sm"
                          className="w-full justify-start gap-3"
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
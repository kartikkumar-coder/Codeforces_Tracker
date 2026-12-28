import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { Activity, BarChart3, CalendarDays, ChevronRight, CircleDollarSign, ClipboardCheck, Code2, Menu, PanelLeftClose, PanelLeftOpen, Search, Settings, Target, Trophy, Users, X } from 'lucide-react';
import { AccountControl } from '@/features/account/components/AccountControl';
import { AppearanceTrigger } from '@/features/appearance/components/AppearanceTrigger';
import { NotificationCenter } from '@/features/notifications/components/NotificationCenter';
import { FeedbackControl } from '@/features/feedback/FeedbackControl';
import { Avatar } from '@/shared/components/ui/Avatar';
import type { CFUser } from '@/shared/types';

interface SciFiHeaderProps {
  user: CFUser | null;
  onSearch: (handle: string) => void;
  onNavigate: (page: string) => void;
  currentPage: string;
  isLoading: boolean;
}

const navigation = [
  { id: 'overview', label: 'Standing', icon: BarChart3 },
  { id: 'solving', label: 'Solving', icon: Target },
  { id: 'consistency', label: 'Consistency', icon: Activity },
  { id: 'practice', label: 'Practice', icon: ClipboardCheck },
  { id: 'problems', label: 'Problems', icon: Trophy },
  { id: 'contests', label: 'Contests', icon: CalendarDays },
  { id: 'heatmap', label: 'Activity', icon: Activity },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'pricing', label: 'Pricing', icon: CircleDollarSign },
] as const;

function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="workspace-brand" onClick={onClick} aria-label="CF Tracker home">
      <span className="workspace-brand-mark" aria-hidden="true"><Code2 size={23} strokeWidth={2.3} /></span>
      <span className="workspace-brand-name">CF Tracker</span>
    </button>
  );
}

export function SciFiHeader({ user, onSearch, onNavigate, currentPage, isLoading }: SciFiHeaderProps) {
  const [query, setQuery] = useState('');
  const [drawerPage, setDrawerPage] = useState<string | null>(null);
  const drawerOpen = drawerPage === currentPage;
  const [compactSidebar, setCompactSidebar] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const inWorkspace = currentPage !== 'search' && currentPage !== 'pricing';
  const selectedPage = currentPage === 'solve' ? 'practice' : currentPage;
  const currentLabel = navigation.find(item => item.id === selectedPage)?.label ?? 'Workspace';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (window.innerWidth < 640) {
          setSearchExpanded(true);
          searchRef.current?.focus();
        } else searchRef.current?.focus();
      }
      if (event.key === 'Escape') {
        setDrawerPage(null);
        if (searchExpanded) {
          setSearchExpanded(false);
          searchButtonRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [searchExpanded]);

  useEffect(() => {
    if (searchExpanded) searchRef.current?.focus();
    if (!searchExpanded) return;
    const onResize = () => { if (window.innerWidth >= 640) setSearchExpanded(false); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [searchExpanded]);

  useEffect(() => {
    const toggleSidebar = () => {
      if (!inWorkspace) return;
      if (window.innerWidth < 1024) setDrawerPage(page => page === currentPage ? null : currentPage);
      else setCompactSidebar(compact => !compact);
    };
    window.addEventListener('cf-tracker:toggle-sidebar', toggleSidebar);
    window.addEventListener('popstate', closeDrawer);
    function closeDrawer() { setDrawerPage(null); }
    return () => {
      window.removeEventListener('cf-tracker:toggle-sidebar', toggleSidebar);
      window.removeEventListener('popstate', closeDrawer);
    };
  }, [inWorkspace, currentPage]);
  useEffect(() => {
    const root = document.documentElement;
    if (inWorkspace && compactSidebar) root.dataset.workspaceSidebar = 'compact';
    else delete root.dataset.workspaceSidebar;
    return () => { delete root.dataset.workspaceSidebar; };
  }, [inWorkspace, compactSidebar]);
  useEffect(() => {
    if (!drawerOpen) return;
    const menuButton = menuRef.current;
    drawerCloseRef.current?.focus();
    const onResize = () => { if (window.innerWidth >= 1024) setDrawerPage(null); };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      menuButton?.focus();
    };
  }, [drawerOpen]);

  const navigate = (page: string) => {
    setDrawerPage(null);
    onNavigate(page);
  };
  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!query.trim()) return;
    setDrawerPage(null);
    if (searchExpanded) {
      setSearchExpanded(false);
      searchButtonRef.current?.focus();
    }
    onSearch(query.trim());
  };

  const navigationContent = (
    <>
      <Brand onClick={() => navigate('overview')} />
      <div className="workspace-sidebar-label">Workspace</div>
      <nav aria-label="Workspace navigation" className="workspace-nav">
        {navigation.map(({ id, label, icon: Icon }) => (
          <Fragment key={id}>
            {id === 'practice' && <div className="workspace-sidebar-label workspace-sidebar-label--group">Training</div>}
            {id === 'friends' && <div className="workspace-sidebar-label workspace-sidebar-label--group">Account</div>}
            <button type="button" className="workspace-nav-item" data-active={selectedPage === id} title={label} aria-label={label}
              aria-current={selectedPage === id ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </button>
          </Fragment>
        ))}
      </nav>
      {user && (
        <div className="workspace-sidebar-profile">
          <Avatar src={user.avatar} name={user.handle} size="md" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-sm">{user.handle}</div>
            <div className="truncate text-xs text-[rgb(var(--muted-foreground))]">{user.rank ?? 'Unrated'}</div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      {inWorkspace && <aside className="workspace-sidebar">{navigationContent}</aside>}
      {inWorkspace && drawerOpen && (
        <div className="workspace-drawer-backdrop" onMouseDown={() => setDrawerPage(null)}>
          <aside ref={drawerRef} className="workspace-drawer" role="dialog" aria-modal="true" aria-label="Mobile navigation"
            onMouseDown={event => event.stopPropagation()} onKeyDown={event => {
              if (event.key !== 'Tab') return;
              const controls = drawerRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])');
              if (!controls?.length) return;
              const first = controls[0], last = controls[controls.length - 1];
              if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
              else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
            }}>
            <button ref={drawerCloseRef} type="button" className="workspace-drawer-close" aria-label="Close navigation" onClick={() => setDrawerPage(null)}><X size={20} /></button>
            {navigationContent}
          </aside>
        </div>
      )}
      <header className={inWorkspace ? 'workspace-topbar workspace-topbar--inside' : 'workspace-topbar'}>
        <div className="workspace-topbar-inner">
          {inWorkspace ? (
            <div className="workspace-breadcrumb">
              <button ref={menuRef} type="button" className="workspace-menu-button" aria-label="Open navigation" aria-expanded={drawerOpen} onClick={() => setDrawerPage(currentPage)}><Menu size={21} /></button>
              <button type="button" className="workspace-collapse-button" aria-label={compactSidebar ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCompactSidebar(value => !value)}>
                {compactSidebar ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
              </button>
              <span className="workspace-breadcrumb-root">Workspace</span>
              <ChevronRight size={15} aria-hidden="true" className="workspace-breadcrumb-separator" />
              <span className="truncate">{currentLabel}</span>
            </div>
          ) : <Brand onClick={() => navigate('search')} />}
          <div className="workspace-topbar-actions">
            <button ref={searchButtonRef} type="button" className="workspace-mobile-search-button"
              aria-label="Open handle search" aria-expanded={searchExpanded} aria-controls="workspace-handle-search"
              onClick={() => setSearchExpanded(true)}><Search size={19} aria-hidden="true" /></button>
            <form id="workspace-handle-search" className={searchExpanded ? 'workspace-search workspace-search--expanded' : 'workspace-search'} onSubmit={submitSearch} role="search">
              <Search size={17} aria-hidden="true" />
              <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)}
                aria-label="Search user" placeholder="Search handle" disabled={isLoading} autoComplete="off" />
              <kbd>⌘ K</kbd>
              <button type="submit" className="sr-only">Search</button>
              <button type="button" className="workspace-mobile-search-close" aria-label="Close handle search" onClick={() => {
                setSearchExpanded(false);
                searchButtonRef.current?.focus();
              }}><X size={19} aria-hidden="true" /></button>
            </form>
            <AppearanceTrigger />
            <FeedbackControl />
            <NotificationCenter />
            <AccountControl />
          </div>
        </div>
      </header>
    </>
  );
}

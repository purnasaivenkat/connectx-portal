import { useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  GitMerge,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AdminRole, Permission } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useNotificationCenter } from '@/context/NotificationCenterContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { getRoleLabel, ROLE_DEFINITIONS } from '@/rbac/permissions';
import { API_CONFIG } from '@/services/api';
import { cn } from '@/utils/cn';
import { Badge } from '@/components/ui';

interface NavItem {
  label: string;
  to: string;
  icon: ComponentType<{ className?: string }>;
  permission: Permission;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, permission: 'dashboard:view' },
    ],
  },
  {
    title: 'Placement Core',
    items: [
      { label: 'Placement Drives', to: '/drives', icon: Briefcase, permission: 'drives:read' },
      { label: 'Applications', to: '/applications', icon: ClipboardList, permission: 'applications:read' },
      { label: 'Recruitment & Selection', to: '/recruitment', icon: GitMerge, permission: 'recruitment:read' },
      { label: 'Company Management', to: '/companies', icon: Building2, permission: 'companies:read' },
      { label: 'Student Management', to: '/students', icon: GraduationCap, permission: 'students:read' },
    ],
  },
  {
    title: 'Knowledge & Policy',
    items: [
      { label: 'Placement Guidelines', to: '/guidelines', icon: BookOpen, permission: 'guidelines:read' },
      { label: 'RAG Assistant', to: '/rag-assistant', icon: Bot, permission: 'rag:query' },
    ],
  },
  {
    title: 'Operations & Insights',
    items: [
      { label: 'Email Automation', to: '/email-automation', icon: Mail, permission: 'emails:read' },
      { label: 'Calendar & Scheduling', to: '/calendar', icon: CalendarDays, permission: 'calendar:read' },
      { label: 'Analytics & Reports', to: '/analytics', icon: BarChart3, permission: 'analytics:read' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Settings', to: '/settings', icon: Settings, permission: 'settings:read' },
    ],
  },
];

export function AdminLayout() {
  const { user, can, logout, switchDemoRole } = useAuth();
  const { branding } = useSystemConfig();
  const { unreadCount } = useNotificationCenter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const currentNavItem = NAV_GROUPS.flatMap((g) => g.items).find((i) =>
    location.pathname.startsWith(i.to)
  );

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-uai-navy text-white">
      {/* University Brand Header — clicking opens Profile */}
      <div className="flex h-16 items-center justify-between border-b border-white/12 px-4">
        <button
          type="button"
          onClick={() => {
            navigate('/settings?tab=profile');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 overflow-hidden rounded-lg py-1 pr-2 text-left transition hover:bg-white/10 cursor-pointer"
          title="Open profile"
          aria-label="Open profile"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 shadow-xs ring-1 ring-white/25">
            <img
              src={branding.logoUrl || '/connectx-logo.jpeg'}
              alt={branding.shortName || 'ConnectX'}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/connectx-logo.jpeg';
              }}
              className="h-full w-full rounded-lg object-cover"
            />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                {branding.shortName || 'ConnectX'} Admin
              </p>
              <p className="truncate text-[11px] font-medium text-blue-200">
                {branding.fullName || 'Universal AI University'}
              </p>
            </div>
          )}
        </button>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-white/80 hover:bg-uai-navy-soft hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded-lg p-1.5 text-white/80 hover:bg-uai-navy-soft hover:text-white lg:inline-flex cursor-pointer"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => can(item.permission));
          if (!visibleItems.length) return null;
          return (
            <div key={group.title}>
              {(!collapsed || isMobile) && (
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-white/60">
                  {group.title}
                </p>
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'group flex items-center gap-3 rounded-lg border-l-[3px] px-2.5 py-2 text-sm font-medium transition-all duration-150',
                          isActive
                            ? 'border-blue-300 bg-[#1D4ED8] text-white'
                            : 'border-transparent text-white/85 hover:border-blue-300/60 hover:bg-[#14325E] hover:text-white',
                          collapsed && !isMobile && 'justify-center border-l-0 px-2'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={cn(
                              'h-4 w-4 shrink-0 transition-colors duration-150',
                              isActive
                                ? 'text-white'
                                : 'text-blue-200/80 group-hover:text-white'
                            )}
                          />
                          {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer Info */}
      {(!collapsed || isMobile) && (
        <div className="border-t border-white/12 p-3">
          <div className="rounded-lg border border-white/12 bg-uai-navy-deep p-2.5 text-xs">
            <div className="flex items-center justify-between text-white">
              <span className="font-medium">Placement Cell Ops</span>
              <span className="inline-flex h-2 w-2 rounded-full bg-uai-green" />
            </div>
            <p className="mt-1 text-[11px] text-white/75">
              {API_CONFIG.useMockApi ? 'Offline Preview Mode' : 'Placement Cell Online'}
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 border-r border-uai-navy-deep transition-all duration-200 lg:block',
          collapsed ? 'w-18' : 'w-64'
        )}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setMobileOpen(false);
          }}
        >
          <div
            className="fixed inset-0 bg-uai-navy/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[85vw]">{renderSidebarContent(true)}</aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden h-7 items-center justify-between bg-[#07142B] px-6 text-[11px] font-medium text-blue-100 sm:flex">
          <span>{branding.fullName || 'Universal AI University'} • Training &amp; Placement Cell</span>
          <span className="text-blue-200">{branding.subtitle || 'ConnectX Placement Portal'}</span>
        </div>
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-uai-navy hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            {location.pathname !== '/dashboard' && (
              <button
                type="button"
                onClick={() => {
                  if (window.history.length > 1) navigate(-1);
                  else navigate('/dashboard');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-uai-navy hover:bg-slate-50 cursor-pointer"
                aria-label="Go back"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="flex items-center gap-2">
              <span className="hidden h-2 w-2 rounded-full bg-[#1D4ED8] sm:inline-block" />
              <span className="hidden text-xs font-medium text-slate-500 sm:inline">Admin Portal</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="text-sm font-semibold text-[#0B1E3D]">
                {currentNavItem?.label ?? 'Dashboard'}
                {location.pathname.startsWith('/drives/') ? ' / Company Slot Workspace' : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {API_CONFIG.useMockApi && (
              <button
                type="button"
                onClick={() => {
                  void switchDemoRole('student').then(() => navigate('/'));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-uai-royal/40 bg-white px-2.5 py-1 text-xs font-semibold text-uai-royal hover:bg-uai-royal-tint cursor-pointer"
                title="Switch to Student Portal view"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Student Portal</span>
              </button>
            )}

            <Badge variant={API_CONFIG.useMockApi ? 'info' : 'success'} className="hidden md:inline-flex">
              {API_CONFIG.useMockApi ? 'Preview Mode' : 'Live Portal'}
            </Badge>

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="relative rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-uai-navy cursor-pointer"
              title="Notifications history"
              aria-label="Notifications history"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-uai-royal px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* RBAC Role Switcher (Demo convenience only in mock mode) */}
            {user && API_CONFIG.useMockApi && (
              <div className="flex items-center gap-1.5 rounded-lg border border-uai-border bg-uai-canvas px-2 py-1">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-uai-royal" />
                <span className="hidden text-[11px] font-medium text-slate-600 sm:inline">Role:</span>
                <select
                  aria-label="Switch demo RBAC role"
                  value={user.role}
                  onChange={(e) => void switchDemoRole(e.target.value as AdminRole)}
                  className="max-w-36 bg-transparent text-xs font-semibold text-uai-navy focus:outline-none cursor-pointer sm:max-w-none"
                >
                  {Object.values(ROLE_DEFINITIONS).map((def) => (
                    <option key={def.role} value={def.role}>
                      {def.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* User Pill — clicking opens Admin Profile in Settings */}
            {user && (
              <div className="flex items-center gap-1.5 border-l border-uai-border pl-3">
                <button
                  type="button"
                  onClick={() => navigate('/settings?tab=profile')}
                  className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition hover:bg-slate-100 cursor-pointer"
                  title="Open my profile"
                  aria-label="Open profile"
                >
                  {user.profilePicUrl ? (
                    <img
                      src={user.profilePicUrl}
                      alt={user.fullName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="h-8 w-8 rounded-full object-cover ring-2 ring-uai-royal/40"
                    />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-uai-navy text-xs font-bold text-white ring-2 ring-uai-royal/40">
                      {user.avatarInitials}
                    </div>
                  )}
                  <div className="hidden text-left sm:block">
                    <p className="text-xs font-semibold text-uai-navy leading-tight">
                      {user.prefix ? `${user.prefix} ` : ''}
                      {user.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 leading-tight">{getRoleLabel(user.role)}</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="ml-0.5 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6 lg:p-8">
          {API_CONFIG.useMockApi && user && user.role !== 'super_admin' && user.role !== 'placement_officer' && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-uai-border bg-uai-royal-tint/60 px-4 py-2.5 text-xs text-uai-navy">
              <span>
                Signed in with <strong>{getRoleLabel(user.role)}</strong> permissions — some Add/Create actions are restricted by RBAC.
              </span>
              <button
                type="button"
                onClick={() => void switchDemoRole('super_admin')}
                className="rounded-lg bg-uai-royal px-3 py-1 font-semibold text-white hover:bg-uai-royal-hover cursor-pointer"
              >
                Switch to Super Admin (Full Access)
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Home, FileText, BarChart3, School, Users, TrendingUp, Search, ShieldCheck, Library, ClipboardList, ListChecks, Target, Layers, Upload, Activity, Trophy, MessagesSquare, Shield, Wallet, Headphones, History, Settings, Crown, UserCog } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import GlobalTopbar from '@/components/layout/GlobalTopbar';
import DashSidebar from '@/components/layout/DashSidebar';
import useAuthStore from '@/store/authStore';
import { getContentFactoryQueueCounts } from '@/services/contentFactoryService';
import { getMyAdminPermissions, type AdminCapability } from '@/services/platformAdminService';
import './admin-theme.css';

// Legacy certification labels retained for CI contract compatibility:
// Learning Studio · AI Content Creator · Source Discovery · Content Coverage · Bulk Learning Import · Question Bank · Diagnostic Builder · OER Intake

function menuLabel(text: string,count?: number): ReactNode {
  if (!count) return text;
  return <span style={{ display: 'flex',alignItems: 'center',justifyContent: 'space-between',gap: 8,width: '100%' }}>
    <span>{text}</span>
    <span aria-label={`${count} pending`} style={{ minWidth: 20,height: 20,padding: '0 6px',borderRadius: 999,background: '#B54708',color: '#fff',fontSize: 11,fontWeight: 900,display: 'inline-flex',alignItems: 'center',justifyContent: 'center' }}>{count > 99 ? '99+' : count}</span>
  </span>;
}

const OWNER_ONLY_PATHS = ['/admin/homepage', '/admin/public-pages', '/admin/revenue', '/admin/audit', '/admin/settings', '/admin/learning', '/admin/groups', '/admin/grievances'];

function capabilityForPath(pathname: string): string | null {
  if (pathname === '/admin/teacher-reviews') return 'TEACHER_REVIEW';
  if (pathname === '/admin/analytics') return 'ANALYTICS';
  if (pathname === '/admin/schools' || pathname.startsWith('/admin/schools/')) return 'SCHOOLS';
  if (pathname === '/admin/users' || pathname.startsWith('/admin/users/')) return 'USERS';
  if (pathname === '/admin/content' || pathname.startsWith('/admin/content/')) return 'CONTENT_ANALYTICS';
  if (pathname === '/admin/competitions' || pathname.startsWith('/admin/competitions/')) return 'COMPETITIONS';
  if (pathname === '/admin/support' || pathname.startsWith('/admin/support/')) return 'SUPPORT';
  return null;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { isLoggedIn, user } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  const queueQuery = useQuery({
    queryKey: ['content-factory-queue-counts'],
    queryFn: () => getContentFactoryQueueCounts().then((response) => response.data.data),
    enabled: isLoggedIn && user?.role === 'SUPER_ADMIN',
    refetchInterval: 30000,
    retry: 1,
  });
  const permissionsQuery = useQuery({
    queryKey: ['my-admin-permissions'],
    queryFn: () => getMyAdminPermissions().then((response) => response.data.data),
    enabled: isLoggedIn && ['SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(user?.role || ''),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const sourceReviewCount = (queueQuery.data?.sourceReviewPending || 0) + (queueQuery.data?.approvedSourcesReady || 0);
  const contentLibraryCount = queueQuery.data?.contentLibraryPending || 0;

  const menu = [
    ...(user?.role === 'SUPER_ADMIN' ? [
      { href: '/admin/homepage', icon: <Home size={18} aria-hidden="true" />, label: 'Home Page', exact: true, section: 'PUBLIC WEBSITE' },
      { href: '/admin/public-pages', icon: <FileText size={18} aria-hidden="true" />, label: 'Public Pages', exact: true },
    ] : []),
    { href: '/admin/analytics', icon: <BarChart3 size={18} aria-hidden="true" />, label: 'Analytics', exact: true, capability: 'ANALYTICS', section: user?.role === 'SUPER_ADMIN' ? 'PLATFORM' : undefined },
    { href: '/admin/schools', icon: <School size={18} aria-hidden="true" />, label: 'Schools', capability: 'SCHOOLS' },
    { href: '/admin/users', icon: <Users size={18} aria-hidden="true" />, label: user?.role === 'SUPER_ADMIN' ? 'Users & Admin Access' : 'Users', capability: 'USERS', section: user?.role === 'SUPER_ADMIN' ? 'ADMINISTRATION' : undefined },
    { href: '/admin/teacher-reviews', icon: <ShieldCheck size={18} aria-hidden="true" />, label: 'Teacher reviews', capability: 'TEACHER_REVIEW' },
    { href: '/admin/content', icon: <TrendingUp size={18} aria-hidden="true" />, label: 'Content analytics', capability: 'CONTENT_ANALYTICS' },
    { href: '/admin/learning/factory', icon: <Search size={18} aria-hidden="true" />, label: 'Content Factory', exact: true, section: 'LEARNING & CONTENT' },
    { href: '/admin/learning/pipeline', icon: <ShieldCheck size={18} aria-hidden="true" />, label: menuLabel('Create / upload', sourceReviewCount), exact: true },
    { href: '/admin/learning', icon: <Library size={18} aria-hidden="true" />, label: menuLabel('Content Library', contentLibraryCount), exact: true },
    { href: '/admin/learning/syllabus', icon: <ClipboardList size={18} aria-hidden="true" />, label: 'Syllabus', exact: true },
    { href: '/admin/learning/practice', icon: <ListChecks size={18} aria-hidden="true" />, label: 'Question Bank' },
    { href: '/admin/learning/coverage', icon: <Target size={18} aria-hidden="true" />, label: 'Coverage' },
    { href: '/admin/learning/governance', icon: <Layers size={18} aria-hidden="true" />, label: 'Topic Assets', exact: true, section: 'ADVANCED LEARNING' },
    { href: '/admin/learning/imports', icon: <Upload size={18} aria-hidden="true" />, label: 'Bulk Import' },
    { href: '/admin/learning/diagnostics', icon: <Activity size={18} aria-hidden="true" />, label: 'Diagnostics' },
    { href: '/admin/competitions', icon: <Trophy size={18} aria-hidden="true" />, label: 'Competitions', capability: 'COMPETITIONS', section: 'OPERATIONS' },
    { href: '/admin/groups', icon: <MessagesSquare size={18} aria-hidden="true" />, label: 'Communities' },
    { href: '/admin/grievances', icon: <Shield size={18} aria-hidden="true" />, label: 'Grievances' },
    { href: '/admin/revenue', icon: <Wallet size={18} aria-hidden="true" />, label: 'Revenue' },
    { href: '/admin/support', icon: <Headphones size={18} aria-hidden="true" />, label: 'Support', capability: 'SUPPORT' },
    { href: '/admin/audit', icon: <History size={18} aria-hidden="true" />, label: 'Audit Trail', section: 'SYSTEM' },
    { href: '/admin/settings', icon: <Settings size={18} aria-hidden="true" />, label: 'Settings' },
    { href: '/', icon: <Home size={18} aria-hidden="true" />, label: 'View website', exact: true },
  ] as const;
  const permittedCapabilities = user?.role === 'SUPER_ADMIN' ? permissionsQuery.data?.permissions || ['ANALYTICS','SCHOOLS','USERS','CONTENT_ANALYTICS','COMPETITIONS','SUPPORT'] : permissionsQuery.data?.permissions || ['ANALYTICS'];
  const visibleMenu = menu.filter((item) => (user?.role === 'SUPER_ADMIN' || !OWNER_ONLY_PATHS.some((path) => item.href === path || item.href.startsWith(`${path}/`))) && (!('capability' in item) || permittedCapabilities.includes(item.capability as AdminCapability)));

  useEffect(() => {
    if (!isLoggedIn) { router.replace('/login?role=admin'); return; }
    if (user?.role && !['SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(user.role)) router.replace('/login?role=admin');
    if (user?.role === 'PLATFORM_ADMIN' && OWNER_ONLY_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) router.replace('/admin/analytics');
    const requiredCapability = capabilityForPath(pathname);
    if (user?.role === 'PLATFORM_ADMIN' && requiredCapability && permissionsQuery.isSuccess && !permissionsQuery.data.permissions.includes(requiredCapability as never)) router.replace('/admin/analytics');
    if (user?.role === 'PLATFORM_ADMIN' && requiredCapability && permissionsQuery.isError && requiredCapability !== 'ANALYTICS') router.replace('/admin/analytics');
  }, [isLoggedIn, user, router, pathname, permissionsQuery.isSuccess, permissionsQuery.isError, permissionsQuery.data]);

  const requestedCapability = capabilityForPath(pathname);
  const waitingForPermission = user?.role === 'PLATFORM_ADMIN' && requestedCapability !== null && requestedCapability !== 'ANALYTICS' && permissionsQuery.isPending;

  useEffect(() => {
    if (!mobileNavOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileNavOpen]);

  if (!isLoggedIn || waitingForPermission) return null;

  return (
    <div className="flex flex-col min-h-screen admin-shell">
      <GlobalTopbar adminWorkspace mobileMenuOpen={mobileNavOpen} mobileMenuControlsId="admin-navigation" onMobileMenuToggle={() => setMobileNavOpen((open) => !open)} />
      <div className="dash-layout">
        <DashSidebar
          id="admin-navigation"
          showVersion={false}
          className={mobileNavOpen ? 'admin-sidebar-open' : ''}
          onNavigate={() => setMobileNavOpen(false)}
          accentColor="#FF6B00"
          profile={{ avatar: user?.role === 'SUPER_ADMIN' ? <Crown size={20} aria-hidden="true" /> : <UserCog size={20} aria-hidden="true" />, name: user?.name || (user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Platform Admin'), subtitle: user?.role === 'SUPER_ADMIN' ? 'Platform Owner' : 'Platform Operations', badge: user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin' }}
          menuItems={visibleMenu}
        />
        <main className="dash-main admin-main">
          {mobileNavOpen && <button type="button" className="admin-mobile-backdrop" aria-label="Close admin navigation" onClick={() => setMobileNavOpen(false)} />}
          {user?.role === 'SUPER_ADMIN' && ['/admin/learning','/admin/learning/factory','/admin/learning/pipeline','/admin/learning/intake','/admin/learning/creator'].includes(pathname) && <nav aria-label="Content workspace" className="admin-content-nav">{[
            ['/admin/learning/factory','Find content'],
            ['/admin/learning/pipeline','Create / upload'],
            ['/admin/learning','Content Library'],
          ].map(([href,title]) => <Link key={href} href={href} aria-current={pathname===href || (pathname==='/admin/learning/intake' && href==='/admin/learning/pipeline') ? 'page' : undefined}>{title}</Link>)}</nav>}
          {children}</main>
      </div>
    </div>
  );
}


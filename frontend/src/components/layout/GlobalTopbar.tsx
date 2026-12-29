'use client';

import Link from 'next/link';
import { Bell, Menu, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { UserRole } from '@vidyasetu/contracts';
import useAuthStore from '@/store/authStore';
import useLanguageStore from '@/store/languageStore';
import { logout as apiLogout } from '@/services/authService';
import { getUnreadNotificationCount } from '@/services/notificationService';

const NAV: ReadonlyArray<readonly [string, string]> = [
  ['Home', '/'],
  ['Learn', '/learn'],
  ['Students', '/for-students'],
  ['Schools', '/for-schools'],
  ['Parents', '/for-parents'],
  ['Competitions', '/competition'],
  ['Communities', '/communities'],
];

const MOBILE_NAV: ReadonlyArray<readonly [string, string, string]> = [
  ['Home', '/', '⌂'],
  ['Learn', '/learn', '▤'],
  ['Students', '/for-students', '🎓'],
  ['Schools', '/for-schools', '▦'],
  ['Parents', '/for-parents', '👪'],
  ['Competitions', '/competition', '☆'],
  ['Communities', '/communities', '◎'],
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/communities' && pathname === '/groups-info') return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function accountPath(role?: UserRole): string {
  if (role === 'STUDENT') return '/student';
  if (role === 'SCHOOL_ADMIN' || role === 'TEACHER') return '/school/overview';
  if (role === 'PARENT') return '/parent/dashboard';
  if (role === 'SUPER_ADMIN' || role === 'PLATFORM_ADMIN') return '/admin/analytics';
  return '/';
}

function notificationPath(role?: UserRole): string {
  if (role === 'STUDENT') return '/student?section=notifications';
  return '/notification-center';
}

interface GlobalTopbarProps {
  adminWorkspace?: boolean;
  mobileMenuOpen?: boolean;
  mobileMenuControlsId?: string;
  onMobileMenuToggle?: () => void;
}

export default function GlobalTopbar({ adminWorkspace = false, mobileMenuOpen, mobileMenuControlsId, onMobileMenuToggle }: GlobalTopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoggedIn, refreshToken, logout } = useAuthStore();
  const { lang, toggleLang } = useLanguageStore();
  const [siteMenuOpen, setSiteMenuOpen] = useState(false);
  const controlledMenu = typeof onMobileMenuToggle === 'function';
  const menuOpen = controlledMenu ? Boolean(mobileMenuOpen) : siteMenuOpen;
  const toggleMenu = () => {
    if (onMobileMenuToggle) onMobileMenuToggle();
    else setSiteMenuOpen((open) => !open);
  };
  useEffect(() => setSiteMenuOpen(false), [pathname]);
  // Keep the public navigation consistent for every account. Admin tools live in
  // the role-protected dashboard sidebar, not in the public site navigation.
  const navItems = NAV;
  const mobileNavItems = MOBILE_NAV;

  const notificationsQuery = useQuery({
    queryKey: ['notification-unread-count'],
    queryFn: async () => Number((await getUnreadNotificationCount()).data.data?.count || 0),
    enabled: isLoggedIn,
    staleTime: 10_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  const unreadCount = isLoggedIn ? Number(notificationsQuery.data || 0) : 0;

  async function handleLogout() {
    try {
      if (refreshToken) await apiLogout(refreshToken);
    } catch (_error: unknown) {}
    logout();
    router.replace('/login');
  }

  return (
    <>
      <header className={`global-topbar${pathname.startsWith('/admin') ? ' global-topbar-admin' : ''}`}>
        <button className="global-topbar-control global-topbar-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls={mobileMenuControlsId || (controlledMenu ? undefined : 'global-main-navigation')} onClick={toggleMenu}><span aria-hidden="true">{adminWorkspace ? (menuOpen ? <X size={20} /> : <Menu size={20} />) : (menuOpen ? '×' : '☰')}</span></button>
        <Link href={adminWorkspace ? accountPath(user?.role) : "/"} className="global-topbar-brand">
          <div className="global-topbar-brand-icon">V</div>
          <div className="global-topbar-brand-name">
            Vidya<span>Setu</span>
          </div>
        </Link>

        {adminWorkspace ? <div className="admin-topbar-context">Admin workspace</div> : <nav id="global-main-navigation" className={`global-topbar-nav${menuOpen && !controlledMenu ? ' is-open' : ''}`} aria-label="Main navigation">
          {navItems.map(([label, href]) => {
          const active = isActive(pathname, href);
          return (
            <Link key={href} href={href} className={`global-topbar-link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => setSiteMenuOpen(false)}>{label}</Link>
          );
          })}
        </nav>}

        <div className="global-topbar-actions">
        {adminWorkspace && <Link href="/" className="global-topbar-control admin-website-link">View website</Link>}
        <button className="global-topbar-control global-topbar-language" aria-label="Switch language" onClick={toggleLang}>
          {lang === 'hi' ? 'EN' : 'हिंदी'}
        </button>
        {isLoggedIn ? (
          <>
            <button
              className="global-topbar-control global-topbar-notifications"
              onClick={() => router.push(notificationPath(user?.role))}
              title={unreadCount ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}` : 'Notifications'}
              aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            >
              {adminWorkspace ? <Bell size={20} aria-hidden="true" /> : "🔔"}
              {unreadCount > 0 && (
                <span className="global-topbar-notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>
              )}
            </button>
            <button className="global-topbar-control global-topbar-dashboard" onClick={() => router.push(accountPath(user?.role))} title="Open your dashboard">
              {adminWorkspace ? "Dashboard" : "My Dashboard"}
            </button>
            <button className="global-topbar-control global-topbar-logout" onClick={handleLogout}>Logout</button>
          </>
        ) : (
          <>
            <button className="global-topbar-control global-topbar-login" onClick={() => router.push('/login')}>Login</button>
            <button className="global-topbar-control global-topbar-create" onClick={() => router.push('/register')}>Create Account</button>
          </>
        )}
        </div>
      </header>
      {!adminWorkspace && <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        <div className="mobile-bottom-nav-track">
          {mobileNavItems.map(([label, href, icon]) => {
            const active = isActive(pathname, href);
            return (
              <Link key={href} href={href} className={`mobile-bottom-nav-link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
                <span className="mobile-bottom-nav-icon" aria-hidden="true">{icon}</span>
                <span className="mobile-bottom-nav-label">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>}
    </>
  );
}


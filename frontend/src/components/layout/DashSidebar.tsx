'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import useAuthStore from '@/store/authStore';
import { SidebarResize, useSidebarWidth } from './SidebarResize';

export interface SidebarMenuItem {
  href: string;
  icon: ReactNode;
  label: ReactNode;
  exact?: boolean;
  section?: string;
}

export interface SidebarProfile {
  avatar?: ReactNode;
  name?: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
}

interface DashSidebarProps {
  menuItems?: readonly SidebarMenuItem[];
  accentColor?: string;
  profile?: SidebarProfile;
  id?: string;
  className?: string;
  onNavigate?: () => void;
  showVersion?: boolean;
}

export default function DashSidebar({
  menuItems = [],
  accentColor = 'var(--saffron)',
  profile = {},
  id,
  className = '',
  onNavigate,
  showVersion = false,
}: DashSidebarProps) {
  const { user } = useAuthStore();
  const pathname = usePathname();
  const { width, update } = useSidebarWidth();

  return (
    <>
    <aside id={id} className={`dash-sidebar ${className}`.trim()} style={{ position: 'relative', width }}>
      <div style={{ padding: '4px 20px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: `${accentColor}33`, border: `1.5px solid ${accentColor}55`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0,
          }}>{profile.avatar || '👤'}</div>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: '1rem', fontWeight: 700, color: 'white', overflowWrap: 'anywhere' }}>
              {profile.name || user?.name || 'User'}
            </p>
            <p style={{ fontSize: '0.875rem', fontWeight: 600, color: '#D4E3F5', marginTop: 1 }}>
              {profile.subtitle || ''}
            </p>
          </div>
        </div>
        {profile.badge && (
          <div style={{
            display: 'inline-block', padding: '2px 8px', borderRadius: 20,
            background: `${accentColor}22`, border: `1px solid ${accentColor}44`,
            fontSize: '0.8125rem', fontWeight: 700, color: '#FFD0A8',
          }}>{profile.badge}</div>
        )}
      </div>
      <nav style={{ marginTop: 8, paddingBottom: showVersion ? 40 : 12 }}>
        {menuItems.map(({ href, icon, label, exact, section }) => {
          const isActive = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <div key={href}>
            {section && <p className="sidebar-section-label" aria-hidden="true">{section}</p>}
            <Link href={href} className={`sidebar-link${isActive ? ' active' : ''}`} onClick={onNavigate}
              aria-current={isActive ? 'page' : undefined}
              style={{ borderLeftColor: isActive ? accentColor : 'transparent' }}>
              <span style={{ fontSize: 15, flexShrink: 0 }}>{icon}</span>
              <span style={{ flex: 1 }}>{label}</span>
              {isActive && <span style={{ width: 6, height: 6, borderRadius: '50%', background: accentColor, flexShrink: 0 }} />}
            </Link>
            </div>
          );
        })}
      </nav>
      {showVersion && <div style={{ position: 'absolute', bottom: 12, left: 0, right: 0, textAlign: 'center' }}>
        <p style={{ fontSize: '0.6rem', color: 'rgba(255,255,255,0.2)' }}>vidyasetu.sbs · v1.0</p>
      </div>}
    </aside>
    <SidebarResize width={width} update={update} />
    </>
  );
}


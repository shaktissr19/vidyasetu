'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import useAuthStore from '@/store/authStore';
import { getDashboard } from '@/services/studentService';
import { getDashboardSnapshot, isNetworkOnlyFailure, saveDashboardSnapshot } from '@/lib/offlineLearning';
import { apiErrorStatus, apiErrorText } from '@/utils/errors';
import type { StudentDashboard } from '@/types/api';
import type { StudentSectionId, StudentSectionProps } from '@/types/studentPortal';
import GlobalTopbar from '@/components/layout/GlobalTopbar';
import { SidebarResize, useSidebarWidth } from '@/components/layout/SidebarResize';
import GroupsHub from '@/components/groups/GroupsHub';
import DashboardSection from './sections/DashboardSection';
import LearningSection from './sections/LearningSection';
import MySyllabus from './sections/MySyllabusSection';
import HomeworkSection from './sections/HomeworkSection';
import AITutorSection from './sections/AITutorSection';
import DoubtForumSection from './sections/DoubtForumSection';
import ExamsSection from './sections/ExamsSection';
import AttendanceSection from './sections/AttendanceSection';
import LeaveCalendarSection from './sections/LeaveCalendarSection';
import TransportSection from './sections/TransportSection';
import DocumentsSection from './sections/DocumentsSection';
import MySchoolSection from './sections/MySchoolSection';
import ReportCardSection from './sections/ReportCardSection';
import NotificationsSection from './sections/NotificationsSection';
import OfflineSection from './sections/OfflineSection';
import ProfileSecuritySection from './sections/ProfileSecuritySection';
import StudentParentRelationships from './StudentParentRelationships';
import styles from './StudentPortal.module.css';

const MENU: ReadonlyArray<readonly [StudentSectionId, string, string]> = [
  ['dashboard', '🏠', 'Dashboard'],
  ['subjects', '📚', 'My Learning'],
  ['syllabus', '📋', 'My Syllabus'],
  ['homework', '📝', 'Homework'],
  ['ai', '🤖', 'AI Tutor'],
  ['doubts', '💬', 'Doubt Forum'],
  ['exams', '🏆', 'Exams & Competitions'],
  ['groups', '🤝', 'Communities'],
  ['attendance', '📅', 'Attendance'],
  ['leave', '🩺', 'Leave & Calendar'],
  ['transport', '🚌', 'Transport & Safety'],
  ['documents', '📁', 'Records & Certificates'],
  ['school', '🏫', 'My School'],
  ['report', '📄', 'Report Card'],
  ['notifications', '🔔', 'Notifications'],
  ['offline', '📶', 'Offline Mode'],
  ['profile', '👤', 'Profile & Security'],
];

interface StudentPortalProps { initialSection?: StudentSectionId; }

export default function StudentPortal({ initialSection = 'dashboard' }: StudentPortalProps) {
  const router = useRouter();
  const { user } = useAuthStore();
  const [section, setSection] = useState<StudentSectionId>(initialSection);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { width: sidebarWidth, update: resizeSidebar } = useSidebarWidth(286);
  const [toast, setToast] = useState('');
  const [usingOfflineSnapshot, setUsingOfflineSnapshot] = useState(false);

  useEffect(() => { setSection(initialSection); }, [initialSection]);
  useEffect(() => {
    if (!sidebarOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [sidebarOpen]);
  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('vs_access_token') : null;
    if (!token || (user?.role && user.role !== 'STUDENT')) router.replace('/login');
  }, [router, user?.role]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const dashboardQuery = useQuery<StudentDashboard>({
    queryKey: ['student-dashboard', user?.id || 'active-session'],
    queryFn: async () => {
      try {
        const dashboard = (await getDashboard()).data.data;
        if (user?.id) await saveDashboardSnapshot(user.id, dashboard);
        setUsingOfflineSnapshot(false);
        return dashboard;
      } catch (error: unknown) {
        if (user?.id && isNetworkOnlyFailure(error)) {
          const snapshot = await getDashboardSnapshot(user.id);
          if (snapshot) { setUsingOfflineSnapshot(true); return snapshot; }
        }
        throw error;
      }
    }, staleTime: 20_000, retry: 1, enabled: Boolean(user?.id && user.role === 'STUDENT'),
  });

  const dashboard = dashboardQuery.data;
  const student = dashboard?.student;
  const dashboardStatus = apiErrorStatus(dashboardQuery.error);
  useEffect(() => {
    if (dashboardStatus === 401 || dashboardStatus === 403) { router.replace('/login'); return; }
    if (dashboardStatus === 404) router.replace('/register?complete=1');
  }, [dashboardStatus, router]);

  const greeting = useMemo(() => { const hour = new Date().getHours(); if (hour < 12) return 'Good Morning'; if (hour < 17) return 'Good Afternoon'; return 'Good Evening'; }, []);
  function goSection(id: string): void {
    const next = MENU.find(([menuId]) => menuId === id)?.[0]; if (!next) return;
    setSection(next); setSidebarOpen(false);
    const href = next === 'dashboard' ? '/student' : `/student?section=${encodeURIComponent(next)}`;
    router.push(href, { scroll: false });
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const shared: StudentSectionProps = { dashboard, student, notify: setToast, goSection, refreshDashboard: async () => dashboardQuery.refetch() };

  let content: ReactNode;
  switch (section) {
    case 'subjects': content = <LearningSection {...shared} />; break;
    case 'syllabus': content = <MySyllabus embedded />; break;
    case 'homework': content = <HomeworkSection {...shared} />; break;
    case 'ai': content = <AITutorSection {...shared} />; break;
    case 'doubts': content = <DoubtForumSection {...shared} />; break;
    case 'exams': content = <ExamsSection {...shared} />; break;
    case 'groups': content = <GroupsHub title="Education Communities" subtitle="Learn, discuss and collaborate in moderated student, teacher, parent and school communities" accent="var(--forest)" />; break;
    case 'attendance': content = <AttendanceSection {...shared} />; break;
    case 'leave': content = <LeaveCalendarSection {...shared} />; break;
    case 'transport': content = <TransportSection />; break;
    case 'documents': content = <DocumentsSection {...shared} />; break;
    case 'school': content = <MySchoolSection {...shared} />; break;
    case 'report': content = <ReportCardSection {...shared} />; break;
    case 'notifications': content = <NotificationsSection {...shared} />; break;
    case 'offline': content = <OfflineSection {...shared} />; break;
    case 'profile': content = <><StudentParentRelationships /><ProfileSecuritySection {...shared} /></>; break;
    default: content = <DashboardSection {...shared} greeting={greeting} />;
  }

  if (!user?.id || user.role !== 'STUDENT' || dashboardQuery.isLoading || dashboardStatus === 404) return <div className={styles.shell}><GlobalTopbar /><div className={styles.loading}>{dashboardStatus === 404 ? 'Opening Student account setup…' : 'Loading your Student workspace…'}</div></div>;
  if (dashboardQuery.isError && ['dashboard','school'].includes(section)) content = <div className={styles.card}><div role="alert" className={styles.error}>{apiErrorText(dashboardQuery.error, 'Could not load the Student workspace.')}</div><button className={styles.primary} onClick={() => dashboardQuery.refetch()}>Retry</button></div>;

  return <div className={styles.shell}>
    <GlobalTopbar mobileMenuOpen={sidebarOpen} mobileMenuControlsId="student-navigation" onMobileMenuToggle={() => setSidebarOpen((open) => !open)} />
    <div className="px-4 py-2"><Link className="font-semibold underline text-[#243b63]" href="/teacher-workflows">Teacher connections</Link></div>
    {usingOfflineSnapshot && <div style={{ margin: '10px 18px 0', padding: '10px 14px', borderRadius: 10, background: '#FFF7E8', border: '1px solid #F7D79A', color: '#6B4A0B', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}><span>📶 You are viewing the last saved Student dashboard. Saved lessons and queued learning progress remain available in Offline Mode.</span><button className={styles.secondary} onClick={() => goSection('offline')}>Open Offline Mode</button></div>}
    <div className={styles.layout}>
      {sidebarOpen && <button type="button" className={styles.sidebarBackdrop} aria-label="Close Student navigation" onClick={() => setSidebarOpen(false)} />}
      <aside id="student-navigation" style={{ width: sidebarWidth }} className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.profile}><div className={styles.avatar}>{(student?.name || user?.name || 'Student').split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()}</div><div className={styles.profileName}>{student?.name || user?.name || 'Student'}</div><div className={styles.profileMeta}>{student?.classLabel || `Class ${student?.gradeLevel || '—'}`}{student?.schoolName ? ` · ${student.schoolName}` : ''}</div><div className={styles.xpPill} style={{ background: '#EEF4FF', color: '#0D1B3E' }}>ID: {student?.studentCode || '—'}</div>{student?.schoolLinkStatus === 'PENDING' && <div className={styles.profileMeta} style={{ marginTop: 7 }}>⏳ School approval pending</div>}{student?.schoolLinkStatus === 'APPROVED' && <div className={styles.profileMeta} style={{ marginTop: 7 }}>✅ School verified</div>}</div>
        <nav className={styles.sideNav} aria-label="Student module">
          {([
            ['Overview', ['dashboard']],
            ['Study', ['subjects','syllabus','homework','ai','doubts','exams']],
            ['School', ['attendance','leave','transport','school','report','documents']],
            ['Account', ['groups','notifications','offline','profile']],
          ] as const).map(([label, ids]) => <div key={label} className={styles.navGroup}>
            <div className={styles.navLabel}>{label}</div>
            {MENU.filter(([id]) => (ids as readonly string[]).includes(id)).map(([id, icon, text]) =>
              <button key={id} type="button" aria-current={section === id ? 'page' : undefined} className={`${styles.sideButton} ${section === id ? styles.sideButtonActive : ''}`} onClick={() => goSection(id)}><span aria-hidden="true" className={styles.sideIcon}>{icon}</span>{text}</button>)}
          </div>)}
        </nav>
      </aside>
      <SidebarResize width={sidebarWidth} update={resizeSidebar} student />
      <main className={styles.main} style={{ "--student-sidebar-width": `${sidebarWidth}px` } as React.CSSProperties}>{dashboardQuery.isError && !['dashboard','school'].includes(section) && <div role="alert" className={styles.error}>Some dashboard information is unavailable. <button className={styles.secondary} onClick={() => dashboardQuery.refetch()}>Retry dashboard</button></div>}{content}</main>
    </div>
    {toast && <div role="status" className={styles.toast}>{toast}</div>}
  </div>;
}

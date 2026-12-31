'use client';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import ResponsiveDashboardShell from '@/components/layout/ResponsiveDashboardShell';
import useAuthStore from '@/store/authStore';
import useLanguageStore from '@/store/languageStore';

type Translate = (hi: string, en?: string) => string;

const MENU = (t: Translate) => [
  { section: t('दैनिक जानकारी', 'Daily overview'), href: '/parent/dashboard', icon: '🏠', label: t('अवलोकन', 'Overview'), exact: true },
  { href: '/parent/homework', icon: '📚', label: t('होमवर्क', 'Homework') },
  { href: '/parent/learning-support', icon: '🤝', label: t('लर्निंग सपोर्ट', 'Learning Support') },
  { href: '/parent/performance', icon: '📊', label: t('प्रदर्शन', 'Performance') },
  { href: '/parent/achievements', icon: '🏆', label: t('प्रतियोगिताएँ और उपलब्धियाँ', 'Competitions & Achievements') },
  { section: t('स्कूल और सहायता', 'School & support'), href: '/parent/ptm', icon: '📅', label: t('PTM और फॉलो-अप', 'PTM & Follow-up') },
  { href: '/parent/attendance', icon: '📅', label: t('उपस्थिति', 'Attendance') },
  { href: '/parent/leave', icon: '🩺', label: t('छुट्टी और कैलेंडर', 'Leave & Calendar') },
  { href: '/teacher-workflows', icon: '👩‍🏫', label: t('शिक्षक कनेक्शन', 'Teacher connections') },
  { href: '/parent/transport', icon: '🚌', label: t('परिवहन और सुरक्षा', 'Transport & Safety') },
  { href: '/parent/documents', icon: '📁', label: t('रिकॉर्ड और प्रमाणपत्र', 'Records & Certificates') },
  { section: t('परिवार और स्कूल', 'Family & school'), href: '/parent/notifications', icon: '🔔', label: t('सूचनाएँ', 'Notifications') },
  { href: '/parent/fees', icon: '💰', label: t('फीस', 'Fees') },
  { href: '/parent/report-card', icon: '📄', label: t('रिपोर्ट कार्ड', 'Report Card') },
  { href: '/parent/messages', icon: '💬', label: t('शिक्षक को संदेश', 'Message Teacher') },
  { href: '/parent/grievances', icon: '🛡️', label: t('चिंता और शिकायत', 'Concerns & Grievances') },
  { href: '/parent/groups', icon: '🤝', label: t('शिक्षा समुदाय', 'Communities') },
];

export default function ParentLayout({ children }: { children: ReactNode }) {
  const { isLoggedIn, user } = useAuthStore();
  const { t } = useLanguageStore();
  const router = useRouter();
  useEffect(() => {
    if (!isLoggedIn) { router.replace('/login?role=parent'); return; }
    if (user?.role && user.role !== 'PARENT') router.replace('/login?role=parent');
  }, [isLoggedIn, user, router]);
  if (!isLoggedIn) return null;
  return <ResponsiveDashboardShell
    shellClassName="parent-portal"
    accentColor="var(--forest)"
    profile={{ avatar: '👩', name: user?.name || 'Parent', subtitle: t('अभिभावक पोर्टल', 'Parent Portal') }}
    menuItems={MENU(t)}
    mainClassName="parent-main"
    menuLabel="Parent menu"
  >{children}</ResponsiveDashboardShell>;
}

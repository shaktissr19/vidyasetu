'use client';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { getSchoolProfile } from '@/services/schoolService';
import ResponsiveDashboardShell from '@/components/layout/ResponsiveDashboardShell';
import useAuthStore from '@/store/authStore';
import useLanguageStore from '@/store/languageStore';

type Translate = (hi: string, en?: string) => string;

const ADMIN_MENU = (t: Translate) => [
  { section: 'Overview', href: '/school/overview', icon: '🏠', label: t('ओवरव्यू', 'Overview'), exact: true },
  { href: '/teacher-workflows', icon: '👩‍🏫', label: t('शिक्षक और छात्र', 'Teacher connections') },
  { section: 'People & enrollment', href: '/school/enrollments', icon: '✅', label: t('नामांकन अनुरोध', 'Enrollment Requests') },
  { href: '/school/students', icon: '👨‍🎓', label: t('छात्र', 'Students') },
  { href: '/school/classes', icon: '🏷️', label: t('कक्षाएँ और सेक्शन', 'Classes & Sections') },
  { href: '/school/academic-year', icon: '📅', label: t('शैक्षणिक सत्र', 'Academic Year') },
  { href: '/school/teachers', icon: '👩‍🏫', label: t('शिक्षक', 'Teachers') },
  { section: 'Academics', href: '/school/academic-workspace', icon: '🎯', label: t('अकादमिक वर्कस्पेस', 'Academic Workspace') },
  { href: '/school/learning-insights', icon: '🧭', label: t('लर्निंग इनसाइट्स', 'Learning Insights') },
  { href: '/school/timetable', icon: '🗓️', label: t('टाइमटेबल', 'Timetable') },
  { href: '/school/homework', icon: '📝', label: t('होमवर्क', 'Homework') },
  { href: '/school/exams', icon: '📝', label: t('परीक्षाएँ', 'Exams') },
  { href: '/school/results', icon: '📊', label: t('परिणाम', 'Online Exam Results') },
  { href: '/school/assessment-records', icon: '📋', label: t('रिपोर्ट कार्ड', 'Assessment Records') },
  { section: 'Operations', href: '/school/attendance', icon: '📅', label: t('उपस्थिति', 'Attendance') },
  { href: '/school/staff', icon: '🧑‍💼', label: t('स्टाफ उपस्थिति और छुट्टी', 'Staff Attendance & Leave') },
  { href: '/school/absence', icon: '🩺', label: t('छुट्टी और कैलेंडर', 'Leave & Calendar') },
  { href: '/school/fees', icon: '💰', label: t('फीस', 'Fees') },
  { href: '/school/transport', icon: '🚌', label: t('परिवहन और सुरक्षा', 'Transport & Safety') },
  { href: '/school/documents', icon: '📁', label: t('रिकॉर्ड और प्रमाणपत्र', 'Records & Certificates') },
  { section: 'Communication', href: '/school/ptm', icon: '📅', label: t('PTM और हस्तक्षेप', 'PTM & Interventions') },
  { href: '/school/announcements', icon: '📢', label: t('घोषणाएँ', 'Announcements') },
  { href: '/school/grievances', icon: '🛡️', label: t('अभिभावक शिकायतें', 'Parent Concerns') },
  { href: '/school/groups', icon: '🤝', label: t('शिक्षा समुदाय', 'Communities') },
  { section: 'Settings', href: '/school/profile', icon: '🏫', label: t('स्कूल प्रोफ़ाइल', 'School Profile') },
  { href: '/school/security', icon: '🔒', label: t('खाता सुरक्षा', 'Account Security & Audit') },
];

const TEACHER_MENU = (t: Translate) => [
  { section: 'Daily work', href: '/school/overview', icon: '🏠', label: t('ओवरव्यू', 'Dashboard'), exact: true },
  { href: '/school/students', icon: '👨‍🎓', label: t('मेरे छात्र', 'My Students') },
  { href: '/school/staff', icon: '🧑‍💼', label: t('मेरी उपस्थिति', 'My Attendance') },
  { href: '/school/my-content', icon: '📤', label: t('मेरी सामग्री', 'My Content') },
  { section: 'Teaching & learning', href: '/school/academic-workspace', icon: '🎯', label: t('अकादमिक वर्कस्पेस', 'Academic Workspace') },
  { href: '/school/learning-insights', icon: '🧭', label: t('लर्निंग इनसाइट्स', 'Learning Insights') },
  { href: '/school/learning-reviews', icon: '📚', label: t('लर्निंग समीक्षा', 'Learning Reviews') },
  { section: 'Communication & school', href: '/school/parent-messages', icon: '💬', label: t('अभिभावक संदेश', 'Parent Messages') },
  { href: '/school/ptm', icon: '📅', label: t('PTM और हस्तक्षेप', 'PTM & Interventions') },
  { href: '/school/attendance', icon: '📅', label: t('उपस्थिति', 'Attendance') },
  { href: '/school/absence', icon: '🩺', label: t('छुट्टी और कैलेंडर', 'Leave & Calendar') },
  { href: '/school/timetable', icon: '🗓️', label: t('टाइमटेबल', 'Timetable') },
  { href: '/school/homework', icon: '📝', label: t('होमवर्क', 'Homework') },
  { href: '/school/results', icon: '📊', label: t('परिणाम', 'Results') },
  { href: '/school/announcements', icon: '📢', label: t('घोषणाएँ', 'Announcements') },
  { href: '/school/groups', icon: '🤝', label: t('शिक्षा समुदाय', 'Communities') },
  { href: '/school/profile', icon: '🏫', label: t('स्कूल प्रोफ़ाइल', 'School Profile') },
];

export default function SchoolLayout({ children }: { children: ReactNode }) {
  const { isLoggedIn, user } = useAuthStore();
  const { t } = useLanguageStore();
  const router = useRouter();
  useEffect(() => {
    if (!isLoggedIn) { router.replace('/login?role=school'); return; }
    if (user?.role && !['SCHOOL_ADMIN', 'SUPER_ADMIN', 'TEACHER'].includes(user.role)) router.replace('/login?role=school');
  }, [isLoggedIn, user, router]);
  const schoolQ = useQuery({ queryKey: ['school-profile'], queryFn: () => getSchoolProfile().then(r => r.data.data), enabled: isLoggedIn && user?.role === 'SCHOOL_ADMIN' });
  const school = schoolQ.data;
  if (!isLoggedIn || (user?.role && !['SCHOOL_ADMIN', 'SUPER_ADMIN', 'TEACHER'].includes(user.role))) return null;
  const isTeacher = user?.role === 'TEACHER';
  return <ResponsiveDashboardShell
    shellClassName="school-portal"
    accentColor="var(--saffron)"
    showVersion={false}
    profile={{ avatar: isTeacher ? '👩‍🏫' : school?.logo_url ? <img src={school.logo_url} alt="School logo" className="w-full h-full rounded-lg object-contain bg-white" /> : '🏫', name: isTeacher ? user?.name || 'Teacher' : school?.name || 'School Portal', subtitle: isTeacher ? 'Teacher Portal' : 'School Portal', badge: isTeacher ? '📚 Staff' : school?.status === 'ACTIVE' ? '✅ Active school' : school?.status || undefined }}
    menuItems={(isTeacher ? TEACHER_MENU : ADMIN_MENU)(t)}
    menuLabel={isTeacher ? 'Teacher menu' : 'School menu'}
  >{children}</ResponsiveDashboardShell>;
}

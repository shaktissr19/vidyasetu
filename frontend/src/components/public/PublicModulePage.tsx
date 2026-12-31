'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import GlobalTopbar from '@/components/layout/GlobalTopbar';
import ImageHero from '@/components/public/ImageHero';
import { HERO_IMAGES, HERO_POSITIONS } from '@/components/public/heroAssets';
import { getPublicOverview, getPublicSchools, type PublicOverview, type PublicSchool } from '@/services/publicService';
import { getPublicModulePage, type PublicModulePageContent } from '@/services/publicPageContentService';
import useAuthStore from '@/store/authStore';
import PublicModulePageEditor from './PublicModulePageEditor';
import styles from './publicExperience.module.css';
import visualStyles from './publicModuleVisual.module.css';

type MetricKey = 'students' | 'schools' | 'teachers' | 'parents' | 'groups' | 'competitions';
type PublicRole = 'student' | 'parent' | 'school' | 'teacher' | 'admin';
type HeroTheme = 'orange' | 'blue' | 'green' | 'violet' | 'teal' | 'rose';

export interface ModuleCapability { icon: string; title: string; description: string; bullets: string[]; href?: string; }
export interface ModuleStep { title: string; description: string; }
export interface ModuleProof { icon: string; title: string; description: string; }
export interface ModuleMetric { key: MetricKey; label: string; }
export interface PublicModuleConfig {
  eyebrow: string;
  title: string;
  accentTitle: string;
  summary: string;
  audience: string;
  loginRole: PublicRole;
  metrics: ModuleMetric[];
  capabilities: ModuleCapability[];
  steps: ModuleStep[];
  proofTitle: string;
  proofIntro: string;
  proofs: ModuleProof[];
  loginTitle: string;
  loginText: string;
  heroImage?: string;
  heroTheme?: HeroTheme;
  heroImagePosition?: string;
  heroImageSize?: string;
  secondaryLogin?: { role: PublicRole; label: string };
  schoolDirectory?: boolean;
}

interface VisualStory {
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  imagePosition: string;
  imageSize: string;
  theme: HeroTheme;
}

const QUICK_TONES = [visualStyles.quickBlue, visualStyles.quickGreen, visualStyles.quickOrange, visualStyles.quickViolet, visualStyles.quickRose, visualStyles.quickTeal];

const VISUAL_STORIES: Record<'student' | 'parent' | 'school' | 'admin' | 'communities', VisualStory> = {
  student: {
    eyebrow: 'For Students',
    title: 'Every student’s learning day, in one place',
    description: 'Lessons, homework, attendance, practice, exams and progress tracking built for Indian school learners.',
    image: HERO_IMAGES.student,
    imagePosition: HERO_POSITIONS.student,
    imageSize: 'cover',
    theme: 'blue',
  },
  parent: {
    eyebrow: 'For Parents & Guardians',
    title: 'Stay connected to every step of their journey',
    description: 'Follow learning, school progress and communication from one trusted parent space.',
    image: HERO_IMAGES.parent,
    imagePosition: HERO_POSITIONS.parent,
    imageSize: 'cover',
    theme: 'violet',
  },
  school: {
    eyebrow: 'For Schools & Teachers',
    title: 'A stronger school starts with a clearer view',
    description: 'Bring students, teachers, academics and daily school operations into one connected workspace.',
    image: HERO_IMAGES.school,
    imagePosition: HERO_POSITIONS.school,
    imageSize: 'cover',
    theme: 'green',
  },
  admin: {
    eyebrow: 'Platform Administration',
    title: 'See the network. Guide the system.',
    description: 'Manage schools, users, learning, governance and platform operations from one central view.',
    image: HERO_IMAGES.admin,
    imagePosition: HERO_POSITIONS.admin,
    imageSize: 'cover',
    theme: 'violet',
  },
  communities: {
    eyebrow: 'Education Communities',
    title: 'Education gets stronger when people connect',
    description: 'Safe spaces for students, parents, teachers and schools to learn, discuss and help one another.',
    image: HERO_IMAGES.communities,
    imagePosition: HERO_POSITIONS.communities,
    imageSize: 'cover',
    theme: 'teal',
  },
};

function storyFor(config: PublicModuleConfig): VisualStory {
  if (config.eyebrow.toLowerCase().includes('communit')) return {
    ...VISUAL_STORIES.communities,
    image: config.heroImage || VISUAL_STORIES.communities.image,
    imagePosition: config.heroImagePosition || VISUAL_STORIES.communities.imagePosition,
    imageSize: config.heroImageSize || VISUAL_STORIES.communities.imageSize,
    theme: config.heroTheme || VISUAL_STORIES.communities.theme,
  };
  const base = config.loginRole === 'teacher' ? VISUAL_STORIES.school : VISUAL_STORIES[config.loginRole];
  return {
    ...base,
    image: config.heroImage || base.image,
    imagePosition: config.heroImagePosition || base.imagePosition,
    imageSize: config.heroImageSize || base.imageSize,
    theme: config.heroTheme || base.theme,
  };
}

function pageSlug(config: PublicModuleConfig): string {
  if (config.eyebrow.toLowerCase().includes('communit')) return 'communities';
  if (config.loginRole === 'admin') return 'platform-admin';
  if (config.loginRole === 'student') return 'students';
  if (config.loginRole === 'parent') return 'parents';
  return 'schools';
}

function editorialFromConfig(config: PublicModuleConfig): PublicModulePageContent {
  const story = storyFor(config);
  return {
    hero: { eyebrow: story.eyebrow, title: story.title, accentTitle: config.accentTitle, summary: story.description, heroImage: story.image },
    capabilities: config.capabilities,
    steps: config.steps,
    proofTitle: config.proofTitle,
    proofIntro: config.proofIntro,
    proofs: config.proofs,
    loginTitle: config.loginTitle,
    loginText: config.loginText,
    sections: {
      capabilitiesTitle: `Everything ${config.audience} need in one connected place`,
      capabilitiesIntro: 'Explore the practical capabilities available inside this role-aware VidyaSetu workspace.',
      stepsTitle: 'How the experience works',
      stepsIntro: 'Public pages explain the platform. Personal records, school actions and family information remain protected inside the authenticated role workspace.',
      ctaTitle: 'Explore publicly. Sign in for your own records and actions.',
      ctaDescription: 'Use the role dashboard to access personal learning data, school operations, family records, Communities and support workflows.',
    },
  };
}

function capabilityHref(config: PublicModuleConfig, capability: ModuleCapability): string {
  if (capability.href) return capability.href;
  const title = capability.title.toLowerCase();
  if (config.loginRole === 'student') {
    if (title.includes('subject') || title.includes('chapter')) return '/subjects';
    if (title.includes('doubt')) return '/doubts';
    if (title.includes('result') || title.includes('report')) return '/report-card';
    if (title.includes('competition')) return '/competition';
    if (title.includes('participation') || title.includes('progress')) return '/leaderboard';
    if (title.includes('connectivity') || title.includes('offline')) return '/offline';
    if (title.includes('communit')) return '/communities';
    return '/student';
  }
  if (title.includes('communit')) return '/communities';
  if (config.loginRole === 'parent') return '/login?role=parent';
  if (config.loginRole === 'school' || config.loginRole === 'teacher') return `/login?role=${config.loginRole}`;
  if (config.loginRole === 'admin') return '/login?role=admin';
  return '#module-capabilities';
}

export default function PublicModulePage({ config }: { config: PublicModuleConfig }) {
  const [schools, setSchools] = useState<PublicSchool[]>([]);
  const [query, setQuery] = useState('');
  const [loadingSchools, setLoadingSchools] = useState(Boolean(config.schoolDirectory));
  const [schoolLoadError, setSchoolLoadError] = useState(false);
  const [schoolReload, setSchoolReload] = useState(0);
  const user = useAuthStore((state) => state.user);
  const [editorOpen, setEditorOpen] = useState(false);
  const slug = pageSlug(config);
  const fallbackEditorial = editorialFromConfig(config);
  const editorialQuery = useQuery({ queryKey: ['public-module-page', slug], queryFn: () => getPublicModulePage(slug).then((response) => response.data.data), staleTime: 60_000, retry: 1 });
  const editorial = editorialQuery.data || fallbackEditorial;
  const liveConfig: PublicModuleConfig = { ...config, title: editorial.hero.title, accentTitle: editorial.hero.accentTitle, summary: editorial.hero.summary, capabilities: editorial.capabilities, steps: editorial.steps, proofTitle: editorial.proofTitle, proofIntro: editorial.proofIntro, proofs: editorial.proofs, loginTitle: editorial.loginTitle, loginText: editorial.loginText, heroImage: editorial.hero.heroImage };
  const story = { ...storyFor(liveConfig), eyebrow: editorial.hero.eyebrow, title: editorial.hero.title, description: editorial.hero.summary, image: editorial.hero.heroImage };
  const overviewQuery = useQuery<PublicOverview>({
    queryKey: ['public-overview'],
    queryFn: () => getPublicOverview().then((response) => response.data.data),
    staleTime: 60_000,
    retry: 1,
  });

  useEffect(() => {
    if (!config.schoolDirectory) return;
    let active = true;
    setLoadingSchools(true);
    setSchoolLoadError(false);
    getPublicSchools()
      .then((response) => { if (active) setSchools(response.data.data || []); })
      .catch(() => { if (active) { setSchools([]); setSchoolLoadError(true); } })
      .finally(() => { if (active) setLoadingSchools(false); });
    return () => { active = false; };
  }, [config.schoolDirectory, schoolReload]);

  const filteredSchools = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return schools;
    return schools.filter((school) => [school.name, school.nameHi, school.board, school.city, school.district, school.state].some((value) => value?.toLowerCase().includes(search)));
  }, [query, schools]);

  const loginHref = `/login?role=${liveConfig.loginRole}`;

  return (
    <div className={styles.page}>
      <GlobalTopbar />

      <ImageHero
        variant="compact"
        image={story.image}
        imagePosition={story.imagePosition}
        imageSize={story.imageSize}
        eyebrow={story.eyebrow}
        title={story.title}
        description={story.description}
        theme={story.theme}
        actions={[
          { label: liveConfig.loginTitle, href: loginHref },
          { label: 'Explore this module', href: '#module-capabilities', variant: 'secondary' },
        ]}
      />

      {user?.role === 'SUPER_ADMIN' && editorialQuery.isError && <div role="status" className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950"><span>Published editorial copy could not be fetched. This page is showing its built-in fallback copy.</span><button type="button" className="rounded-lg border border-amber-800 bg-[#CCD9E9] px-3 py-2 font-bold text-amber-950" onClick={() => void editorialQuery.refetch()}>Retry content API</button></div>}

      {user?.role === 'SUPER_ADMIN' && <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '10px clamp(16px, 4vw, 56px)', background: '#DCE5EF' }}><button type="button" onClick={() => setEditorOpen(true)} style={{ minHeight: 44, borderRadius: 10, border: '1px solid #14213D', background: '#14213D', color: '#fff', padding: '0 18px', fontWeight: 800 }}>Edit this page</button></div>}

      <section className={visualStyles.quickSection} aria-label={`${liveConfig.audience} highlights`}>
        <div className={styles.shell}>
          {liveConfig.metrics.length > 0 && (
            <div className={visualStyles.metricWrap} aria-label={`${liveConfig.audience} platform metrics`}>
              {overviewQuery.isError ? (
                <div className={visualStyles.metricError} role="status">
                  <span>Platform totals are temporarily unavailable.</span>
                  <button type="button" onClick={() => void overviewQuery.refetch()}>Try again</button>
                </div>
              ) : (
                <div className={visualStyles.metricGrid} aria-live="polite">
                  {liveConfig.metrics.map((item) => (
                    <div className={visualStyles.metricCard} key={item.key}>
                      <strong>{overviewQuery.isPending ? '…' : new Intl.NumberFormat('en-IN').format(overviewQuery.data?.[item.key] ?? 0)}</strong>
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className={visualStyles.quickGrid}>
            {liveConfig.capabilities.slice(0, 6).map((capability, index) => (
              <Link className={`${visualStyles.quickCard} ${QUICK_TONES[index % QUICK_TONES.length]}`} href={capabilityHref(config, capability)} key={capability.title}>
                <div className={visualStyles.quickIcon}>{capability.icon}</div>
                <strong>{capability.title}</strong>
                <p>{capability.description}</p>
                <span>Explore</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className={styles.loginRibbon}>
        <div><strong>Already part of VidyaSetu?</strong><div className={styles.muted}>{liveConfig.loginText}</div></div>
        <div className={styles.twoActions}>
          <Link className={styles.primary} href={loginHref}>{liveConfig.loginTitle}</Link>
          {liveConfig.secondaryLogin && <Link className={styles.lightButton} href={`/login?role=${liveConfig.secondaryLogin.role}`}>{liveConfig.secondaryLogin.label}</Link>}
        </div>
      </div>

      <section className={styles.section} id="module-capabilities">
        <div className={styles.shell}>
          <div className={styles.sectionHeader}><h2>{editorial.sections.capabilitiesTitle}</h2><p>{editorial.sections.capabilitiesIntro}</p></div>
          <div className={styles.capGrid}>
            {liveConfig.capabilities.map((capability) => (
              <article className={styles.capCard} key={capability.title}>
                <div className={styles.capIcon}>{capability.icon}</div><h3>{capability.title}</h3><p>{capability.description}</p>
                <ul className={styles.bulletList}>{capability.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.sectionAlt}>
        <div className={styles.shell}>
          <div className={styles.sectionHeader}><h2>{editorial.sections.stepsTitle}</h2><p>{editorial.sections.stepsIntro}</p></div>
          <div className={styles.steps}>{liveConfig.steps.map((step) => <article className={styles.step} key={step.title}><h3>{step.title}</h3><p>{step.description}</p></article>)}</div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.shell}>
          <div className={styles.sectionHeader}><h2>{liveConfig.proofTitle}</h2><p>{liveConfig.proofIntro}</p></div>
          <div className={styles.proofGrid}>{liveConfig.proofs.map((proof) => <article className={styles.proof} key={proof.title}><span>{proof.icon}</span><div><strong>{proof.title}</strong><p>{proof.description}</p></div></article>)}</div>
        </div>
      </section>

      {liveConfig.schoolDirectory && (
        <section className={styles.sectionAlt} id="school-directory">
          <div className={styles.shell}>
            <div className={styles.sectionHeader}><h2>Schools currently on VidyaSetu</h2><p>Browse active institution records by school name, board, district or state. Only safe institution-level information is shown publicly.</p></div>
            <div className={styles.directoryTools}><input className={styles.search} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by school, board, district or state" aria-label="Search VidyaSetu schools" /></div>
            {loadingSchools ? <div className={styles.empty} role="status">Loading active schools…</div> : schoolLoadError ? (
              <div className={styles.empty} role="alert"><strong>The school directory could not be loaded.</strong><button className={styles.primary} type="button" onClick={() => setSchoolReload((value) => value + 1)}>Try again</button></div>
            ) : filteredSchools.length === 0 ? <div className={styles.empty}>No active school matches this search.</div> : (
              <div className={styles.schoolGrid}>
                {filteredSchools.map((school) => (
                  <article className={styles.schoolCard} key={school.id}>
                    <div className={styles.schoolTop}><div><div className={styles.schoolName}>{school.name}</div><div className={styles.schoolMeta}>{[school.city, school.district, school.state].filter(Boolean).join(' · ')}</div><div className={styles.schoolMeta}>{school.board || 'Board not listed'} · Academic year {school.academicYear}</div></div>{school.isUdiseLinked && <span className={styles.badge}>UDISE linked</span>}</div>
                    <div className={styles.miniStats}><div className={styles.miniStat}><strong>{school.students}</strong><span>Students</span></div><div className={styles.miniStat}><strong>{school.teachers}</strong><span>Teachers</span></div><div className={styles.miniStat}><strong>{school.classes}</strong><span>Classes</span></div></div>
                    {school.website && <a className={styles.smallLink} href={school.website} target="_blank" rel="noreferrer">Visit school website</a>}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className={styles.section}>
        <div className={styles.shell}>
          <div className={styles.cta}><div><h2>{editorial.sections.ctaTitle}</h2><p>{editorial.sections.ctaDescription}</p></div><div className={styles.twoActions}><Link className={styles.lightButton} href={loginHref}>{liveConfig.loginTitle}</Link><Link className={styles.secondary} href="/register">Create an account</Link></div></div>
        </div>
      </section>
      <footer className={styles.footer}>© 2026 VidyaSetu · Learning, schools, families, Competitions, Communities and accountable support</footer>
      {editorOpen && <PublicModulePageEditor slug={slug} initial={fallbackEditorial} onClose={() => setEditorOpen(false)} />}
    </div>
  );
}

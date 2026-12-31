'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookOpen, Building2, GraduationCap, Link2, Trophy, Users } from 'lucide-react';
import GlobalTopbar from '@/components/layout/GlobalTopbar';
import SubjectVisual from '@/components/public/SubjectVisual';
import { HERO_IMAGES, MODULE_IMAGES } from '@/components/public/heroAssets';
import useAuthStore from '@/store/authStore';
import useLanguageStore from '@/store/languageStore';
import { getPublicHomepage, type HomepageContent, type HomepageIcon } from '@/services/homepageService';
import {
  getPublicCompetitions,
  getPublicLearningOverview,
  getPublicLearningResources,
  getPublicOverview,
  getPublicSchools,
  type PublicCompetition,
  type PublicLearningOverview,
  type PublicLearningResource,
  type PublicOverview,
  type PublicSchool,
} from '@/services/publicService';
import styles from './publicHomeVisual.module.css';
import sample from './homeSample.module.css';

const HERO_BENEFITS = [
  { icon: GraduationCap, title: 'Learn Better', copy: 'Quality content and practice for every learner', tone: sample.benefitOrange },
  { icon: Building2, title: 'Run Schools Better', copy: 'Smart tools for academics, operations and growth', tone: sample.benefitGreen },
  { icon: Users, title: 'Stay Connected', copy: 'Real-time communication and progress tracking', tone: sample.benefitViolet },
];

const MODULES = [
  { title: 'Students', copy: 'Learn, practice and track your progress', href: '/for-students', tone: sample.blue, image: MODULE_IMAGES.student },
  { title: 'Schools', copy: 'Manage classes, teachers, attendance and more', href: '/for-schools', tone: sample.green, image: MODULE_IMAGES.school },
  { title: 'Parents', copy: 'Monitor progress and stay connected with schools', href: '/for-parents', tone: sample.violet, image: MODULE_IMAGES.parent },
  { title: 'Learning', copy: 'Access public resources for all grades', href: '/learn', tone: sample.orange, image: MODULE_IMAGES.learn },
  { title: 'Competitions', copy: 'Participate, compete and excel', href: '/competition', tone: sample.rose, image: MODULE_IMAGES.competition },
  { title: 'Communities', copy: 'Connect, discuss and learn together', href: '/communities', tone: sample.teal, image: HERO_IMAGES.communities },
];

const JOURNEY = [
  { icon: GraduationCap, step: '01', title: 'A student learns', copy: 'Discover resources, practise by class and build a visible learning journey.' },
  { icon: Building2, step: '02', title: 'The school supports', copy: 'School academics and everyday operations stay connected to the learner.' },
  { icon: Users, step: '03', title: 'The family stays informed', copy: 'Parents can follow progress and school communication from one trusted space.' },
  { icon: Link2, step: '04', title: 'Growth continues beyond class', copy: 'Competitions and Communities extend participation, confidence and opportunity.' },
];

const TRUST = [
  { icon: 'shield', title: 'Safe by design', copy: 'Role-aware access keeps personal, school and family records inside protected workspaces.' },
  { icon: 'link', title: 'Connected, not fragmented', copy: 'Learning, school operations and family participation belong to the same education journey.' },
  { icon: 'india', title: 'Built for Indian education', copy: 'Cross-board learning and school workflows reflect Indian classrooms, families and institutions.' },
  { icon: 'progress', title: 'Progress with context', copy: 'Learning activity can sit alongside school-linked academic context instead of living in another silo.' },
  { icon: 'device', title: 'Made for everyday access', copy: 'Public discovery is simple and the role-based experience works across modern devices.' },
] as const;

const HOME_ICONS = { graduation: GraduationCap, school: Building2, family: Users, book: BookOpen, trophy: Trophy, link: Link2, shield: BookOpen, india: Building2, progress: Trophy, device: Users } satisfies Record<HomepageIcon, typeof BookOpen>;
const BENEFIT_TONES: Record<string, string> = { orange: sample.benefitOrange, green: sample.benefitGreen, violet: sample.benefitViolet };
const MODULE_TONES: Record<string, string> = { blue: sample.blue, green: sample.green, violet: sample.violet, orange: sample.orange, rose: sample.rose, teal: sample.teal };
const MODULE_IMAGE_FALLBACKS: Record<string, string> = {
  Students: MODULE_IMAGES.student,
  Schools: MODULE_IMAGES.school,
  Parents: MODULE_IMAGES.parent,
  Learning: MODULE_IMAGES.learn,
  Competitions: MODULE_IMAGES.competition,
  Communities: HERO_IMAGES.communities,
};

const FALLBACK_HOME_CONTENT: HomepageContent = {
  hero: { eyebrow: 'INDIA’S CONNECTED EDUCATION ECOSYSTEM', title: 'One platform for learning, schools and families.', description: 'VidyaSetu connects students, schools, teachers and parents on one trusted platform to learn, manage, communicate and grow together.' },
  benefits: HERO_BENEFITS.map(({ title, copy }, index) => ({ icon: ['graduation', 'school', 'family'][index] as HomepageIcon, title, copy, tone: ['orange', 'green', 'violet'][index] as HomepageContent['benefits'][number]['tone'] })),
  modules: MODULES.map(({ title, copy, href, image }, index) => ({ title, copy, href, imageUrl: image || '', icon: (['graduation', 'school', 'family', 'book', 'trophy', 'family'] as HomepageIcon[])[index], tone: (['blue', 'green', 'violet', 'orange', 'rose', 'teal'] as HomepageContent['modules'][number]['tone'][])[index] || 'blue' })),
  video: { title: 'Discover VidyaSetu', description: 'See how students, schools and families learn and stay connected.', videoUrl: '', posterUrl: HERO_IMAGES.home, captionsUrl: '', captionsLanguage: 'en', transcript: '' },
  journey: JOURNEY.map(({ step, title, copy }, index) => ({ step, title, copy, icon: (['graduation', 'school', 'family', 'link'] as HomepageIcon[])[index] })),
  trust: [...TRUST],
  finalCta: { eyebrow: 'START WITH THE PART YOU NEED', title: 'Learn publicly. Join when you are ready for the connected experience.', copy: 'Create an account for role-based learning, school workflows, parent visibility, Communities and participation history.' },
};

const DISCOVERY_TONES = [styles.discoveryBlue, styles.discoveryGreen, styles.discoveryOrange];

function gradeText(resource: PublicLearningResource): string {
  if (resource.class_min && resource.class_max) return resource.class_min === resource.class_max ? `Class ${resource.class_min}` : `Classes ${resource.class_min}–${resource.class_max}`;
  return 'Multiple learning levels';
}

function metric(value: number | undefined): string {
  return typeof value === 'number' ? new Intl.NumberFormat('en-IN').format(value) : '—';
}

export default function PublicHomeSampleExperience() {
  const canEditHome = useAuthStore((state) => state.user?.role === 'SUPER_ADMIN');
  const language = useLanguageStore((state) => state.lang);
  const [learning, setLearning] = useState<PublicLearningResource[]>([]);
  const [schools, setSchools] = useState<PublicSchool[]>([]);
  const [competitions, setCompetitions] = useState<PublicCompetition[]>([]);
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [learningOverview, setLearningOverview] = useState<PublicLearningOverview | null>(null);
  const [homepage, setHomepage] = useState<HomepageContent | null>(null);
  const [refreshPublicData, setRefreshPublicData] = useState(0);
  const [loadStates, setLoadStates] = useState({
    learning: 'loading' as 'loading' | 'ready' | 'error',
    schools: 'loading' as 'loading' | 'ready' | 'error',
    competitions: 'loading' as 'loading' | 'ready' | 'error',
    overview: 'loading' as 'loading' | 'ready' | 'error',
    learningOverview: 'loading' as 'loading' | 'ready' | 'error',
    homepage: 'loading' as 'loading' | 'ready' | 'error',
  });

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      getPublicLearningResources({ featured: true, limit: 3 }),
      getPublicSchools(),
      getPublicCompetitions(),
      getPublicOverview(),
      getPublicLearningOverview(),
      getPublicHomepage(),
    ]).then(([learningResult, schoolResult, competitionResult, overviewResult, learningOverviewResult, homepageResult]) => {
      if (!active) return;
      if (learningResult.status === 'fulfilled') setLearning(learningResult.value.data.data || []);
      if (schoolResult.status === 'fulfilled') setSchools((schoolResult.value.data.data || []).slice(0, 3));
      if (competitionResult.status === 'fulfilled') setCompetitions((competitionResult.value.data.data || []).slice(0, 3));
      if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value.data.data);
      if (learningOverviewResult.status === 'fulfilled') setLearningOverview(learningOverviewResult.value.data.data);
      if (homepageResult.status === 'fulfilled') setHomepage(homepageResult.value.data.data);
      setLoadStates({
        learning: learningResult.status === 'fulfilled' ? 'ready' : 'error',
        schools: schoolResult.status === 'fulfilled' ? 'ready' : 'error',
        competitions: competitionResult.status === 'fulfilled' ? 'ready' : 'error',
        overview: overviewResult.status === 'fulfilled' ? 'ready' : 'error',
        learningOverview: learningOverviewResult.status === 'fulfilled' ? 'ready' : 'error',
        homepage: homepageResult.status === 'fulfilled' ? 'ready' : 'error',
      });
    });
    return () => { active = false; };
  }, [refreshPublicData]);

  const homeContent = homepage || FALLBACK_HOME_CONTENT;
  const videoTitle = language === 'hi' && homeContent.video.hindiTitle?.trim() ? homeContent.video.hindiTitle : homeContent.video.title;
  const videoDescription = language === 'hi' && homeContent.video.hindiDescription?.trim() ? homeContent.video.hindiDescription : homeContent.video.description;
  const videoTranscript = language === 'hi' && homeContent.video.hindiTranscript?.trim() ? homeContent.video.hindiTranscript : homeContent.video.transcript;

  const homeStats = [
    { icon: BookOpen, value: loadStates.learningOverview === 'loading' ? '…' : loadStates.learningOverview === 'error' ? '—' : metric(learningOverview?.totalResources), label: 'Published Learning Resources', note: loadStates.learningOverview === 'error' ? 'Could not load this total' : 'Live public catalogue', tone: sample.statOrange },
    { icon: Users, value: loadStates.overview === 'loading' ? '…' : loadStates.overview === 'error' ? '—' : metric(overview?.students), label: 'Active Students', note: loadStates.overview === 'error' ? 'Could not load this total' : 'Registered on VidyaSetu', tone: sample.statGreen },
    { icon: Building2, value: loadStates.overview === 'loading' ? '…' : loadStates.overview === 'error' ? '—' : metric(overview?.schools), label: 'Active Schools', note: loadStates.overview === 'error' ? 'Could not load this total' : 'Connected institutions', tone: sample.statViolet },
    { icon: Trophy, value: loadStates.overview === 'loading' ? '…' : loadStates.overview === 'error' ? '—' : metric(overview?.competitions), label: 'Competitions', note: loadStates.overview === 'error' ? 'Could not load this total' : 'Platform opportunities', tone: sample.statRose },
  ];

  return (
    <div className={styles.page}>
      <a className={sample.skipLink} href="#main-content" lang="en">Skip to main content</a>
      <GlobalTopbar />

      {canEditHome && Object.values(loadStates).includes('error') && <div role="status" className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950"><span>Public page data health: {Object.entries(loadStates).filter(([, state]) => state === 'error').map(([source]) => source === 'homepage' ? 'published Home copy' : source).join(', ')} failed to load. Fallback page copy remains visible.</span><button type="button" className="rounded-lg border border-amber-800 bg-[#CCD9E9] px-3 py-2 font-bold text-amber-950" onClick={() => { setLoadStates((current) => Object.fromEntries(Object.keys(current).map((key) => [key, 'loading'])) as typeof current); setRefreshPublicData((value) => value + 1); }}>Retry public data</button></div>}

      <main id="main-content" tabIndex={-1} lang="en">
      <section className={sample.hero} aria-labelledby="home-hero-title">
        <div className={sample.heroPhoto} aria-hidden="true">
          <Image src={HERO_IMAGES.home} alt="" fill priority fetchPriority="high" quality={90} sizes="(min-width: 1100px) 62vw, 100vw" style={{ objectFit: 'cover', objectPosition: 'center' }} />
        </div>
        <div className={sample.heroFade} aria-hidden="true" />
        <div className={sample.heroShell}>
          <div className={sample.heroContent}>
            <div className={sample.eyebrow}>{homeContent.hero.eyebrow}</div>
            <h1 id="home-hero-title">{homeContent.hero.title}</h1>
            <p className={sample.description}>{homeContent.hero.description}</p>

            <div className={sample.benefits} aria-label="VidyaSetu core benefits">
              {homeContent.benefits.map(({ icon, title, copy, tone }) => {
                const Icon = HOME_ICONS[icon];
                return (
                <div className={sample.benefit} key={title}>
                  <span className={`${sample.benefitIcon} ${BENEFIT_TONES[tone || 'orange'] || sample.benefitOrange}`}><Icon size={22} strokeWidth={1.9} /></span>
                  <span><strong>{title}</strong><small>{copy}</small></span>
                </div>
                );
              })}
            </div>

            <div className={sample.actions}>
              <Link className={sample.primary} href="#platform-modules">Explore VidyaSetu</Link>
              <Link className={sample.secondary} href="/learn">Start Learning</Link>
              {canEditHome && <Link className={sample.adminEditShortcut} href="/admin/homepage">Edit Home page</Link>}
            </div>
          </div>
        </div>
      </section>

      <section className={sample.videoSection} aria-labelledby="home-video-title">
        <div className={sample.videoShell}>
          <div className={sample.videoCopy}>
            <span>MEET VIDYASETU</span>
            <h2 id="home-video-title">{videoTitle}</h2>
            <p>{videoDescription}</p>
            {canEditHome && <Link className={sample.adminEditShortcut} href="/admin/homepage#video-settings">Upload or edit intro video</Link>}
            {videoTranscript && <details className={sample.videoTranscript}><summary>{language === 'hi' && homeContent.video.hindiTranscript ? 'वीडियो का ट्रांसक्रिप्ट पढ़ें' : 'Read the video transcript'}</summary><p>{videoTranscript}</p></details>}
          </div>
          <div className={sample.videoFrame}>
            {homeContent.video.videoUrl ? (
              <video className={sample.videoPlayer} controls preload="none" poster={homeContent.video.posterUrl || HERO_IMAGES.home} aria-label={videoTitle}>
                <source src={homeContent.video.videoUrl} />
                {homeContent.video.captionsUrl && <track kind="captions" src={homeContent.video.captionsUrl} srcLang={homeContent.video.captionsLanguage || 'en'} label={homeContent.video.captionsLanguage === 'hi' ? 'Hindi' : 'English'} default={language === (homeContent.video.captionsLanguage || 'en')} />}
                {homeContent.video.hindiCaptionsUrl && <track kind="captions" src={homeContent.video.hindiCaptionsUrl} srcLang="hi" label="Hindi" default={language === 'hi'} />}
                Your browser does not support this video. Use the transcript beside it.
              </video>
            ) : (
              <div className={sample.videoPlaceholder} role="group" aria-label="VidyaSetu introduction video placeholder">
                <Image className={sample.videoPoster} src={homeContent.video.posterUrl || HERO_IMAGES.home} alt="" fill sizes="(max-width: 760px) 100vw, 1240px" />
                <div className={sample.videoPlaceholderCopy}>
                  <strong>{videoTitle}</strong>
                  <span>Introduction video coming soon</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={sample.modulesSection} id="platform-modules">
        <div className={sample.wideShell}>
          <div className={sample.moduleHeading}>
            <h2>Who is VidyaSetu for?</h2>
            <p>Built for everyone in the education ecosystem</p>
          </div>
          <div className={sample.moduleGrid}>
            {homeContent.modules.map((moduleContent) => {
              const module = { ...moduleContent, image: moduleContent.imageUrl || MODULE_IMAGE_FALLBACKS[moduleContent.title] || '' };
              const Icon = HOME_ICONS[module.icon];
              return <Link href={module.href} className={`${sample.moduleCard} ${MODULE_TONES[module.tone || 'blue'] || sample.blue}`} key={module.title}>
                <div className={sample.moduleMedia} aria-hidden="true">
                  {module.image ? module.image.startsWith('/')
                    ? <Image src={module.image} alt="" fill quality={86} sizes="(max-width: 820px) 100vw, (max-width: 1180px) 33vw, 33vw" className={sample.modulePhoto} style={{ objectFit: 'cover' }} />
                    : <img className={sample.modulePhoto} src={module.image} alt="" loading="lazy" />
                    : <div className={sample.moduleVisualFallback}><Icon size={46} strokeWidth={1.5} /></div>}
                </div>
                <div className={sample.moduleBody}>
                  <div className={sample.moduleTitleRow}>
                    <strong>{module.title}</strong>
                    <span className={sample.moduleExplore}>Explore</span>
                  </div>
                  <p>{module.copy}</p>
                </div>
              </Link>
            })}
          </div>

          <div className={sample.statsStrip} role="status" aria-live="polite" aria-label="Live VidyaSetu platform metrics">
            {homeStats.map(({ icon: Icon, value, label, note, tone }) => (
              <div className={sample.stat} key={label}>
                <span className={`${sample.statIcon} ${tone}`}><Icon size={24} strokeWidth={1.9} /></span>
                <span className={sample.statCopy}><strong>{value}</strong><b>{label}</b><small>{note}</small></span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.discoverySection}>
        <div className={styles.shell}>
          <div className={styles.sectionIntro}>
            <span>PUBLIC LEARNING</span>
            <h2>Start learning before you even create an account.</h2>
            <p>Students and families can discover real VidyaSetu learning resources publicly, then sign in when they want progress, practice history and school-connected learning.</p>
          </div>
          <div className={styles.discoveryGrid}>
            {learning.length > 0 ? learning.map((resource, index) => (
              <Link className={`${styles.discoveryCard} ${DISCOVERY_TONES[index % DISCOVERY_TONES.length]}`} href={`/learn/resource/${resource.public_slug}`} key={resource.id}>
                <div className={`${styles.discoveryVisual} ${resource.thumbnail_url ? styles.discoveryVisualPhoto : ''}`}>
                  {resource.thumbnail_url ? <img className={styles.discoveryPhoto} src={resource.thumbnail_url} alt="" loading="lazy" /> : <SubjectVisual input={resource} compact />}
                </div>
                <div className={styles.discoveryBody}>
                  <div className={styles.discoveryMeta}>{resource.subject_name || resource.subject_label || resource.category.replaceAll('_', ' ')}</div>
                  <h3>{resource.title}</h3>
                  <p>{resource.summary || 'Open this learning resource and continue exploring VidyaSetu.'}</p>
                  <span>{gradeText(resource)} · Explore resource</span>
                </div>
              </Link>
            )) : <div className={styles.discoveryEmpty} role="status">
              {loadStates.learning === 'loading' ? 'Loading featured learning resources…' : loadStates.learning === 'error' ? 'Featured resources could not be loaded right now.' : 'No featured resources are available right now.'}
              {' '}You can also open the complete <Link href="/learn">Learning Library</Link>.
            </div>}
          </div>
          <div className={styles.sectionAction}><Link href="/learn">Open the Learning Library</Link></div>
        </div>
      </section>

      <section className={styles.journeySection}>
        <div className={styles.shell}>
          <div className={styles.centerHeading}>
            <span>ONE CONNECTED JOURNEY</span>
            <h2>Learning does not stop at the classroom door.</h2>
            <p>VidyaSetu connects the people and opportunities around a learner without forcing every role into the same dashboard.</p>
          </div>
          <div className={styles.journeyGrid}>
            {homeContent.journey.map(({ icon, step, title, copy }) => {
              const Icon = HOME_ICONS[icon];
              return (
              <article className={styles.journeyCard} key={step}>
                <div className={styles.journeyTop}><span>{step}</span><Icon size={25} strokeWidth={1.7} /></div>
                <h3>{title}</h3><p>{copy}</p>
              </article>
              );
            })}
          </div>
        </div>
      </section>

      {(schools.length > 0 || competitions.length > 0 || loadStates.schools !== 'loading' || loadStates.competitions !== 'loading') && (
        <section className={styles.liveSection}>
          <div className={styles.shell}>
            <div className={styles.liveGrid}>
              <div>
                <div className={styles.sectionIntro}><span>CONNECTED SCHOOLS</span><h2>See institutions already on VidyaSetu.</h2><p>Public school discovery helps families understand which institutions are already connected to the platform.</p></div>
                <div className={styles.stack}>
                  {schools.map((school) => <article className={styles.listCard} key={school.id}><strong>{school.name}</strong><span>{[school.city, school.state, school.board].filter(Boolean).join(' · ')}</span></article>)}
                  {!schools.length && <p className={styles.liveEmpty} role="status">{loadStates.schools === 'loading' ? 'Loading connected schools…' : loadStates.schools === 'error' ? 'School information is temporarily unavailable.' : 'No public school listings are available right now.'}</p>}
                </div>
                <Link className={styles.inlineLink} href="/for-schools#school-directory">Browse schools</Link>
              </div>
              <div>
                <div className={styles.sectionIntro}><span>OPPORTUNITIES</span><h2>Find competitions beyond everyday classwork.</h2><p>Published academic challenges give students another place to participate, perform and grow.</p></div>
                <div className={styles.stack}>
                  {competitions.map((competition) => <article className={styles.listCard} key={competition.id}><strong>{competition.title}</strong><span>{competition.status?.replaceAll('_', ' ') || 'Published opportunity'}</span></article>)}
                  {!competitions.length && <p className={styles.liveEmpty} role="status">{loadStates.competitions === 'loading' ? 'Loading competitions…' : loadStates.competitions === 'error' ? 'Competition information is temporarily unavailable.' : 'No competitions are available right now.'}</p>}
                </div>
                <Link className={styles.inlineLink} href="/competition">View competitions</Link>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className={styles.whySection}>
        <div className={styles.shell}>
          <div className={styles.centerHeading}><span>BUILT TO BE TRUSTED</span><h2>A connected platform still needs clear boundaries.</h2><p>Public discovery stays open while personal, school and family information remains role-aware and protected.</p></div>
          <div className={styles.whyGrid}>{homeContent.trust.map(({ icon, title, copy }) => { const Icon = HOME_ICONS[icon]; return <article className={styles.whyCard} key={title}><div><Icon aria-hidden="true" size={25} strokeWidth={1.8} /></div><strong>{title}</strong><p>{copy}</p></article>; })}</div>
        </div>
      </section>

      <section className={styles.finalCta}>
        <div className={styles.shell}>
          <div className={styles.finalCtaInner}>
            <div><span>{homeContent.finalCta.eyebrow}</span><h2>{homeContent.finalCta.title}</h2><p>{homeContent.finalCta.copy}</p></div>
            <div className={styles.ctaActions}><Link href="/register">Create account</Link><Link href="/login">Login</Link></div>
          </div>
        </div>
      </section>
      </main>

      <footer className={styles.footer} lang="en">© 2026 VidyaSetu · Learning, schools, families, opportunities and safe education communities</footer>
    </div>
  );
}

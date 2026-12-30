'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import LearningAsset, { approvedEmbedUrl } from '@/components/learning/LearningAsset';
import LearningMarkdown from '@/components/learning/LearningMarkdown';
import { getCanonicalLearningResource, recordLearningMediaEvent } from '@/services/canonicalLearningService';
import { cacheLearningAsset, hasCachedLearningAsset } from '@/lib/offlineLearning';
import {
  bookmarkLearningResource,
  removeLearningResourceBookmark,
  updateStudentLearningProgress,
} from '@/services/studentService';
import useLanguageStore from '@/store/languageStore';
import { CardSkeleton, EmptyState, ProgressBar } from '@/components/ui/index';

export default function StudentLearningResourcePage() {
  const { resourceId } = useParams<{ resourceId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { lang, t } = useLanguageStore();
  const [audioSavedOffline,setAudioSavedOffline]=useState(false);
  const [savingAudio,setSavingAudio]=useState(false);
  const sentProgress = useRef(0);

  const resourceQuery = useQuery({
    queryKey: ['canonical-learning-resource', resourceId],
    queryFn: () => getCanonicalLearningResource(resourceId).then((response) => response.data.data),
    enabled: Boolean(resourceId),
    staleTime: 20_000,
  });

  const progressMutation = useMutation({
    mutationFn: (progressPct: number) => updateStudentLearningProgress(resourceId, progressPct),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['canonical-learning-resource', resourceId] }),
        queryClient.invalidateQueries({ queryKey: ['canonical-learning-catalogue'] }),
        queryClient.invalidateQueries({ queryKey: ['student-learning-home'] }),
        queryClient.invalidateQueries({ queryKey: ['student-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['student-learning-search'] }),
        queryClient.invalidateQueries({ queryKey: ['student-canonical-catalogue'] }),
      ]);
    },
    onError: () => toast.error(t('प्रगति अपडेट नहीं हुई', 'Could not update progress')),
  });

  const bookmarkMutation = useMutation({
    mutationFn: async (bookmarked: boolean) => bookmarked
      ? removeLearningResourceBookmark(resourceId)
      : bookmarkLearningResource(resourceId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['canonical-learning-resource', resourceId] });
    },
    onError: () => toast.error(t('बुकमार्क अपडेट नहीं हुआ', 'Could not update bookmark')),
  });

  const resource = resourceQuery.data;
  const mediaUrl = resource?.content_url;
  useEffect(()=>{if(resource?.resource_type==='AUDIO'&&resource.is_offline_ready&&mediaUrl) void hasCachedLearningAsset(mediaUrl).then(setAudioSavedOffline).catch(()=>setAudioSavedOffline(false));},[resource?.resource_type,resource?.is_offline_ready,mediaUrl]);
  useEffect(()=>{sentProgress.current=0;},[resourceId]);
  const body = useMemo(() => {
    if (!resource) return null;
    return lang === 'hi' && resource.body_markdown_hi ? resource.body_markdown_hi : resource.body_markdown;
  }, [lang, resource]);

  if (resourceQuery.isLoading) return <div className="space-y-3"><CardSkeleton lines={4} /><CardSkeleton lines={5} /></div>;

  if (resourceQuery.isError || !resource) {
    return (
      <EmptyState
        icon="🔒"
        title={t('यह लर्निंग संसाधन उपलब्ध नहीं है', 'This learning resource is unavailable')}
        sub={t('यह आपके ग्रेड, बोर्ड या Learning access में शामिल नहीं हो सकता।', 'It may not be included in your grade, board or Learning access.')}
      />
    );
  }

  const title = lang === 'hi' && resource.title_hi ? resource.title_hi : resource.title;
  const summary = lang === 'hi' && resource.summary_hi ? resource.summary_hi : resource.summary;
  const embedUrl = resource.delivery_mode === 'OFFICIAL_EMBED' ? approvedEmbedUrl(resource.external_url) : null;
  const hasHostedPlayer = Boolean(mediaUrl && ['VIDEO','AUDIO','IMAGE','PDF','WORKSHEET','QUESTION_PAPER'].includes(resource.resource_type));
  async function saveAudioOffline(){if(!mediaUrl)return;setSavingAudio(true);try{await cacheLearningAsset(mediaUrl);setAudioSavedOffline(true);toast.success('Audio saved on this device for offline listening.');}catch{toast.error('Could not save this audio for offline listening.');}finally{setSavingAudio(false);}}
  const progress = Math.round(Number(resource.progress_pct || 0));

  return (
    <div className="animate-fade-up" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
        <button onClick={() => resource.subject_id ? router.push(`/subjects/${resource.subject_id}`) : router.push('/subjects')} className="btn-ghost">
          ← {t('विषय पर वापस', 'Back to subject')}
        </button>
        <button
          className="btn-ghost"
          disabled={bookmarkMutation.isPending}
          onClick={() => bookmarkMutation.mutate(Boolean(resource.bookmarked))}
        >
          {resource.bookmarked ? '★ ' + t('बुकमार्क किया', 'Bookmarked') : '☆ ' + t('बुकमार्क', 'Bookmark')}
        </button>
      </div>

      <section className="card" style={{ padding: 24 }}>
        <div className="flex items-center gap-2 flex-wrap text-xs font-bold mb-3" style={{ color: 'var(--slate)' }}>
          <span>{resource.subject_name || resource.subject_code || 'Learning'}</span>
          <span>·</span>
          <span>{resource.resource_type.replaceAll('_', ' ')}</span>
          <span>·</span>
          <span>{resource.source_name}</span>
          {resource.access_requirement === 'SUBSCRIBER' && <span className="rounded-full px-2 py-1" style={{ background: '#fff4df', color: '#9a5b00' }}>Subscriber</span>}
        </div>

        <h1 className="font-display font-extrabold text-3xl" style={{ color: 'var(--navy)' }}>{title}</h1>
        {summary && <p className="text-base mt-3 leading-7" style={{ color: 'var(--slate)' }}>{summary}</p>}

        {resource.concepts?.length > 0 && (
          <div className="flex gap-2 flex-wrap mt-4">
            {resource.concepts.map((concept) => (
              <span key={concept.id} className="text-xs rounded-full px-3 py-1.5" style={{ background: 'var(--saffron-pale)', color: 'var(--navy)' }}>
                🎯 {concept.name}{concept.journeyStage ? ` · ${concept.journeyStage}` : ''}
              </span>
            ))}
          </div>
        )}

        <div className="mt-5">
          <ProgressBar pct={progress} height={7} label={resource.is_completed ? t('पूर्ण', 'Completed') : t('आपकी प्रगति', 'Your progress')} />
        </div>
      </section>

      <section className="card mt-4" style={{ padding: 24 }}>
        <LearningAsset onProgress={percent=>{const current=Number(resource.progress_pct||0);if(percent>current&&percent>sentProgress.current){sentProgress.current=percent;progressMutation.mutate(percent,{onError:()=>{sentProgress.current=0;}});}}} title={title} kind={resource.resource_type} contentUrl={mediaUrl} embedUrl={embedUrl} transcript={resource.transcript} altText={resource.alt_text} onEvent={(event,durationSecs)=>{void recordLearningMediaEvent(resourceId,event,durationSecs).catch(()=>undefined);}} />
        {resource.resource_type==='AUDIO'&&resource.is_offline_ready&&<button className="btn-secondary mb-4" type="button" disabled={savingAudio||audioSavedOffline} onClick={()=>void saveAudioOffline()}>{audioSavedOffline?'Saved for offline listening':savingAudio?'Saving audio…':'Save audio for offline listening'}</button>}
        {resource.difficulty && <p className="text-sm mb-4">Difficulty: {resource.difficulty === 'ADVANCED' ? 'Advanced / difficult' : resource.difficulty === 'MODERATE' ? 'Moderate' : 'Easy'}</p>}
        {body ? (
          <LearningMarkdown body={body} />
        ) : (hasHostedPlayer || embedUrl) ? (
          <p className="text-sm" style={{ color: 'var(--slate)' }}>
            {t('ऊपर दिया गया मीडिया इस पाठ का मुख्य लर्निंग संसाधन है।', 'The media above is the primary learning resource for this lesson.')}
          </p>
        ) : (
          <div className="rounded-xl p-4" style={{ background: '#f6f7f9', color: 'var(--slate)' }}>
            {t('यह सामग्री अभी VidyaSetu के अंदर चलाने योग्य नहीं है।', 'This resource is not currently playable inside VidyaSetu.')}
          </div>
        )}

        <div className="mt-7 pt-5" style={{ borderTop: '1px solid var(--border)' }}>
          <div className="font-bold text-sm" style={{ color: 'var(--navy)' }}>{t('स्रोत और लाइसेंस', 'Source & licence')}</div>
          <p className="text-xs mt-1 leading-6" style={{ color: 'var(--slate)' }}>
            {resource.source_name} ({resource.source_code}) · {resource.licence.replaceAll('_', ' ')}
            {resource.attribution_text ? ` · ${resource.attribution_text}` : ''}
          </p>
        </div>
      </section>

      <div className="flex justify-end gap-3 mt-4 mb-6 flex-wrap">
        {progress < 50 && (
          <button className="btn-secondary" disabled={progressMutation.isPending} onClick={() => progressMutation.mutate(50)}>
            {t('पढ़ना जारी रखा', 'Mark in progress')}
          </button>
        )}
        {!resource.is_completed && (
          <button className="btn-primary" disabled={progressMutation.isPending} onClick={() => progressMutation.mutate(100)}>
            ✓ {t('पूर्ण किया', 'Mark complete')}
          </button>
        )}
        {resource.public_slug && resource.visibility === 'PUBLIC' && (
          <Link href={`/learn/resource/${resource.public_slug}`} target="_blank" className="btn-ghost">{t('पब्लिक दृश्य', 'Public view')} ↗</Link>
        )}
      </div>
    </div>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getChildTeacher, getMessages, sendMessage } from '@/services/parentService';
import { SectionHeader } from '@/components/ui/index';
import ParentChildSwitcher from '@/components/parent/ParentChildSwitcher';
import { useParentChildContext } from '@/hooks/useParentChildContext';
import { timeAgo } from '@/utils/formatters';
import useLanguageStore from '@/store/languageStore';
import useAuthStore from '@/store/authStore';
import toast from 'react-hot-toast';
import { apiErrorText } from '@/utils/errors';

export default function MessagesPage() {
  const { t } = useLanguageStore();
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const { children, selectedChildId, setSelectedChildId } = useParentChildContext();
  const [msgText, setMsgText] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const teacherQ = useQuery({
    queryKey: ['parent-child-teacher', selectedChildId],
    queryFn: async () => {
      if (!selectedChildId) throw new Error('No child selected');
      return getChildTeacher(selectedChildId).then((r) => r.data.data);
    },
    enabled: !!selectedChildId,
  });

  const messagesQ = useQuery({
    queryKey: ['parent-messages', selectedChildId],
    queryFn: async () => {
      if (!selectedChildId) throw new Error('No child selected');
      return getMessages(selectedChildId).then((r) => r.data.data);
    },
    enabled: !!selectedChildId,
    refetchInterval: 15000,
  });

  const teacher = teacherQ.data;
  const messages = messagesQ.data || [];
  const { isLoading } = messagesQ;
  useEffect(() => { setMsgText(''); }, [selectedChildId]);

  const sendMut = useMutation({
    mutationFn: async ({studentId, text}: {studentId:string; text:string}) => sendMessage(studentId, text),
    onSuccess: (_response, variables) => {
      qc.invalidateQueries({ queryKey: ['parent-messages', variables.studentId] });
      setMsgText('');
      toast.success(`📩 ${t('संदेश भेज दिया गया', 'Message sent')}`);
    },
    onError: () => toast.error(t('संदेश भेजा नहीं जा सका', 'Failed to send message')),
  });

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  return (
    <div className="animate-fade-up flex flex-col h-[calc(100vh-62px-48px)]">
      <SectionHeader title={`💬 ${t('शिक्षक से संदेश', 'Message Teacher')}`} />

      <ParentChildSwitcher
        children={children}
        selectedChildId={selectedChildId}
        onSelect={(childId) => { setMsgText(''); setSelectedChildId(childId); }}
        className="mb-4"
      />

      {selectedChildId && (
        <div className="flex-1 flex flex-col rounded-2xl overflow-hidden" style={{ background: 'var(--surface)', border: '1.5px solid var(--border)' }}>
          <div className="px-4 py-3 flex items-center gap-3" style={{ background: 'linear-gradient(135deg, var(--forest), var(--forest-light))', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            <div className="w-9 h-9 rounded-full flex items-center justify-center text-xl" style={{ background: 'rgba(255,255,255,0.2)' }}>👩‍🏫</div>
            <div className="flex-1">
              <p className="font-bold text-sm text-white">{teacher?.name || t('कक्षा शिक्षक', 'Class Teacher')}</p>
              <p className="text-xs" style={{ color: '#fff' }}>{t('कक्षा शिक्षक', 'Class Teacher')}</p>
            </div>
            {teacher?.mobile && <span className="text-xs" style={{ color: 'rgba(255,255,255,0.7)' }}>📱 {teacher.mobile}</span>}
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
            {teacherQ.isError && <div role="alert">{apiErrorText(teacherQ.error, 'Could not load the class teacher')} <button className="btn-outline" onClick={() => teacherQ.refetch()}>Retry</button></div>}
            {messagesQ.isError ? <div role="alert">{apiErrorText(messagesQ.error, 'Could not load messages')} <button className="btn-outline" onClick={() => messagesQ.refetch()}>Retry</button></div> : isLoading ? <div className="flex-1 flex items-center justify-center"><div className="text-sm" style={{ color: 'var(--slate)' }}>Loading...</div></div>
              : messages.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center">
                  <div className="text-4xl mb-3">💬</div>
                  <p className="font-semibold" style={{ color: 'var(--navy)' }}>{t('कोई संदेश नहीं', 'No messages yet')}</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--slate)' }}>{teacher ? `${teacher.name} ${t('को संदेश भेजें', 'is ready to receive your message')}` : t('कक्षा शिक्षक नियुक्त होने के बाद संदेश भेज सकेंगे', 'Messaging activates once a class teacher is assigned')}</p>
                </div>
              ) : messages.map((message, i) => {
                const isMe = (message.sent_by ?? message.sender_id) === user?.id;
                return (
                  <div key={message.id || i} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                    {!isMe && <div className="w-7 h-7 rounded-full flex items-center justify-center text-sm mr-2 flex-shrink-0" style={{ background: 'var(--forest-pale)' }}>👩‍🏫</div>}
                    <div className="max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed"
                      style={isMe
                        ? { background: 'linear-gradient(135deg, var(--forest), var(--forest-light))', color: 'white', borderRadius: '14px 4px 14px 14px' }
                        : { background: '#F0F7F2', color: 'var(--navy)', borderRadius: '4px 14px 14px 14px' }}>
                      {!isMe && message.sender_name && <p className="text-xs font-bold mb-1 opacity-70">{message.sender_name}</p>}
                      {message.body}
                      <p className="text-xs mt-1 opacity-60">{timeAgo(message.created_at)}</p>
                    </div>
                  </div>
                );
              })}
            <div ref={bottomRef} />
          </div>

          <div className="p-3 flex gap-2" style={{ borderTop: '1.5px solid var(--border)' }}>
            <input value={msgText} onChange={(e) => setMsgText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && msgText.trim().length >= 2 && teacher && !sendMut.isPending && sendMut.mutate({studentId: selectedChildId!, text: msgText.trim()})}
              maxLength={1000} placeholder={teacher ? `${t('संदेश लिखें', 'Type your message to')} ${teacher.name}...` : t('कक्षा शिक्षक उपलब्ध नहीं है', 'No class teacher assigned yet')}
              disabled={!teacher || sendMut.isPending}
              className="input flex-1" />
            <button onClick={() => msgText.trim().length >= 2 && teacher && !sendMut.isPending && sendMut.mutate({studentId: selectedChildId!, text: msgText.trim()})} disabled={msgText.trim().length < 2 || !teacher || sendMut.isPending}
              aria-label="Send message" className="btn-green px-4" style={{ opacity: !msgText.trim() || !teacher ? 0.5 : 1 }}>↗</button>
          </div>
        </div>
      )}
    </div>
  );
}

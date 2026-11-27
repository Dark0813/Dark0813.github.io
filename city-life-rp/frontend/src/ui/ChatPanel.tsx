import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatChannel } from '@city/shared';
import { CHAT_CHANNELS } from '@city/shared';
import { useGame } from '../stores/gameStore';
import { useAuth } from '../stores/authStore';
import { realtime } from '../services/realtime';
import { api } from '../services/api';
import { t } from '../i18n';
import { Modal } from './common';

export function ChatPanel({ onlineNames }: { onlineNames: string[] }) {
  const chat = useGame((s) => s.chat);
  const pushChat = useGame((s) => s.pushChat);
  const toast = useGame((s) => s.toast);
  const character = useAuth((s) => s.character);
  const [channel, setChannel] = useState<ChatChannel>('GLOBAL');
  const [text, setText] = useState('');
  const [whisperTo, setWhisperTo] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [chat, collapsed]);

  const others = useMemo(() => onlineNames.filter((n) => n !== character?.name), [onlineNames, character?.name]);
  const channelLabel = (value: string) => t(`chat.channel.${value}`);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    if (channel === 'WHISPER' && !whisperTo) {
      toast(t('chat.chooseWhisper'), 'error');
      return;
    }
    if (channel === 'WHISPER') {
      // whispers are private messages: they go through the persistent phone/SMS path
      try {
        await api.social.sendMessage(whisperTo, body);
        pushChat({ id: `whisper-${Date.now()}`, channel: 'WHISPER', name: `${character?.name} → ${whisperTo}`, body, at: Date.now() });
        setText('');
      } catch (err) {
        toast(err instanceof Error ? err.message : t('chat.whisperFailed'), 'error');
      }
      return;
    }

    const result = await realtime.chat(channel, body);
    if (!result.ok) {
      toast(result.error ?? t('chat.sendFailed'), 'error');
      return;
    }
    setText('');
  };

  const submitReport = async () => {
    if (!reportTarget || reportReason.trim().length < 5) return;
    try {
      await api.social.report({ targetName: reportTarget, category: 'CHAT', reason: reportReason.trim() });
      toast(t('chat.report.sent'), 'success');
      setReportTarget(null);
      setReportReason('');
    } catch {
      toast(t('chat.report.failed'), 'error');
    }
  };

  return (
    <>
      <div className="pointer-events-auto w-[420px] max-w-[44vw]">
        <div className="flex items-center justify-between px-1 pb-1">
          <div className="flex items-center gap-1">
            {CHAT_CHANNELS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannel(ch)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition ${
                  channel === ch ? 'bg-brand-500/90 text-ink-900' : 'bg-black/50 text-slate-400 hover:text-white'
                }`}
              >
                {channelLabel(ch)}
              </button>
            ))}
          </div>
          <button type="button" className="rounded bg-black/50 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400" onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? t('chat.show') : t('chat.hide')}
          </button>
        </div>

        {!collapsed && (
          <>
            <div ref={listRef} className="scroll-thin mb-1 h-40 overflow-y-auto rounded-lg border border-white/10 bg-black/45 px-2 py-1.5 backdrop-blur-sm">
              {chat.length === 0 && <p className="px-1 py-2 text-xs text-slate-500">{t('chat.empty')}</p>}
              {chat.map((entry) => (
                <div
                  key={entry.id}
                  className="group flex items-start gap-1.5 py-0.5 text-[12px] leading-snug"
                  onDoubleClick={() => entry.channel !== 'SYSTEM' && entry.name !== character?.name && setReportTarget(entry.name)}
                >
                  <span className={`shrink-0 font-mono text-[10px] uppercase ${entry.channel === 'SYSTEM' ? 'text-warn' : entry.channel === 'WHISPER' ? 'text-fuchsia-300' : 'text-brand-400'}`}>
                    [{entry.channel === 'SYSTEM' ? t('chat.channel.SYSTEM') : channelLabel(entry.channel).slice(0, 3)}]
                  </span>
                  <span className="min-w-0 break-words text-slate-200">
                    <span className="font-semibold text-white">{entry.name}</span>
                    <span className="text-slate-500">: </span>
                    {entry.body}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-1">
              {channel === 'WHISPER' && (
                <select className="input w-28 px-1 py-1 text-[11px]" value={whisperTo} onChange={(e) => setWhisperTo(e.target.value)}>
                  <option value="">{t('chat.to')}</option>
                  {others.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <input
                className="input py-1 text-xs"
                value={text}
                maxLength={240}
                placeholder={t('chat.placeholder', { channel: channelLabel(channel) })}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void send();
                    (e.target as HTMLInputElement).blur();
                  }
                  if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
                }}
              />
            </div>
          </>
        )}
      </div>

      {reportTarget && (
        <Modal
          title={t('chat.report.title', { name: reportTarget })}
          onClose={() => setReportTarget(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setReportTarget(null)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void submitReport()}>
                {t('chat.report.send')}
              </button>
            </>
          }
        >
          <p className="text-xs text-slate-400">{t('chat.report.body')}</p>
          <textarea className="input h-24 resize-none" value={reportReason} onChange={(e) => setReportReason(e.target.value)} placeholder={t('chat.report.placeholder')} />
        </Modal>
      )}
    </>
  );
}

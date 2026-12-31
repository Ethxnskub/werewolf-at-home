import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GHOST_MESSAGE_LENGTH } from '../../shared/constants';
import type { GhostChatView, Language } from '../api';
import { pick } from '../i18n';
import { Icon } from './ui';

function closedText(access: 'letters' | 'shot', lang: Language): string {
  return access === 'letters'
    ? pick(lang, 'The Ghost only speaks through letters. This chat opens for you when the game ends.', 'พรายกระซิบสื่อสารผ่านจดหมายเท่านั้น แชทนี้จะเปิดให้คุณเมื่อจบเกม')
    : pick(lang, 'Take your shot first. Then you can talk to the others.', 'เลือกเป้าหมายก่อน แล้วจึงคุยกับคนอื่นได้');
}

/** Chat between eliminated players. The moderator sees it too, without a text box. */
export function GhostChat({
  chat,
  lang,
  youId,
  send,
  shown = true
}: {
  chat: GhostChatView | null | undefined;
  lang: Language;
  youId?: string;
  send?: (event: string, payload?: unknown) => Promise<boolean>;
  /** False while a phone tab hides the chat; it scrolls to the newest message when it returns. */
  shown?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const messages = chat?.messages ?? [];
  const lastId = messages.at(-1)?.id;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId, shown]);

  if (!chat || (chat.access === 'read' && messages.length === 0)) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy || !send) return;
    setBusy(true);
    if (await send('ghost.send', { text })) setDraft('');
    setBusy(false);
  };

  const heading = pick(lang, 'Ghost chat', 'แชทวิญญาณ');
  return (
    <section className={chat.access === 'read' ? 'panel ghost-chat' : 'pl-card ghost-chat'} aria-label={heading}>
      <div className="panel-head">
        <h2>{heading}</h2>
        <Icon name="chat" size={18} />
      </div>
      {chat.access === 'letters' || chat.access === 'shot' ? (
        <p className="muted">{closedText(chat.access, lang)}</p>
      ) : (
        <>
          <p className="small muted">
            {chat.access === 'read'
              ? pick(lang, 'Eliminated players talk here. Living players cannot see it.', 'ผู้เล่นที่ออกจากเกมแล้วคุยกันที่นี่ ผู้เล่นที่ยังมีชีวิตมองไม่เห็น')
              : pick(
                  lang,
                  'Only eliminated players and the moderator can read this.',
                  'เฉพาะผู้เล่นที่ออกจากเกมแล้วและผู้ดำเนินเกมเท่านั้นที่อ่านได้'
                )}
          </p>
          {messages.length === 0 ? (
            <p className="ghost-empty muted">{pick(lang, 'No messages yet. Say hello.', 'ยังไม่มีข้อความ ทักทายกันได้เลย')}</p>
          ) : (
            <ul className="ghost-messages" ref={listRef} tabIndex={0} aria-label={pick(lang, 'Messages', 'ข้อความ')} aria-live="polite">
              {messages.map((message) => (
                <li key={message.id} className="ghost-message" data-mine={message.senderId === youId || undefined}>
                  <span className="small muted">{message.senderId === youId ? pick(lang, 'You', 'คุณ') : message.name}</span>
                  <span className="ghost-text">{message.text}</span>
                </li>
              ))}
            </ul>
          )}
          {send && chat.access === 'open' && (
            <form className="ghost-form" onSubmit={(event) => void submit(event)}>
              <input
                className="input"
                value={draft}
                maxLength={GHOST_MESSAGE_LENGTH}
                autoComplete="off"
                enterKeyHint="send"
                placeholder={pick(lang, 'Message the other ghosts', 'พิมพ์ถึงวิญญาณคนอื่น')}
                aria-label={pick(lang, 'Your message', 'ข้อความของคุณ')}
                onChange={(event) => setDraft(event.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={busy || !draft.trim()}>
                {pick(lang, 'Send', 'ส่ง')}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MESSAGE_LENGTH, MODERATOR_ID } from '../../shared/constants';
import type { ChatMessageView, GhostChatView, Language, LobbyChatView } from '../api';
import { pick } from '../i18n';
import type { Send } from '../room/useSend';
import { Icon } from './ui';

interface ChatProps {
  lang: Language;
  /** Puts your own messages on your side. */
  youId?: string;
  /** Without it there is nothing to write with, only to read. */
  send?: Send;
  /** False while a phone tab hides the chat; it scrolls to the newest message when it returns. */
  shown?: boolean;
}

function ChatMessages({ messages, lang, youId, shown }: ChatProps & { messages: ChatMessageView[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId, shown]);

  if (messages.length === 0) {
    return (
      <div className="empty chat-empty">
        <Icon name="chat" size={20} />
        <p>{pick(lang, 'No messages yet. Say hello.', 'ยังไม่มีข้อความ ทักทายกันได้เลย')}</p>
      </div>
    );
  }
  return (
    <ul className="chat-messages" ref={listRef} tabIndex={0} aria-label={pick(lang, 'Messages', 'ข้อความ')} aria-live="polite">
      {messages.map(({ id, senderId, name, text }, index) => {
        const mine = senderId === youId;
        const host = senderId === MODERATOR_ID;
        // Several in a row read as one turn. Screen readers still hear the name each time.
        const follows = messages[index - 1]?.senderId === senderId;
        return (
          <li
            key={id}
            className="chat-message"
            data-mine={mine || undefined}
            data-host={host || undefined}
            data-follows={follows || undefined}
          >
            <span className={follows ? 'sr-only' : 'chat-name small muted'}>
              {mine ? pick(lang, 'You', 'คุณ') : host ? pick(lang, 'Moderator', 'ผู้ดำเนินเกม') : name}
            </span>
            <span className="chat-text">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ChatForm({ event, placeholder, lang, send }: { event: string; placeholder: string; lang: Language; send: Send }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    // Whatever was typed while this was on its way is the start of the next message.
    if (await send(event, { text })) setDraft((now) => (now === draft ? '' : now));
    setBusy(false);
  };
  return (
    <form className="chat-form" onSubmit={(e) => void submit(e)}>
      <input
        className="input"
        value={draft}
        maxLength={CHAT_MESSAGE_LENGTH}
        autoComplete="off"
        enterKeyHint="send"
        placeholder={placeholder}
        aria-label={pick(lang, 'Your message', 'ข้อความของคุณ')}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button type="submit" className="btn btn-primary" disabled={busy || !draft.trim()}>
        {pick(lang, 'Send', 'ส่ง')}
      </button>
    </form>
  );
}

/** For everyone in the room, before and after a game. The server closes it while one is being played. */
export function LobbyChat({
  chat,
  className = 'pl-card',
  ...rest
}: ChatProps & { chat: LobbyChatView | null | undefined; className?: string }) {
  const { lang, send } = rest;
  if (!chat) return null;
  const heading = pick(lang, 'Lobby chat', 'แชทห้องรอ');
  return (
    <section className={`${className} chat-box`} aria-label={heading}>
      <div className="chat-head">
        <h2>{heading}</h2>
        <p className="small muted">
          {pick(lang, 'Everyone in the room can read this. It closes during a game.', 'ทุกคนในห้องอ่านได้ และจะปิดระหว่างเล่นเกม')}
        </p>
      </div>
      <ChatMessages {...rest} messages={chat.messages} />
      {send && <ChatForm event="lobby.send" placeholder={pick(lang, 'Message everyone', 'พิมพ์ถึงทุกคน')} lang={lang} send={send} />}
    </section>
  );
}

function closedText(access: 'letters' | 'shot', lang: Language): string {
  return access === 'letters'
    ? pick(lang, 'The Ghost only speaks through letters. This chat opens for you when the game ends.', 'พรายกระซิบสื่อสารผ่านจดหมายเท่านั้น แชทนี้จะเปิดให้คุณเมื่อจบเกม')
    : pick(lang, 'Take your shot first. Then you can talk to the others.', 'เลือกเป้าหมายก่อน แล้วจึงคุยกับคนอื่นได้');
}

/** Chat between eliminated players. The moderator sees it too, without a text box. */
export function GhostChat({ chat, ...rest }: ChatProps & { chat: GhostChatView | null | undefined }) {
  const { lang, send } = rest;
  if (!chat) return null;
  const { access, messages } = chat;
  const closed = access === 'letters' || access === 'shot';
  if (!closed && !send && messages.length === 0) return null;
  const heading = pick(lang, 'Ghost chat', 'แชทวิญญาณ');
  return (
    <section className={`${access === 'read' ? 'panel' : 'pl-card'} chat-box ghost-chat`} aria-label={heading}>
      <div className="chat-head">
        <h2>{heading}</h2>
        {closed ? (
          <p className="muted">{closedText(access, lang)}</p>
        ) : (
          <p className="small muted">
            {access === 'read'
              ? pick(lang, 'Eliminated players talk here. Living players cannot see it.', 'ผู้เล่นที่ออกจากเกมแล้วคุยกันที่นี่ ผู้เล่นที่ยังมีชีวิตมองไม่เห็น')
              : pick(
                  lang,
                  'Only eliminated players and the moderator can read this.',
                  'เฉพาะผู้เล่นที่ออกจากเกมแล้วและผู้ดำเนินเกมเท่านั้นที่อ่านได้'
                )}
          </p>
        )}
      </div>
      {!closed && (
        <>
          <ChatMessages {...rest} messages={messages} />
          {send && access === 'open' && (
            <ChatForm event="ghost.send" placeholder={pick(lang, 'Message the other ghosts', 'พิมพ์ถึงวิญญาณคนอื่น')} lang={lang} send={send} />
          )}
        </>
      )}
    </section>
  );
}

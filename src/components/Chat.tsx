import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { CHAT_MESSAGE_LENGTH, MODERATOR_ID } from '../../shared/constants';
import type { ChatChannel, ChatClosed, ChatMessageView, ChatView, Language } from '../api';
import { pick } from '../i18n';
import type { Send } from '../room/useSend';
import { Modal } from './Modal';
import { prefersReducedMotion } from './motion';
import { PlayerName } from './PlayerName';
import { Icon } from './ui';

// One list with everything its reader may see. Red is for the pack and grey for the
// dead: each message, and the whole chat while that is who it writes to.

interface ChatProps {
  chat: ChatView;
  lang: Language;
  /** Puts your own messages on your side. */
  youId?: string;
  send: Send;
}

function audience(channel: ChatChannel, lang: Language): string {
  if (channel === 'wolves') return pick(lang, 'The pack', 'ฝูงหมาป่า');
  if (channel === 'dead') return pick(lang, 'The dead', 'ผู้ที่ออกแล้ว');
  return pick(lang, 'Everyone', 'ทุกคน');
}

/** What they see here, and who else does. */
function aboutText({ read, write }: ChatView, lang: Language): string {
  if (write.includes('wolves')) {
    return pick(
      lang,
      'Red messages stay in the pack. Only the dead and the moderator can read them too.',
      'ข้อความสีแดงอยู่ในฝูงเท่านั้น มีแค่ผู้ที่ออกแล้วและผู้ดำเนินเกมที่อ่านได้ด้วย'
    );
  }
  if (write.includes('dead')) {
    return pick(lang, 'You read every chat now. The living cannot see what you write.', 'ตอนนี้คุณอ่านได้ทุกแชท ผู้ที่ยังมีชีวิตไม่เห็นสิ่งที่คุณเขียน');
  }
  if (read.includes('dead') && read.includes('wolves')) {
    return pick(lang, 'Red is the pack, grey are the dead. What you write goes to everyone.', 'สีแดงคือฝูงหมาป่า สีเทาคือผู้ที่ออกแล้ว สิ่งที่คุณเขียนทุกคนเห็น');
  }
  return pick(lang, 'Everyone in the room can read this.', 'ทุกคนในห้องอ่านได้');
}

function closedText(closed: ChatClosed, lang: Language): string {
  switch (closed) {
    case 'silenced':
      return pick(lang, 'You are silenced today, so you can only read.', 'วันนี้คุณถูกปิดปาก จึงอ่านได้อย่างเดียว');
    case 'away':
      return pick(lang, 'You were sent away today, so you can only read.', 'วันนี้คุณถูกส่งตัวออกไป จึงอ่านได้อย่างเดียว');
    case 'letters':
      return pick(lang, 'The Ghost only speaks through letters until the game ends.', 'พรายกระซิบสื่อสารผ่านจดหมายเท่านั้นจนกว่าจะจบเกม');
    case 'shot':
      return pick(lang, 'Take your shot first. Then you can talk to the others.', 'เลือกเป้าหมายก่อน แล้วจึงคุยกับคนอื่นได้');
    case 'playing':
      return pick(lang, 'You may be playing, so write from your player screen.', 'คุณอาจเล่นอยู่ด้วย เขียนได้จากหน้าผู้เล่นของคุณ');
    case 'watching':
      return pick(lang, 'You can write once the moderator lets you in.', 'คุณเขียนได้เมื่อผู้ดำเนินเกมอนุมัติ');
    default:
      return pick(lang, 'The village writes by day.', 'หมู่บ้านเขียนได้ตอนกลางวัน');
  }
}

/** Whom the next message goes to. Falls back to the first choice, which for a wolf is the pack. */
function useAudience({ write }: ChatView): [ChatChannel | undefined, (channel: ChatChannel) => void] {
  const [chosen, setChosen] = useState<ChatChannel | null>(null);
  const open = write.join();
  // Night and day start with the safe choice again, whatever it was before.
  useEffect(() => setChosen(null), [open]);
  return [chosen && write.includes(chosen) ? chosen : write[0], setChosen];
}

const toneOf = (to: ChatChannel | undefined) => (to === 'wolves' ? 'tone-wolves' : to === 'dead' ? 'tone-dead' : '');

// The button to the newest ones is after 21st.dev "New Items Pill" by @ddoemonn (id 23546): what
// is new waits below for whoever is reading, instead of pulling them away from it.
function ChatMessages({
  chat: { messages, read },
  lang,
  youId,
  shown,
  listRef
}: Omit<ChatProps, 'send'> & { shown?: boolean; listRef: RefObject<HTMLUListElement> }) {
  const last = messages.at(-1);
  const lastId = last?.id;
  /** The newest message that was on screen, while someone is reading further up. */
  const [readTo, setReadTo] = useState<string | null>(null);
  const atEnd = useRef(true);
  const mineLast = last !== undefined && last.senderId === youId;
  const toEnd = useCallback(
    (smooth = false) => {
      const list = listRef.current;
      list?.scrollTo({ top: list.scrollHeight, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
      setReadTo(null);
    },
    [listRef]
  );
  useEffect(() => {
    atEnd.current = true;
    toEnd();
  }, [shown, toEnd]);
  // A new message only moves along who was at the end of them, or wrote it.
  useEffect(() => {
    if (atEnd.current || mineLast) toEnd();
  }, [lastId, mineLast, toEnd]);
  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    atEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
    if (atEnd.current) setReadTo(null);
    else setReadTo((before) => before ?? lastId ?? null);
  };
  const unseen = readTo ? messages.length - 1 - messages.findIndex(({ id }) => id === readTo) : 0;

  if (messages.length === 0) {
    return (
      <div className="empty chat-empty">
        <Icon name="chat" size={20} />
        <p>{pick(lang, 'No messages yet. Say hello.', 'ยังไม่มีข้อความ ทักทายกันได้เลย')}</p>
      </div>
    );
  }
  return (
    <div className="chat-log">
      <ul className="chat-messages" ref={listRef} onScroll={onScroll} tabIndex={0} aria-label={pick(lang, 'Messages', 'ข้อความ')} aria-live="polite">
        {messages.map(({ id, channel, senderId, name, username, text }, index) => {
          const mine = senderId === youId;
          const host = senderId === MODERATOR_ID;
          const before = messages[index - 1];
          // Several in a row read as one turn. Screen readers still hear the name each time.
          const follows = before?.senderId === senderId && before.channel === channel;
          return (
            <li
              key={id}
              className="chat-message"
              data-channel={channel}
              data-mine={mine || undefined}
              data-host={host || undefined}
              data-follows={follows || undefined}
            >
              <span className={follows ? 'sr-only' : 'chat-name small muted'}>
                {mine ? pick(lang, 'You', 'คุณ') : host ? pick(lang, 'Moderator', 'ผู้ดำเนินเกม') : <PlayerName name={name} username={username} />}
                {read.length > 1 && channel !== 'all' && <span className="chat-tag">{audience(channel, lang)}</span>}
              </span>
              <span className="chat-text">{text}</span>
            </li>
          );
        })}
      </ul>
      {readTo && (
        <button type="button" className="chat-newest" data-new={unseen > 0 || undefined} onClick={() => toEnd(true)}>
          <Icon name="chevron-down" size={16} />
          {unseen > 0
            ? pick(lang, unseen === 1 ? '1 new message' : `${unseen} new messages`, `ข้อความใหม่ ${unseen} ข้อความ`)
            : pick(lang, 'Newest', 'ล่าสุด')}
        </button>
      )}
    </div>
  );
}

function ChatForm({
  to,
  setTo,
  chat: { write, closed, messages },
  lang,
  youId,
  send,
  quick = []
}: ChatProps & { to: ChatChannel | undefined; setTo: (to: ChatChannel) => void; quick?: string[] }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  if (!to) return <p className="chat-closed small muted">{closedText(closed ?? 'night', lang)}</p>;
  const say = async (text: string) => {
    if (!text || busy) return;
    setBusy(true);
    // Whatever was typed while this was on its way is the start of the next message.
    if (await send('chat.send', { channel: to, text })) setDraft((now) => (now === draft ? '' : now));
    setBusy(false);
  };
  // After 21st.dev "Suggestions" by @serafimcloud (id 12342). Once said they are gone, and so they are while someone types.
  const replies = to === 'all' && !draft ? quick.filter((text) => !messages.some((message) => message.senderId === youId && message.text === text)) : [];
  const placeholder =
    to === 'wolves'
      ? pick(lang, 'Message the pack', 'พิมพ์ถึงฝูงหมาป่า')
      : to === 'dead'
        ? pick(lang, 'Message the dead', 'พิมพ์ถึงผู้ที่ออกแล้ว')
        : pick(lang, 'Message everyone', 'พิมพ์ถึงทุกคน');
  return (
    <div className="chat-write">
      {write.length > 1 && (
        <div className="chat-to" role="radiogroup" aria-label={pick(lang, 'Who gets your message', 'ส่งถึงใคร')}>
          <span className="small muted">{pick(lang, 'To', 'ถึง')}</span>
          {write.map((channel) => (
            <button
              key={channel}
              type="button"
              role="radio"
              aria-checked={channel === to}
              className="chat-to-choice"
              data-channel={channel}
              onClick={() => setTo(channel)}
            >
              {audience(channel, lang)}
            </button>
          ))}
        </div>
      )}
      {replies.length > 0 && (
        <div className="chat-quick" role="group" aria-label={pick(lang, 'Quick replies', 'ตอบด่วน')}>
          {replies.map((text) => (
            <button key={text} type="button" disabled={busy} onClick={() => void say(text)}>
              {text}
            </button>
          ))}
        </div>
      )}
      <form
        className="chat-form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void say(draft.trim());
        }}
      >
        <input
          className="input"
          value={draft}
          maxLength={CHAT_MESSAGE_LENGTH}
          autoComplete="off"
          enterKeyHint="send"
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !draft.trim()}>
          {pick(lang, 'Send', 'ส่ง')}
        </button>
      </form>
    </div>
  );
}

/** What is said in every lobby and after every game. */
export function quickReplies(when: 'lobby' | 'ended', who: 'player' | 'moderator', lang: Language): string[] {
  if (when === 'ended') return [pick(lang, 'Good game!', 'สนุกมาก!'), pick(lang, 'One more?', 'อีกตาไหม?'), pick(lang, 'I knew it!', 'ว่าแล้วเชียว!')];
  return who === 'moderator'
    ? [pick(lang, 'Is everyone ready?', 'พร้อมกันหรือยัง?'), pick(lang, 'Starting in a minute', 'อีก 1 นาทีเริ่มเลย'), pick(lang, 'Who is missing?', 'ยังขาดใครอยู่?')]
    : [pick(lang, 'Ready!', 'พร้อมแล้ว!'), pick(lang, 'One minute', 'ขอ 1 นาที'), pick(lang, 'Who is missing?', 'ยังขาดใครอยู่?')];
}

const headingOf = (lang: Language) => pick(lang, 'Chat', 'แชท');

/** The chat as a part of the page: in the lobby, after a game, and for the moderator. */
export function ChatPanel({
  chat,
  className = 'pl-card',
  shown,
  ...rest
}: Omit<ChatProps, 'chat'> & {
  chat: ChatView | null | undefined;
  className?: string;
  id?: string;
  /** Things people say at this point, to send with one tap. */
  quick?: string[];
  /** False while a phone tab hides the chat; it scrolls to the newest message when it returns. */
  shown?: boolean;
}) {
  return chat ? <OpenChatPanel {...rest} chat={chat} className={className} shown={shown} /> : null;
}

function OpenChatPanel({ className, shown, id, quick, ...props }: ChatProps & { className: string; shown?: boolean; id?: string; quick?: string[] }) {
  const { chat, lang } = props;
  const [to, setTo] = useAudience(chat);
  const listRef = useRef<HTMLUListElement>(null);
  return (
    <section id={id} className={`${className} chat-box ${toneOf(to)}`} aria-label={headingOf(lang)}>
      <div className="chat-head">
        <h2>{headingOf(lang)}</h2>
        <p className="small muted">{aboutText(chat, lang)}</p>
      </div>
      <ChatMessages {...props} shown={shown} listRef={listRef} />
      <ChatForm {...props} to={to} setTo={setTo} quick={quick} />
    </section>
  );
}

/** Counts what came in from others since the chat was last open on this device. */
export function useUnread(messages: ChatMessageView[] | undefined, youId: string | undefined, room: string, open: boolean): number {
  const key = `moonlit.chat.${room}`;
  const latest = messages?.at(-1)?.at ?? 0;
  const [seen, setSeen] = useState<number | null>(() => {
    try {
      return Number(window.sessionStorage.getItem(key)) || null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    // The first time there is nothing to catch up on.
    if (!messages || (seen !== null && !open) || seen === latest) return;
    setSeen(latest);
    try {
      window.sessionStorage.setItem(key, String(latest));
    } catch {
      /* storage unavailable */
    }
  }, [messages, latest, open, seen, key]);
  if (open || seen === null) return 0;
  return (messages ?? []).filter(({ at, senderId }) => at > seen && senderId !== youId).length;
}

/**
 * The chat during a game, behind a button that looks the same for everyone at any time.
 * A red one would tell who the wolves are, and so would a count of new messages, as at
 * night hardly anyone but the pack gets any.
 */
export function ChatButton({ chat, ...rest }: Omit<ChatProps, 'chat'> & { chat: ChatView | null | undefined }) {
  return chat ? <OpenChatButton {...rest} chat={chat} /> : null;
}

function OpenChatButton(props: ChatProps) {
  const { chat, lang } = props;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useAudience(chat);
  const listRef = useRef<HTMLUListElement>(null);
  return (
    <>
      <button type="button" className="chat-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="chat" size={22} />
        <span className="chat-button-label">{headingOf(lang)}</span>
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={headingOf(lang)}
        description={aboutText(chat, lang)}
        closeLabel={pick(lang, 'Close', 'ปิด')}
        // Not the text field: that would bring up the keyboard for someone who only wants to read.
        initialFocusRef={listRef}
        maxWidth={460}
        maxHeight="min(86dvh, 640px)"
        className={`chat-sheet ${toneOf(to)}`}
      >
        <ChatMessages {...props} shown={open} listRef={listRef} />
        <ChatForm {...props} to={to} setTo={setTo} />
      </Modal>
    </>
  );
}

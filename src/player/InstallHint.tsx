import { useRef, useState, type ReactNode } from 'react';
import type { Language } from '../api';
import { Modal } from '../components/Modal';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import { askToInstall, useInstallWay, type InstallWay } from '../install';
import { storage } from '../storage';

interface Step {
  title: string;
  /** What to tap, one after another. */
  path?: string[];
  icon?: ReactNode;
  body?: string;
}

/** By hand, in the words of each browser. The Thai for the iPhone is from Apple's own guide. */
function stepsFor(way: Exclude<InstallWay, 'prompt'>, lang: Language): Step[] {
  const open: Step = {
    title: pick(lang, 'Open it from there', 'เปิดเกมจากไอคอน'),
    body: pick(lang, 'The moon icon opens the game full screen.', 'แตะไอคอนรูปพระจันทร์ เกมจะเปิดแบบเต็มจอ')
  };
  if (way === 'iphone') {
    return [
      {
        title: pick(lang, 'Tap Share', 'แตะ “แชร์”'),
        icon: <Icon name="share" size={18} />,
        body: pick(lang, 'If you do not see it, tap ••• first.', 'ถ้าไม่เห็น ให้แตะ ••• ก่อน')
      },
      {
        title: pick(lang, 'Tap “Add to Home Screen”', 'แตะ “เพิ่มไปยังหน้าจอโฮม”'),
        icon: <Icon name="plus" size={18} />,
        body: pick(
          lang,
          'Scroll down to find it. Leave “Open as Web App” on, then tap Add.',
          'เลื่อนลงเพื่อหาคำสั่งนี้ เปิด “เปิดเป็นแอปหน้าเว็บ” ไว้ แล้วแตะ “เพิ่ม”'
        )
      },
      {
        ...open,
        body: pick(
          lang,
          'Then join your game from there. The app does not know the rooms you joined in the browser.',
          'แล้วเข้าห้องจากในแอป เพราะแอปไม่รู้จักห้องที่คุณเข้าไว้ในเบราว์เซอร์'
        )
      }
    ];
  }
  const samsung = way === 'samsung';
  return [
    {
      title: pick(lang, "In the browser's menu", 'ในเมนูของเบราว์เซอร์'),
      path: samsung
        ? ['☰', pick(lang, 'Add page to', 'เพิ่มหน้าไปที่ (Add page to)'), pick(lang, 'Home screen', 'หน้าจอหลัก (Home screen)')]
        : ['⋮', pick(lang, 'Add to Home screen', 'เพิ่มลงในหน้าจอหลัก (Add to Home screen)')],
      body: pick(lang, 'It may also be called “Install app”.', 'บางเครื่องใช้คำว่า “ติดตั้งแอป” (Install app)')
    },
    open
  ];
}

/** Offers to keep the game on the phone. Shows nothing where that is done already or cannot be. */
export function InstallHint({ lang }: { lang: Language }) {
  const way = useInstallWay();
  const [hidden, setHidden] = useState(() => storage.isInstallHintClosed());
  const [helping, setHelping] = useState(false);
  const doneRef = useRef<HTMLButtonElement>(null);
  if (!way || hidden) return null;

  const close = () => {
    storage.closeInstallHint();
    setHidden(true);
  };
  const add = async () => {
    if (way !== 'prompt') setHelping(true);
    else if (await askToInstall()) close();
  };
  return (
    <section className="pl-card install-hint" aria-label={pick(lang, 'Add to the home screen', 'เพิ่มที่หน้าจอโฮม')}>
      <img src="/icons/icon-192.png" alt="" width={52} height={52} />
      <p>
        <strong>{pick(lang, 'Keep the game on your phone', 'เก็บเกมไว้ในมือถือ')}</strong>
        <span className="small muted">
          {pick(lang, 'An icon on your home screen opens it full screen.', 'เพิ่มไอคอนที่หน้าจอโฮม แล้วเปิดเล่นแบบเต็มจอ')}
        </span>
      </p>
      <button type="button" className="btn btn-sm btn-ghost btn-icon install-close" aria-label={pick(lang, 'Not now', 'ไว้ทีหลัง')} onClick={close}>
        <Icon name="close" size={18} />
      </button>
      <button type="button" className="btn btn-block" onClick={() => void add()}>
        <Icon name="plus" size={18} />
        {way === 'prompt' ? pick(lang, 'Add to home screen', 'เพิ่มที่หน้าจอโฮม') : pick(lang, 'Show me how', 'ดูวิธีเพิ่ม')}
      </button>
      {way !== 'prompt' && (
        <Modal
          open={helping}
          onClose={() => setHelping(false)}
          title={pick(lang, 'Add to the home screen', 'เพิ่มที่หน้าจอโฮม')}
          closeLabel={pick(lang, 'Close', 'ปิด')}
          initialFocusRef={doneRef}
          maxWidth={420}
          maxHeight="calc(100dvh - 32px)"
          footer={
            <button ref={doneRef} type="button" className="btn btn-primary btn-lg btn-block" onClick={() => setHelping(false)}>
              {pick(lang, 'Got it', 'เข้าใจแล้ว')}
            </button>
          }
        >
          <ol className="role-guide-steps mic-steps">
            {stepsFor(way, lang).map(({ title, path, icon, body }, index) => (
              <li key={title}>
                <span className="role-guide-num" aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <strong className="install-step">
                    {title}
                    {icon}
                  </strong>
                  {path && (
                    <ol className="tap-path">
                      {path.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ol>
                  )}
                  {body && <p>{body}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Modal>
      )}
    </section>
  );
}

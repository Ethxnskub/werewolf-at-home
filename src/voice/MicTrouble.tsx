import { useRef, useState } from 'react';
import type { Language } from '../api';
import { copyText } from '../clipboard';
import { Modal } from '../components/Modal';
import { toast } from '../components/Toast';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import { browserKind, exitFromLine, type MicProblem } from './microphone';

function problemText(problem: MicProblem, lang: Language): string {
  switch (problem) {
    case 'busy':
      return pick(
        lang,
        'Another app is using the microphone, perhaps a call. End it, then try again.',
        'มีแอปอื่นใช้ไมโครโฟนอยู่ อาจเป็นสายที่โทรค้างไว้ วางสายก่อนแล้วลองอีกครั้ง'
      );
    case 'missing':
      return pick(lang, 'No microphone was found on this device.', 'ไม่พบไมโครโฟนในเครื่องนี้');
    case 'inside-app':
      return pick(
        lang,
        'This page is open inside another app, which keeps the microphone from it. Open the game in your browser, such as Chrome.',
        'หน้านี้เปิดอยู่ในแอปอื่น ซึ่งไม่ให้ใช้ไมโครโฟน เปิดเกมในเบราว์เซอร์ เช่น Chrome'
      );
    default:
      return pick(lang, 'Your browser does not let this page use the microphone.', 'เบราว์เซอร์ไม่ให้หน้านี้ใช้ไมโครโฟน');
  }
}

interface Step {
  title: string;
  body: string;
}

/** Where the microphone is switched on, by browser. The Thai names carry the English ones, as phones differ. */
function stepsFor(lang: Language): Step[] {
  const browser = browserKind();
  const app = browser === 'samsung' ? 'Samsung Internet' : 'Chrome';
  const inBrowser = pick(lang, 'In the browser', 'ในเบราว์เซอร์');
  const last: Step = {
    title: pick(lang, 'Come back here', 'กลับมาที่หน้านี้'),
    body: pick(lang, 'Tap Try again. Often the microphone turns on by itself.', 'แตะ “ลองอีกครั้ง” ส่วนใหญ่ไมโครโฟนจะเปิดเอง')
  };
  if (browser !== 'samsung' && browser !== 'chrome') {
    return [
      {
        title: inBrowser,
        body: pick(
          lang,
          'Tap the icon next to the address, open the settings or permissions of this site, and allow the microphone.',
          'แตะไอคอนข้างที่อยู่เว็บ เปิดการตั้งค่าหรือสิทธิ์ของเว็บไซต์นี้ แล้วอนุญาตไมโครโฟน'
        )
      },
      last
    ];
  }
  return [
    {
      title: inBrowser,
      body:
        browser === 'samsung'
          ? pick(
              lang,
              'Tap the menu ☰, then Settings › Sites and downloads › Site permissions › Microphone. Switch this site on.',
              'แตะเมนู ☰ แล้วเลือก การตั้งค่า (Settings) › เว็บไซต์และการดาวน์โหลด (Sites and downloads) › สิทธิ์ของเว็บไซต์ (Site permissions) › ไมโครโฟน แล้วเปิดให้เว็บนี้'
            )
          : pick(
              lang,
              'Tap the menu ⋮, then Site controls › Permissions › Microphone, and choose Allow. On some phones this is behind the icon left of the address.',
              'แตะเมนู ⋮ แล้วเลือก การควบคุมเว็บไซต์ (Site controls) › สิทธิ์ (Permissions) › ไมโครโฟน แล้วเลือก อนุญาต บางเครื่องอยู่ที่ไอคอนด้านซ้ายของที่อยู่เว็บ'
            )
    },
    {
      title: pick(lang, 'On the phone', 'ในโทรศัพท์'),
      body: pick(
        lang,
        `Open the phone's Settings › Apps › ${app} › Permissions › Microphone, and allow it while using the app.`,
        `เปิดการตั้งค่าของโทรศัพท์ › แอป (Apps) › ${app} › สิทธิ์ (Permissions) › ไมโครโฟน แล้วอนุญาตขณะใช้แอป`
      )
    },
    last,
    {
      title: pick(lang, 'Still nothing?', 'ยังไม่ได้?'),
      body: pick(
        lang,
        'Search the phone’s Settings for “Microphone access” and turn it on.',
        'ค้นหาคำว่า “การเข้าถึงไมโครโฟน” (Microphone access) ในการตั้งค่าของโทรศัพท์ แล้วเปิดไว้'
      )
    }
  ];
}

/** Says why nobody can hear you, and what to do about it. */
export function MicTrouble({ problem, openMic, lang }: { problem: MicProblem; openMic: () => Promise<boolean>; lang: Language }) {
  const [helping, setHelping] = useState(false);
  const [trying, setTrying] = useState(false);
  const retryRef = useRef<HTMLButtonElement>(null);
  const exit = problem === 'inside-app' ? exitFromLine() : null;
  const blocked = problem === 'blocked';

  const tryAgain = async () => {
    setTrying(true);
    const works = await openMic();
    setTrying(false);
    // A browser that no longer asks has to be told in its settings.
    setHelping(!works && blocked);
  };
  const copyLink = async () => {
    const copied = await copyText(window.location.href);
    toast.add({
      key: 'mic-link',
      variant: copied ? 'success' : 'error',
      title: copied
        ? pick(lang, 'Link copied. Paste it in your browser.', 'คัดลอกลิงก์แล้ว นำไปวางในเบราว์เซอร์')
        : pick(lang, 'The link could not be copied.', 'คัดลอกลิงก์ไม่สำเร็จ'),
      duration: 5000
    });
  };
  const retryLabel = trying ? pick(lang, 'Trying…', 'กำลังลอง…') : pick(lang, 'Try again', 'ลองอีกครั้ง');

  return (
    <div className="mic-trouble" role="alert">
      <p>{problemText(problem, lang)}</p>
      <div className="mic-trouble-actions">
        {problem === 'inside-app' ? (
          <>
            {exit && (
              <a className="btn btn-sm btn-primary" href={exit}>
                {pick(lang, 'Open in the browser', 'เปิดในเบราว์เซอร์')}
              </a>
            )}
            <button type="button" className={`btn btn-sm ${exit ? '' : 'btn-primary'}`} onClick={() => void copyLink()}>
              <Icon name="link" size={16} />
              {pick(lang, 'Copy the link', 'คัดลอกลิงก์')}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-sm btn-primary" disabled={trying} onClick={() => void tryAgain()}>
            <Icon name="mic" size={16} />
            {blocked && !trying ? pick(lang, 'Allow the microphone', 'อนุญาตไมโครโฟน') : retryLabel}
          </button>
        )}
      </div>
      <Modal
        open={helping}
        onClose={() => setHelping(false)}
        title={pick(lang, 'Allow the microphone', 'อนุญาตไมโครโฟน')}
        description={pick(lang, 'The browser no longer asks, so it has to be switched on by hand.', 'เบราว์เซอร์จะไม่ถามอีกแล้ว จึงต้องเปิดเองในการตั้งค่า')}
        closeLabel={pick(lang, 'Close', 'ปิด')}
        initialFocusRef={retryRef}
        maxWidth={420}
        footer={
          <button ref={retryRef} type="button" className="btn btn-primary btn-lg btn-block" disabled={trying} onClick={() => void tryAgain()}>
            {retryLabel}
          </button>
        }
      >
        <ol className="role-guide-steps">
          {stepsFor(lang).map(({ title, body }, index) => (
            <li key={title}>
              <span className="role-guide-num" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <strong>{title}</strong>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Modal>
    </div>
  );
}

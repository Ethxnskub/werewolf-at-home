import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Language } from '../api';
import { photoFromVideo } from '../avatar';
import { useLatest } from '../hooks';
import { pick } from '../i18n';
import { Modal } from './Modal';
import { Icon } from './ui';

/** Whether this browser can show the camera inside a page. Some, like those inside chat apps, cannot. */
export const canShowCamera = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

type Camera = 'starting' | 'live' | 'refused' | 'missing';

/** The live picture. It turns the camera on when it appears and off when it goes. */
function Viewfinder({ videoRef, live, lang, onChange }: { videoRef: RefObject<HTMLVideoElement>; live: boolean; lang: Language; onChange: (camera: Camera) => void }) {
  const latest = useLatest(onChange);
  useEffect(() => {
    const video = videoRef.current!;
    let gone = false;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
          audio: false
        });
        if (gone) return stop();
        // Another app, or a phone call, can take the camera away.
        stream.getVideoTracks()[0]?.addEventListener('ended', () => latest.current('missing'));
        video.srcObject = stream;
        await video.play();
        if (!gone) latest.current('live');
      } catch (reason) {
        stop();
        if (!gone) latest.current(reason instanceof DOMException && reason.name === 'NotAllowedError' ? 'refused' : 'missing');
      }
    })();
    return () => {
      gone = true;
      stop();
    };
  }, [videoRef, latest]);
  return (
    <div className="camera-view" data-live={live || undefined}>
      <video ref={videoRef} playsInline muted autoPlay aria-label={pick(lang, 'What the camera sees', 'ภาพจากกล้อง')} />
    </div>
  );
}

/**
 * Takes a picture without leaving the page. Newer Android phones, Samsung's first, only
 * offer the gallery when a page asks for a picture, and opening the camera app can make
 * a phone that is short of memory drop the page.
 */
export function CameraDialog({
  open,
  lang,
  onClose,
  onPhoto,
  onUseApp
}: {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onPhoto: (picture: string) => void;
  /** Opens the phone's own camera app instead. */
  onUseApp: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shootRef = useRef<HTMLButtonElement>(null);
  const [camera, setCamera] = useState<Camera>('starting');
  useEffect(() => {
    if (open) setCamera('starting');
  }, [open]);

  const shoot = () => {
    const video = videoRef.current;
    if (video?.videoWidth) onPhoto(photoFromVideo(video));
  };
  const failed = camera === 'refused' || camera === 'missing';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={pick(lang, 'Take a photo', 'ถ่ายรูป')}
      closeLabel={pick(lang, 'Close', 'ปิด')}
      initialFocusRef={shootRef}
      maxWidth={380}
      className="camera-dialog"
      footer={
        failed ? (
          <button ref={shootRef} type="button" className="btn btn-primary btn-lg btn-block" onClick={onUseApp}>
            <Icon name="camera" size={18} />
            {pick(lang, 'Open the camera app', 'เปิดแอปกล้อง')}
          </button>
        ) : (
          <button ref={shootRef} type="button" className="btn btn-primary btn-lg btn-block" disabled={camera !== 'live'} onClick={shoot}>
            <Icon name="camera" size={18} />
            {camera === 'live' ? pick(lang, 'Take the photo', 'ถ่ายเลย') : pick(lang, 'Starting the camera…', 'กำลังเปิดกล้อง…')}
          </button>
        )
      }
    >
      {failed ? (
        <p className="pl-banner warn" role="alert">
          {camera === 'refused'
            ? pick(
                lang,
                'The camera is blocked for this page. Allow it in your browser’s settings, or use the camera app.',
                'เบราว์เซอร์บล็อกกล้องสำหรับหน้านี้ อนุญาตได้ในการตั้งค่าเบราว์เซอร์ หรือใช้แอปกล้องแทน'
              )
            : pick(
                lang,
                'The camera did not start. Another app may be using it. You can use the camera app instead.',
                'เปิดกล้องไม่ได้ อาจมีแอปอื่นใช้อยู่ คุณใช้แอปกล้องแทนได้'
              )}
        </p>
      ) : (
        // Off at once when it closes, not when it is out of sight.
        open && <Viewfinder videoRef={videoRef} live={camera === 'live'} lang={lang} onChange={setCamera} />
      )}
    </Modal>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalAudioTrack, Room } from 'livekit-client';
import { clearSpeakers, reportSpeakers } from './speaking';
import { openVoice, requestVoiceTicket, type SocketAuth, type VoiceView } from '../api';

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'failed';

/** Someone connected to voice chat. Who is talking right now is in `speaking.tsx`. */
export interface VoicePerson {
  id: string;
  name: string;
}

export interface VoiceControls {
  status: VoiceStatus;
  /** What the person chose; the game may still keep them silent. */
  micOn: boolean;
  micBlocked: boolean;
  /** Whether this device plays the others' voices. */
  soundOn: boolean;
  /** The microphone is live and others can hear it. */
  heard: boolean;
  people: VoicePerson[];
  join: () => Promise<void>;
  leave: () => void;
  toggleMic: () => void;
  toggleSound: () => void;
}

const HEAL_MS = 3000;

/**
 * Connects this device to the room's voice chat. LiveKit's server enforces who
 * may talk; this only follows along, publishing the microphone when allowed.
 */
export function useVoice(auth: SocketAuth, voice: VoiceView | null | undefined): VoiceControls {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [micOn, setMicOn] = useState(true);
  const [micBlocked, setMicBlocked] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [heard, setHeard] = useState(false);
  const [people, setPeople] = useState<VoicePerson[]>([]);

  const roomRef = useRef<Room | null>(null);
  const micRef = useRef<LocalAudioTrack | null>(null);
  const audioRef = useRef<HTMLElement | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  // The latest choices, read by callbacks that outlive a render.
  const wantRef = useRef({ mayTalk: false, micOn: true });
  const soundRef = useRef(true);
  const authRef = useRef(auth);

  const on = Boolean(voice?.on);
  const mayTalk = on && voice?.silence === null;

  const leave = useCallback(() => {
    const room = roomRef.current;
    roomRef.current = null;
    void room?.disconnect();
    micRef.current?.stop();
    micRef.current = null;
    audioRef.current?.remove();
    audioRef.current = null;
    setHeard(false);
    setPeople([]);
    clearSpeakers();
    setStatus('idle');
  }, []);

  /** Publishes or withdraws the microphone, one change at a time. */
  const followRules = useCallback(() => {
    queueRef.current = queueRef.current.then(async () => {
      const room = roomRef.current;
      if (!room) return;
      const local = room.localParticipant;
      const { mayTalk: allowed, micOn: wanted } = wantRef.current;
      const publish = allowed && wanted && Boolean(local.permissions?.canPublish);
      try {
        const live = local.audioTrackPublications.size > 0;
        if (publish && !live) {
          if (!micRef.current) {
            const { createLocalAudioTrack } = await import('livekit-client');
            try {
              micRef.current = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
              setMicBlocked(false);
            } catch {
              setMicBlocked(true);
              return;
            }
          }
          await local.publishTrack(micRef.current);
        } else if (!publish && live && micRef.current) {
          await local.unpublishTrack(micRef.current, false);
        }
      } catch {
        /* the rules changed mid-way; the next change or the check below settles it */
      }
      if (roomRef.current === room) setHeard(local.audioTrackPublications.size > 0);
    });
  }, []);

  const join = useCallback(async () => {
    if (roomRef.current) return;
    setStatus('connecting');
    const { Room, RoomEvent, Track } = await import('livekit-client');
    const room = new Room({ stopLocalTrackOnUnpublish: false });
    roomRef.current = room;
    const sink = document.createElement('div');
    sink.hidden = true;
    document.body.append(sink);
    audioRef.current = sink;

    const refresh = () => {
      const here = [room.localParticipant, ...room.remoteParticipants.values()];
      // LiveKit does not report the end of speech when a microphone closes mid-sentence.
      reportSpeakers(
        new Set(room.activeSpeakers.filter((speaker) => speaker.audioTrackPublications.size > 0).map((speaker) => speaker.identity))
      );
      setPeople((before) => {
        const next = here.map((person) => ({ id: person.identity, name: person.name ?? '' }));
        const same = next.length === before.length && next.every((person, i) => person.id === before[i]!.id && person.name === before[i]!.name);
        return same ? before : next;
      });
    };
    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        const element = track.attach();
        element.muted = !soundRef.current;
        sink.append(element);
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()))
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackUnpublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ParticipantPermissionsChanged, followRules)
      .on(RoomEvent.LocalTrackUnpublished, followRules)
      .on(RoomEvent.Disconnected, () => {
        if (roomRef.current !== room) return;
        leave();
        setStatus('failed');
      });

    try {
      const { url, token } = await requestVoiceTicket(authRef.current);
      await room.connect(url, token);
      if (roomRef.current !== room) return;
      await room.startAudio().catch(() => undefined);
      setStatus('connected');
      refresh();
      await openVoice(authRef.current);
      followRules();
    } catch {
      if (roomRef.current !== room) return;
      leave();
      setStatus('failed');
    }
  }, [followRules, leave]);

  useEffect(() => {
    wantRef.current = { mayTalk, micOn };
    followRules();
  }, [mayTalk, micOn, followRules]);

  useEffect(() => {
    soundRef.current = soundOn;
    audioRef.current?.querySelectorAll('audio').forEach((element) => {
      element.muted = !soundOn;
    });
  }, [soundOn]);

  // Asks the server again if LiveKit and the game still disagree after a while.
  useEffect(() => {
    if (status !== 'connected') return;
    const timer = window.setInterval(() => {
      const allowed = Boolean(roomRef.current?.localParticipant.permissions?.canPublish);
      if (allowed !== wantRef.current.mayTalk) void openVoice(authRef.current).then(followRules, () => undefined);
    }, HEAL_MS);
    return () => window.clearInterval(timer);
  }, [status, followRules]);

  useEffect(() => {
    if (!on && roomRef.current) leave();
  }, [on, leave]);
  useEffect(() => leave, [leave]);

  // A phone that falls asleep drops the microphone.
  useEffect(() => {
    if (status !== 'connected' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (next) => {
          if (over) void next.release();
          else lock = next;
        },
        () => undefined
      );
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [status]);

  return {
    status,
    micOn,
    micBlocked,
    soundOn,
    heard,
    people,
    join,
    leave,
    toggleMic: () => setMicOn((value) => !value),
    toggleSound: () => setSoundOn((value) => !value)
  };
}

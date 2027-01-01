import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalAudioTrack, Room } from 'livekit-client';
import { micProblemOf, openMicrophone, voiceTrack, type MicProblem } from './microphone';
import { clearSpeakers, reportSpeakers } from './speaking';
import { openVoice, requestVoiceTicket, type SocketAuth, type VoiceView } from '../api';

type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'failed';

/** Someone connected to voice chat. Who is talking right now is in `speaking.tsx`. */
interface VoicePerson {
  id: string;
  name: string;
}

export interface VoiceControls {
  status: VoiceStatus;
  /** What the person chose; the game may still keep them silent. */
  micOn: boolean;
  /** The browser is asking, and waits for an answer. */
  micAsking: boolean;
  micProblem: MicProblem | null;
  /** Whether this device plays the others' voices. */
  soundOn: boolean;
  /** The microphone is live and others can hear it. */
  heard: boolean;
  people: VoicePerson[];
  join: () => Promise<void>;
  leave: () => void;
  toggleMic: () => void;
  /** Asks for the microphone again. Resolves to whether it works now. */
  openMic: () => Promise<boolean>;
  toggleSound: () => void;
}

const HEAL_MS = 3000;
/** Once a microphone has been refused for this long people are told, while it goes on trying. */
const REFUSED_MS = 2500;

/**
 * Connects this device to the room's voice chat. LiveKit's server enforces who
 * may talk; this only follows along, publishing the microphone when allowed.
 */
export function useVoice(auth: SocketAuth, voice: VoiceView | null | undefined): VoiceControls {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [micOn, setMicOn] = useState(true);
  const [micAsking, setMicAsking] = useState(false);
  const [micProblem, setMicProblem] = useState<MicProblem | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [heard, setHeard] = useState(false);
  const [people, setPeople] = useState<VoicePerson[]>([]);

  const roomRef = useRef<Room | null>(null);
  const micRef = useRef<LocalAudioTrack | null>(null);
  const askingRef = useRef<Promise<boolean> | null>(null);
  /** Counts visits, so a microphone that arrives after leaving is switched off again. */
  const visitRef = useRef(0);
  const audioRef = useRef<HTMLElement | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  // The latest choices, read by callbacks that outlive a render.
  const wantRef = useRef({ mayTalk: false, micOn: true });
  const problemRef = useRef<MicProblem | null>(null);
  /** When voice chat first refused the microphone, or null while it takes it. */
  const refusedRef = useRef<number | null>(null);
  const soundRef = useRef(true);
  const authRef = useRef(auth);

  const on = Boolean(voice?.on);
  const mayTalk = on && voice?.silence === null;
  // Neither of them gets to talk before the game is over.
  const onlyListens = voice?.silence === 'spectator' || voice?.silence === 'dead';

  const leave = useCallback(() => {
    const room = roomRef.current;
    roomRef.current = null;
    visitRef.current += 1;
    askingRef.current = null;
    setMicAsking(false);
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

  /** Asks for the microphone, once at a time. Resolves to whether there is one. */
  const getMic = useCallback((): Promise<boolean> => {
    if (micRef.current) return Promise.resolve(true);
    const visit = visitRef.current;
    const ask = async () => {
      let problem: MicProblem | null = null;
      setMicAsking(true);
      try {
        const mic = await voiceTrack(await openMicrophone());
        if (visit === visitRef.current) micRef.current = mic;
        else mic.stop();
      } catch (error) {
        problem = micProblemOf(error);
      }
      if (visit !== visitRef.current) return false;
      askingRef.current = null;
      problemRef.current = problem;
      setMicProblem(problem);
      setMicAsking(false);
      return micRef.current !== null;
    };
    askingRef.current ??= ask();
    return askingRef.current;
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
            // Once it was refused, only a tap asks again.
            if (!problemRef.current) void getMic().then((works) => works && followRules());
            return;
          }
          await local.publishTrack(micRef.current);
          refusedRef.current = null;
          setMicProblem(problemRef.current);
        } else if (!publish && live && micRef.current) {
          await local.unpublishTrack(micRef.current, false);
        }
      } catch (error) {
        // Perhaps the rules changed mid-way, and the next change or the check below settles it. If it
        // happens again, something is wrong, and nobody should be left waiting for it.
        console.warn('The microphone was not accepted', error);
        refusedRef.current ??= Date.now();
        if (roomRef.current === room && Date.now() - refusedRef.current >= REFUSED_MS) setMicProblem('unsent');
        // LiveKit may still hold on to a track that failed on its way, so the next try gets a copy.
        const failed = micRef.current;
        if (failed && local.audioTrackPublications.size === 0) {
          const copy = await voiceTrack(failed.mediaStreamTrack.clone());
          if (micRef.current === failed) micRef.current = copy;
          else copy.stop();
          failed.stop();
        }
      }
      if (roomRef.current === room) setHeard(local.audioTrackPublications.size > 0);
    });
  }, [getMic]);

  const openMic = useCallback(async () => {
    setMicOn(true);
    const works = await getMic();
    if (works) followRules();
    return works;
  }, [getMic, followRules]);

  const join = useCallback(async () => {
    if (roomRef.current) return;
    setStatus('connecting');
    problemRef.current = null;
    refusedRef.current = null;
    setMicProblem(null);
    // Right away, while this is still the answer to a tap. Connecting does not wait for it.
    if (!onlyListens) void getMic();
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
  }, [followRules, getMic, leave, onlyListens]);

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

  // Asks the server again if LiveKit and the game still disagree after a while, and tries again with a
  // microphone that should be heard and is not.
  useEffect(() => {
    if (status !== 'connected') return;
    const timer = window.setInterval(() => {
      const local = roomRef.current?.localParticipant;
      const { mayTalk: may, micOn: wanted } = wantRef.current;
      const allowed = Boolean(local?.permissions?.canPublish);
      if (allowed !== may) void openVoice(authRef.current).then(followRules, () => undefined);
      else if (may && wanted && micRef.current && local?.audioTrackPublications.size === 0) followRules();
    }, HEAL_MS);
    return () => window.clearInterval(timer);
  }, [status, followRules]);

  // Someone who allows the microphone in the settings, or ends a call, finds it working when they come back.
  useEffect(() => {
    if (status !== 'connected' || !micProblem) return;
    let over = false;
    let permission: PermissionStatus | undefined;
    const retry = () => {
      if (!over && permission?.state === 'granted' && document.visibilityState === 'visible') void openMic();
    };
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(
      (found) => {
        permission = found;
        if (!over) found.addEventListener('change', retry);
      },
      () => undefined
    );
    document.addEventListener('visibilitychange', retry);
    return () => {
      over = true;
      permission?.removeEventListener('change', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [status, micProblem, openMic]);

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
    micAsking,
    micProblem,
    soundOn,
    heard,
    people,
    join,
    leave,
    toggleMic: () => setMicOn((value) => !value),
    openMic,
    toggleSound: () => setSoundOn((value) => !value)
  };
}

import { roleDefinition } from '../../shared/roles.js';
import type {
  GamePlayer,
  GameState,
  NightAction,
  NightStep,
  PlayerFlags,
  StepKind,
} from './types.js';
import {
  alivePlayers,
  availableRolesForDrunk,
  currentStep,
  isPackMember,
  isVampire,
  playerById,
} from './helpers.js';

interface OrderEntry {
  roleKey: string;
  kind: StepKind;
  group?: boolean;
  identifyFirstNight?: boolean;
  onceFlag?: keyof PlayerFlags;
  laterOnly?: boolean;
  firstOnly?: boolean;
  optional?: boolean;
  pickCount?: number;
  allowSelf?: boolean;
}

const FIRST_NIGHT: OrderEntry[] = [
  { roleKey: 'doppelganger', kind: 'doppelganger' },
  { roleKey: 'cupid', kind: 'cupid', pickCount: 2, allowSelf: true, optional: true },
  { roleKey: 'pack', kind: 'pack', group: true, identifyFirstNight: true },
  { roleKey: 'minion', kind: 'minion', identifyFirstNight: true },
  { roleKey: 'vampire', kind: 'vampire', group: true, identifyFirstNight: true },
  { roleKey: 'mason', kind: 'mason', group: true, identifyFirstNight: true },
  { roleKey: 'priest', kind: 'priest', onceFlag: 'priestUsed' },
  { roleKey: 'seer', kind: 'seer' },
  { roleKey: 'mystic_seer', kind: 'mystic_seer' },
  { roleKey: 'aura_seer', kind: 'aura_seer' },
  { roleKey: 'mentalist', kind: 'mentalist', pickCount: 2 },
  { roleKey: 'sorcerer', kind: 'sorcerer' },
  { roleKey: 'pi', kind: 'pi', onceFlag: 'piUsed' },
  { roleKey: 'hoodlum', kind: 'hoodlum', pickCount: 2 },
  { roleKey: 'spellcaster', kind: 'spellcaster' },
  { roleKey: 'old_hag', kind: 'old_hag' },
  { roleKey: 'cult_leader', kind: 'cult_leader' },
  { roleKey: 'troublemaker', kind: 'troublemaker', onceFlag: 'troublemakerUsed', optional: true },
  { roleKey: 'ghost', kind: 'ghost', identifyFirstNight: true, optional: true },
];

const LATER_NIGHTS: OrderEntry[] = [
  { roleKey: 'drunk', kind: 'drunk' },
  { roleKey: 'priest', kind: 'priest', onceFlag: 'priestUsed' },
  { roleKey: 'bodyguard', kind: 'bodyguard', laterOnly: true },
  { roleKey: 'pack', kind: 'pack', group: true },
  { roleKey: 'vampire', kind: 'vampire', group: true },
  { roleKey: 'witch', kind: 'witch', optional: true },
  { roleKey: 'magician', kind: 'magician', optional: true },
  { roleKey: 'huntress', kind: 'huntress', onceFlag: 'huntressUsed', optional: true },
  { roleKey: 'revealer', kind: 'revealer', optional: true },
  { roleKey: 'seer', kind: 'seer' },
  { roleKey: 'mystic_seer', kind: 'mystic_seer' },
  { roleKey: 'aura_seer', kind: 'aura_seer' },
  { roleKey: 'mentalist', kind: 'mentalist', pickCount: 2 },
  { roleKey: 'sorcerer', kind: 'sorcerer' },
  { roleKey: 'spellcaster', kind: 'spellcaster' },
  { roleKey: 'old_hag', kind: 'old_hag' },
  { roleKey: 'cult_leader', kind: 'cult_leader' },
  { roleKey: 'troublemaker', kind: 'troublemaker', onceFlag: 'troublemakerUsed', optional: true },
  { roleKey: 'ghost', kind: 'ghost', optional: true },
];

function actorsFor(state: GameState, entry: OrderEntry): GamePlayer[] {
  if (entry.group && entry.roleKey === 'pack') {
    return state.players.filter((player) => player.alive && isPackMember(player.role));
  }
  if (entry.group && entry.roleKey === 'vampire') {
    return state.players.filter((player) => player.alive && isVampire(player.role));
  }
  return state.players.filter((player) => player.alive && player.role === entry.roleKey);
}

function legalTargets(state: GameState, entry: OrderEntry, actors: GamePlayer[]): string[] {
  const actorIds = new Set(actors.map((actor) => actor.id));
  const alive = alivePlayers(state);
  if (entry.kind === 'pack') {
    return alive.filter((player) => !isPackMember(player.role)).map((player) => player.id);
  }
  if (entry.kind === 'vampire') {
    return alive.filter((player) => !isVampire(player.role)).map((player) => player.id);
  }
  if (entry.kind === 'bodyguard') {
    const actor = actors[0];
    return alive
      .filter((player) => player.id !== actor.id && player.id !== actor.flags.bodyguardLastTarget)
      .map((player) => player.id);
  }
  if (entry.kind === 'spellcaster') {
    const actor = actors[0];
    const used = new Set(actor.flags.spellcasterUsedOn ?? []);
    return alive.filter((player) => player.id !== actor.id && !used.has(player.id)).map((player) => player.id);
  }
  if (entry.kind === 'cult_leader') {
    return alive
      .filter((player) => !actorIds.has(player.id) && !state.cultMembers.includes(player.id) && player.role !== 'cult_leader')
      .map((player) => player.id);
  }
  if (entry.kind === 'hoodlum') {
    return alive.filter((player) => !actorIds.has(player.id)).map((player) => player.id);
  }
  if (entry.kind === 'cupid') {
    return alive.map((player) => player.id);
  }
  if (entry.kind === 'ghost' || entry.kind === 'drunk' || entry.kind === 'minion' || entry.kind === 'mason') {
    return [];
  }
  return alive.filter((player) => !actorIds.has(player.id)).map((player) => player.id);
}

function scriptFor(entry: OrderEntry, state: GameState, env: { packBlocked: boolean; packDouble: boolean }): { en: string; th: string } {
  const def = roleDefinition(entry.roleKey);
  if (entry.kind === 'pack') {
    if (state.round === 1) {
      return {
        en: 'Werewolves, open your eyes and see your pack. Do not choose a victim tonight.',
        th: 'มนุษย์หมาป่า ลืมตาขึ้นและมองดูฝูงของคุณ คืนนี้ยังไม่ต้องเลือกเหยื่อ',
      };
    }
    if (env.packBlocked) {
      return {
        en: 'Werewolves, open your eyes. The Diseased blocks your kill tonight. You may still choose, but it will fail.',
        th: 'มนุษย์หมาป่า ลืมตาขึ้น ผู้ป่วยติดเชื้อขัดขวางการสังหารคืนนี้ คุณยังเลือกได้แต่จะไม่สำเร็จ',
      };
    }
    if (env.packDouble) {
      return {
        en: 'Werewolves, open your eyes. The Wolf Cub is dead. Choose two victims tonight.',
        th: 'มนุษย์หมาป่า ลืมตาขึ้น ลูกมนุษย์หมาป่าตายแล้ว คืนนี้เลือกเหยื่อสองคน',
      };
    }
    return {
      en: 'Werewolves, open your eyes. Agree on one victim who is not in the pack.',
      th: 'มนุษย์หมาป่า ลืมตาขึ้น ตกลงเลือกเหยื่อหนึ่งคนที่ไม่ใช่ฝูงหมาป่า',
    };
  }
  if (entry.kind === 'vampire') {
    if (state.round === 1) {
      return {
        en: 'Vampires, open your eyes and see one another. Do not mark a victim tonight.',
        th: 'แวมไพร์ ลืมตาขึ้นและมองกันและกัน คืนนี้ยังไม่ต้องเลือกเหยื่อ',
      };
    }
    return {
      en: 'Vampires, open your eyes. Mark one victim for the next day.',
      th: 'แวมไพร์ ลืมตาขึ้น เลือกเหยื่อหนึ่งคนสำหรับวันถัดไป',
    };
  }
  if (entry.kind === 'amulet') {
    return {
      en: 'Keeper of the Amulet, open your eyes. You may pass the Amulet to someone who has never held it.',
      th: 'ผู้ถือเครื่องราง ลืมตาขึ้น คุณสามารถส่งเครื่องรางให้คนที่ไม่เคยถือมาก่อนได้',
    };
  }
  if (entry.kind === 'troublemaker') {
    return {
      en: 'Troublemaker, open your eyes. You may use your power once to cause two eliminations tomorrow.',
      th: 'ตัวป่วน ลืมตาขึ้น คุณสามารถใช้พลังได้หนึ่งครั้งเพื่อให้พรุ่งนี้มีการขับออกสองคน',
    };
  }
  if (entry.kind === 'ghost') {
    if (state.round === 1) {
      return {
        en: 'Ghost, show yourself. You pass away tonight. You will whisper letters on later nights.',
        th: 'พรายกระซิบ เผยตัวขึ้นมา คืนนี้คุณจะเสียชีวิต คืนถัดไปคุณจะได้กระซิบจดหมาย',
      };
    }
    return {
      en: 'Ghost, whisper one message. Never include a name or initial.',
      th: 'พรายกระซิบ กระซิบข้อความหนึ่งครั้ง ห้ามมีชื่อหรืออักษรย่อ',
    };
  }
  if (entry.kind === 'drunk') {
    return {
      en: 'Drunk, your hidden role is revealed now. The moderator should note the new role.',
      th: 'ขี้เมา บทบาทลับของคุณถูกเปิดเผยแล้ว ผู้ดำเนินเกมควรบันทึกบทบาทใหม่',
    };
  }
  return {
    en: def?.descriptionEn ?? 'Act according to your role.',
    th: def?.descriptionTh ?? 'ทำตามบทบาทของคุณ',
  };
}

function labelFor(entry: OrderEntry): { en: string; th: string } {
  if (entry.kind === 'pack') return { en: 'Werewolves', th: 'มนุษย์หมาป่า' };
  if (entry.kind === 'vampire') return { en: 'Vampires', th: 'แวมไพร์' };
  if (entry.kind === 'amulet') return { en: 'Amulet holder', th: 'ผู้ถือเครื่องราง' };
  const def = roleDefinition(entry.roleKey);
  return { en: def?.en ?? entry.roleKey, th: def?.th ?? entry.roleKey };
}

function makeStep(
  state: GameState,
  entry: OrderEntry,
  actors: GamePlayer[],
  options: { stepIndex: number; packBlocked: boolean; packDouble: boolean },
): NightStep {
  const targets = entry.identifyFirstNight && state.round === 1 ? [] : legalTargets(state, entry, actors);
  const { en, th } = labelFor(entry);
  const script = scriptFor(entry, state, options);
  const isIdentify = Boolean(entry.identifyFirstNight && state.round === 1);
  const allyIds = entry.kind === 'pack' || entry.kind === 'vampire' ? actors.map((actor) => actor.id) : undefined;
  return {
    id: `${state.round}:${options.stepIndex}:${entry.kind}`,
    roleKey: entry.roleKey,
    kind: entry.kind,
    actorIds: actors.map((actor) => actor.id),
    labelEn: en,
    labelTh: th,
    scriptEn: script.en,
    scriptTh: script.th,
    legalTargets: targets,
    allowSelf: Boolean(entry.allowSelf),
    optional: Boolean(entry.optional || isIdentify || entry.kind === 'witch' || entry.kind === 'magician' || entry.kind === 'revealer' || entry.kind === 'huntress' || entry.kind === 'priest' || entry.kind === 'troublemaker'),
    status: 'waiting',
    meta: {
      pickCount: entry.pickCount ?? 1,
      identify: isIdentify,
      packDouble: entry.kind === 'pack' && options.packDouble && !isIdentify,
      alphaCanConvert:
        entry.kind === 'pack' &&
        !isIdentify &&
        state.alphaConvertAvailable &&
        actors.some((actor) => actor.role === 'alpha_wolf' && !actor.flags.alphaPowerUsed),
      packBlocked: entry.kind === 'pack' && options.packBlocked,
      allyIds,
    },
  };
}

function entryActors(state: GameState, entry: OrderEntry): GamePlayer[] {
  if (entry.kind === 'amulet') {
    const holder = playerById(state, state.amulet?.holderId);
    return holder && holder.alive ? [holder] : [];
  }
  if (entry.kind === 'ghost') {
    const ghost = state.players.find((player) => player.role === 'ghost');
    if (!ghost) return [];
    if (state.round === 1) return ghost.alive ? [ghost] : [];
    return ghost.alive ? [] : [ghost];
  }
  if (entry.kind === 'drunk') {
    const drunk = state.players.find((player) => player.role === 'drunk' && player.alive && !player.flags.drunkRevealed);
    const wakeNight = roleDefinition('drunk')?.wakeNight;
    return wakeNight !== undefined && state.round === wakeNight && drunk ? [drunk] : [];
  }
  return actorsFor(state, entry).filter((actor) => {
    if (entry.onceFlag && actor.flags[entry.onceFlag]) return false;
    if (entry.kind === 'witch' && actor.flags.witchHealUsed && actor.flags.witchKillUsed) return false;
    if (entry.kind === 'magician' && actor.flags.magicianHealUsed && actor.flags.magicianKillUsed) return false;
    if (entry.roleKey === 'ghost') return true;
    return actor.alive;
  });
}

export function buildNightState(state: GameState, round: number): NonNullable<GameState['night']> {
  state.round = round;
  const order: OrderEntry[] = round === 1 ? [...FIRST_NIGHT] : [...LATER_NIGHTS];
  if (state.settings.amuletOn && state.amulet && !state.amulet.destroyed) {
    order.unshift({ roleKey: 'amulet', kind: 'amulet', optional: true });
  }
  const steps: NightStep[] = [];
  const packBlocked = state.packBlockedNextNight;
  const packDouble = state.packVictimsNextNight > 1;
  for (const entry of order) {
    const actors = entryActors(state, entry);
    if (actors.length === 0) continue;
    if (entry.kind === 'troublemaker' && actors.every((actor) => actor.flags.troublemakerUsed)) continue;
    if (entry.kind === 'priest' && actors.every((actor) => actor.flags.priestUsed)) continue;
    if (entry.kind === 'pi' && actors.every((actor) => actor.flags.piUsed)) continue;
    if (entry.kind === 'huntress' && actors.every((actor) => actor.flags.huntressUsed)) continue;
    const step = makeStep(state, entry, actors, { stepIndex: steps.length, packBlocked, packDouble });
    if (entry.kind === 'drunk') {
      step.noteOnly = true;
      step.optional = true;
    }
    steps.push(step);
  }
  return {
    steps,
    currentIndex: 0,
    actions: {},
    packTargets: [],
    alphaConvert: false,
    resolved: null,
    confirmed: false,
  };
}

export function validateTextForGhost(state: GameState, text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return 'Write a short message first.';
  if (trimmed.length > 140) return 'Keep the message under 140 characters.';
  const lower = trimmed.toLowerCase();
  for (const player of state.players) {
    const name = player.name.trim().toLowerCase();
    if (name.length >= 2 && lower.includes(name)) return `Do not include the name ${player.name}.`;
    if (name.length >= 2) {
      const initial = name.charAt(0);
      if (new RegExp(`(^|[^a-zก-๙])${initial}([^a-zก-๙]|$)`, 'i').test(trimmed)) {
        return 'Do not include a player initial.';
      }
    }
  }
  return null;
}

export function submitAction(state: GameState, actorId: string, action: Omit<NightAction, 'actorId'>): { ok: boolean; error?: string } {
  if (state.phase !== 'NIGHT' || !state.night) return { ok: false, error: 'It is not night.' };
  const step = currentStep(state.night);
  if (!step) return { ok: false, error: 'There is no active night step.' };
  if (!step.actorIds.includes(actorId)) return { ok: false, error: 'You are not awake for this step.' };
  const actor = playerById(state, actorId);
  if (!actor) return { ok: false, error: 'Unknown player.' };
  const existing = state.night.actions[actorId];
  if (existing && step.kind !== 'pack') return { ok: false, error: 'You already acted this step.' };
  if (existing && step.kind === 'pack' && actor.role !== 'alpha_wolf') return { ok: false, error: 'You already chose a target.' };

  const kind = step.kind;
  const legal = new Set(step.legalTargets);
  const payload: NightAction = { actorId, kind, targetId: null, targetIds: [], choice: action.choice, text: action.text };

  const validateTarget = (targetId: string | undefined | null) => {
    if (!targetId || !legal.has(targetId)) return false;
    return true;
  };

  const pickCount = step.meta?.pickCount ?? 1;
  const requestedIds = (action.targetIds?.filter(Boolean) as string[] | undefined) ?? (action.targetId ? [action.targetId] : []);
  const uniqueIds = [...new Set(requestedIds)];

  if (action.choice === 'skip') {
    state.night.actions[actorId] = { ...payload, choice: 'skip' };
    if (step.kind === 'pack' && step.actorIds.every((id) => state.night!.actions[id])) step.status = 'done';
    else if (step.kind !== 'pack') step.status = 'done';
    return { ok: true };
  }

  if (step.meta?.identify) {
    state.night.actions[actorId] = { ...payload, choice: 'identify' };
    if (step.actorIds.every((id) => state.night!.actions[id])) step.status = 'done';
    return { ok: true };
  }

  if (kind === 'witch' || kind === 'magician') {
    if (action.choice === 'heal') {
      if (kind === 'witch' && actor.flags.witchHealUsed) return { ok: false, error: 'The Witch has already used her heal.' };
      if (kind === 'magician' && actor.flags.magicianHealUsed) return { ok: false, error: 'The Magician has already used the heal.' };
      const healed = action.targetId ?? state.night.packTargets[0] ?? null;
      if (!healed) return { ok: false, error: 'There is no pack target to heal tonight.' };
      if (step.legalTargets.length > 0 && !legal.has(healed) && healed !== state.night.packTargets[0]) return { ok: false, error: 'Choose a legal heal target.' };
      state.night.actions[actorId] = { ...payload, choice: 'heal', targetId: healed };
      step.status = 'done';
      if (kind === 'witch') actor.flags.witchHealUsed = true;
      else actor.flags.magicianHealUsed = true;
      return { ok: true };
    }
    if (action.choice === 'kill') {
      if (kind === 'witch' && actor.flags.witchKillUsed) return { ok: false, error: 'The Witch has already used her kill.' };
      if (kind === 'magician' && actor.flags.magicianKillUsed) return { ok: false, error: 'The Magician has already used the kill.' };
      if (!validateTarget(action.targetId)) return { ok: false, error: 'Choose a living player.' };
      state.night.actions[actorId] = { ...payload, choice: 'kill', targetId: action.targetId };
      step.status = 'done';
      if (kind === 'witch') actor.flags.witchKillUsed = true;
      else actor.flags.magicianKillUsed = true;
      return { ok: true };
    }
    if (action.choice === 'both') {
      if (kind === 'witch' && actor.flags.witchHealUsed) return { ok: false, error: 'The Witch has already used her heal.' };
      if (kind === 'witch' && actor.flags.witchKillUsed) return { ok: false, error: 'The Witch has already used her kill.' };
      if (kind === 'magician' && actor.flags.magicianHealUsed) return { ok: false, error: 'The Magician has already used the heal.' };
      if (kind === 'magician' && actor.flags.magicianKillUsed) return { ok: false, error: 'The Magician has already used the kill.' };
      const healed = action.healTargetId ?? state.night.packTargets[0] ?? null;
      if (!healed) return { ok: false, error: 'There is no pack target to heal tonight.' };
      if (!validateTarget(action.targetId)) return { ok: false, error: 'Choose a living player.' };
      state.night.actions[actorId] = {
        ...payload,
        choice: 'both',
        targetId: action.targetId,
        healTargetId: healed,
      };
      step.status = 'done';
      if (kind === 'witch') {
        actor.flags.witchHealUsed = true;
        actor.flags.witchKillUsed = true;
      } else {
        actor.flags.magicianHealUsed = true;
        actor.flags.magicianKillUsed = true;
      }
      return { ok: true };
    }
    return { ok: false, error: 'Choose heal, kill or skip.' };
  }

  if (kind === 'troublemaker') {
    state.night.actions[actorId] = { ...payload, choice: 'use' };
    actor.flags.troublemakerUsed = true;
    step.status = 'done';
    return { ok: true };
  }

  if (kind === 'ghost') {
    const problem = validateTextForGhost(state, action.text ?? '');
    if (problem) return { ok: false, error: problem };
    state.night.actions[actorId] = { ...payload, text: action.text?.trim() };
    step.status = 'done';
    return { ok: true };
  }

  if (kind === 'drunk') {
    step.status = 'done';
    return { ok: true };
  }

  if (kind === 'pack') {
    if (uniqueIds.length > 0) {
      const maxTargets = step.meta?.packDouble ? 2 : 1;
      if (uniqueIds.length > maxTargets) return { ok: false, error: `Choose at most ${maxTargets} victim${maxTargets > 1 ? 's' : ''}.` };
      for (const id of uniqueIds) {
        if (!validateTarget(id)) return { ok: false, error: 'The pack cannot choose a pack member.' };
      }
    }
    const convert = action.choice === 'convert';
    if (convert && !(step.meta?.alphaCanConvert && actor.role === 'alpha_wolf')) {
      return { ok: false, error: 'The Alpha Wolf cannot convert tonight.' };
    }
    state.night.actions[actorId] = { ...payload, targetId: uniqueIds[0] ?? null, targetIds: uniqueIds, choice: convert ? 'convert' : undefined };
    if (step.actorIds.every((id) => state.night!.actions[id])) step.status = 'done';
    recomputePackTargets(state);
    return { ok: true };
  }

  if (pickCount === 2) {
    if (uniqueIds.length !== 2) return { ok: false, error: 'Choose two different players.' };
    for (const id of uniqueIds) {
      if (!legal.has(id)) return { ok: false, error: 'Choose legal living players.' };
    }
  } else if (kind !== 'amulet' && kind !== 'priest' && kind !== 'bodyguard' && kind !== 'old_hag' && kind !== 'cult_leader' && kind !== 'spellcaster' && kind !== 'huntress' && kind !== 'revealer' && kind !== 'doppelganger') {
    if (!validateTarget(action.targetId)) return { ok: false, error: 'Choose a legal living player.' };
  } else {
    if (!action.targetId) return { ok: false, error: 'Choose a living player or skip.' };
    if (!validateTarget(action.targetId)) return { ok: false, error: 'Choose a legal living player.' };
  }

  state.night.actions[actorId] = { ...payload, targetId: uniqueIds[0] ?? action.targetId ?? null, targetIds: uniqueIds };
  step.status = 'done';
  if (kind === 'bodyguard') actor.flags.bodyguardLastTarget = action.targetId ?? undefined;
  if (kind === 'priest') actor.flags.priestUsed = true;
  if (kind === 'pi') actor.flags.piUsed = true;
  if (kind === 'spellcaster' && action.targetId) {
    actor.flags.spellcasterUsedOn = [...(actor.flags.spellcasterUsedOn ?? []), action.targetId];
  }
  if (kind === 'hoodlum') actor.flags.hoodlumChoices = uniqueIds;
  if (kind === 'doppelganger') actor.flags.doppelTarget = action.targetId ?? undefined;
  if (kind === 'amulet' && action.targetId) {
    state.night.actions[actorId] = { ...payload, choice: 'pass', targetId: action.targetId };
  }
  if (kind === 'huntress') actor.flags.huntressUsed = true;
  return { ok: true };
}

export function recomputePackTargets(state: GameState): void {
  if (!state.night) return;
  const actions = Object.values(state.night.actions).filter((action) => action.kind === 'pack' && action.choice !== 'skip' && action.choice !== 'identify' && (action.targetId || action.targetIds?.length));
  const packStep = state.night.steps.find((step) => step.kind === 'pack');
  const maxTargets = packStep?.meta?.packDouble ? 2 : 1;
  const counts = new Map<string, number>();
  for (const action of actions) {
    for (const id of action.targetIds?.length ? action.targetIds : action.targetId ? [action.targetId] : []) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  state.night.packTargets = sorted.slice(0, maxTargets).map(([id]) => id);
  const alpha = state.players.find((player) => player.role === 'alpha_wolf' && player.alive);
  const alphaAction = alpha ? state.night.actions[alpha.id] : undefined;
  state.night.alphaConvert = Boolean(alphaAction?.choice === 'convert');
}

export function advanceNight(state: GameState): void {
  if (state.phase !== 'NIGHT' || !state.night) return;
  const step = currentStep(state.night);
  if (step && step.status === 'waiting') step.status = 'skipped';
  if (state.night.currentIndex < state.night.steps.length - 1) {
    state.night.currentIndex += 1;
    while (state.night.currentIndex < state.night.steps.length - 1) {
      const candidate = state.night.steps[state.night.currentIndex];
      if (candidate.status === 'done' || candidate.noteOnly) {
        state.night.currentIndex += 1;
      } else {
        break;
      }
    }
  } else {
    state.night.currentIndex = state.night.steps.length;
  }
  recomputePackTargets(state);
}

export function applyNightTransformationsOnSubmit(state: GameState): void {
  if (!state.night) return;
  const amuletStep = state.night.steps.find((step) => step.kind === 'amulet');
  if (amuletStep && state.amulet) {
    const action = state.night.actions[amuletStep.actorIds[0]];
    if (action?.choice === 'pass' && action.targetId) {
      const newHolder = playerById(state, action.targetId);
      if (newHolder && newHolder.alive) {
        state.amulet.holderId = newHolder.id;
        if (!state.amulet.previousHolders.includes(newHolder.id)) state.amulet.previousHolders.push(newHolder.id);
      }
    }
  }
}

export function drunkReveal(state: GameState): void {
  if (state.round !== 3) return;
  for (const player of state.players) {
    if (player.role !== 'drunk' || player.flags.drunkRevealed) continue;
    const options = availableRolesForDrunk(state);
    const picked = options[Math.floor(Math.random() * options.length)] ?? 'villager';
    player.role = picked;
    player.flags.drunkRevealed = true;
    state.log.push({ id: crypto.randomUUID(), at: Date.now(), type: 'role.drunk', detail: { playerId: player.id, role: picked } });
  }
}

export function ensurePackTargets(state: GameState): string[] {
  if (!state.night) return [];
  recomputePackTargets(state);
  return state.night.packTargets;
}



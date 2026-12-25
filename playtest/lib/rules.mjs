// Shared deterministic playstyle rules for the simulated participants.
// Every agent sees only its own public/private view; these helpers never read hidden roles.

export function alivePlayers(view) {
  return view.players.filter((p) => p.alive !== false).sort((a, b) => a.seatNo - b.seatNo);
}

export function lowestSeatAlive(view) {
  return alivePlayers(view)[0] ?? null;
}

export function nextAliveAfter(view, playerId) {
  const alive = alivePlayers(view);
  const index = alive.findIndex((p) => p.id === playerId);
  if (index === -1 || alive.length < 2) return null;
  return alive[(index + 1) % alive.length];
}

// Both wolves use the same public rule, so the pack lands on one victim without talking.
export function packTargetFor(view, taboo = new Set()) {
  const allies = new Set((view.allies || []).map((a) => a.id));
  allies.add(view.you.id);
  const candidates = alivePlayers(view).filter((p) => !allies.has(p.id) && !taboo.has(p.id));
  const pool = candidates.length > 0 ? candidates : alivePlayers(view).filter((p) => !allies.has(p.id));
  return pool[0] ?? null;
}

// Seer inspects living players in seat order, skipping themselves and anyone already inspected.
export function seerTargetFor(view, inspectedIds) {
  const candidates = alivePlayers(view).filter((p) => p.id !== view.you.id && !inspectedIds.has(p.id));
  const pool = candidates.length > 0 ? candidates : alivePlayers(view).filter((p) => p.id !== view.you.id);
  return pool[0] ?? null;
}

// Who is allowed to second: lowest-seat living player not involved in the nomination.
export function designatedSeconder(view) {
  const nomination = view.day?.nomination;
  if (!nomination) return null;
  const excluded = new Set([nomination.nominator.id, nomination.nominee.id]);
  return alivePlayers(view).find((p) => !excluded.has(p.id)) ?? null;
}

// Fallback nominator when the seer has no wolf read: lowest-seat living player.
export function designatedFallbackNominator(view) {
  return lowestSeatAlive(view);
}

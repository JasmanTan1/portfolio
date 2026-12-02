export const motives = {
  took: 'Hungry / took the food',
  hiding_own: 'Hiding their own mischief',
  covering: 'Covering for a friend',
  afraid: 'Afraid of being blamed',
  prank: 'A prank',
  revenge: 'Jealousy or revenge',
  family: 'Protecting family',
  mistaken: 'Not lying (honest mistake)',
};

export const methods = {
  climbed: 'Climbed up',
  jumped: 'Jumped up',
  squeezed: 'Squeezed through a small gap',
  tool: 'Used a tool or object (ladder, crate, string)',
  knocked: 'Knocked it down',
  carried: 'Carried it away',
  dragged: 'Dragged it',
  hid: 'Hid it nearby',
  window: 'Through the window',
  door: 'Through a door',
};

export function matchesAccusation({ who, why, how }, answer) {
  return who.length === answer.who.length &&
    answer.who.every(id => who.includes(id)) &&
    Object.keys(why).length === Object.keys(answer.why).length &&
    Object.entries(answer.why).every(([id, motive]) => why[id] === motive) &&
    answer.who.every(id => {
      const picks = how[id] ?? [];
      const { core, also = [] } = answer.how[id];
      return picks.length <= 2 && new Set(picks).size === picks.length &&
        picks.includes(core) && picks.every(pick => pick === core || also.includes(pick));
    });
}

export function scoreFor(record) {
  if (record.revealed) return 0;
  // The prototype saved only a tier count. Charge those hints the minimum cost.
  const spent = (record.nudges ?? []).reduce((total, nudge) => total + nudge.cost, (record.hints ?? 0) * 3);
  return Math.max(0, 100 - 25 * record.mistakes - spent);
}

export const rankFor = score => score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 50 ? 'B' : 'C';

export function survivingSignatures(solver, found) {
  return solver.signatures.filter(({ worlds }) =>
    worlds.some(clues => found.every(id => clues.includes(id))));
}

export const hasProof = (caseFile, found) => survivingSignatures(caseFile.solver, found).length === 1;

export const isLuckyGuess = (caseFile, record) => record.solved && !record.revealed &&
  !hasProof(caseFile, record.solvedFound ?? record.found);

export function caseScore(caseFile, record) {
  const score = scoreFor(record);
  return isLuckyGuess(caseFile, record) ? Math.min(49, score) : score;
}

const nudgeKey = text => text?.trim().replace(/\s+/g, ' ').toLowerCase();

function purchasedClueNudges(caseFile, record) {
  const nextIndex = new Map();
  return (record.nudges ?? []).filter(nudge => nudge.kind === 'clue').map(nudge => {
    // Older saves record purchases in order without an explicit tier index.
    const index = nudge.index ?? nextIndex.get(nudge.id) ?? 0;
    nextIndex.set(nudge.id, index + 1);
    const clue = caseFile.clues.find(clue => clue.id === nudge.id);
    return { id: nudge.id, index, savedText: nudge.text, text: clue?.nudges?.[index]?.text };
  });
}

export function nextNudge(caseFile, record) {
  if (record.revealed) return null;
  const { solver } = caseFile;
  const required = new Set(caseFile.requiredClues ?? solver.solutionPaths.flat());
  const found = record.found;
  const remaining = survivingSignatures(solver, found).length;
  const steps = caseFile.clues
    .filter(clue => required.has(clue.id) && !found.includes(clue.id))
    .map(clue => ({ clue, value: remaining - survivingSignatures(solver, [...found, clue.id]).length }));
  if (!caseFile.tutorial) steps.sort((a, b) => b.value - a.value || a.clue.hiddenness - b.clue.hiddenness);

  if (!record.solved || isLuckyGuess(caseFile, record)) {
    const nextIndex = new Map();
    const shown = new Set();
    for (const { id, index, savedText, text } of purchasedClueNudges(caseFile, record)) {
      nextIndex.set(id, index + 1);
      shown.add(nudgeKey(savedText));
      shown.add(nudgeKey(text));
    }
    for (const { clue } of steps) {
      const nudges = clue.nudges ?? [];
      for (let index = nextIndex.get(clue.id) ?? 0; index < nudges.length; index++) {
        const { text, cost } = nudges[index] ?? {};
        const key = nudgeKey(text);
        if (key && !shown.has(key) && Number.isFinite(cost) && cost > 0) {
          return { kind: 'clue', id: clue.id, index, text, cost };
        }
      }
    }
  }
  // After the paid ladder, keep the most specific directions available for free.
  for (const { clue } of steps) {
    const nudge = clue.nudges?.filter(nudge => nudgeKey(nudge?.text)).at(-1);
    if (nudge) return { kind: 'clue', id: clue.id, text: nudge.text, cost: 0 };
  }
  return null;
}

export function lastNudgeText(caseFile, record) {
  if (record.revealed) return;
  const latest = purchasedClueNudges(caseFile, record).at(-1);
  // Resolve saved hints against today's wording, including older saves.
  if (latest && !record.found.includes(latest.id) && nudgeKey(latest.text)) return latest.text;
}

export function openProgress(storage, key = 'critter.v9') {
  const data = { cases: {} };
  try {
    storage ??= globalThis.localStorage;
  } catch {
    // Storage can be unavailable in private or embedded contexts.
  }

  function refresh() {
    if (!storage) return;
    try {
      const saved = JSON.parse(storage.getItem(key));
      if (saved?.cases) Object.assign(data, saved);
    } catch {
      // Keep the current session playable.
    }
  }

  function update(change) {
    const write = () => {
      refresh();
      const result = change();
      try {
        storage?.setItem(key, JSON.stringify(data));
      } catch {
        // Keep playing from memory if subsequent reads would restore an older save.
        storage = null;
      }
      return result;
    };
    // Serialize read-modify-write across tabs when Web Locks is available.
    const locks = storage && globalThis.navigator?.locks;
    return locks ? locks.request(key, write) : Promise.resolve(write());
  }

  refresh();
  return {
    data,
    key,
    refresh,
    update,
    forCase(id) {
      const record = data.cases[id] ??= { found: [], mistakes: 0, solved: false };
      record.nudges ??= [];
      if (record.solved || record.revealed) record.solvedFound ??= [...record.found];
      return record;
    },
  };
}

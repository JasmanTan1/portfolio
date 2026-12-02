import { Diorama } from './engine/diorama.js';
import { NIGHT_START, NIGHT_END } from './engine/clues.js';
import {
  caseScore, hasProof, isLuckyGuess, lastNudgeText, matchesAccusation,
  methods, motives, nextNudge, openProgress, rankFor,
} from './engine/case-rules.js';
import { species } from './engine/kit.js';
import { crumbTrail } from './cases/crumb-trail.js';
import { blackberryJam, sunflowerSeeds, prizeStrawberry, appleRings } from './cases/new-cases.js';

const cases = [crumbTrail, blackberryJam, sunflowerSeeds, prizeStrawberry, appleRings];
const get = id => document.getElementById(id);
const canvas = get('room');
const panel = get('panel');
const notebook = get('notebook');
const notebookPanel = get('notebook-panel');
const clueToast = get('clue-toast');
const compactNotebook = matchMedia('(orientation: landscape) and (max-height: 479px)');
const replay = get('replay');
const progress = openProgress();
const coachSteps = [
  { title: 'Drag to turn', detail: 'Swipe sideways to see another side.' },
  { title: 'Tap to zoom', detail: 'Try the plate on the table to get a closer look.' },
  { title: 'Tap interesting details', detail: 'Tap details to find clues. Use the Notebook button to review them.', target: notebook },
  { title: 'Some things open', detail: 'Tap the bread bin to slide it open. Tap it again to close it.' },
];
const personalities = {
  badger: { tag: 'Homebody', line: 'Tea first, please.' },
  squirrel: { tag: 'Chatterbox', line: 'Oh! Tell me more.' },
  hedgehog: { tag: 'Cozy soul', line: 'Is it nap time?' },
  fox: { tag: 'Charming', line: 'Do tell.' },
  rabbit: { tag: 'Go-getter', line: 'I can help!' },
  mouse: { tag: 'Soft-spoken', line: 'Ahem. Down here.' },
};
const emptyNotebook = 'Tap something in the room to start collecting clues.';
const methodSummaries = {
  climbed: 'Climbed', jumped: 'Jumped', squeezed: 'Small gap', tool: 'Used a tool', knocked: 'Knocked down',
  carried: 'Carried', dragged: 'Dragged', hid: 'Hid nearby', window: 'Window', door: 'Door',
};

let caseFile;
let room;
let coachStep = 0;
let accusation;
let clueToastTimer;

const currentRecord = () => progress.forCase(caseFile.id);

async function updateCase(change) {
  const entry = caseFile;
  const result = await progress.update(() => change(progress.forCase(entry.id)));
  showFound();
  showCoach(coachStep);
  return result;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, text, action) {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function portrait(id) {
  const image = element('img', 'portrait');
  image.alt = '';
  image.src = `./img/art/${id}.webp`;
  image.draggable = false;
  return image;
}

function coverArt(entry) {
  const image = element('img', 'case-cover');
  image.src = `./img/art/case${entry.number}-cover.webp`;
  image.alt = '';
  image.draggable = false;
  return image;
}

function humanTime(minutes) {
  const hours = Math.floor(minutes / 60) % 24;
  return `${hours % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
}

function applyTime() {
  const minutes = Number(replay.value);
  room?.setTime(minutes);
  const label = humanTime(minutes);
  get('time-label').textContent = label;
  replay.setAttribute('aria-valuetext', label);
}

function showAngle(index) {
  const title = index === 0 ? 'Front view' : `View ${index + 1}`;
  get('view-label').textContent = title;
  get('view-label').setAttribute('aria-label', `View ${index + 1} of 8`);
  for (const [i, dot] of [...document.querySelector('.angles').children].entries()) {
    dot.classList.toggle('current', i === index);
  }
}

function showCoach(next) {
  coachStep = next;
  const step = coachSteps[next];
  const record = currentRecord();
  const coach = get('coach');
  coach.hidden = !step || !caseFile.tutorial || progress.data.coached || record.solved || record.revealed;
  notebook.classList.toggle('coach-target', !coach.hidden && step.target === notebook);
  if (coach.hidden) return;
  get('coach-step').textContent = `Tutorial · ${next + 1} of ${coachSteps.length}`;
  get('coach-title').textContent = step.title;
  get('coach-detail').textContent = step.detail;
}

function finishCoach() {
  showCoach(coachSteps.length);
  return progress.update(() => { progress.data.coached = true; });
}

function describe(entry) {
  const details = entry?.isClue ? entry : entry?.inspect;
  get('inspection').querySelector('.discovery-sparkle')?.remove();
  get('zoom-back').hidden = !details;
  get('inspection').hidden = !details;
  syncFullscreen();
  get('orbit').hidden = Boolean(details);
  if (!details) return;
  get('inspection-title').textContent = details.name;
  get('inspection-text').textContent = entry.isOpen ? details.openText : details.text;
  const discovered = entry.isClue && !currentRecord().found.includes(entry.id);
  if (discovered) {
    const caseId = caseFile.id;
    updateCase(record => {
      if (record.found.includes(entry.id)) return false;
      record.found.push(entry.id);
      return true;
    }).then(added => {
      if (!added || caseFile.id !== caseId) return;
      notifyClue(entry);
      if (canvas.dataset.focus === entry.id) document.querySelector('.inspection-mark').append(element('span', 'discovery-sparkle'));
    });
  }
  if (entry.panels?.length && coachStep === 3) finishCoach();
  else if (coachStep === 1) showCoach(2);
  else if (coachStep === 2 && (entry.isClue || entry.isOpen)) showCoach(3);
  return discovered;
}

function foundClues() {
  return currentRecord().found.map(id => caseFile.clues.find(clue => clue.id === id)).filter(Boolean);
}

function clearClueToast() {
  clearTimeout(clueToastTimer);
  clueToast.textContent = '';
}

function notifyClue(clue) {
  if (!notebookPanel.open) notebook.setAttribute('data-unread', '');
  clearTimeout(clueToastTimer);
  clueToast.textContent = `Clue found · ${clue.name}`;
  clueToastTimer = setTimeout(clearClueToast, 3500);
}

function showFound() {
  const record = currentRecord();
  get('clue-count').textContent = `${foundClues().length}/${caseFile.clues.length}`;
  get('score').textContent = `${caseScore(caseFile, record)}/100`;
  const closed = record.solved || record.revealed;
  get('hint').disabled = record.revealed || (closed && !isLuckyGuess(caseFile, record) && !nextNudge(caseFile, record));
  get('accuse').firstChild.textContent = closed ? 'View result ' : 'Accuse ';
}

function showNotebook(page = 0) {
  const found = foundClues().reverse();
  const perPage = compactNotebook.matches ? 2 : 4;
  const pages = Math.ceil(found.length / perPage);
  const notes = element('div', 'notebook-notes');
  for (const clue of found.slice(page * perPage, (page + 1) * perPage)) {
    const note = element('article', 'notebook-note');
    note.dataset.clue = clue.id;
    note.append(element('h3', '', clue.name), element('p', '', clue.text));
    notes.append(note);
  }
  if (!found.length) notes.append(element('p', 'readout', emptyNotebook));
  get('notebook-label').textContent = `${found.length}/${caseFile.clues.length} clues`;
  const body = get('notebook-body');
  body.replaceChildren(notes);
  if (pages > 1) {
    const controls = element('div', 'notebook-pages');
    const newer = button('button quiet', 'Newer', () => showNotebook(page - 1));
    const older = button('button quiet', 'Older', () => showNotebook(page + 1));
    newer.disabled = page === 0;
    older.disabled = page === pages - 1;
    controls.append(newer, element('span', '', `Page ${page + 1} of ${pages}`), older);
    body.append(controls);
  }
  body.scrollTop = 0;
  if (!notebookPanel.open) {
    notebookPanel.showModal();
    notebook.setAttribute('aria-expanded', 'true');
    notebook.removeAttribute('data-unread');
  }
  get('notebook-title').focus({ preventScroll: true });
}

function loadCase(entry) {
  caseFile = entry;
  accusation = null;
  clearClueToast();
  notebook.removeAttribute('data-unread');
  document.title = `${entry.title} · Critter Nightshift`;
  get('case-label').textContent = `Nightshift · Case ${entry.number}`;
  get('case-title').textContent = entry.title;
  get('location').textContent = entry.location;
  canvas.setAttribute('aria-label', `${entry.location} diorama. Drag or use arrow keys to turn. Tap an object to inspect it.`);
  get('goal').textContent = entry.goal;
  get('setup').textContent = entry.setup;
  replay.min = NIGHT_START;
  replay.max = NIGHT_END;
  replay.value = NIGHT_END;
  get('night').hidden = !entry.timeLayers;
  room?.load(entry.room, entry.clues, Number(replay.value));
  applyTime();
  showAngle(0);
  describe(null);
  const cast = get('cast');
  cast.style.setProperty('--cast-size', entry.animals.length);
  cast.replaceChildren(...entry.animals.map(animal => {
    const card = button(`button witness witness-${animal.id}`, '', () => showWitness(animal));
    const { tag, line } = personalities[animal.id];
    card.dataset.witness = animal.id;
    card.setAttribute('aria-haspopup', 'dialog');
    card.append(portrait(animal.id), element('strong', '', species[animal.id].name),
      element('span', 'witness-tag', tag), element('span', 'witness-line', `“${line}”`));
    return card;
  }));
  showFound();
  showCoach(0);
}

async function selectCase(entry) {
  await progress.update(() => {
    progress.data.current = entry.id;
    progress.forCase(entry.id).briefed = true;
  });
  if (entry !== caseFile) loadCase(entry);
  else showFound();
  showIntro(entry);
}

function openPanel(label, title, ...children) {
  get('panel-label').textContent = label;
  get('panel-title').textContent = title;
  get('panel-body').replaceChildren(...children);
  if (!panel.open) panel.showModal();
  get('panel-title').focus({ preventScroll: true });
}

function showWitness(animal) {
  const paw = element('div', `witness-preview witness-${animal.id}`);
  paw.append(portrait(animal.id));
  openPanel('Witness statement', species[animal.id].name,
    paw, element('blockquote', 'quotation', `“${animal.statement}”`),
    element('p', 'readout', species[animal.id].body));
}

function showIntro(entry) {
  const record = currentRecord();
  const story = element('div', 'case-hook');
  story.append(...entry.hook.map(line => element('p', 'readout', line)));
  const closed = record.solved || record.revealed;
  openPanel(`Case ${entry.number} · ${entry.location}`, entry.title, coverArt(entry), story,
    closed ? button('button primary full', 'View result', showResult)
      : button('button primary full', 'Investigate', () => panel.close()));
}

function showHints() {
  progress.refresh();
  renderHints(caseFile, currentRecord());
}

function renderHints(entry, record) {
  const next = nextNudge(entry, record);
  const latest = lastNudgeText(entry, record);
  const children = [];
  if (latest) children.push(element('p', 'readout', latest));
  if (next?.cost > 0) {
    const reveal = button('button primary full', `Reveal hint · −${next.cost} points`, async () => {
      reveal.disabled = true;
      await updateCase(saved => {
        if (entry !== caseFile || !panel.open || !reveal.isConnected || document.visibilityState !== 'visible') return;
        const offer = nextNudge(entry, saved);
        if (offer?.id !== next.id || offer.index !== next.index || offer.text !== next.text || offer.cost !== next.cost) {
          renderHints(entry, saved);
          return;
        }
        const nudges = [...saved.nudges, offer];
        // Show the purchased direction in this dialog before recording its cost.
        renderHints(entry, { ...saved, nudges });
        saved.nudges = nudges;
      });
      reveal.disabled = false;
    });
    children.push(reveal);
  } else if (!latest) {
    const fallback = hasProof(entry, record.found) ? 'You have everything you need. Try Accuse.' : 'No hint is available right now.';
    children.push(element('p', 'readout', next?.text ?? fallback));
  }
  openPanel(`Score · ${caseScore(entry, record)}/100`, 'Hint', ...children);
}

function showCases() {
  progress.refresh();
  const rows = cases.map(entry => {
    const option = button('button choice case-choice', '', () => selectCase(entry));
    const status = progress.data.cases[entry.id];
    option.append(coverArt(entry), element('span', '', `Case ${entry.number}`), element('strong', '', entry.title));
    const label = status?.revealed ? (status.solved ? 'Solved after reveal' : 'Answer revealed')
      : status?.solved ? `Rank ${rankFor(caseScore(entry, status))} · Solved` : entry === caseFile ? 'In progress' : '';
    if (label) option.append(element('small', 'case-state', label));
    return option;
  });
  openPanel('Case files', 'Choose a case', ...rows);
}

function pressed(node, selected) {
  node.setAttribute('aria-pressed', String(selected));
  return node;
}

function accusationSection(title, prompt, controls) {
  const section = element('section', 'accusation-section');
  section.append(element('h3', '', title), element('p', '', prompt), controls);
  return section;
}

function beginAccusation() {
  progress.refresh();
  const record = currentRecord();
  if (record.solved || record.revealed) {
    showResult();
    return;
  }
  if (!get('coach').hidden) finishCoach();
  retryAccusation();
}

function retryAccusation() {
  accusation ??= { who: [], why: {}, how: {} };
  showAccusation();
}

function showAccusation() {
  const { who, why, how } = accusation;
  const whoChoices = element('div', 'animal-choices');
  const whyChoices = element('div', 'animal-choices');
  const howChoices = element('div', 'animal-choices');
  for (const animal of caseFile.animals) {
    const { id } = animal;
    const { name } = species[id];
    const named = who.includes(id);
    const toggle = pressed(button('button choice', name, () => {
      if (named) {
        who.splice(who.indexOf(id), 1);
        delete how[id];
      } else {
        who.push(id);
      }
      showAccusation();
      panel.querySelector(`[data-who="${id}"]`).focus({ preventScroll: true });
    }), named);
    toggle.dataset.who = id;
    whoChoices.append(toggle);

    const motive = button('button choice', '', () => showMotive(animal));
    motive.dataset.whyAnimal = id;
    motive.append(element('strong', '', name),
      element('small', '', why[id] ? motives[why[id]] : 'Unmarked'));
    whyChoices.append(motive);

    if (!named) continue;
    const method = button('button choice', '', () => showMethods(animal));
    method.dataset.howAnimal = id;
    const picks = how[id] ?? [];
    method.append(element('strong', '', name),
      element('small', '', picks.length ? picks.map(pick => methodSummaries[pick]).join(' · ') : 'Pick methods'));
    if (picks.length) method.setAttribute('aria-label', `${name}, ${picks.map(pick => methods[pick]).join(', ')}`);
    howChoices.append(method);
  }
  const submit = button('button primary full', 'Submit accusation', checkAccusation);
  submit.disabled = !who.length || who.some(id => !how[id]?.length);
  openPanel('', 'Make an accusation',
    accusationSection('Who', 'Pick everyone who got up to mischief.', whoChoices),
    accusationSection('Why', 'Pick a motive for anyone you think lied.', whyChoices),
    accusationSection('How', who.length ? 'Pick one or two methods per animal.' : 'Pick an animal in Who to choose their methods.', howChoices),
    submit);
}

function showMotive(animal) {
  const { id, statement } = animal;
  const choices = element('div', 'card-grid');
  const count = [3, 4, 5, 6, 8][Math.min(caseFile.number, 5) - 1];
  for (const [motive, label] of Object.entries(motives).slice(0, count)) {
    const choice = pressed(button('button choice', label, () => {
      accusation.why[id] = motive;
      returnToAccusation('why', id);
    }), accusation.why[id] === motive);
    choice.dataset.motive = motive;
    choices.append(choice);
  }
  const controls = element('div', 'panel-actions');
  controls.append(button('button quiet', 'Back', () => returnToAccusation('why', id)));
  if (accusation.why[id]) controls.append(button('button quiet', 'Leave unmarked', () => {
    delete accusation.why[id];
    returnToAccusation('why', id);
  }));
  openPanel('Why', `Why did ${species[id].name} lie?`,
    element('blockquote', 'quotation', `“${statement}”`), choices, controls);
}

function showMethods({ id }, active) {
  const picks = accusation.how[id] ??= [];
  const choices = element('div', 'card-grid');
  const count = [4, 5, 8, 8, 10][Math.min(caseFile.number, 5) - 1];
  for (const [method, label] of Object.entries(methods).slice(0, count)) {
    const selected = picks.includes(method);
    const choice = pressed(button('button choice', label, () => {
      if (selected) picks.splice(picks.indexOf(method), 1);
      else if (picks.length < 2) picks.push(method);
      showMethods({ id }, method);
    }), selected);
    choice.dataset.method = method;
    choice.disabled = !selected && picks.length === 2;
    choices.append(choice);
  }
  openPanel('How', `How did ${species[id].name} do it?`,
    element('p', 'readout', 'Pick one or two methods.'),
    choices, button('button primary full', 'Done', () => returnToAccusation('how', id)));
  if (active) panel.querySelector(`[data-method="${active}"]`).focus({ preventScroll: true });
}

function returnToAccusation(group, id) {
  showAccusation();
  panel.querySelector(`[data-${group}-animal="${id}"]`).focus({ preventScroll: true });
}

async function checkAccusation(event) {
  event.currentTarget.disabled = true;
  const entry = caseFile;
  const correct = matchesAccusation(accusation, entry.answer);
  const showSavedResult = await updateCase(record => {
    if (record.solved && !record.revealed && !isLuckyGuess(entry, record)) return true;
    if (correct) {
      if (!record.revealed && (!record.solved || hasProof(entry, record.found))) {
        record.solvedFound = [...record.found];
      }
      record.solved = true;
      if (entry.tutorial) progress.data.coached = true;
      return true;
    }
    if (!record.revealed) record.mistakes++;
    return false;
  });
  if (entry !== caseFile) return;
  if (showSavedResult) {
    showResult();
    return;
  }
  const record = currentRecord();
  if (record.revealed || record.solved) {
    openPanel('', 'Not quite',
      button('button primary full', 'Try again', showAccusation),
      button('button quiet full', record.revealed ? 'View answer' : 'View result', showResult));
    return;
  }
  openPanel('', 'Not quite',
    button('button primary full', 'Get a hint', showHints),
    button('button quiet full', 'Give up', giveUp),
    button('button quiet full', 'Try again', showAccusation));
}

async function giveUp() {
  const entry = caseFile;
  await updateCase(record => {
    if (record.solved || record.revealed) return;
    record.revealed = true;
    record.solvedFound = [...record.found];
  });
  if (entry === caseFile) showResult();
}

function showResult() {
  const record = currentRecord();
  const score = caseScore(caseFile, record);
  const lucky = isLuckyGuess(caseFile, record);
  const found = lucky ? record.found : record.solvedFound ?? record.found;
  const culprit = Object.keys(caseFile.answer.why).find(id => caseFile.answer.why[id] === 'took');
  const profile = element('div', `witness-preview witness-${culprit}`);
  profile.append(portrait(culprit));
  const result = element('div', 'result');
  result.append(profile);
  if (record.revealed) {
    result.append(element('strong', 'stats', '0/100 points'));
  } else {
    const rank = rankFor(score);
    const badge = element('div', 'rank');
    badge.dataset.rank = rank;
    badge.append(element('span', '', 'Rank'), element('strong', '', rank));
    const stats = element('div', 'stats');
    stats.append(element('strong', '', `${score}/100 points`),
      element('span', '', `You found ${found.length}/${caseFile.clues.length} clues.`));
    result.append(stats, badge);
  }
  const story = element('div', 'reveal-story');
  const controls = element('div', 'panel-actions');
  if (lucky) {
    const ready = hasProof(caseFile, found);
    story.append(element('p', 'readout', ready
      ? 'Your notebook has enough evidence. Accuse again to earn your score.'
      : 'You got it right! Look for more clues, then accuse again to earn your score.'));
    controls.append(button('button primary', ready ? 'Accuse again' : 'Keep investigating',
      ready ? retryAccusation : () => panel.close()));
    controls.append(button('button quiet', 'Case picker', showCases));
    openPanel('Solved', 'Lucky guess - can you prove it?', result, story, controls);
    return;
  }
  story.append(...caseFile.reveal.map(line => element('p', 'readout', line)));
  const missed = caseFile.clues.find(clue => !found.includes(clue.id));
  if (missed) {
    const where = missed.missed ? ` ${missed.missed}` : '';
    story.append(element('p', 'missed-clue', `Missed “${missed.name}”${where}.`));
  }
  if (record.revealed) controls.append(button('button quiet', 'Practice accusation', () => {
    accusation = { who: [], why: {}, how: {} };
    showAccusation();
  }));
  controls.append(button('button primary', 'Case picker', showCases));
  const label = record.revealed ? (record.solved ? 'Solved after reveal' : 'Answer revealed') : 'Case closed';
  openPanel(label, caseFile.resultTitle, result, story, controls);
}

const angles = document.querySelector('.angles');
for (let i = 0; i < 8; i++) angles.append(element('i'));

try {
  room = new Diorama(canvas, {
    turn(index) {
      showAngle(index);
      if (coachStep === 0) showCoach(1);
    },
    inspect: describe,
  }, get('clue-glows'));
} catch {
  get('graphics-error').hidden = false;
  get('orbit').hidden = true;
}

get('open-cases').addEventListener('click', showCases);
const fullscreen = get('fullscreen');
function syncFullscreen() {
  const active = document.fullscreenElement === document.documentElement;
  fullscreen.hidden = !document.fullscreenEnabled || !get('inspection').hidden;
  fullscreen.setAttribute('aria-pressed', String(active));
  fullscreen.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Play fullscreen');
  fullscreen.title = active ? 'Exit fullscreen' : 'Play fullscreen';
}
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen();
      if (document.fullscreenElement === document.documentElement) await screen.orientation?.lock?.('landscape');
    }
  } catch {
    // The browser can decline fullscreen or rotation.
  }
});
document.addEventListener('fullscreenchange', syncFullscreen);
get('turn-left').addEventListener('click', () => room?.turn(-1));
get('turn-right').addEventListener('click', () => room?.turn(1));
get('zoom-back').addEventListener('click', () => room?.focusOn(null));
get('coach-skip').addEventListener('click', finishCoach);
notebook.addEventListener('click', () => showNotebook());
notebookPanel.addEventListener('close', () => {
  if (!notebookPanel.open) notebook.setAttribute('aria-expanded', 'false');
});
compactNotebook.addEventListener('change', () => {
  if (notebookPanel.open) showNotebook();
});
get('hint').addEventListener('click', showHints);
get('accuse').addEventListener('click', beginAccusation);
replay.addEventListener('input', applyTime);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !panel.open && !notebookPanel.open) room?.focusOn(null);
});
window.addEventListener('storage', event => {
  if (event.key !== progress.key) return;
  progress.refresh();
  showFound();
  showCoach(coachStep);
});

loadCase(cases.find(entry => entry.id === progress.data.current) ?? cases[0]);
const record = currentRecord();
if (record.solved || record.revealed) showResult();
else if (!record.briefed) selectCase(caseFile);

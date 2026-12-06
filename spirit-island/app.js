import { data } from './data.js'
import { adversaryLoss, escalationReminder, guideSteps, lowerDifficultyPercent, migrateSetup, resolveDifficulty,
  schemaVersion, scoreBreakdown, selectGame, setSecondSlot, thematicDifficulty } from './logic.js'

const icons = {
  Setup: '<path d="M4 6h10M18 6h2M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="16" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  Guide: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8"/>',
  Score: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
}
const svg = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>'
const tabs = ['Setup', 'Guide', 'Score']
const expansions = [
  { id: 'core', name: 'Core' },
  ...data.setup.expansions.map(({ id, name }) => ({ id, name: id === 'horizons' ? 'Horizons' : name })),
]
const unknownTag = 'Not in the rulebooks - check your card'
const checkCard = 'Check your card'
const main = document.querySelector('main')
const nav = document.querySelector('nav')
const dialog = document.querySelector('dialog')
const toast = document.querySelector('.toast')
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])
const cap = value => '<span class="cap">' + escape(value) + '</span>'
const shortName = entry => entry.shortName ?? entry.name
const difficultyText = value => value === null ? '?' : Number.isInteger(value) ? String(value) : value.toFixed(2)

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('si.' + key)) ?? fallback
  } catch {
    return fallback
  }
}

function store(key, value) {
  try {
    localStorage.setItem('si.' + key, JSON.stringify(value))
  } catch {
    toast.textContent = 'Browser storage is unavailable. Changes are kept for this session.'
    toast.hidden = false
  }
}

const savedVersion = read('schemaVersion', 0)
const upgrading = savedVersion !== schemaVersion
let setup = migrateSetup(savedVersion, read('setup', null))
const defaultScore = { win: true, cards: 0, dahan: 0, blight: 0 }
let score = upgrading ? { ...defaultScore } : { ...defaultScore, ...read('score', {}) }
let pyres = upgrading ? 0 : read('pyres', 0)
const overrides = upgrading ? {} : read('overrides', {})
let checks = upgrading ? {} : read('checks', {})
let view = upgrading ? 'Setup' : read('view', 'Setup')
if (!tabs.includes(view)) view = 'Setup'
let guideGroup = 'Island'
let sheet
let sheetTrigger

if (upgrading) {
  store('setup', setup)
  store('score', score)
  store('pyres', pyres)
  store('overrides', overrides)
  store('checks', checks)
  store('view', view)
  store('schemaVersion', schemaVersion)
}

function selector(action, value) {
  return 'data-action="' + action + '" data-value="' + escape(value) + '"'
}

function button(action, value, content, attributes = '') {
  return '<button type="button" ' + selector(action, value) + ' ' + attributes + '>' + content + '</button>'
}

function iconButton(icon, action, value, label) {
  const dialogHint = icon === 'info' ? ' aria-haspopup="dialog"' : ''
  return button(action, value, svg(icon), 'class="icon-btn" aria-label="' + escape(label) + '"' + dialogHint)
}

function segmented(action, items, active) {
  return '<div class="seg">' + items.map(({ id, name, detail }) => button(action, id,
    '<span class="seg-label">' + escape(name) + '</span>' + (detail ? '<em>' + escape(detail) + '</em>' : ''),
    'aria-pressed="' + (id === active) + '"')).join('') + '</div>'
}

function stepper(key, value, min, max, label, display = value) {
  const step = (change, char, disabled, verb) => button('step', key + ':' + change, char,
    'aria-label="' + escape(verb + ' ' + label) + '"' + (disabled ? ' disabled' : ''))
  return '<div class="stepper">' + step(-1, '−', value <= min, 'Decrease')
    + '<b>' + escape(display) + '</b>' + step(1, '+', value >= max, 'Increase') + '</div>'
}

function row(label, control, standalone = true, detail = '') {
  return '<div class="row' + (standalone ? ' card' : '') + '"><span>' + escape(label)
    + (detail ? ' ' + cap(detail) : '') + '</span>' + control + '</div>'
}

function picker(key, name, detail, title = name) {
  return button('picker', key, '<div><b>' + escape(name) + '</b>' + cap(detail) + '</div>' + svg('down'),
    'class="picker" aria-label="' + escape(title + ', ' + detail) + '" aria-haspopup="dialog"')
}

function switches(key, label, on) {
  return '<button type="button" ' + selector('toggle', key) + ' class="row card toggle" role="switch" aria-checked="'
    + on + '"><span>' + escape(label) + '</span><i class="switch' + (on ? ' on' : '') + '"></i></button>'
}

function hero(label, value, details = '', kind = '') {
  return '<div class="hero ' + kind + '">' + cap(label) + '<div class="big">' + escape(value) + '</div>' + details + '</div>'
}

function catalog() {
  const available = entry => !entry.productId || setup.expansions.includes(entry.productId)
  return {
    adversaries: data.adversaries.filter(available),
    scenarios: data.scenarios.filter(available),
  }
}

function updateSetup(changes) {
  const next = { ...setup, ...changes }
  if (JSON.stringify(next) === JSON.stringify(setup)) return
  setup = next
  const available = catalog()
  setup.adversaries = setup.adversaries.map(item => {
    const entry = available.adversaries.find(candidate => candidate.id === item.id)
    return entry ? { id: item.id, level: Math.min(item.level, entry.levels.length - 1) } : { id: '', level: 0 }
  })
  if (!setup.adversaries[0].id && setup.adversaries[1]?.id) {
    setup.adversaries = [setup.adversaries[1], { id: '', level: 0 }]
  }
  if (!setup.adversaries[1]?.id) setup.lead = 0
  setup.scenarios = setup.scenarios.map(id => available.scenarios.some(entry => entry.id === id) ? id : '')
  if (!setup.scenarios[0] && setup.scenarios[1]) setup.scenarios = [setup.scenarios[1], '']
  if (!setup.adversaries.some(item => item.id === 'lantern-synod')) setup.noIncarna = false
  store('setup', setup)
  resetChecks()
}

function resetChecks() {
  checks = {}
  guideGroup = 'Island'
  store('checks', checks)
}

function updateSelection(slot, item) {
  updateSetup({ adversaries: setup.adversaries.map((selected, index) => index === slot ? item : selected) })
}

function selectionSummary(game) {
  const enemies = game.selections.map(({ entry, level }) => shortName(entry) + ' ' + level).join(' + ')
  const scenarios = game.scenarios.map(({ entry }) => entry.name).join(' + ')
  return [setup.players + (setup.players === 1 ? ' player' : ' players'), enemies || 'No adversary', scenarios || 'No scenario'].join(' · ')
}

function expansionChips() {
  return expansions.map(({ id, name }) => {
    const on = setup.expansions.includes(id)
    return button('expansion', id, '<i aria-hidden="true"></i>' + escape(name),
      'class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '"' + (id === 'core' ? ' disabled' : ''))
  }).join('')
}

function difficultyFields(game) {
  const fields = game.selections.map(item => ({
    ...item.difficulty, title: shortName(item.entry) + ' · Level ' + item.level, key: item.key + ':difficulty', max: 15,
  }))
  for (const { entry, difficulty } of game.scenarios) fields.push({
    ...difficulty, title: entry.name, key: entry.id + ':difficulty',
    min: entry.difficulty?.min ?? -2, max: entry.difficulty?.max ?? 15,
    adjustable: Number.isFinite(entry.difficulty?.min) || difficulty.adjustable,
  })
  return fields.filter(field => field.unverified || field.adjustable || Object.hasOwn(overrides, field.key))
}

function setupView(game) {
  const rivals = setup.adversaries.map(({ id, level }, slot) => {
    const item = game.selections.find(({ entry }) => entry.id === id)
    const label = slot === 0 ? 'Adversary' : '2nd adversary'
    const name = item ? shortName(item.entry) : slot === 0 ? 'No adversary' : 'None'
    const detail = item ? [item.entry.tag, 'Difficulty ' + difficultyText(item.difficulty.value)].filter(Boolean).join(' · ') : label
    const title = item ? item.entry.name + ', ' + label : name
    return '<div class="h">' + picker('adversaries:' + slot, name, detail, title)
      + (item ? iconButton('info', 'adversary-card', id, 'View ' + item.entry.name + ' card') : '')
      + (item ? stepper('level' + slot, level, 0, item.entry.levels.length - 1, label + ' level', 'Lv ' + level) : '') + '</div>'
  })
  const leads = game.selections.length === 2 ? '<div class="h leads">' + cap('Leads')
    + segmented('leads', game.selections.map(({ entry }, id) => ({ id, name: shortName(entry) })), setup.lead) + '</div>' : ''
  const scenarios = setup.scenarios.map((id, slot) => {
    const item = game.scenarios.find(({ entry }) => entry.id === id)
    const detail = [slot === 0 ? 'Scenario' : '2nd scenario', item?.entry.tag, item && difficultyText(item.difficulty.value)]
      .filter(Boolean).join(' · ')
    return '<div class="h">' + picker('scenarios:' + slot, item?.entry.name ?? 'No scenario', detail)
      + (item ? iconButton('info', 'scenario-card', id, 'View ' + item.entry.name + ' card') : '') + '</div>'
  })
  const [higher, lower] = game.selections.map(item => item.difficulty.value).sort((a, b) => b - a)
  const formatted = [higher !== undefined ? difficultyText(higher) : '0']
  if (lower !== undefined) formatted.push('+ ' + lowerDifficultyPercent + '% of ' + difficultyText(lower))
  for (const { difficulty } of game.scenarios) {
    const value = difficultyText(difficulty.value)
    formatted.push(value.startsWith('-') ? '− ' + value.slice(1) : '+ ' + value)
  }
  if (setup.thematic) formatted.push('+ ' + thematicDifficulty(true, setup.expansions.includes('branch-and-claw')) + ' thematic')
  const fields = difficultyFields(game)
  const needsPanel = fields.some(field => field.unverified)
  const synod = game.selections.some(item => item.entry.id === 'lantern-synod' && item.level >= 3)
  const options = (fields.length || synod) ? '<div class="hero-options">'
    + (needsPanel ? '<small>' + unknownTag + '</small>' : '')
    + (fields.length ? button('difficulty', '', 'Edit difficulty', 'class="text-btn"') : '')
    + (synod ? button('synod', '', setup.noIncarna ? 'No Incarna · +1' : 'Incarna',
      'class="text-btn" aria-label="Edit Lantern Synod Incarna adjustment"') : '') + '</div>' : ''
  return row('Players', stepper('players', setup.players, 1, 6, 'players'))
    + '<section class="full-expansions" aria-label="Expansions">' + cap('Expansions')
    + '<div class="chips">' + expansionChips() + '</div></section>'
    + '<div class="card opponents">' + rivals.join('') + leads + secondSlotButton('adversaries', 'adversary') + '</div>'
    + '<div class="card opponents">' + scenarios.join('') + secondSlotButton('scenarios', 'scenario') + '</div>'
    + switches('thematic', 'Thematic map', setup.thematic)
    + '<div class="grow"></div>'
    + hero('Difficulty', difficultyText(game.difficulty), cap(formatted.join(' ')) + options)
    + button('new-game', '', 'New game', 'class="text-btn new-game" aria-haspopup="dialog"')
}

function secondSlotButton(group, label) {
  const enabled = setup[group].length === 2
  return button('second-slot', group, enabled ? 'Remove second ' + label : '+ Second ' + label,
    'class="text-btn second-slot"')
}

function guideRow(step) {
  const checked = !!checks[step.id]
  return '<div class="guide-row">'
    + button('check', step.id, '<i aria-hidden="true"></i><span><b>' + escape(step.title) + '</b>'
      + cap(step.detail) + (step.unverified ? '<small>' + checkCard + '</small>' : '') + '</span>',
    'class="step' + (checked ? ' done' : '') + '" role="checkbox" aria-checked="' + checked + '"')
    + (step.edit ? button('guide-edit', step.edit, checked || !step.unverified ? 'Edit' : 'Enter',
      'class="text-btn guide-edit" aria-label="' + escape('Edit ' + step.title) + '"') : '') + '</div>'
}

function guideView(game) {
  const guide = guideSteps(setup, game, overrides)
  const support = game.selections.find(item => item.role === 'supporting')
  const reminder = escalationReminder(support, overrides)
  const stage = reminder ? '<div class="warn"><span class="tag">III</span><div><b>'
    + escape('Stage III: ' + shortName(support.entry) + ' escalates too') + '</b>'
    + cap(reminder.name + ': ' + reminder.detail + ' On every Stage III card.'
      + (reminder.bothStages ? ' Also applies at Stage II.' : ''))
    + (reminder.unknown ? '<small>' + checkCard + '</small>' : '')
    + (reminder.editable ? button('guide-edit', reminder.key, reminder.unknown ? 'Enter' : 'Edit', 'class="text-btn"') : '')
    + '</div></div>' : ''
  const steps = guide[guideGroup]
  main.innerHTML = '<div class="sum">' + escape(selectionSummary(game)) + '</div>'
    + segmented('guide-group', Object.entries(guide).map(([id, steps]) => ({
      id, name: id, detail: steps.filter(step => checks[step.id]).length + '/' + steps.length,
    })), guideGroup)
    + stage + '<div class="guide-list card list">'
    + (steps.map(guideRow).join('') || '<div class="empty">No adversary or scenario steps for this setup.</div>') + '</div>'
}

function scoreLine(difficulty, input, result) {
  return cap(result.total + ' = ⌊' + result.multiplier + '×' + difficultyText(difficulty)
    + (result.bonus ? ' + ' + result.bonus : '') + ' + '
    + (result.cardRate === 1 ? input.cards : result.cardRate + '×' + input.cards)
    + ' + ' + result.dahanPoints + ' − ' + result.blightPoints + '⌋')
}

function scoreView(game) {
  const input = { ...score, players: setup.players }
  const result = scoreBreakdown(game.difficulty, input)
  const breakdown = !result
    ? button('difficulty', '', 'Enter missing difficulty', 'class="text-btn"')
    : scoreLine(game.difficulty, input, result)
      + cap('Dahan and Blight points use whole groups of ' + setup.players + '.')
      + (difficultyFields(game).some(field => field.unverified) ? '<small>' + unknownTag + '</small>' : '')
  return '<div class="sum">' + escape(selectionSummary(game)) + '</div>'
    + segmented('outcome', [{ id: true, name: 'Win' }, { id: false, name: 'Loss' }], score.win)
    + '<div class="card list score-inputs">'
    + row('Invader cards', stepper('cards', score.cards, 0, 12, 'Invader cards'), false, score.win ? 'left in deck' : 'not in deck')
    + row('Dahan', stepper('dahan', score.dahan, 0, 99, 'Dahan'), false, 'living')
    + row('Blight', stepper('blight', score.blight, 0, 99, 'Blight'), false, 'on the island')
    + '</div><div class="grow"></div>'
    + hero('Score', String(result?.total ?? '?'), '<div class="breakdown">' + breakdown + '</div>', 'score-hero')
}

function render() {
  const focused = document.activeElement
  const action = focused?.dataset.action
  const value = focused?.dataset.value
  document.body.dataset.tab = view
  main.setAttribute('aria-label', view)
  const game = selectGame(setup, catalog(), overrides)
  if (view === 'Guide') guideView(game)
  else {
    const renderView = { Setup: setupView, Score: scoreView }[view]
    main.innerHTML = renderView(game)
  }
  nav.innerHTML = tabs.map(tab => button('tab', tab, svg(tab) + tab,
    tab === view ? 'aria-current="page"' : '')).join('')
  if (!dialog.open && action) {
    const target = [...document.querySelectorAll('main [data-action], nav [data-action]')]
      .find(node => node.dataset.action === action && node.dataset.value === value)
    if (target?.disabled) target.parentElement.querySelector('button:not(:disabled)')?.focus()
    else target?.focus({ preventScroll: true })
  }
}

function showSheet(title, contents, fullHeight = false) {
  if (!dialog.open) sheetTrigger = { ...document.activeElement?.dataset }
  dialog.classList.toggle('rule-sheet', fullHeight)
  dialog.innerHTML = '<div class="sheet-head"><h2 id="sheet-title">' + escape(title) + '</h2>'
    + iconButton('close', 'close-sheet', '', 'Close') + '</div><div class="sheet-body">' + contents + '</div>'
  if (!dialog.open) dialog.showModal()
}

function openPicker(key) {
  const [group, slotText] = key.split(':')
  const slot = Number(slotText)
  sheet = { type: 'picker', group, slot }
  const isScenario = group === 'scenarios'
  const selected = setup[group].map(item => isScenario ? item : item.id)
  const entries = catalog()[group].filter(entry => entry.id !== selected[1 - slot])
  const label = isScenario ? 'scenario' : 'adversary'
  const items = [{ id: '', name: 'No ' + label }, ...entries].map(entry => {
    const provisional = isScenario ? entry.provisionalDifficulty : entry.levels?.[0]?.provisionalDifficulty
    const overridden = Object.hasOwn(overrides, entry.id + (isScenario ? ':difficulty' : ':0:difficulty'))
    const detail = [entry.tag, provisional != null && !overridden ? unknownTag : ''].filter(Boolean).join(' · ')
    const active = entry.id === selected[slot]
    return button('pick', entry.id, '<span><b>' + escape(entry.name) + '</b>'
      + (detail ? cap(detail) : '') + '</span>' + (active ? '<i aria-hidden="true">✓</i>' : ''),
      'class="sheet-choice" aria-pressed="' + active + '"')
  }).join('')
  showSheet('Choose ' + (slot === 1 ? 'a second ' : isScenario ? 'a ' : 'an ') + label,
    '<div class="list card">' + items + '</div>')
}

function ruleList(values, fallback) {
  if (!values?.length) return '<p>' + escape(values ? 'None' : fallback) + '</p>'
  return '<ul>' + values.map(value => '<li>' + escape(value) + '</li>').join('') + '</ul>'
}

function ruleBlock(title, content) {
  return '<section class="rule-block"><h3>' + title + '</h3>' + content + '</section>'
}

function houseNotice(entry) {
  return entry.tag === 'House' ? '<p class="house-notice">House rules: made for this table, not official.</p>' : ''
}

function cardRating(record, key, adjustment = 0) {
  const rating = resolveDifficulty(record, overrides[key])
  const value = rating.value === null ? null : rating.value + adjustment
  return 'Difficulty ' + difficultyText(value)
    + (rating.unverified ? '<small>' + unknownTag + '</small>' : '')
    + (rating.unverified || rating.adjustable || Object.hasOwn(overrides, key)
      ? button('card-difficulty', key, 'Edit difficulty', 'class="text-btn"') : '')
}

function openAdversaryCard(id) {
  const { selections } = selectGame(setup, catalog(), overrides)
  const item = selections.find(({ entry }) => entry.id === id)
  const { entry, level } = item
  const loss = adversaryLoss(entry, setup.players, {
    level, otherLevel: selections.find(selected => selected !== item)?.level ?? null,
  })
  const lossText = overrides[id + ':loss'] ?? loss.text
  const counter = loss.limit === undefined ? '' : '<div class="pyre-counter">'
    + '<strong aria-live="polite" data-pyre-limit="' + loss.limit + '">Pyres ' + pyres + ' / ' + loss.limit + '</strong>'
    + '<div class="stepper">' + button('step', 'pyres:-1', '−', 'aria-label="Decrease Pyres"' + (pyres === 0 ? ' disabled' : ''))
    + button('step', 'pyres:1', '+', 'aria-label="Increase Pyres"') + '</div></div>'
  const escalation = escalationReminder(item, overrides)
  const terms = entry.terms?.map(term => '<dt>' + escape(term.name) + '</dt><dd>' + escape(term.definition) + '</dd>').join('')
  const levels = entry.levels.map(record => {
    const key = id + ':' + record.level
    const inPlay = record.level <= level
    const label = record.level === 0 ? 'Base level' : 'Level ' + record.level
    const fear = overrides[key + ':fear'] ?? record.fear_cards_by_terror_level
    const adjustment = id === 'lantern-synod' && record.level >= 3 && setup.noIncarna ? 1 : 0
    const setupChanges = overrides[key + ':setup'] ? [overrides[key + ':setup']] : record.setup_changes
    const deckChanges = overrides[key + ':deck'] ? [overrides[key + ':deck']] : record.invader_deck_changes
    const summary = overrides[key + ':rule'] ?? record.summary ?? 'Check your card for this effect.'
    return '<section class="rule-level ' + (inPlay ? 'in-play' : 'out-of-play') + '">'
      + '<p class="cap level-status">' + label + (inPlay ? ' · In play' : '') + '</p>'
      + (record.name ? '<h4>' + escape(record.name) + '</h4>' : '')
      + '<div class="level-meta"><div>' + cardRating(record, key + ':difficulty', adjustment) + '</div>'
      + '<span>Fear cards ' + (fear ? escape(fear.join('/')) : '· ' + checkCard) + '</span></div>'
      + '<p>' + escape(summary) + '</p><h5>Setup changes</h5>' + ruleList(setupChanges, 'Check your card for setup changes.')
      + (deckChanges?.length || deckChanges === null
        ? '<h5>Invader deck</h5>' + ruleList(deckChanges, 'Check your card for deck changes.') : '') + '</section>'
  }).join('')
  sheet = { type: 'adversary-card' }
  showSheet(entry.name, houseNotice(entry)
    + ruleBlock('Loss condition', '<p>' + escape(lossText) + '</p>' + counter)
    + ruleBlock('Escalation', '<p><strong>' + escape(escalation.name) + '</strong></p><p>'
      + escape(escalation.detail) + '</p>')
    + (terms ? ruleBlock('Terms', '<dl>' + terms + '</dl>') : '')
    + ruleBlock('Levels', '<div class="rule-levels">' + levels + '</div>'), true)
}

function openScenarioCard(id) {
  const entry = catalog().scenarios.find(scenario => scenario.id === id)
  const setupChanges = overrides[id + ':setup'] ? [overrides[id + ':setup']] : entry.setup_changes
  sheet = { type: 'scenario-card' }
  showSheet(entry.name, houseNotice(entry)
    + '<div class="scenario-rating">' + cardRating(entry, id + ':difficulty') + '</div>'
    + ruleBlock('Setup changes', ruleList(setupChanges, 'Check your card for setup changes.'))
    + ruleBlock('Rules', (entry.summary ? '<p>' + escape(entry.summary) + '</p>' : '')
      + ruleList(entry.rule_changes, 'Check your card for the scenario rules.'))
    + (entry.coverage === 'partial' ? '<p class="sheet-note">Check your card for the full rules.</p>' : ''), true)
}

function showDifficultyEditor(fields = difficultyFields(selectGame(setup, catalog(), overrides))) {
  if (!fields.length) return
  sheet = { type: 'difficulty', fields }
  const content = fields.map(field => '<label class="editor-label">' + escape(field.title)
    + (field.unverified ? '<small>' + unknownTag + '</small>' : '')
    + '<input class="field" type="number" name="' + escape(field.key) + '" min="' + (field.min ?? 0)
    + '" max="' + field.max + '" placeholder="Enter difficulty" value="' + escape(field.value) + '"></label>').join('')
  showSheet('Edit difficulty', '<form id="sheet-form">' + content + '<button class="btn">Apply</button></form>')
}

function showFearEditor(current) {
  const inputs = ['I', 'II', 'III'].map((tier, index) => '<label class="editor-label">' + tier
    + '<input class="field" type="number" name="fear" aria-label="Terror Level ' + tier + '" min="0" max="20" required value="'
    + escape(current?.[index]) + '"></label>').join('')
  showSheet('Fear deck · Terror Levels', '<form id="sheet-form"><div class="fear-fields">' + inputs
    + '</div><button class="btn">Apply</button></form>')
}

function editGuide(key) {
  const game = selectGame(setup, catalog(), overrides)
  const allSteps = Object.values(guideSteps(setup, game, overrides)).flat()
  const step = allSteps.find(item => item.edit === key)
  if (step?.input === 'fear') {
    sheet = { type: 'guide-fear', key }
    showFearEditor(overrides[key])
  } else {
    sheet = { type: 'guide-text', key }
    showSheet(step?.title ?? 'Escalation',
      '<form id="sheet-form"><label class="editor-label">Enter the instruction from your panel'
      + '<textarea class="field ta" name="instruction" rows="2" maxlength="240" required>'
      + escape(overrides[key]) + '</textarea></label><button class="btn">Apply</button></form>')
  }
}

function changeStep(key, amount) {
  if (key in score) {
    score[key] += amount
    store('score', score)
  } else if (key === 'players') {
    updateSetup({ players: setup.players + amount })
  } else if (key.startsWith('level')) {
    const slot = Number(key.at(-1))
    const current = setup.adversaries[slot]
    updateSelection(slot, { ...current, level: current.level + amount })
  } else if (key === 'pyres') {
    pyres = Math.max(0, pyres + amount)
    store('pyres', pyres)
    const total = dialog.querySelector('[data-pyre-limit]')
    total.textContent = 'Pyres ' + pyres + ' / ' + total.dataset.pyreLimit
    const decrease = dialog.querySelector('[data-value="pyres:-1"]')
    decrease.disabled = pyres === 0
    if (decrease.disabled && amount < 0) dialog.querySelector('[data-value="pyres:1"]').focus()
  }
}

function toggleExpansion(id) {
  const next = new Set(setup.expansions)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  updateSetup({ expansions: expansions.map(entry => entry.id).filter(key => next.has(key)) })
}

const actions = {
  tab(value) {
    if (view !== value) main.scrollTop = 0
    view = value
    store('view', view)
  },
  step(value) {
    const [key, amount] = value.split(':')
    changeStep(key, Number(amount))
  },
  picker: openPicker,
  pick(value) {
    const { group, slot } = sheet
    if (group === 'scenarios') {
      updateSetup({ scenarios: setup.scenarios.map((id, index) => index === slot ? value : id) })
    } else if (setup.adversaries[slot].id !== value) {
      updateSelection(slot, { id: value, level: 0 })
    }
    dialog.close()
  },
  'second-slot'(group) {
    updateSetup(setSecondSlot(setup, group, setup[group].length === 1))
  },
  'adversary-card': openAdversaryCard,
  'scenario-card': openScenarioCard,
  expansion: toggleExpansion,
  leads(value) {
    updateSetup({ lead: Number(value) })
  },
  toggle(value) {
    updateSetup({ [value]: !setup[value] })
  },
  difficulty() {
    showDifficultyEditor()
  },
  'card-difficulty'(key) {
    const [id, level] = key.split(':')
    const scenario = level === 'difficulty'
    const entry = catalog()[scenario ? 'scenarios' : 'adversaries'].find(item => item.id === id)
    const record = scenario ? entry : entry.levels[Number(level)]
    showDifficultyEditor([{
      ...resolveDifficulty(record, overrides[key]), key,
      title: entry.name + (scenario ? '' : ' · Level ' + level),
      min: record.difficulty?.min ?? (scenario ? -2 : 0), max: record.difficulty?.max ?? 15,
    }])
  },
  synod() {
    sheet = { type: 'synod' }
    showSheet('Lantern Synod · Incarna', '<p class="sheet-note">Incarna and Sacred Sites make lands Seen. From Level 3, add 1 difficulty if no Incarna Spirit plays.</p>'
      + switches('noIncarna', 'No Incarna Spirit is playing', setup.noIncarna)
      + button('close-sheet', '', 'Done', 'class="btn"'))
  },
  'guide-group'(value) {
    if (guideGroup !== value) main.scrollTop = 0
    guideGroup = value
  },
  check(value) {
    if (checks[value]) delete checks[value]
    else checks[value] = true
    store('checks', checks)
  },
  'guide-edit': editGuide,
  outcome(value) {
    score.win = value === 'true'
    store('score', score)
  },
  'new-game'() {
    sheet = { type: 'new-game' }
    showSheet('Start a new game?', '<div class="new-game-sheet"><p>Reset the setup checklist, score and Pyres for a new game with these settings.</p>'
      + button('start-game', '', 'Start new game', 'class="btn"') + '</div>')
  },
  'start-game'() {
    score = { ...defaultScore }
    pyres = 0
    store('score', score)
    store('pyres', pyres)
    resetChecks()
    dialog.close()
  },
  'close-sheet'() {
    dialog.close()
  },
}

document.addEventListener('click', event => {
  if (event.target === dialog) {
    const bounds = dialog.getBoundingClientRect()
    if (event.clientY < bounds.top || event.clientX < bounds.left || event.clientX > bounds.right) dialog.close()
    return
  }
  const control = event.target.closest('[data-action]')
  if (!control || control.disabled) return
  const { action, value } = control.dataset
  actions[action]?.(value)
  if (dialog.open && action === 'toggle' && sheet?.type === 'synod') {
    control.setAttribute('aria-checked', setup.noIncarna)
    control.querySelector('.switch').classList.toggle('on', setup.noIncarna)
  }
  render()
})

function saveSheet(form) {
  const values = new FormData(form)
  const deck = () => values.getAll('fear').map(Number)
  if (sheet.type === 'difficulty') {
    for (const field of sheet.fields) {
      const value = values.get(field.key)
      if (value === '') delete overrides[field.key]
      else if (!field.unverified || Number(value) !== field.value || form.elements.namedItem(field.key).dataset.edited) {
        overrides[field.key] = Number(value)
      }
    }
    resetChecks()
  } else if (sheet.type === 'guide-fear') {
    overrides[sheet.key] = deck()
    delete checks[sheet.key]
    delete checks['fear-deck']
    store('checks', checks)
  } else if (sheet.type === 'guide-text') {
    const note = values.get('instruction').trim()
    if (!note) {
      form.elements.instruction.setCustomValidity('Enter an instruction or type “None”.')
      form.elements.instruction.reportValidity()
      return
    }
    overrides[sheet.key] = note
    delete checks[sheet.key]
    store('checks', checks)
  }
  store('overrides', overrides)
  dialog.close()
  render()
}

document.addEventListener('input', event => {
  if (event.target.form?.id === 'sheet-form') {
    event.target.dataset.edited = 'true'
    event.target.setCustomValidity('')
  }
})

document.addEventListener('submit', event => {
  event.preventDefault()
  if (event.target.id === 'sheet-form') saveSheet(event.target)
})

dialog.addEventListener('close', () => {
  const trigger = [...main.querySelectorAll('[data-action]')].find(node =>
    node.dataset.action === sheetTrigger?.action && node.dataset.value === sheetTrigger?.value)
  trigger?.focus({ preventScroll: true })
})

render()

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => {
    console.warn('Offline setup failed.', error)
  })
}

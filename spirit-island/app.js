import { data } from './data.js'
import { customAdversary, escalationReminder, guideSteps, lowerDifficultyPercent, paginate, scoreBreakdown,
  selectGame, thematicDifficulty } from './logic.js'

const icons = {
  Setup: '<path d="M4 6h10M18 6h2M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="16" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  Guide: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8"/>',
  Score: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z"/>',
  Custom: '<path d="M12 5v14M5 12h14"/><rect x="3.5" y="3.5" width="17" height="17" rx="4"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  right: '<path d="m10 6 6 6-6 6"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
}
const svg = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>'
const tabs = ['Setup', 'Guide', 'Score', 'Custom']
const expansions = [
  { id: 'core', name: 'Core' },
  ...data.setup.expansions.map(({ id, name }) => ({ id, name: id === 'horizons' ? 'Horizons' : name })),
]
const unknownTag = 'unverified - check your panel'
const defaultSetup = {
  players: 2, expansions: expansions.map(({ id }) => id), adversaries: [{ id: '', level: 0 }, { id: '', level: 0 }],
  lead: 0, scenario: '', thematic: false, noIncarna: false,
}
const main = document.querySelector('main')
const nav = document.querySelector('nav')
const dialog = document.querySelector('dialog')
const toast = document.querySelector('.toast')
const newDraft = () => ({ id: '', name: '', difficulties: Array(7).fill(0), fear: {}, difficulty: 0, note: '' })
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

let setup = read('setup', defaultSetup)
const { win = true, cards = 0, dahan = 0, blight = 0 } = read('score', {})
const score = { win, cards, dahan, blight }
let custom = read('custom', { adversary: [], scenario: [] })
let overrides = read('overrides', {})
let checks = read('checks', {})
let view = read('view', 'Setup')
if (!tabs.includes(view)) view = 'Setup'
let guideGroup = 'Island'
let guidePage = 0
const customEditor = read('customEditor', {})
let customPage = customEditor.page ?? 0
let customType = customEditor.type ?? 'adversary'
let draft = customEditor.draft ?? newDraft()
let draftLevel = customEditor.level ?? 0
let sheet
let undoTimer
let undoAction
let sheetTrigger

function storeCustomEditor() {
  store('customEditor', { page: customPage, type: customType, draft, level: draftLevel })
}

function selector(action, value) {
  return 'data-action="' + action + '" data-value="' + escape(value) + '"'
}

function button(action, value, content, attributes = '') {
  return '<button type="button" ' + selector(action, value) + ' ' + attributes + '>' + content + '</button>'
}

function iconButton(icon, action, value, label, disabled = false) {
  return button(action, value, svg(icon),
    'class="icon-btn" aria-label="' + escape(label) + '"' + (disabled ? ' disabled' : ''))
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

function pager(action, index, count, label) {
  return '<div class="pager" aria-label="' + escape(label) + '">'
    + iconButton('left', action, index - 1, 'Previous ' + label, index === 0)
    + cap((index + 1) + ' / ' + count)
    + iconButton('right', action, index + 1, 'Next ' + label, index === count - 1) + '</div>'
}

function catalog() {
  const available = entry => !entry.productId || setup.expansions.includes(entry.productId)
  return {
    adversaries: [...data.adversaries.filter(available), ...custom.adversary.map(customAdversary)],
    scenarios: [...data.scenarios.filter(available), ...custom.scenario.map(item => ({
      ...item, tag: 'Custom', setup_changes: item.note ? [item.note] : [],
    }))],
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
  if (!setup.adversaries[0].id && setup.adversaries[1].id) {
    setup.adversaries = [setup.adversaries[1], { id: '', level: 0 }]
  }
  if (!setup.adversaries[1].id) setup.lead = 0
  if (!available.scenarios.some(entry => entry.id === setup.scenario)) setup.scenario = ''
  if (!setup.adversaries.some(item => item.id === 'lantern-synod')) setup.noIncarna = false
  store('setup', setup)
  resetChecks()
}

function resetChecks() {
  checks = {}
  guideGroup = 'Island'
  guidePage = 0
  store('checks', checks)
}

function updateSelection(slot, item) {
  updateSetup({ adversaries: setup.adversaries.map((selected, index) => index === slot ? item : selected) })
}

function selectionSummary(game) {
  const enemies = game.selections.map(({ entry, level }) => shortName(entry) + ' ' + level).join(' + ')
  return [setup.players + (setup.players === 1 ? ' player' : ' players'), enemies || 'No adversary', game.scenario?.name ?? 'No scenario'].join(' · ')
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
  if (game.scenario) fields.push({
    ...game.scenarioDifficulty, title: game.scenario.name, key: game.scenario.id + ':difficulty',
    min: game.scenario.difficulty?.min ?? -2, max: game.scenario.difficulty?.max ?? 15,
    adjustable: Number.isFinite(game.scenario.difficulty?.min) || game.scenarioDifficulty.adjustable,
  })
  return fields.filter(field => field.unverified || field.adjustable || Object.hasOwn(overrides, field.key))
}

function setupView(game) {
  const rivals = setup.adversaries.map(({ id, level }, slot) => {
    const item = game.selections.find(({ entry }) => entry.id === id)
    const label = slot === 0 ? 'Adversary' : '2nd adversary'
    const name = item ? shortName(item.entry) : slot === 0 ? 'No adversary' : 'None'
    const detail = [label, item?.entry.tag, item && difficultyText(item.difficulty.value)].filter(Boolean).join(' · ')
    return '<div class="h">' + picker(String(slot), name, detail, item?.entry.name ?? name)
      + (item ? stepper('level' + slot, level, 0, item.entry.levels.length - 1, label + ' level', 'Lv ' + level) : '') + '</div>'
  })
  const leads = game.selections.length === 2 ? '<div class="h leads">' + cap('Leads')
    + segmented('leads', game.selections.map(({ entry }, id) => ({ id, name: shortName(entry) })), setup.lead) + '</div>' : ''
  const { scenario, scenarioDifficulty: rating } = game
  const scenarioText = [ 'Scenario', scenario?.tag, scenario && difficultyText(rating.value)].filter(Boolean).join(' · ')
  const [higher, lower] = game.selections.map(item => item.difficulty.value).sort((a, b) => b - a)
  const formatted = [higher !== undefined ? difficultyText(higher) : '0']
  if (lower !== undefined) formatted.push(lowerDifficultyPercent + '% of ' + difficultyText(lower))
  if (scenario) formatted.push(difficultyText(rating.value))
  if (setup.thematic) formatted.push(thematicDifficulty(true, setup.expansions.includes('branch-and-claw')) + ' thematic')
  const fields = difficultyFields(game)
  const needsPanel = fields.some(field => field.unverified)
  const synod = game.selections.some(item => item.entry.id === 'lantern-synod' && item.level >= 3)
  const options = (fields.length || synod) ? '<div class="hero-options">'
    + (needsPanel ? '<small>' + unknownTag + '</small>' : '')
    + (fields.length ? button('difficulty', '', 'Edit difficulty', 'class="text-btn"') : '')
    + (synod ? button('synod', '', setup.noIncarna ? 'No Incarna · +1' : 'Incarna',
      'class="text-btn" aria-label="Edit Lantern Synod Incarna adjustment"') : '') + '</div>' : ''
  return row('Players', stepper('players', setup.players, 1, 6, 'players'))
    + '<div class="full-expansions">' + cap('Expansions') + '<div class="chips">' + expansionChips() + '</div></div>'
    + '<div class="compact-expansions">' + picker('expansions', 'Expansions · ' + setup.expansions.length,
      expansions.filter(entry => setup.expansions.includes(entry.id)).map(entry => entry.name).join(' · '), 'Expansions') + '</div>'
    + '<div class="card opponents">' + rivals.join('') + leads + '</div>'
    + picker('scenario', scenario?.name ?? 'No scenario', scenarioText)
    + switches('thematic', 'Thematic map', setup.thematic)
    + '<div class="grow"></div>'
    + hero('Difficulty', difficultyText(game.difficulty), cap(formatted.join(' + ')) + options)
}

function guideRow(step) {
  const checked = !!checks[step.id]
  return '<div class="guide-row">'
    + button('check', step.id, '<i aria-hidden="true"></i><span><b>' + escape(step.title) + '</b>'
      + cap(step.detail) + (step.unverified ? '<small>' + unknownTag + '</small>' : '') + '</span>',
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
    + (reminder.unknown ? '<small>' + unknownTag + '</small>' : '')
    + (reminder.editable ? button('guide-edit', reminder.key, reminder.unknown ? 'Enter' : 'Edit', 'class="text-btn"') : '')
    + '</div></div>' : ''
  main.innerHTML = '<div class="sum">' + escape(selectionSummary(game)) + '</div>'
    + segmented('guide-group', Object.entries(guide).map(([id, steps]) => ({
      id, name: id, detail: steps.filter(step => checks[step.id]).length + '/' + steps.length,
    })), guideGroup)
    + '<div class="guide-space"><div class="guide-list card list"></div><div class="guide-pager"></div></div>' + stage

  const space = main.querySelector('.guide-space')
  const list = space.querySelector('.guide-list')
  const pagerSlot = space.querySelector('.guide-pager')
  const steps = guide[guideGroup]
  if (!steps.length) {
    list.innerHTML = '<div class="empty">No adversary or scenario steps for this setup.</div>'
    return
  }

  // Use the actual wrapped row sizes so large panels still fit above the pinned reminder.
  list.innerHTML = steps.map(guideRow).join('')
  const heights = [...list.children].map(node => node.getBoundingClientRect().height)
  const allFit = steps.length <= 8 && list.getBoundingClientRect().height <= space.clientHeight
  const pages = []
  if (allFit) {
    pages.push(steps)
  } else {
    const budget = space.clientHeight - 48 - 2
    let page = []
    let used = 0
    for (const [index, step] of steps.entries()) {
      if (page.length && (page.length === 8 || used + heights[index] > budget)) {
        pages.push(page)
        page = []
        used = 0
      }
      page.push(step)
      used += heights[index]
    }
    if (page.length) pages.push(page)
  }
  guidePage = Math.min(guidePage, pages.length - 1)
  list.innerHTML = pages[guidePage].map(guideRow).join('')
  if (pages.length > 1) pagerSlot.innerHTML = pager('guide-page', guidePage, pages.length, guideGroup + ' page')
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

function customView() {
  const isAdversary = customType === 'adversary'
  const name = '<input class="field" name="name" aria-label="Name" placeholder="' + (isAdversary ? 'Adversary' : 'Scenario')
    + ' name" maxlength="70" required value="' + escape(draft.name) + '">'
  const cells = draft.difficulties.map((value, level) => button('draft-level', level,
    '<small>' + (level === 0 ? 'Base' : 'Lv ' + level) + '</small>' + value, 'aria-pressed="' + (level === draftLevel) + '"')).join('')
  const fear = draft.fear[draftLevel]
  const levelLabel = draftLevel === 0 ? 'Base' : 'Level ' + draftLevel
  const adversary = '<div><div class="level-heading">' + cap('Difficulty by level')
    + button('levels', '', 'Max level ' + (draft.difficulties.length - 1), 'class="text-btn"') + '</div>'
    + '<div class="lv" style="--levels:' + draft.difficulties.length + '">' + cells + '</div></div>'
    + '<div class="custom-level-controls">'
    + row(levelLabel, stepper('draft-difficulty', draft.difficulties[draftLevel], 0, 15, levelLabel + ' difficulty'))
    + button('draft-fear', '', '<span>Fear deck</span>' + cap(fear ? fear.join('/') : 'Optional') + svg('down'),
      'class="picker fear-picker" aria-haspopup="dialog" aria-label="' + levelLabel + ' Fear deck"') + '</div>'
  const scenario = row('Difficulty', stepper('draft-scenario', draft.difficulty, -2, 10, 'scenario difficulty'))
  const noteLabel = isAdversary ? 'Escalation note' : 'Setup notes'
  const form = '<form id="custom-form">' + name + (isAdversary ? adversary : scenario)
    + '<textarea class="field ta" name="note" aria-label="' + noteLabel + '" placeholder="' + noteLabel
    + ' (optional)" rows="2" maxlength="' + (isAdversary ? 150 : 240) + '">' + escape(draft.note) + '</textarea>'
    + '<div class="h custom-actions"><button type="submit" class="btn">' + (draft.id ? 'Save ' : 'Add ') + customType + '</button>'
    + (draft.id ? button('cancel-edit', '', 'Cancel', 'class="text-btn"') : '') + '</div></form>'
  const items = [...custom.adversary.map(item => ({ item, type: 'adversary' })),
    ...custom.scenario.map(item => ({ item, type: 'scenario' }))]
  const pages = paginate(items, 2)
  customPage = Math.max(0, Math.min(customPage, pages.length - 1))
  const rows = pages[customPage]?.map(({ item, type }) => {
    const detail = type === 'adversary' ? 'Adversary · ' + item.difficulties.length + ' levels'
      : 'Scenario · ' + difficultyText(item.difficulty)
    return '<div class="custom-game">'
      + button('edit-custom', type + ':' + item.id, '<b>' + escape(item.name) + '</b>'
        + cap(detail), 'class="edit-item"')
      + iconButton('close', 'delete-custom', type + ':' + item.id, 'Delete ' + item.name) + '</div>'
  }).join('')
  return segmented('custom-type', [{ id: 'adversary', name: 'Adversary' }, { id: 'scenario', name: 'Scenario' }], customType)
    + form + '<div class="grow"></div><div class="custom-list"><div class="list-heading">' + cap('Yours')
    + (pages.length > 1 ? pager('custom-page', customPage, pages.length, 'custom page') : '') + '</div>'
    + '<div class="card list">' + (rows || '<div class="empty">' + cap('No custom entries yet.') + '</div>') + '</div></div>'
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
    const renderView = { Setup: setupView, Score: scoreView, Custom: customView }[view]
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

function showSheet(title, contents) {
  if (!dialog.open) sheetTrigger = { ...document.activeElement?.dataset }
  dialog.innerHTML = '<div class="sheet-head"><h2 id="sheet-title">' + escape(title) + '</h2>'
    + iconButton('close', 'close-sheet', '', 'Close') + '</div>' + contents
  if (!dialog.open) dialog.showModal()
}

function openPicker(key, page = 0) {
  sheet = { type: 'picker', key, page }
  if (key === 'expansions') {
    showSheet('Expansions', '<div class="chips sheet-chips">' + expansionChips() + '</div>')
    return
  }
  const available = catalog()
  const isScenario = key === 'scenario'
  const slot = Number(key)
  const active = isScenario ? setup.scenario : setup.adversaries[slot].id
  const entries = isScenario ? available.scenarios
    : available.adversaries.filter(entry => entry.id !== setup.adversaries[1 - slot].id)
  const none = isScenario ? 'No scenario' : slot === 0 ? 'No adversary' : 'None'
  const pages = paginate([{ id: '', name: none }, ...entries], 7)
  const items = pages[page].map(entry => {
    const provisional = isScenario ? entry.provisionalDifficulty : entry.levels?.[0]?.provisionalDifficulty
    const overridden = Object.hasOwn(overrides, entry.id + (isScenario ? ':difficulty' : ':0:difficulty'))
    const detail = [entry.tag, provisional != null && !overridden ? unknownTag : ''].filter(Boolean).join(' · ')
    return button('pick', entry.id, '<span><b>' + escape(entry.name) + '</b>'
      + (detail ? cap(detail) : '') + '</span>' + (entry.id === active ? '<i aria-hidden="true">✓</i>' : ''),
      'class="sheet-choice" aria-pressed="' + (entry.id === active) + '"')
  }).join('')
  showSheet(isScenario ? 'Choose a scenario' : slot === 0 ? 'Choose an adversary' : 'Choose a second adversary',
    '<div class="list card">' + items + '</div>' + (pages.length > 1 ? pager('picker-page', page, pages.length, 'choices') : ''))
}

function showDifficultyEditor() {
  const fields = difficultyFields(selectGame(setup, catalog(), overrides))
  if (!fields.length) return
  sheet = { type: 'difficulty', fields }
  const content = fields.map(field => '<label class="editor-label">' + escape(field.title)
    + (field.unverified ? '<small>' + unknownTag + '</small>' : '')
    + '<input class="field" type="number" name="' + escape(field.key) + '" min="' + (field.min ?? 0)
    + '" max="' + field.max + '" placeholder="Enter difficulty" value="' + escape(field.value) + '"></label>').join('')
  showSheet('Edit difficulty', '<form id="sheet-form">' + content + '<button class="btn">Apply</button></form>')
}

function showFearEditor(current, optional) {
  const inputs = ['I', 'II', 'III'].map((tier, index) => '<label class="editor-label">' + tier
    + '<input class="field" type="number" name="fear" aria-label="Terror Level ' + tier + '" min="0" max="20" required value="'
    + escape(current?.[index] ?? (optional ? 3 : '')) + '"></label>').join('')
  showSheet('Fear deck · Terror Levels', '<form id="sheet-form"><div class="fear-fields">' + inputs
    + '</div><div class="h custom-actions"><button class="btn">Apply</button>'
    + (optional ? button('clear-fear', '', 'Use default', 'class="text-btn"') : '') + '</div></form>')
}

function editGuide(key) {
  const game = selectGame(setup, catalog(), overrides)
  const allSteps = Object.values(guideSteps(setup, game, overrides)).flat()
  const step = allSteps.find(item => item.edit === key)
  if (step?.input === 'fear') {
    sheet = { type: 'guide-fear', key }
    showFearEditor(overrides[key], false)
  } else {
    sheet = { type: 'guide-text', key }
    showSheet(step?.title ?? 'Escalation',
      '<form id="sheet-form"><label class="editor-label">Enter the instruction from your panel'
      + '<textarea class="field ta" name="instruction" rows="2" maxlength="240" required>'
      + escape(overrides[key]) + '</textarea></label><button class="btn">Apply</button></form>')
  }
}

function offerUndo(message, action) {
  clearTimeout(undoTimer)
  undoAction = action
  toast.innerHTML = '<span>' + escape(message) + '</span>' + button('undo', '', 'Undo', 'class="text-btn"')
  toast.hidden = false
  undoTimer = setTimeout(() => {
    undoAction = null
    toast.hidden = true
  }, 3000)
}

function customEdit(type, id) {
  const entry = custom[type].find(item => item.id === id)
  customType = type
  draft = entry ? { ...newDraft(), ...structuredClone(entry) } : newDraft()
  draftLevel = 0
  storeCustomEditor()
}

function customDelete(type, id) {
  const index = custom[type].findIndex(item => item.id === id)
  if (index < 0) return
  const [entry] = custom[type].splice(index, 1)
  const previousSetup = setup
  if (setup.scenario === id) updateSetup({ scenario: '' })
  if (setup.adversaries.some(item => item.id === id)) {
    updateSetup({ adversaries: setup.adversaries.map(item => item.id === id ? { id: '', level: 0 } : item) })
  }
  const afterDelete = setup
  if (draft.id === id) customEdit(type, '')
  store('custom', custom)
  offerUndo('Entry deleted', () => {
    custom[type].splice(index, 0, entry)
    store('custom', custom)
    if (setup === afterDelete && previousSetup !== afterDelete) updateSetup(previousSetup)
  })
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
  } else if (key === 'draft-difficulty') {
    draft.difficulties[draftLevel] += amount
    storeCustomEditor()
  } else if (key === 'draft-scenario') {
    draft.difficulty += amount
    storeCustomEditor()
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
    view = value
    store('view', view)
  },
  step(value) {
    const [key, amount] = value.split(':')
    changeStep(key, Number(amount))
  },
  picker: openPicker,
  'picker-page'(value) {
    openPicker(sheet.key, Number(value))
  },
  pick(value) {
    if (sheet.key === 'scenario') updateSetup({ scenario: value })
    else if (setup.adversaries[Number(sheet.key)].id !== value) {
      updateSelection(Number(sheet.key), { id: value, level: 0 })
    }
    dialog.close()
  },
  expansion(value) {
    toggleExpansion(value)
    if (dialog.open) {
      openPicker('expansions')
      dialog.querySelector('[data-value="' + value + '"]')?.focus()
    }
  },
  leads(value) {
    updateSetup({ lead: Number(value) })
  },
  toggle(value) {
    updateSetup({ [value]: !setup[value] })
  },
  difficulty: showDifficultyEditor,
  synod() {
    sheet = { type: 'synod' }
    showSheet('Lantern Synod · Incarna', '<p class="sheet-note">Incarna and Sacred Sites make lands Seen. From Level 3, add 1 difficulty if no Incarna Spirit plays.</p>'
      + switches('noIncarna', 'No Incarna Spirit is playing', setup.noIncarna)
      + button('close-sheet', '', 'Done', 'class="btn"'))
  },
  'guide-group'(value) {
    guideGroup = value
    guidePage = 0
  },
  'guide-page'(value) {
    guidePage = Number(value)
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
  'custom-type'(value) {
    if (customType !== value) customEdit(value, '')
  },
  'draft-level'(value) {
    draftLevel = Number(value)
    storeCustomEditor()
  },
  levels() {
    sheet = { type: 'levels' }
    const options = Array.from({ length: 9 }, (_, level) => '<option value="' + level + '"'
      + (level === draft.difficulties.length - 1 ? ' selected' : '') + '>' + (level === 0 ? 'Base only' : 'Level ' + level) + '</option>')
    showSheet('Maximum adversary level',
      '<form id="sheet-form"><label class="editor-label">Highest level<select class="field" name="max">'
      + options.join('') + '</select></label><button class="btn">Apply</button></form>')
  },
  'draft-fear'() {
    sheet = { type: 'draft-fear' }
    showFearEditor(draft.fear[draftLevel], true)
  },
  'clear-fear'() {
    delete draft.fear[draftLevel]
    storeCustomEditor()
    dialog.close()
  },
  'custom-page'(value) {
    customPage = Number(value)
    storeCustomEditor()
  },
  'edit-custom'(value) {
    customEdit(...value.split(':'))
  },
  'cancel-edit'() {
    customEdit(customType, '')
  },
  'delete-custom'(value) {
    customDelete(...value.split(':'))
  },
  'close-sheet'() {
    dialog.close()
  },
  undo() {
    undoAction?.()
    clearTimeout(undoTimer)
    undoAction = null
    toast.hidden = true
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
  if (dialog.open && action === 'toggle' && sheet.type === 'synod') {
    control.setAttribute('aria-checked', setup.noIncarna)
    control.querySelector('.switch').classList.toggle('on', setup.noIncarna)
  }
  render()
})

document.addEventListener('input', event => {
  if (event.target.form?.id !== 'custom-form') return
  const { name, value } = event.target
  draft[name] = value
  storeCustomEditor()
  if (name === 'name') event.target.setCustomValidity('')
})

function saveCustom(form) {
  const name = draft.name.trim()
  if (!name) {
    form.elements.name.setCustomValidity('Enter a name.')
    form.elements.name.reportValidity()
    return
  }
  const id = draft.id || 'custom-' + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2))
  const note = draft.note.trim()
  const entry = customType === 'adversary'
    ? { id, name, difficulties: [...draft.difficulties], fear: structuredClone(draft.fear), note }
    : { id, name, difficulty: draft.difficulty, note }
  const index = custom[customType].findIndex(item => item.id === id)
  if (index < 0) custom[customType].push(entry)
  else custom[customType].splice(index, 1, entry)
  store('custom', custom)
  const active = setup.scenario === id || setup.adversaries.some(item => item.id === id)
  if (active) {
    updateSetup({ adversaries: setup.adversaries.map(item => item.id === id
      ? { id, level: Math.min(item.level, draft.difficulties.length - 1) } : item) })
    resetChecks()
  }
  const displayIndex = custom[customType].findIndex(item => item.id === id) + (customType === 'scenario' ? custom.adversary.length : 0)
  customPage = Math.floor(displayIndex / 2)
  customEdit(customType, '')
  render()
}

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
  } else if (sheet.type === 'levels') {
    const length = Number(values.get('max')) + 1
    draft.difficulties = Array.from({ length }, (_, index) => draft.difficulties[index] ?? 0)
    for (const key of Object.keys(draft.fear)) {
      if (Number(key) >= length) delete draft.fear[key]
    }
    draftLevel = Math.min(draftLevel, length - 1)
    storeCustomEditor()
  } else if (sheet.type === 'draft-fear') {
    draft.fear[draftLevel] = deck()
    storeCustomEditor()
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
  if (event.target.id === 'custom-form') saveCustom(event.target)
  if (event.target.id === 'sheet-form') saveSheet(event.target)
})

dialog.addEventListener('close', () => {
  const trigger = [...main.querySelectorAll('[data-action]')].find(node =>
    node.dataset.action === sheetTrigger?.action && node.dataset.value === sheetTrigger?.value)
  trigger?.focus({ preventScroll: true })
})

window.addEventListener('resize', () => {
  if (view === 'Guide') render()
})
render()
document.fonts.ready.then(() => { if (view === 'Guide') render() })

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => {
    console.warn('Offline setup failed.', error)
  })
}

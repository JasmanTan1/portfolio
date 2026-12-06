import { data } from './data.js'

const { scoring, setup, combining_adversaries: combinations } = data
const combine = id => combinations.find(rule => rule.id === id)
const baselineFear = setup.player_counts.fear.default_fear_cards_by_terror_level

export const lowerDifficultyPercent = 65
export const schemaVersion = 2

const expansionIds = ['core', ...setup.expansions.map(({ id }) => id)]
const emptyAdversary = () => ({ id: '', level: 0 })

export function migrateSetup(version, saved) {
  if (version === schemaVersion && saved) return saved
  const players = saved?.players
  return {
    players: Number.isInteger(players) && players >= 1 && players <= 6 ? players : 2,
    expansions: [...expansionIds], adversaries: [emptyAdversary()], scenarios: [''],
    lead: 0, thematic: false, noIncarna: false,
  }
}

export function setSecondSlot(config, group, enabled) {
  const slots = config[group]
  if (enabled === (slots.length === 2)) return config
  return {
    ...config,
    [group]: enabled ? [...slots, group === 'adversaries' ? emptyAdversary() : ''] : slots.slice(0, 1),
    ...(group === 'adversaries' ? { lead: 0 } : {}),
  }
}

export function adversaryLoss(entry, players, { level = 0, otherLevel = null } = {}) {
  const loss = entry.loss_condition
  const boardLabel = players === 1 ? ' board' : ' boards'
  if (entry.id === 'lantern-synod') {
    const limit = loss.pyres_per_player * players + loss.pyres_extra
    const playerLabel = players === 1 ? 'player' : 'players'
    return { limit, text: 'You lose at ' + limit + ' Pyres (' + loss.pyres_per_player + ' × '
      + players + ' ' + playerLabel + ' + ' + loss.pyres_extra + '). ' + loss.summary }
  }
  if (entry.id === 'france-plantation-colony') {
    const perPlayer = otherLevel !== null && level >= 2 ? loss.towns_per_player + otherLevel : loss.towns_per_player
    return { text: 'Start with ' + perPlayer * players + ' Towns (' + perPlayer
      + ' per player). You lose if a required Town cannot be placed.' }
  }
  if (entry.id === 'iron-concordat') {
    return { text: loss.summary + ' With ' + players + boardLabel
      + ', you lose below ' + 2 * players + ' Dahan.' }
  }
  if (entry.id === 'scotland') {
    const threshold = loss.coastal_lands_per_board * players + 1
    return { text: loss.summary + ' With ' + players + boardLabel + ', you lose at ' + threshold + ' such lands.' }
  }
  if (entry.id === 'habsburg-livestock-colony') {
    return { text: loss.summary + ' You lose at ' + (players + loss.threshold_extra) + ' counted Blight.' }
  }
  return { text: loss?.summary ?? 'Check your card for the loss condition.' }
}

export function thematicDifficulty(thematic, branchAndClaw) {
  return thematic ? scoring.thematic_map[Number(branchAndClaw)].difficulty_delta : 0
}

export function gameDifficulty({ adversaries = [], scenario = 0, thematic = false, branchAndClaw = false } = {}) {
  if (![...adversaries, scenario].every(Number.isFinite)) return null
  const [higher = 0, lower = 0] = [...adversaries].sort((a, b) => b - a)
  const base = higher + scenario + thematicDifficulty(thematic, branchAndClaw)
  return (100 * base + lowerDifficultyPercent * lower) / 100
}

export function scoreBreakdown(difficulty, { win, cards, dahan, blight, players }) {
  if (!Number.isFinite(difficulty)) return null
  const rules = win ? scoring.victory : scoring.defeat
  const { difficulty_multiplier: multiplier, result_bonus: bonus, points_per_invader_card: cardRate } = rules
  const dahanPoints = Math.floor(dahan / players)
  const blightPoints = Math.floor(blight / players)
  const total = Math.floor(multiplier * difficulty + bonus + cardRate * cards + dahanPoints - blightPoints)
  return { total, multiplier, bonus, cardRate, dahanPoints, blightPoints }
}

export function mergeFearDeck(decks, base = baselineFear) {
  if (decks.some(deck => !Array.isArray(deck) || deck.length !== base.length || !deck.every(Number.isFinite))) {
    return null
  }
  return base.map((count, tier) => decks.reduce((total, deck) => total + deck[tier] - count, count))
}

export function resolveDifficulty(record, override) {
  if (Number.isFinite(override)) return { value: override, unverified: false }
  const { difficulty, provisionalDifficulty } = record ?? {}
  if (Number.isFinite(difficulty)) return { value: difficulty, unverified: false }
  if (difficulty && Number.isFinite(difficulty.min) && Number.isFinite(difficulty.max)) {
    return { value: (difficulty.min + difficulty.max) / 2, unverified: false, adjustable: true }
  }
  return { value: provisionalDifficulty ?? null, unverified: true }
}

export function selectGame(config, catalog, overrides = {}) {
  const selections = config.adversaries.flatMap(({ id, level }, slot) => {
    const entry = catalog.adversaries.find(adversary => adversary.id === id)
    const record = entry?.levels[level]
    if (!record) return []
    const key = id + ':' + level
    const difficulty = resolveDifficulty(record, overrides[key + ':difficulty'])
    if (id === 'lantern-synod' && level >= 3 && config.noIncarna) difficulty.value += 1
    return [{
      entry, level, key, difficulty, role: slot === config.lead ? 'leading' : 'supporting',
      fear: overrides[key + ':fear'] ?? record.fear_cards_by_terror_level,
    }]
  })
  if (selections.length === 1) selections[0].role = 'leading'
  const scenarios = config.scenarios.flatMap(id => {
    const entry = catalog.scenarios.find(scenario => scenario.id === id)
    return entry ? [{ entry, difficulty: resolveDifficulty(entry, overrides[id + ':difficulty']) }] : []
  })
  const scenario = scenarios.every(item => Number.isFinite(item.difficulty.value))
    ? scenarios.reduce((total, item) => total + item.difficulty.value, 0)
    : null
  const difficulty = gameDifficulty({
    adversaries: selections.map(item => item.difficulty.value),
    scenario, thematic: config.thematic,
    branchAndClaw: config.expansions.includes('branch-and-claw'),
  })
  return { selections, scenarios, difficulty }
}

export function escalationReminder(item, overrides = {}) {
  if (!item) return null
  const { entry, level } = item
  const escalation = entry.escalation
  const correction = overrides[entry.id + ':escalation']
  const editable = !escalation?.summary || escalation.placement === null
  const unknown = editable && !correction
  let detail = correction || escalation?.summary || 'Use the escalation on your panel.'
  if (item.role === 'supporting' && escalation?.terrain_specific) {
    detail += ' Pick one terrain at random on dual-terrain cards.'
  }
  if (entry.id === 'pompolios-carnival' && level >= 5) detail += ' Resolve twice.'
  const bothStages = entry.id === 'iron-concordat' && level >= 4
  return {
    name: escalation?.name || 'Escalation', detail, unknown, editable,
    stage: item.role === 'supporting' ? 'III' : 'II', bothStages,
    key: entry.id + ':escalation',
  }
}

export function guideSteps(config, game, overrides = {}) {
  const { players, thematic, expansions } = config
  const { selections, scenarios } = game
  const { player_counts: counts } = setup
  const branch = expansions.includes('branch-and-claw')
  const jagged = expansions.includes('jagged-earth')
  const nature = expansions.includes('nature-incarnate')
  const horizons = expansions.includes('horizons')
  const feather = expansions.includes('feather-and-flame')
  const tokens = branch || jagged
  const events = tokens || nature
  const guide = { Island: [], Decks: [], Foes: [] }
  const steps = new Map(setup.steps.map(step => [step.id, step]))
  function add(page, id, title, detail, extra) {
    guide[page].push({ id, title, detail, ...extra })
  }
  function core(page, id, title, detail) {
    const step = steps.get(id)
    add(page, step.id, title ?? step.title, detail ?? step.instruction)
  }
  function notes(page, key, title, values, prompt) {
    const correction = overrides[key]
    if (values === null || values.some(value => /unverified/i.test(value))) {
      add(page, key, title, correction || values?.join(' ') || prompt, {
        edit: key, unverified: !correction, input: 'text',
      })
      return
    }
    values.forEach((value, i) => add(page, key + ':' + i, title, value))
  }

  core('Island', 'choose-game-options')
  core('Island', 'invader-board', null, branch
    ? 'Put the Invader Board beside the island and attach its Branch & Claw extension. Set out any panel-specific pieces.'
    : 'Put the Invader Board beside the island with any relevant scenario and adversary pieces.')
  const boards = thematic ? counts.core_thematic_layouts.boards[players] : null
  const layout = boards ? ' ' + boards.join(' · ') + '.' : ''
  const largeLayout = players >= 5
    ? thematic ? ' Use the large thematic layout.' : ' Use ' + (players === 5 ? 'Crab' : 'Two Centers') + ' if available.'
    : ''
  core('Island', 'island', players + (players === 1 ? ' board' : ' boards') + ', ' + (thematic ? 'thematic' : 'balanced') + ' side',
    'Place Invaders, Dahan and Blight as printed, using Blight from the box.' + layout + largeLayout)
  if (tokens) {
    add('Island', 'starting-tokens', thematic ? 'Place thematic tokens' : '1 Beasts + 1 Disease per board',
      scenarios.some(({ entry }) => entry.id === 'second-wave')
        ? 'Use the scenario carryover instead of the usual tokens in later waves.'
        : thematic
          ? 'Follow printed token icons. Attach Strife to its pictured Invader.' + (jagged ? ' On older boards, put Badlands in NW7, W9 and E6.' : '')
          : 'Beasts go in the lowest-numbered land without setup icons. Disease goes in land 2.')
  }
  const blight = counts.starting_blight
  const cardAmount = blight.healthy_card.per_player * players + blight.healthy_card.flat_extra
  const noCardAmount = blight.core_no_card.per_player * players + blight.core_no_card.flat_extra
  core('Island', 'blight-pool', 'Set up the Blight supply',
    (jagged ? 'Shuffle the Blight cards into a stack' : 'Draw a random Blight card')
    + ' Healthy side up. Start with ' + cardAmount + ' Blight (2 per player + 1).'
    + (events ? '' : ' On the Core board without a card, use ' + noCardAmount + ' (5 per player + 1).'))
  if (horizons) {
    add('Island', 'horizons-blight', 'Using the Horizons board?', 'Follow its printed Blight pool. The extra starting Blight does not apply there.')
  }
  const supply = [...(tokens ? ['Beasts', 'Disease', 'Wilds', 'Strife'] : []),
    ...(jagged ? ['Badlands'] : []), ...(nature ? ['Vitality'] : [])]
  if (supply.length) {
    core('Island', 'events-and-tokens', 'Token supply', supply.join(' · ')
      + (thematic && nature ? '. Place Vitality at NW1, NW5, NW6 and E7 where applicable.' : ''))
  }
  core('Island', 'spirits', 'Choose Spirits and take Unique Powers',
    'Take each Spirit’s starting hand, Presence and reminder markers.'
    + (jagged || feather || nature ? ' Choose any optional Aspect now.' : ''))
  core('Island', 'presence', 'Place starting Presence',
    'Assign each Spirit a board and follow its setup. Fill the covered spaces on its tracks.'
    + (nature ? ' Place any applicable Incarna, usually unempowered.' : ''))

  const fear = mergeFearDeck(selections.map(item => item.fear))
  const fearDetail = selections.map(({ entry, fear }) => {
    const name = entry.shortName ?? entry.name
    return name + ' ' + (fear ? fear.map((cards, i) => {
      const delta = cards - baselineFear[i]
      return (delta >= 0 ? '+' : '') + delta
    }).join(' ') : 'unknown')
  })
  core('Decks', 'fear-deck', 'Fear deck ' + (fear?.join('/') ?? 'unknown'),
    fear ? 'Place dividers between the stacks.' + (fearDetail.length ? ' ' + fearDetail.join(' · ') : '')
      : 'Enter the missing panel counts to calculate the three stacks.')
  for (const item of selections.filter(({ entry, level }) => entry.levels[level].fear_cards_by_terror_level === null)) {
    add('Decks', item.key + ':fear', (item.entry.shortName ?? item.entry.name) + ' · Fear deck',
      item.fear ? item.fear.join('/') : 'Enter the total cards for Terror Levels I, II and III.', {
        edit: item.key + ':fear', unverified: !item.fear, input: 'fear',
      })
  }
  const englandExtra = selections.some(({ entry, level }) => entry.id === 'england' && level >= 6)
    ? counts.fear.england_level_6_extra_pool_per_player : 0
  const perPlayer = counts.fear.pool_per_player + englandExtra
  core('Decks', 'fear-pool', 'Fear pool ' + players * perPlayer, perPlayer + ' per player'
    + (englandExtra ? ' · includes England Level 6' : ''))
  core('Decks', 'invader-deck', 'Invader deck · 3 / 4 / 5 before changes',
    'Shuffle the Stages separately and stack I, II and III from top to bottom.'
    + (selections.length === 2 ? ' Apply supporting changes first, then leading changes.' : ''))
  if (selections.length === 2) {
    add('Decks', 'combine-order', 'Combining deck changes',
      'Skip impossible changes. If choices are ambiguous, remove the topmost eligible card or move the bottommost one.')
  }
  const afterExplore = []
  const deckOrder = [...selections].sort((a, b) => Number(a.role === 'leading') - Number(b.role === 'leading'))
  for (const { entry, level, role } of deckOrder) {
    const name = entry.shortName ?? entry.name
    for (const row of entry.levels.slice(0, level + 1)) {
      const deferred = entry.id === 'sweden' && row.level === 4
      const stem = entry.id + ':' + row.level
      if (deferred) afterExplore.push({ stem, row, name })
      else notes('Decks', stem + ':deck', name + ' ' + row.level + ' · ' + role,
        row.invader_deck_changes, 'Enter any Invader Deck change from this level’s panel.')
    }
  }
  if (events) {
    const france = selections.some(({ entry, level }) => entry.id === 'france-plantation-colony' && level >= 2)
    add('Decks', 'event-deck', 'Event deck',
      'Shuffle eligible Events.' + (france ? ' Put Slave Rebellion beneath the top 3 Events.' : '')
      + (jagged || nature ? ' On turn 1, draw and discard the Event.' : ' Resolve the Event on turn 1.'))
  }
  if (branch && nature) {
    add('Decks', 'nature-replacements', 'Update the Branch & Claw decks',
      'Remove Outpaced, War Touches the Island’s Shores, A Strange Madness Among the Beasts, Growth Through Sacrifice and Tipping Point. Use the Nature Incarnate replacements.')
  }
  core('Decks', 'supply', 'Minor and Major Power decks', 'Shuffle separately. Set out Energy, Invaders and Dahan.')
  core('Decks', 'initial-explore')
  for (const { stem, row, name } of afterExplore) {
    notes('Decks', stem + ':deck', name + ' ' + row.level + ' · After initial Explore',
      row.invader_deck_changes, '')
    notes('Decks', stem + ':setup', name + ' ' + row.level + ' · After Accelerate', row.setup_changes, '')
  }

  for (const item of selections) {
    const { entry, level } = item
    const name = entry.shortName ?? entry.name
    for (const row of entry.levels.slice(0, level + 1)) {
      const stem = entry.id + ':' + row.level
      const title = name + ' ' + row.level
      if (entry.id === 'sweden' && row.level === 4) continue
      let values = row.setup_changes
      if (entry.id === 'france-plantation-colony' && row.level === 0 && selections.length === 2 && level >= 2) {
        const other = selections.find(selected => selected !== item)
        values = ['Start with ' + (7 + other.level) + ' Towns per player (' + (7 + other.level) * players + ' total).']
      }
      if (entry.id !== 'france-plantation-colony' || row.level !== 2) {
        notes('Foes', stem + ':setup', title + ' · Setup', values, 'Enter any placement or setup change from this level’s panel.')
      }
      if (entry.tag === 'House' || row.summary === null) {
        notes('Foes', stem + ':rule', row.name ?? title,
          row.summary === null ? null : [row.summary], 'Enter this level’s rule from your panel.')
      }
    }
    if (entry.loss_condition?.exists !== false && entry.loss_condition) {
      const loss = entry.loss_condition
      const known = loss.summary && loss.exists
      const detail = adversaryLoss(entry, players, {
        level, otherLevel: selections.find(selected => selected !== item)?.level ?? null,
      }).text
      notes('Foes', entry.id + ':loss', name + ' · Loss condition', known ? [detail] : null,
        (loss.summary ? loss.summary + ' ' : '') + 'Enter the exact loss condition from your panel.')
    }
    if (item.role === 'leading') {
      const reminder = escalationReminder(item, overrides)
      add('Foes', reminder.key, (reminder.bothStages ? 'Stage II & III' : 'Stage II') + ' · ' + name,
        reminder.name + ' · ' + reminder.detail, reminder.editable ? {
          edit: reminder.key, unverified: reminder.unknown, input: 'text',
        } : undefined)
    }
  }
  if (selections.length === 2 && selections.some(({ entry }) => entry.id === 'scotland')) {
    add('Foes', 'scotland-combined-setup', 'Scotland · Combined placement', combine('scotland_setup').rule)
  }
  for (const { entry: scenario } of scenarios) {
    notes('Foes', scenario.id + ':setup', scenario.name + ' · Setup',
      scenario.setup_changes, 'Enter the scenario setup from your panel.')
    if (scenario.tag === 'House') {
      notes('Foes', scenario.id + ':rule', scenario.name + ' · Rules', scenario.rule_changes, '')
    }
  }
  return guide
}

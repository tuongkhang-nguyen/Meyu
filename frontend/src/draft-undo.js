// UX2.19: reversible local card operations only. Never sends requests.
import { maxLessonCards } from './lesson.js'

export const undoLimit = 30
export const createDraftHistory = cards => ({ cards, past: [], future: [], notice: null })

const samePicture = (a, b) => a === b || (a == null && b == null) ||
  (a != null && b != null && a.kind === b.kind && a.value === b.value)

// Return the inverse from the actual current state, not a stale full draft snapshot.
// In particular, undoing an addition and redoing it retains any subsequent text edits.
function apply(cards, action) {
  const index = cards.findIndex(card => card.key === action.key)
  switch (action.type) {
    case 'insert': {
      const keys = new Set(cards.map(card => card.key))
      if (!action.items.length || cards.length + action.items.length > maxLessonCards ||
          action.items.some(({ card }) => keys.has(card.key))) return null
      const next = [...cards]
      for (const { index, card } of action.items) next.splice(index, 0, card)
      return { cards: next, inverse: { type: 'remove', keys: action.items.map(({ card }) => card.key) } }
    }
    case 'remove': {
      const keys = new Set(action.keys)
      const items = cards.flatMap((card, index) => keys.has(card.key) ? [{ card, index }] : [])
      if (!items.length || items.length !== keys.size) return null
      return { cards: cards.filter(card => !keys.has(card.key)), inverse: { type: 'insert', items } }
    }
    case 'move': {
      if (index < 0 || action.to < 0 || action.to >= cards.length || index === action.to) return null
      const next = [...cards]
      const [card] = next.splice(index, 1)
      next.splice(action.to, 0, card)
      return { cards: next, inverse: { type: 'move', key: card.key, to: index } }
    }
    case 'picture': {
      if (index < 0 || samePicture(cards[index].picture, action.value)) return null
      const next = [...cards]
      next[index] = { ...cards[index], picture: action.value }
      return { cards: next, inverse: { type: 'picture', key: action.key, value: cards[index].picture } }
    }
    default: return null
  }
}

const push = (stack, entry) => [...stack, entry].slice(-undoLimit)

export function draftHistoryReducer(state, event) {
  if (event.type === 'reset') return createDraftHistory(state.cards)
  if (event.type === 'dismiss') return { ...state, notice: null }
  if (event.type === 'text') {
    const current = state.cards.find(card => card.key === event.key)
    if (!current || !['word', 'meaning', 'readPrompt'].includes(event.field) || current[event.field] === event.value) return state
    // Native input undo handles text. Structural history never replaces other fields.
    return { ...state, cards: state.cards.map(card => card.key === event.key
      ? { ...card, [event.field]: event.value } : card), future: [] }
  }
  if (event.type === 'undo' || event.type === 'redo') {
    const undo = event.type === 'undo'
    const from = undo ? state.past : state.future
    const entry = from.at(-1)
    if (!entry) return state
    const result = apply(state.cards, entry.action)
    if (!result) return { ...state, notice: { text: 'Không thể hoàn tác hoặc làm lại thao tác này.', offerUndo: false } }
    const inverse = { action: result.inverse, label: entry.label }
    return { ...state, cards: result.cards,
      past: undo ? from.slice(0, -1) : push(state.past, inverse),
      future: undo ? push(state.future, inverse) : from.slice(0, -1),
      notice: { text: (undo ? 'Đã hoàn tác: ' : 'Đã làm lại: ') + entry.label, offerUndo: !undo } }
  }
  if (event.type !== 'record') return state
  let action = event.action
  if (action.type === 'append') action = { type: 'insert',
    items: action.cards.map((card, i) => ({ card, index: state.cards.length + i })) }
  if (action.type === 'shift') {
    const index = state.cards.findIndex(card => card.key === action.key)
    if (index < 0) return state
    action = { type: 'move', key: action.key, to: index + action.offset }
  }
  const result = apply(state.cards, action)
  if (!result) return state
  return { cards: result.cards, past: push(state.past, { action: result.inverse, label: event.label }),
    future: [], notice: { text: 'Đã ' + event.label + ' trong bản nháp.', offerUndo: true } }
}

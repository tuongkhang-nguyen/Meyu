import React, { memo, Suspense, useEffect, useState } from 'react'
import { QuestMascot } from './mascot.jsx'
import { mascotArtworkFor } from './mascot.js'
import { createFeedbackLines } from './mascot-dialogue.js'
import { RewardMedal } from './reward-art.jsx'
import { ThemeBoardCorners } from './theme-motifs.jsx'
import './teaching-classroom.css'

const dialogues = {
  welcome: ['welcome', 'Con sẵn sàng chưa?'],
  'find-listen': ['listening', 'Con nghe và tìm đồ vật nhé!'],
  'find-read': ['reading', 'Con đọc từ rồi tìm đồ vật nhé!'],
  'relay-find': ['listening', 'Đến lượt con tìm hình!'],
  'relay-place': ['teaching', 'Con đặt hình vào chỗ đúng nhé!'],
  'relay-peer': ['happy', 'Mình cùng cổ vũ bạn nhé!'],
  'spoken-correct': ['thumbs-up', 'Giỏi quá! Con nói đúng rồi!'],
  'spoken-effort': ['encouraging', 'Con làm tốt rồi, mình luyện thêm cùng cô nhé!'],
  'spoken-peer': ['listening', 'Con nghe bạn nói nhé!'],
  'letters-writing': ['thinking', 'Con tìm chữ còn thiếu nhé!', 'Chạm vào ô rồi chọn chữ.'],
  'letters-hint': ['thinking', 'Con thử chữ có hình bóng đèn nhé!', 'Đó là chữ được cô gợi ý.'],
  'letters-ready': ['happy', 'Con điền đủ chữ rồi!', 'Con vẫn có thể đổi chữ khi chờ cô.'],
  'picture-word': ['thinking', 'Con nhìn hình rồi chọn từ nhé!'],
  'meaning-word': ['reading', 'Con đọc nghĩa rồi chọn từ tiếng Anh nhé!'],
  'true-false': ['thinking', 'Từ có đúng với hình không?', 'Chạm Đúng hoặc Sai.'],
  'wheel-assign': ['happy', 'Mình chờ cô chọn bạn quay nhé!'],
  'wheel-await': ['happy', 'Đến lượt con rồi!', 'Chờ cô cho phép quay nhé!'],
  'wheel-ready': ['excited', 'Đến lượt con rồi! Chạm để quay nào!'],
  'wheel-spin': ['excited', 'Không biết sẽ ra từ nào nhỉ?'],
  'wheel-read': ['listening', 'Con thử đọc từ này nhé!', 'Cô đang lắng nghe con!'],
  'wheel-picture': ['listening', 'Con thử nói tên hình nhé!', 'Cô đang lắng nghe con!'],
  'wheel-flashcard': ['teaching', 'Con xem thẻ cùng cô nhé!'],
  'wheel-peer': ['happy', 'Mình cùng cổ vũ bạn nhé!'],
  'wheel-correct': ['thumbs-up', 'Giỏi quá! Con đọc đúng rồi!'],
  'wheel-wrong': ['encouraging', 'Không sao đâu, cùng cô ôn lại nhé!'],
  'wheel-finished': ['celebrating', 'Tuyệt vời! Con đã hoàn thành vòng quay!'],
  teaching: ['teaching', 'Cùng học từ mới nhé!', 'Con nghe và đọc theo cô nào!'],
  listening: ['listening', 'Con nghe thật kỹ nhé!', 'Chạm vào hình con chọn khi sẵn sàng.'],
  disconnected: ['listening', 'Mình chờ một chút nhé!', 'MeYu đang kết nối lại với cô giáo.'],
  'listen-speak': ['listening', 'Con nghe rồi nói theo cô nhé!'],
  look: ['thinking', 'Con nhìn kỹ hình và đoán nhé!'],
  skipped: ['listening', 'Mình cùng sang lượt khác nhé!'],
  thinking: ['happy', 'Con thử chọn một đáp án nhé!'],
  sending: ['listening', 'Đang gửi lựa chọn của con…'],
  waiting: ['listening', 'Cô đang kiểm tra câu trả lời của con!'],
  review: ['teaching', 'Mình cùng xem đáp án nhé!'],
  paused: ['listening', 'Cô đang nói, con nghe cô nhé!'],
  correct: ['thumbs-up', 'Giỏi quá! Con chọn đúng rồi!'],
  effort: ['encouraging', 'Không sao đâu!', 'Cùng cô ôn lại nhé!'],
  practice: ['happy', 'Con đã luyện xong lượt này!'],
  retry: ['encouraging', 'Con thử lại nhé!'],
  combo: ['excited', 'Tuyệt vời!'],
  teacher: ['heart', 'Cô tặng con một ngôi sao!'],
  complete: ['trophy', 'Con đã học xong rồi!', 'Cô rất vui vì con đã cố gắng.'],
}

function wheelReaction(wheel, motion) {
  if (!wheel.pupil) return 'wheel-assign'
  if (!wheel.self) return 'wheel-peer'
  if (wheel.mark) return ({ CORRECT: 'wheel-correct', INCORRECT: 'wheel-wrong', COMPLETED: 'practice', SKIPPED: 'skipped' })[wheel.mark] ?? 'review'
  if (wheel.phase === 'READY') return wheel.canSpin ? 'wheel-ready' : 'wheel-await'
  if (wheel.phase === 'SPINNING' && !(wheel.spin?.id === motion?.id && motion?.phase === 'CHALLENGE')) return 'wheel-spin'
  if (wheel.mode === 'PICTURE_CHALLENGE') return 'wheel-picture'
  if (wheel.mode === 'FLASHCARD_REVIEW') return 'wheel-flashcard'
  return 'wheel-read'
}

export function classroomReaction(view, retry = false, pendingChoice = null, wheelMotion) {
  const { room, round } = view
  if (room.teacherSpeaking) return 'paused'
  if (room.state === 'LOBBY') return 'welcome'
  if (room.state === 'INTRO') return 'teaching'
  if (room.state === 'FINISHED') return room.mode === 'LUCKY_WHEEL' ? 'wheel-finished' : 'complete'
  const findRound = round?.findObjects
  const find = findRound?.self
  if (view.relay && room.state === 'ROUND_OPEN') {
    if (!view.relay.canAct) return 'relay-peer'
    return view.relay.stage === 'PLACE' ? 'relay-place' : 'relay-find'
  }
  if (room.mode === 'SAY_IT') {
    if (view.correct != null) return view.correct ? 'spoken-correct' : 'spoken-effort'
    if (view.speakingTurn && !view.speakingTurn.self) return 'spoken-peer'
  }
  const wheel = round?.wheel
  if (wheel) return wheelReaction(wheel, wheelMotion)
  const mystery = round?.mystery
  const grade = find && !find.awaiting ? find.correct
    : mystery?.clock?.self && mystery.clock.phase === 'FEEDBACK' && mystery.response?.selectionCorrect === false ? false
    : room.state === 'ROUND_REVEALED' ? view.correct ?? round?.letters?.correct ??
      (round?.mystery?.correct === true && round.mystery.clock?.self ? true : null) : null
  if (grade != null) return grade ? 'correct' : 'effort'
  if (room.state === 'ROUND_REVEALED') return 'review'
  if (round?.letters?.complete) return 'letters-ready'
  if (find?.awaiting || view.selection != null || view.spokenReady ||
      round?.mystery?.clock?.self && round.mystery.clock.phase === 'BUZZED') return 'waiting'
  if (pendingChoice != null) return 'sending'
  if (retry || mystery?.retry) return 'retry'
  if (mystery) return mystery.clock?.phase === 'READY' ? 'welcome' : 'look'
  if (findRound) return findRound.phase === 'READY' ? 'welcome' : findRound.mode === 'READING' ? 'find-read' : 'find-listen'
  if (round?.letters) return Object.values(round.letters.hints ?? {}).some(hint => hint?.length) ? 'letters-hint' : 'letters-writing'
  if (room.mode === 'PICTURE_WORD') return 'picture-word'
  if (room.mode === 'MEANING_WORD') return 'meaning-word'
  if (room.mode === 'TRUE_FALSE') return 'true-false'
  if (room.mode === 'SAY_IT') return 'listen-speak'
  return ['FARM', 'LISTEN_PICTURE', 'FIND_OBJECTS'].includes(room.mode) ? 'listening' : 'thinking'
}

export function TeachingClassroom({ header, children, preview = false, theme }) {
  return <div className="teaching-classroom" data-classroom-preview={preview || undefined}>
    {header}
    <div className="teaching-board" data-pointer-board="board">
      {children}
    </div>
    {theme && <ThemeBoardCorners theme={theme} />}
  </div>
}

const reactionMotion = {
  welcome: 'sway', correct: 'bounce', effort: 'fade', retry: 'fade',
  teacher: 'pop', combo: 'celebrate', complete: 'celebrate',
}

export function MascotRenderer({ state, expression, motion, animationKey, Model }) {
  const fallback = <QuestMascot expression={expression} alt="" speechBubble={false}
    animation={motion} animationKey={animationKey} className="classroom-character-art" />
  return Model ? <Suspense fallback={fallback}>
    <Model state={state} expression={expression} motion={motion} motionKey={animationKey} fallback={fallback} />
  </Suspense> : fallback
}

function useVisibleClassroom() {
  const [visible, setVisible] = useState(() => !document.hidden)
  useEffect(() => {
    const update = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', update)
    update()
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return visible
}

const feedbackLine = createFeedbackLines()
const warmExpressions = ['happy', 'thumbs-up', 'encouraging', 'excited', 'celebrating', 'heart']

function DialogueLine({ cheer, message }) {
  return <strong>{cheer && <><span lang="en">{cheer}</span>{' '}</>}{message}</strong>
}

function ClassroomDialogue({ cheer, message, tip }) {
  const [copy, setCopy] = useState({ cheer, message, tip })
  if (copy.cheer !== cheer || copy.message !== message || copy.tip !== tip) {
    setCopy({ cheer, message, tip, previous: { cheer: copy.cheer, message: copy.message, tip: copy.tip } })
  }
  return <div className="classroom-dialogue" role="status">
    {copy.previous && <div className="classroom-dialogue-copy classroom-dialogue-out" aria-hidden="true">
      <DialogueLine cheer={copy.previous.cheer} message={copy.previous.message} />
      {copy.previous.tip && <small>{copy.previous.tip}</small>}
    </div>}
    <div className="classroom-dialogue-copy" key={(cheer ?? '') + message}>
      <DialogueLine cheer={cheer} message={message} />
      {tip && <small>{tip}</small>}
    </div>
  </div>
}

export const ClassroomSidekick = memo(function ClassroomSidekick({ reaction, event, rewardAnchor, animate = false, warm = false, step, dialogue, name, word }) {
  const visible = useVisibleClassroom()
  const active = ['paused', 'disconnected'].includes(reaction) ? null : event
  const specificFeedback = reaction === 'wheel-finished' || (
    active?.kind === 'correct' && ['wheel-correct', 'spoken-correct'].includes(reaction) ||
    active?.kind === 'effort' && ['wheel-wrong', 'spoken-effort'].includes(reaction)
  )
  const state = specificFeedback ? reaction : active?.kind ?? reaction
  const [expression, message, tip] = ((!active || active.kind === 'effort') && dialogue) || dialogues[state] || dialogues.welcome
  const standard = dialogues[state]?.[1]
  const line = message && message !== standard ? null
    : feedbackLine(state, state === 'teacher' ? active?.id : step ?? active?.id, { name, word, combo: active?.milestone })
  useEffect(() => {
    if (!warm || !visible) return
    const timer = setTimeout(() => {
      for (const key of warmExpressions) {
        const image = new Image()
        image.decoding = 'async'
        image.fetchPriority = 'low'
        image.src = mascotArtworkFor(key).src
      }
    }, 900)
    return () => clearTimeout(timer)
  }, [warm, visible])
  return <aside className="classroom-sidekick" aria-label="Cô đồng hành" data-reaction={state}
    data-tab-hidden={!visible || undefined} data-celebrating={Boolean(active && animate) || undefined}>
    <ClassroomDialogue key={step} cheer={line?.cheer} message={line?.text ?? message ?? standard} tip={tip} />
    <div className="classroom-character">
      <MascotRenderer state={state} expression={active?.combo >= 10 ? 'celebrating' : active?.combo >= 5 ? 'excited' : expression}
        motion={active ? animate ? active.combo >= 5 ? 'celebrate' : reactionMotion[state] ?? 'bounce' : 'none' : expression === 'welcome' ? 'sway' : 'none'}
        animationKey={active?.id} />
      <div className="classroom-star-slot">
        {active?.stars > 0 && <span ref={rewardAnchor} className="classroom-star-award" key={active.id}>
          <RewardMedal /><strong>+{active.stars}</strong><span className="classroom-sr-only"> sao</span>
        </span>}
      </div>
    </div>
  </aside>
})

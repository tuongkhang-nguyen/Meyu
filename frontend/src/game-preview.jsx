import React, { useCallback, useEffect, useRef, useState } from 'react'
import { QuestMascot } from './mascot.jsx'
import { Icon } from './art.jsx'
import { gamesPath, studyPath } from './curriculum-data.js'
import { ChoiceDemo, demoTotal, FindDemo, LettersDemo, MysteryDemo, RelayDemo, SentenceDemo, WheelDemo } from './game-preview-demos.jsx'
import { RewardStrip, RewardSummary } from './rewards.jsx'
import { TeachingClassroom } from './teaching-classroom.jsx'
import { rewardChange } from './reward-events.js'
import { fetchJson } from './room.js'
import { vocabularyModes } from './play.jsx'
import { cancelSpeech } from './speech.js'

const previews = {
  MISSING_LETTERS: ['Missing Letters', LettersDemo, ['Cô cho bé nhìn hình hoặc nghe từ.', 'Bé chạm chữ để điền vào ô trống.', 'Cô hiện đáp án rồi sang từ tiếp theo.'], ['Dễ', 'Vừa', 'Khó']],
  LISTEN_PICTURE: ['Listen and Touch', ChoiceDemo, ['Cô đọc từ hoặc câu gợi ý.', 'Bé chạm vào hình tương ứng.', 'Cô công bố đáp án rồi sang câu tiếp theo.'], ['Hai hoặc ba phương án']],
  GUESS_PICTURE: ['Guess the Picture', MysteryDemo, ['Cô mở dần các ô che hình.', 'Bé đoán từ qua Meet hoặc chọn từ theo cấu hình.', 'Cô xác nhận câu đúng hoặc công bố đáp án rồi sang câu tiếp theo.'], ['Mở ô thủ công hoặc tự động', 'Nói đáp án, chọn từ hoặc kết hợp']],
  FIND_OBJECTS: ['Find the Objects', FindDemo, ['Cô cho bé nghe hoặc đọc yêu cầu.', 'Bé chạm đồ vật trong cảnh.', 'Kết quả hiện theo chế độ đã chọn. Cô chuyển sang đồ vật tiếp theo.'], ['Nghe, đọc hoặc kết hợp', 'Hiện ngay hoặc chờ cô công bố']],
  LUCKY_WHEEL: ['Lucky Wheel', WheelDemo, ['Cô chỉ định một bé và mở quyền cho bé quay, hoặc quay thay nếu được phép.', 'Bé trả lời thử thách qua Meet.', 'Cô đánh giá rồi chủ động chuyển lượt.'], ['Nhìn hình và nói', 'Đọc từ hoặc nói nghĩa', 'Ôn hình và từ', 'Quyền quay theo vai trò và khóa từng lượt']],
  PICTURE_WORD: ['Picture to Word', ChoiceDemo, ['Bé nhìn hình và chọn từ tương ứng.', 'Cô công bố đáp án rồi chuyển câu.']],
  MEANING_WORD: ['Meaning to Word', ChoiceDemo, ['Bé đọc nghĩa tiếng Việt và chọn từ tiếng Anh.', 'Cô công bố đáp án rồi chuyển câu.']],
  TRUE_FALSE: ['True or False', ChoiceDemo, ['Bé so sánh hình với từ và chọn Đúng hoặc Sai.', 'Cô công bố đáp án rồi chuyển câu.']],
  SENTENCE_FRAME: ['Complete the Sentence', SentenceDemo, ['Bé đọc nghĩa rồi điền từ hoặc xếp cả câu.', 'Cô công bố câu hoàn chỉnh rồi chuyển câu.']],
  SAY_IT: ['Say It', ChoiceDemo, ['Cô đọc từ mẫu và mời bé nói qua Meet.', 'Cô phản hồi rồi chuyển lượt.']],
  RELAY: ['Picture Relay', RelayDemo, ['Bé tìm hình theo yêu cầu.', 'Bé trao lượt cho bạn để đặt hình.', 'Cô công bố kết quả rồi sang câu.']],
}

const tabs = [['child', 'Màn hình bé'], ['teacher', 'Màn hình cô'], ['how', 'Cách chơi']]
const settings = {
  SENTENCE_FRAME: [['kind', 'Chế độ Điền câu', [['FILL', 'Đọc nghĩa, điền từ vào câu'], ['ORDER', 'Sắp xếp từ thành câu']]]],
  MISSING_LETTERS: [['difficulty', 'Độ khó', [['EASY', 'Dễ'], ['NORMAL', 'Vừa'], ['HARD', 'Khó']]]],
  LISTEN_PICTURE: [['count', 'Số phương án', [['3', '3 hình'], ['2', '2 hình']]]],
  GUESS_PICTURE: [
    ['opening', 'Cách mở ô', [['manual', 'Thủ công'], ['auto', 'Tự động']]],
    ['grid', 'Kích thước lưới', [3, 6, 8, 10].map(size => [String(size), size + ' × ' + size])],
    ['answerMode', 'Cách trả lời', [['SPOKEN', 'Nói đáp án'], ['CHOICE', 'Chọn từ'], ['HYBRID', 'Nói hoặc chọn từ']]],
  ],
  FIND_OBJECTS: [
    ['clue', 'Yêu cầu', [['both', 'Nghe và đọc'], ['listen', 'Chỉ nghe'], ['read', 'Chỉ đọc']]],
    ['reveal', 'Hiện kết quả', [['teacher', 'Chờ cô công bố'], ['instant', 'Hiện ngay']]],
  ],
  LUCKY_WHEEL: [['learning', 'Chế độ học', [
    ['WORD_CHALLENGE', 'Đọc từ hoặc nói nghĩa'], ['PICTURE_CHALLENGE', 'Nhìn hình và nói'], ['FLASHCARD_REVIEW', 'Ôn hình và từ'],
  ]]],
}

function previewTotals(policy, outcomes, manualStars) {
  const totals = { score: 0, gameStars: 0, sessionStars: manualStars, manualStars, combo: 0, highestCombo: 0, correct: 0, evaluated: 0 }
  if (!policy) return totals
  for (const outcome of Object.values(outcomes)) {
    if (outcome === 'CORRECT') {
      totals.score += policy.correctPoints
      totals.correct++
      totals.evaluated++
      totals.combo++
      totals.highestCombo = Math.max(totals.highestCombo, totals.combo)
      totals.gameStars += policy.correctStars + (totals.combo % policy.streakLength ? 0 : policy.streakBonus)
    } else if (outcome === 'COMPLETED') {
      totals.gameStars += policy.completionStars
    } else {
      totals.combo = 0
      if (outcome === 'INCORRECT') {
        totals.evaluated++
      }
    }
  }
  totals.gameStars = Math.min(policy.gameLimit, totals.gameStars)
  totals.sessionStars += totals.gameStars
  return totals
}

function RewardSample({ policy }) {
  const [sample, setSample] = useState(null)
  const sequence = useRef(0)
  const examples = [
    ['Đúng', 'correct'], ['Cố gắng', 'effort'], ['Combo ×2', 2], ['Combo ×3', 3], ['Combo ×5', 5], ['Combo ×10', 10],
    ['Cô thưởng sao', 'teacher'], ['Hoàn thành', 'complete'],
  ]
  function show(kind) {
    const correct = typeof kind === 'number' ? kind : kind === 'complete' ? 5 : Number(kind === 'correct')
    const outcomes = Array.from({ length: correct }, () => 'CORRECT')
    if (kind === 'effort') outcomes.push('INCORRECT')
    const previous = previewTotals(policy, outcomes.slice(0, -1), 0)
    const rewards = previewTotals(policy, outcomes, kind === 'teacher' ? 1 : 0)
    setSample({ rewards, event: rewardChange(previous, rewards, ++sequence.current, kind === 'complete') })
  }
  return <details className="reward-sandbox" onToggle={event => { if (!event.currentTarget.open) setSample(null) }}>
    <summary>Thử hiệu ứng phần thưởng</summary>
    <div className="game-demo-actions">
      {examples.map(([label, kind]) => <button key={kind} type="button" className="button secondary" disabled={!policy}
        onClick={() => show(kind)}>{label}</button>)}
    </div>
    {sample && <TeachingClassroom header={<RewardStrip rewards={sample.rewards} event={sample.event}
      reaction="thinking" finished={sample.event.kind === 'complete'} />}>
      <div className="reward-sandbox-stage"><span className="letter-word">★</span></div>
    </TeachingClassroom>}
  </details>
}

export function GamePreview({ mode }) {
  const game = vocabularyModes[mode]
  const [name, Demo, steps, modes = []] = previews[mode]
  const [tab, setTab] = useState(['GUESS_PICTURE', 'FIND_OBJECTS', 'LUCKY_WHEEL'].includes(mode) ? 'teacher' : 'child')
  const [index, setIndex] = useState(0)
  const [state, setState] = useState({})
  const [outcomes, setOutcomes] = useState({})
  const [manualStars, setManualStars] = useState(0)
  const [policy, setPolicy] = useState(null)
  const [policyError, setPolicyError] = useState(false)
  const [event, setEvent] = useState(null)
  const previousReward = useRef(null)
  const update = useCallback(({ rewardOutcome, ...patch }) => {
    setState(previous => ({ ...previous, ...patch }))
    if (rewardOutcome) setOutcomes(previous => previous[index] ? previous : { ...previous, [index]: rewardOutcome })
  }, [index])
  const [options, setOptions] = useState({})
  const [version, setVersion] = useState(0)
  const finished = index === demoTotal
  const rewards = previewTotals(policy, outcomes, manualStars)
  useEffect(() => {
    const controller = new AbortController()
    void fetchJson('/api/reward-policy', undefined, controller.signal).then(setPolicy, () => {
      if (!controller.signal.aborted) setPolicyError(true)
    })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    const history = previousReward.current
    previousReward.current = { version, policy, rewards, finished, index }
    if (history?.version !== version || history?.policy !== policy) return
    const change = rewardChange(history.rewards, rewards, version + ':' + index + ':' + rewards.sessionStars,
      finished && !history.finished)
    if (change) setEvent(change)
    else if (history.index !== index) setEvent(null)
  })
  useEffect(() => () => cancelSpeech(), [tab, index, version])

  function reset() {
    setState({})
    setIndex(0)
    setOutcomes({})
    setManualStars(0)
    setEvent(null)
    setVersion(value => value + 1)
  }

  const grade = outcomes[index]
  const reaction = finished ? 'complete' : grade === 'CORRECT' ? 'correct' : grade === 'INCORRECT' ? 'effort'
    : state.selection && !state.revealed ? 'waiting' : mode === 'LISTEN_PICTURE' ? 'listening' : 'thinking'
  const activity = finished ? <><p role="status" className="game-demo-finished">Đã hoàn thành bài chơi thử!</p>
          <RewardSummary rewards={rewards} /></> :
          <div className="game-demo"><Demo key={version + ':' + index} {...{ mode, index, state, options }} teacher={tab === 'teacher'}
            update={update} advance={() => {
              setState({})
              setIndex(value => value + 1)
            }} /></div>

  return <section className="game-preview-page">
    <header className="panel game-preview-header">
      <a href={gamesPath} data-restore-scroll>← Quay lại danh sách trò chơi</a>
      <div className="game-preview-heading">
        <div className="game-preview-title">
          <span className={'step-icon ' + game.color}><Icon name={game.icon} size={25} /></span>
          <div><h1>{game.title}</h1><span lang="en">{name}</span></div>
        </div>
        <a className="button primary" href={studyPath({ game: mode })}>Sử dụng trò chơi <Icon name="arrow" /></a>
      </div>
      <p>{game.skill}</p>
    </header>
    <div className="panel game-preview-body">
      <div className="game-preview-toolbar">
        <p><strong>Bài chơi thử</strong>{tab !== 'child' && <> · Lượt {Math.min(index + 1, demoTotal)}/{demoTotal}</>}</p>
        <button type="button" className="button secondary" onClick={reset}>Chơi lại</button>
      </div>
      <nav className="game-demo-actions" aria-label="Góc nhìn chơi thử">
        {tabs.map(([key, label]) => <button type="button" className={'button ' + (tab === key ? 'primary' : 'quiet')}
          key={key} aria-pressed={tab === key} onClick={() => {
            if (key === 'how' || tab === 'child' && key !== 'child') setEvent(null)
            setTab(key)
          }}>{label}</button>)}
      </nav>
      {tab === 'how' ? <div className="game-demo-grid">
        <QuestMascot variant="guide" className="game-preview-guide" expression="teaching" animation="fade">
          <p>{game.help}</p>
        </QuestMascot>
        <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
        {modes.length > 0 && <ul aria-label="Chế độ chơi">{modes.map(item => <li key={item}>{item}</li>)}</ul>}
      </div> : <>
        {settings[mode] && <div className="game-demo-settings">
          {settings[mode].map(([key, label, values]) => <label key={key}>{label}
            <select value={options[key] ?? values[0][0]} onChange={event => {
              setOptions(previous => ({ ...previous, [key]: event.target.value }))
              reset()
            }}>{values.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
          </label>)}
        </div>}
        {tab === 'teacher' && <RewardStrip rewards={rewards} finished={finished} />}
        {tab === 'teacher' && <button type="button" className="button secondary" onClick={event => {
          if (event.detail <= 1) setManualStars(value => value + 1)
        }}>Thưởng sao</button>}
        {tab === 'teacher' && <RewardSample policy={policy} />}
        {policyError && <p role="status">Chưa tải được cách tính sao. Cô vẫn có thể chơi thử.</p>}
        {tab === 'teacher' ? activity : <TeachingClassroom
          header={<RewardStrip rewards={rewards} event={event} finished={finished}
            progress={!finished && { label: 'Lượt', number: index + 1, total: demoTotal, completed: index + Number(Boolean(outcomes[index])) }}
            mode={mode} reaction={reaction} step={version + ':' + index} />}>
          {activity}
        </TeachingClassroom>}
      </>}
    </div>
  </section>
}

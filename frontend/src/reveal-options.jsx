import React, { useId } from 'react'

export function RevealOptions({ autoReveal, setAutoReveal, disabled }) {
  const group = useId()
  return <fieldset className="room-play-options reveal-options" disabled={disabled}>
    <legend>Cách công bố đáp án</legend>
    <label><input type="radio" name={group} aria-label="Tự động công bố đáp án" aria-describedby={group + '-auto'}
      checked={autoReveal} onChange={() => setAutoReveal(true)} />
      <span><strong>Tự động công bố đáp án</strong><small id={group + '-auto'}>Hiển thị kết quả đúng/sai ngay khi bé hoàn thành câu trả lời.</small></span>
    </label>
    <label><input type="radio" name={group} aria-label="Cô công bố đáp án" aria-describedby={group + '-manual'}
      checked={!autoReveal} onChange={() => setAutoReveal(false)} />
      <span><strong>Cô công bố đáp án</strong><small id={group + '-manual'}>Bé chọn đáp án và chờ cô công bố kết quả.</small></span>
    </label>
  </fieldset>
}

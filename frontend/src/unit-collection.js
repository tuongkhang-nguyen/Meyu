const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' })
export const searchText = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replaceAll('đ', 'd').trim().replace(/\s+/g, ' ')

export function unitNumber(value) {
  const match = /^(?:(?:unit|chu de)\s+)?(\d+)$/.exec(searchText(value))
  const number = match ? Number(match[1]) : null
  return Number.isSafeInteger(number) ? number : null
}

export function visibleUnits(units, query, sort) {
  const term = searchText(query)
  const number = unitNumber(term)
  const exact = number == null ? [] : units.filter(({ fields }) => unitNumber(fields.unit_number) === number)
  const matching = number != null ? (number === 0 && !exact.length ? units.filter(({ fields }) => fields.unit_type === 'STARTER') : exact)
    : units.filter(({ fields }) => searchText([fields.title, fields.topic, fields.unit_number, fields.unit_type === 'STARTER' ? 'starter khởi động' : ''].join(' ')).includes(term))
  const numberOrder = (a, b) => {
    const rank = row => row.fields.unit_type === 'STARTER' ? -1 : unitNumber(row.fields.unit_number)
    const left = rank(a), right = rank(b)
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    return (left - right) * (sort === 'number-desc' ? -1 : 1)
  }
  return matching.sort((a, b) => (sort.startsWith('name')
    ? collator.compare(a.fields.title, b.fields.title) * (sort === 'name-desc' ? -1 : 1) : numberOrder(a, b))
    || (Number(a.fields.sort_order) || 0) - (Number(b.fields.sort_order) || 0))
}

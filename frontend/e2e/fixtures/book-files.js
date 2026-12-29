import { crc32, deflateSync } from 'node:zlib'

// A small .xlsx writer: { Sheet: [{ column: value }] }.
export function workbook(sheets) {
  const escape = value => String(value).replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char])
  const names = Object.keys(sheets)
  const column = index => String.fromCharCode(65 + index)
  const files = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>',
  }
  names.forEach((name, i) => {
    const columns = [...new Set(sheets[name].flatMap(Object.keys))]
    const rows = [columns, ...sheets[name].map(row => columns.map(key => row[key] ?? ''))]
    files[`xl/worksheets/sheet${i + 1}.xml`] = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
      + rows.map((cells, r) => `<row r="${r + 1}">` + cells.map((value, c) => value === '' ? ''
        : `<c r="${column(c)}${r + 1}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>'
  })
  const local = [], central = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from('<?xml version="1.0" encoding="UTF-8"?>' + text), title = Buffer.from(name)
    const head = Buffer.alloc(26)
    head.writeUInt16LE(20, 0)
    head.writeUInt16LE(0x5a21, 8)
    head.writeUInt32LE(crc32(data), 10)
    head.writeUInt32LE(data.length, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt16LE(title.length, 22)
    local.push(Buffer.from('PK\x03\x04'), head, title, data)
    const entry = Buffer.alloc(16)
    entry.writeUInt32LE(offset, 12)
    central.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), head, entry.subarray(2), title]))
    offset += 4 + head.length + title.length + data.length
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(18)
  end.writeUInt16LE(central.length, 4)
  end.writeUInt16LE(central.length, 6)
  end.writeUInt32LE(directory.length, 8)
  end.writeUInt32LE(offset, 12)
  return Buffer.concat([...local, directory, Buffer.from('PK\x05\x06'), end])
}

const pageWidth = 612, pageHeight = 792, columns = 4, perPage = 20

/** Where a word sits in the book: twenty pictures a page, each with its word printed underneath. */
export function place(index) {
  const slot = index % perPage
  return { page: 1 + Math.floor(index / perPage), x: .07 + .22 * (slot % columns), y: .1 + .17 * Math.floor(slot / columns), width: 88 / pageWidth, height: 88 / pageHeight }
}

export const cropOf = index => {
  const { page, x, y, width, height } = place(index)
  return { pdf_page: page, crop_x: x.toFixed(4), crop_y: y.toFixed(4), crop_width: width.toFixed(4), crop_height: height.toFixed(4) }
}

// A coloured ball on white paper, different for every word.
function ball(index, size) {
  const pixels = Buffer.alloc(size * size * 3, 255)
  const color = [40 + index * 53 % 170, 40 + index * 97 % 170, 40 + index * 31 % 170]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const distance = Math.hypot(x - size / 2 + .5, y - size / 2 + .5) / size
    if (distance < .4) color.forEach((value, c) => { pixels[(y * size + x) * 3 + c] = distance > .34 ? value >> 1 : value })
  }
  return deflateSync(pixels)
}

/** A picture book as a real PDF. */
export function pictureBook(words, { imageSize = 320, labels = true } = {}) {
  const pages = Math.ceil(words.length / perPage)
  const parts = [null]
  const add = value => parts.push(value) - 1
  const stream = (dict, data) => Buffer.concat([Buffer.from('<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n'), data, Buffer.from('\nendstream')])
  const catalog = add(''), tree = add('')
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const kids = []
  for (let page = 0; page < pages; page++) {
    const drawn = [`BT /F1 16 Tf 40 755 Td (Page ${page + 1}) Tj ET`], images = []
    words.slice(page * perPage, (page + 1) * perPage).forEach((word, slot) => {
      const index = page * perPage + slot, { x, y } = place(index)
      const left = x * pageWidth, bottom = pageHeight * (1 - y) - 88
      images.push(`/I${slot} ${add(stream(`/Type /XObject /Subtype /Image /Width ${imageSize} /Height ${imageSize} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`, ball(index, imageSize)))} 0 R`)
      drawn.push(`q 88 0 0 88 ${left.toFixed(2)} ${bottom.toFixed(2)} cm /I${slot} Do Q`)
      if (labels) drawn.push(`BT /F1 11 Tf ${(left + 18).toFixed(2)} ${(bottom - 14).toFixed(2)} Td (${word}) Tj ET`)
    })
    const content = add(stream('', Buffer.from(drawn.join('\n'))))
    kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${font} 0 R >> /XObject << ${images.join(' ')} >> >> /Contents ${content} 0 R >>`))
  }
  parts[catalog] = `<< /Type /Catalog /Pages ${tree} 0 R >>`
  parts[tree] = `<< /Type /Pages /Kids [${kids.map(id => id + ' 0 R').join(' ')}] /Count ${kids.length} >>`
  const chunks = [Buffer.from('%PDF-1.5\n')], offsets = []
  let size = chunks[0].length
  parts.slice(1).forEach((part, index) => {
    offsets.push(size)
    const object = Buffer.concat([Buffer.from(index + 1 + ' 0 obj\n'), Buffer.from(part), Buffer.from('\nendobj\n')])
    chunks.push(object)
    size += object.length
  })
  chunks.push(Buffer.from(`xref\n0 ${parts.length}\n0000000000 65535 f \n` + offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Size ${parts.length} /Root ${catalog} 0 R >>\nstartxref\n${size}\n%%EOF\n`))
  return Buffer.concat(chunks)
}

const numbers = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const things = ['kite', 'ball', 'lamp', 'boat', 'drum', 'cake', 'star', 'frog', 'tree', 'shoe', 'book', 'duck', 'moon', 'fish', 'bear', 'door', 'milk', 'nest', 'ring', 'sock']
/** Every word is different and none contains another. */
export const bookWords = count => Array.from({ length: count }, (_, index) => things[index % 20] + ' ' + numbers[Math.floor(index / 20)])

/** The curriculum workbook a teacher would import. `source` adds the picture columns of a word. */
export function curriculumWorkbook(code, words, source = () => ({}), info = {}) {
  const units = Math.ceil(words.length / perPage)
  const range = Array.from({ length: units }, (_, index) => index + 1)
  return workbook({
    Curriculum: [{ curriculum_code: code, title: 'Sách ' + code, ...info }],
    Units: range.map(unit => ({ unit_code: 'u' + unit, unit_number: unit, title: 'Topic ' + unit, unit_type: 'STANDARD', sort_order: unit })),
    Lessons: range.map(unit => ({ lesson_code: 'l' + unit, unit_code: 'u' + unit, title: 'Words ' + unit, lesson_type: 'WORDS', sort_order: 1 })),
    Vocabulary: words.map((word, index) => ({ vocabulary_code: 'v' + index, lesson_code: 'l' + (1 + Math.floor(index / perPage)), word, meaning: 'Nghĩa ' + index, ...source(index) })),
  })
}

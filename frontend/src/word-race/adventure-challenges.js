const clamp = value => Math.max(0, Math.min(1, value))
const tiles = { EXCAVATOR: 0, WORKER: 1, WORK_BARRIER: 2, WORK_MATERIALS: 3, WORKS_SIGN: 7, ANIMAL_SIGN: 7 }
const equipment = { BULLDOZER: 0, DUMP_TRUCK: 1, ROAD_ROLLER: 2, PIPES: 3 }
const sizes = { EXCAVATOR: .72, BULLDOZER: .61, DUMP_TRUCK: .68, ROAD_ROLLER: .54,
  WORKER: .34, WORK_BARRIER: .25, WORK_MATERIALS: .30, PIPES: .32, GUIDE_CONE: .14, WORK_FENCE: .31 }
const workCrew = ['shovel', 'barrow', 'hammer', 'plans', 'wave']
// Height is the grown animal in lane widths. Hips, leg top and leg width use the 320 px art tile.
const animals = {
  DUCK: { tile: 7, young: 10, height: .40, scales: [1, .62, .57, .63, .55], hips: [112, 152], top: 256, leg: 11, bird: true, lag: .126, spacing: 6, steps: 11, sway: .079, bounce: .027 },
  SHEEP: { tile: 1, height: .54, scales: [1, .83, .65], hips: [76, 100, 164, 188], top: 226, leg: 21, color: '#f7c9a8', hoof: '#5b4660', lag: .128, spacing: 12, steps: 7, sway: .024, bounce: .019 },
  RABBIT: { tile: 3, height: .42, scales: [1, .72, .60, .56], hips: [92, 172], top: 250, leg: 24, color: '#f1e8fa', hoof: '#f1e8fa', lag: .101, spacing: 9, steps: 7, sway: .040, hop: .20, pulse: .015 },
  COW: { tile: 0, height: .74, scales: [1, .72, .66], hips: [74, 104, 176, 206], top: 232, leg: 25, color: '#f6f4ff', hoof: '#4a3a52', lag: .153, spacing: 20, steps: 6, sway: .018, bounce: .017 },
  CHICKEN: { tile: 8, young: 11, height: .38, scales: [1, .55, .50, .58, .49, .53], hips: [112, 150], top: 256, leg: 10, bird: true, lag: .094, spacing: 7, steps: 14, sway: .056, bounce: .036, pulse: .006 },
  PIG: { tile: 2, height: .50, scales: [1, .68, .62, .72], hips: [76, 104, 174, 202], top: 234, leg: 24, color: '#ffa5bc', hoof: '#a8486a', lag: .118, spacing: 11, steps: 9, sway: .045, bounce: .023 },
  DEER: { tile: 4, height: .70, scales: [1, .70, .74], hips: [68, 92, 168, 192], top: 212, leg: 17, color: '#d98a4a', hoof: '#5b3a35', lag: .143, spacing: 15, steps: 8, sway: .025, hop: .075, pulse: .011 },
  HEDGEHOG: { tile: 5, height: .32, scales: [1, .66, .58, .61, .54], hips: [84, 116, 188, 222], top: 250, leg: 19, color: '#f7c99c', hoof: '#f7c99c', lag: .096, spacing: 6, steps: 13, sway: .037, bounce: .011 },
  GOOSE: { tile: 9, young: 10, height: .50, scales: [1, .90, .50, .52, .55], hips: [112, 150], top: 256, leg: 12, bird: true, lag: .121, spacing: 8, steps: 10, sway: .062, bounce: .020 },
  ELEPHANT: { tile: 6, height: 1.04, scales: [1, .62, .75], hips: [70, 108, 172, 206], top: 228, leg: 36, color: '#93b3e0', hoof: '#93b3e0', lag: .164, spacing: 22, steps: 5, sway: .022, bounce: .012 },
}
const outline = '#33264a'
const sheets = new WeakMap()

// Vector sheets are rasterized once; drawing the SVG itself every frame costs far more.
function sheet(image, scale) {
  let copy = sheets.get(image)
  if (!copy) {
    copy = document.createElement('canvas')
    copy.width = image.naturalWidth * scale
    copy.height = image.naturalHeight * scale
    copy.getContext('2d').drawImage(image, 0, 0, copy.width, copy.height)
    sheets.set(image, copy)
  }
  return copy
}

export function challengeScenery(event, advance, clock = 0) {
  if (event?.works) {
    const result = [{ kind: 'WORKS_SIGN', lane: 2.95, distance: event.start - 52 }]
    const layout = Math.floor(event.start) % 3
    for (const [index, section] of event.works.sections.entries()) {
      const side = section.clearLane === 2 ? -1 : 1
      const lane = (width) => 1 + side * width
      const equipmentType = ['DUMP_TRUCK', 'BULLDOZER', 'ROAD_ROLLER'][(layout + index) % 3]
      const vehicleZ = section.to + (section.to - section.from > 200 ? -188 : 40)
      const rollerMotion = equipmentType === 'ROAD_ROLLER' && clock ? Math.sin(clock / 1450 + event.id) * 13 : 0
      result.push(
        { kind: index === 0 ? 'EXCAVATOR' : equipmentType, lane: lane(2.61), side, distance: section.from + 86 },
        { kind: index === 0 ? equipmentType : 'WORK_MATERIALS', lane: lane(2.52), side, distance: vehicleZ + rollerMotion },
        { kind: 'WORKER', lane: lane(1.98), side, distance: section.from + 25, role: workCrew[(layout + index) % workCrew.length] },
        { kind: 'WORKER', lane: lane(2.12), side, distance: section.to - 42, role: workCrew[(layout + index + 2) % workCrew.length] },
        { kind: 'PIPES', lane: lane(2.12), distance: Math.min(section.to + 28, section.from + 224) },
        { kind: 'WORK_MATERIALS', lane: lane(2.07), distance: section.from + 115 },
        { kind: 'WORK_FENCE', lane: lane(1.81), distance: section.from + 54 },
        { kind: 'WORK_FENCE', lane: lane(1.81), distance: section.to - 17 })
      if (index === 0) for (const gap of [96, 65, 33]) result.push(
        { kind: 'GUIDE_CONE', lane: lane(1.72), distance: section.from - gap })
      if (index === event.works.sections.length - 1) for (const gap of [31, 76]) result.push(
        { kind: 'GUIDE_CONE', lane: lane(1.76), distance: section.to + gap })
    }
    return result
  }
  const crossing = event?.crossing
  const family = animals[crossing?.family]
  if (!family) return []
  const { phase, position, direction, elapsedMs, durationMs } = crossing
  const preparing = ['APPROACHING', 'BRAKING', 'WAITING'].includes(phase)
  const progress = phase === 'CROSSING' ? clamp((elapsedMs + advance) / durationMs) : preparing ? 0 : 1
  const group = [{ kind: 'ANIMAL_SIGN', lane: 2.96, distance: position - 174 }]
  if (crossing.officer) group.push({ kind: 'OFFICER', lane: direction > 0 ? 2.91 : -.91, side: direction,
    distance: position + 53, phase,
    signal: phase === 'APPROACHING' ? 0 : phase === 'BRAKING' ? clamp((elapsedMs + advance) / 420)
      : phase === 'CLEARING' ? 1 - clamp((elapsedMs + advance) / durationMs) : preparing || phase === 'CROSSING' ? 1 : 0 })
  const count = family.scales.length
  for (let index = 0; index < count; index++) {
    const fraction = clamp(progress * (1 + family.lag * (count - 1)) - index * family.lag)
    const travel = clamp(fraction + (family.pulse ?? 0) * Math.sin(fraction * Math.PI * 2 * family.steps))
    const from = -1.15 - index * .20
    const to = 3.39 + (count - index - 1) * .25
    const lane = from + (to - from) * travel
    group.push({ kind: 'CROSSING_ANIMAL', family: crossing.family, direction, index, travel,
      lane: direction > 0 ? lane : 2 - lane, distance: position + (count - index - 1) * family.spacing })
  }
  return group
}

export function paintWorkSurface(ctx, w, h, distance, project, sections, shape) {
  for (const section of sections) {
    const near = Math.max(-17, section.from - distance)
    const far = Math.min(568, section.to - distance)
    if (far <= near) continue
    const point = (lane, z) => {
      const p = project(lane, z)
      return [p.x * w, p.y * h]
    }
    for (const lane of [0, 1, 2]) {
      if (lane === section.clearLane) continue
      const patch = (left, right, color) => {
        const points = []
        for (let i = 0; i <= 9; i++) points.push(point(left, near + (far - near) * i / 9))
        for (let i = 9; i >= 0; i--) points.push(point(right, near + (far - near) * i / 9))
        shape(ctx, color, points)
      }
      ctx.save()
      ctx.globalAlpha = clamp((570 - near) / 160)
      patch(lane - .41, lane + .41, '#675e55')
      patch(lane - .37, lane + .37, '#b28866')
      patch(lane - .25, lane + .25, '#bc9778')
      for (let mark = Math.ceil((distance + near) / 22) * 22; mark < distance + far - 5; mark += 22) {
        const z = mark - distance
        const side = lane + Math.sin(mark * 237.13) * .27
        shape(ctx, '#8c6957', [point(side - .09, z), point(side - .025, z + 3), point(side + .10, z + 1), point(side + .058, z - 2)])
        shape(ctx, '#dbb497', [point(side - .07, z + 1), point(side - .023, z + 3), point(side + .07, z + 1.5)])
      }
      ctx.restore()
    }
  }
}

function drawLeg(ctx, definition, index, hip, stride, lift) {
  const { top, leg, bird } = definition
  const far = index % 2 === (bird ? 0 : 1)
  const foot = hip + stride * 26
  const ground = 312 - lift * 24
  const path = () => {
    ctx.beginPath()
    ctx.moveTo(hip, top)
    ctx.quadraticCurveTo(hip - stride * 8, (top + ground) / 2, foot, ground - (bird ? 6 : leg * .4))
    ctx.stroke()
  }
  ctx.strokeStyle = outline
  ctx.lineWidth = leg + 11
  path()
  if (bird) {
    ctx.beginPath()
    ctx.moveTo(foot - 6, ground - 11)
    ctx.lineTo(foot + 26, ground - 4)
    ctx.lineTo(foot - 10, ground - 3)
    ctx.closePath()
    ctx.lineWidth = 14
    ctx.stroke()
    ctx.strokeStyle = ctx.fillStyle = far ? '#d9701a' : '#ff9a2e'
    ctx.lineWidth = 4
    ctx.fill()
    ctx.stroke()
    ctx.lineWidth = leg
    path()
    return
  }
  ctx.strokeStyle = definition.color
  ctx.lineWidth = leg
  path()
  ctx.fillStyle = definition.hoof
  ctx.strokeStyle = outline
  ctx.lineWidth = 5.5
  ctx.beginPath()
  ctx.roundRect(foot - leg * .62, ground - leg * .78, leg * 1.42, leg * .80, leg * .34)
  ctx.fill()
  ctx.stroke()
  if (!far) return
  ctx.strokeStyle = '#33264a3d'
  ctx.lineWidth = leg
  path()
}

function drawAnimal(ctx, sprite, object, size, clock, ellipse) {
  const definition = animals[object.family]
  const walking = object.travel > 0 && object.travel < 1 && clock > 0
  const gait = object.travel * Math.PI * definition.steps * 2
  const hop = walking && definition.hop ? Math.max(0, Math.sin(gait)) * definition.hop : 0
  const bob = walking && !hop ? Math.abs(Math.sin(gait)) * definition.bounce : 0
  ellipse(ctx, '#1d2b5c4d', 0, 0, size * (.36 - .5 * hop), size * .065)
  // Art units from here on: 320 to the animal's full height, with the feet on the ground line.
  ctx.scale(object.direction * size / 320, size / 320)
  ctx.translate(-140, -314 - (hop + (bob || 0)) * 320)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const order = definition.bird ? [0, 1] : [1, 3, 0, 2]
  for (const i of order) {
    const phase = definition.bird ? i * Math.PI : (i === 0 || i === 3 ? 0 : Math.PI)
    const stride = !walking ? 0 : definition.hop ? Math.sin(gait) * (i < definition.hips.length / 2 ? -1 : 1) : Math.sin(gait + phase)
    if (definition.hips[i] == null) continue
    const lift = walking && !definition.hop ? Math.max(0, Math.cos(gait + phase)) : 0
    drawLeg(ctx, definition, i, definition.hips[i], stride, lift)
  }
  const tile = object.index && definition.young || definition.tile
  const atlas = sheet(sprite, 1.25)
  const cell = atlas.width / 4
  ctx.translate(140, 250)
  ctx.rotate(walking ? Math.sin(gait) * definition.sway * .6 : 0)
  ctx.drawImage(atlas, tile % 4 * cell, Math.floor(tile / 4) * cell, cell, cell, -140, -250, 320, 320)
}

function drawBoom(ctx, size, clock, ellipse) {
  const motion = clock ? Math.sin(clock / 940) : 0
  const arm = [[.30, -.34], [.54, -.69 + .042 * motion], [.72, -.63 + .062 * motion], [.88, -.23 + .12 * motion]]
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [width, color] of [[.087, '#795136'], [.064, '#f9b54f'], [.025, '#ffdf75']]) {
    ctx.strokeStyle = color
    ctx.lineWidth = width * size
    ctx.beginPath()
    arm.forEach(([x, y], index) => index ? ctx.lineTo(x * size, y * size) : ctx.moveTo(x * size, y * size))
    ctx.stroke()
  }
  const [x, y] = arm[3]
  ctx.fillStyle = '#746056'
  ctx.strokeStyle = '#4f4743'
  ctx.lineWidth = .013 * size
  ctx.beginPath()
  ctx.moveTo((x - .055) * size, (y - .035) * size)
  ctx.quadraticCurveTo((x + .04) * size, (y - .04) * size, (x + .087) * size, (y + .062) * size)
  ctx.lineTo((x + .042) * size, (y + .122) * size)
  ctx.lineTo((x - .071) * size, (y + .073) * size)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ellipse(ctx, '#fff0ad', arm[1][0] * size, arm[1][1] * size, size * .023, size * .023)
  if (clock) ellipse(ctx, '#d9b38642', x * size, -.055 * size, size * (.08 + .05 * (1 + motion)), size * .033)
}

// The officer faces the child. Each arm turns at its shoulder, so the sign rises to stop the kart
// and the open hand waves it on once the road is clear.
function drawOfficer(ctx, sprite, object, laneWidth, clock, ellipse) {
  // 388 art units from cap to shoes: an adult stands above the cow and deer, below the elephant.
  const unit = laneWidth * .90 / 388
  const atlas = sheet(sprite, 1.25)
  const cell = atlas.width / 3
  const side = object.side
  const released = ['CLEARING', 'ACCELERATING', 'COMPLETED'].includes(object.phase)
  const sway = clock ? Math.sin(clock / 260) : 0
  const breath = clock ? Math.sin(clock / 620) * 1.5 : 0
  ellipse(ctx, '#1f4f3366', 0, 0, unit * 88, unit * 17)
  ctx.scale(side * unit, unit)
  ctx.translate(-160, -446)
  const part = (index, x, turn) => {
    ctx.save()
    ctx.translate(x, 226 + breath)
    ctx.rotate(turn)
    ctx.translate(-x, -226)
    ctx.drawImage(atlas, index * cell, 0, cell, atlas.height, 0, 0, 320, 460)
    if (index === 1) {
      ctx.translate(50, 67)
      ctx.scale(side, 1)
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '900 29px system-ui'
      ctx.fillText('STOP', 0, 0)
    }
    ctx.restore()
  }
  part(2, 208, released ? .15 + sway * .42 : .95 - object.signal * .95 + sway * .05 * object.signal)
  ctx.drawImage(atlas, 0, 0, cell, atlas.height, 0, breath * .5, 320, 460)
  part(1, 112, -1.75 * (1 - object.signal) + sway * .06 * object.signal)
}

function drawWorkerTool(ctx, object, size, clock, ellipse) {
  const role = object.role
  const cycle = clock ? Math.sin(clock / (role === 'hammer' ? 143 : 315) + object.distance) : 0
  const vest = { shovel: '#ef955c', barrow: '#dadd76', hammer: '#63bba0', plans: '#f7cb68', wave: '#ef9d69' }[role]
  ctx.fillStyle = vest
  ctx.fillRect(-size * .08, -size * .445, size * .21, size * .235)
  ctx.fillStyle = '#fff4bc'
  ctx.fillRect(-size * .066, -size * .32, size * .18, size * .025)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size * .070
  ctx.strokeStyle = vest
  const handX = .26 + cycle * (role === 'wave' ? .08 : .045)
  const handY = role === 'plans' ? -.365 : role === 'wave' ? -.58 : -.34 + cycle * .07
  ctx.beginPath()
  ctx.moveTo(size * .10, size * -.42)
  ctx.lineTo(size * .21, size * -.40)
  ctx.lineTo(size * handX, size * handY)
  ctx.stroke()
  ellipse(ctx, '#edb38a', size * handX, size * handY, size * .034, size * .036)
  ctx.save()
  ctx.translate(handX * size, handY * size)
  if (role === 'shovel' || role === 'hammer') {
    ctx.rotate(role === 'shovel' ? -.62 + cycle * .35 : -.53 + cycle * .62)
    ctx.lineWidth = size * .022
    ctx.strokeStyle = '#865f49'
    ctx.beginPath()
    ctx.moveTo(0, -.12 * size)
    ctx.lineTo(0, (role === 'hammer' ? .066 : .33) * size)
    ctx.stroke()
    if (role === 'shovel') ellipse(ctx, '#a3b2a7', 0, .31 * size, size * .046, size * .065)
    else { ctx.fillStyle = '#95a7a8'; ctx.fillRect(-size * .049, -.146 * size, size * .132, size * .056) }
  } else if (role === 'barrow') {
    ctx.strokeStyle = '#617a71'
    ctx.lineWidth = size * .025
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(size * .30, size * .25)
    ctx.stroke()
    ctx.fillStyle = '#70aa91'
    ctx.beginPath()
    ctx.moveTo(size * .10, size * .05)
    ctx.lineTo(size * .40, size * .08)
    ctx.lineTo(size * .33, size * .23)
    ctx.lineTo(size * .22, size * .22)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ellipse(ctx, '#4c5d60', size * .30, size * .26, size * .046, size * .049)
    ellipse(ctx, '#b0c1b5', size * .30, size * .26, size * .021, size * .023)
  } else if (role === 'plans') {
    ctx.rotate(.10 + cycle * .16)
    ctx.fillStyle = '#b9dce6'
    ctx.fillRect(-size * .08, -size * .18, size * .23, size * .18)
    ctx.strokeStyle = '#689da8'
    ctx.lineWidth = size * .013
    ctx.strokeRect(-size * .045, -size * .145, size * .15, size * .10)
    ctx.strokeRect(size * .022, -size * .12, size * .063, size * .050)
  }
  ctx.restore()
}

function drawWorkFence(ctx, size) {
  ctx.strokeStyle = '#7b755e'
  ctx.lineWidth = size * .031
  ctx.strokeRect(-size * .37, -.50 * size, size * .74, size * .44)
  ctx.strokeStyle = '#bda980'
  ctx.lineWidth = size * .011
  for (let i = -3; i <= 3; i++) {
    const x = i * size * .094
    ctx.beginPath()
    ctx.moveTo(x, -.49 * size)
    ctx.lineTo(x, -.07 * size)
    ctx.stroke()
  }
  ctx.fillStyle = '#dfad73'
  ctx.fillRect(-size * .37, -.39 * size, size * .74, size * .042)
  ctx.fillRect(-size * .37, -.19 * size, size * .74, size * .042)
}

export function drawChallengeObject(ctx, art, object, point, w, h, clock, alpha, ellipse) {
  const animal = animals[object.family]
  const vehicle = equipment[object.kind]
  const officer = object.kind === 'OFFICER'
  const cone = object.kind === 'GUIDE_CONE'
  const fence = object.kind === 'WORK_FENCE'
  const tile = tiles[object.kind]
  if (tile == null && !animal && vehicle == null && !officer && !cone && !fence) return false
  const sprite = cone ? art.objects : vehicle != null ? art.construction
    : officer ? art.officer : animal ? art.animals : art.challenges
  if (!fence && (!sprite?.complete || !sprite.naturalWidth)) return true
  const sign = tile === 7
  const scale = sizes[object.kind] ?? .32
  const machine = object.kind === 'EXCAVATOR' || vehicle != null && object.kind !== 'PIPES'
  const size = animal ? point.half * Math.max(h * .95, Math.min(h * 2.6, w)) * 2 / 3 * animal.height * animal.scales[object.index]
    : Math.min(h * (.018 + scale * point.scale), w * point.half * (machine ? .96 : .58))
  if (size < 1) return true
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(point.x * w, point.y * h)
  if (officer) {
    // Same lane measure as the trees: an adult stays taller than the kart at any depth.
    drawOfficer(ctx, sprite, object, point.half * Math.max(h * 1.3, Math.min(h * 2.6, w)) * 2 / 3, clock, ellipse)
  } else if (animal) {
    drawAnimal(ctx, sprite, object, size, clock, ellipse)
  } else {
    ellipse(ctx, '#273c3a67', 0, 0, size * (sign ? .16 : .43), size * (sign ? .052 : .093))
    if (object.side) ctx.scale(object.side, 1)
    if (object.kind === 'EXCAVATOR') drawBoom(ctx, size, clock, ellipse)
    if (cone) {
      const cell = sprite.naturalWidth / 4
      ctx.drawImage(sprite, 0, 0, cell, cell, -size / 2, -size * .84, size, size)
    } else if (fence) {
      drawWorkFence(ctx, size)
    } else if (vehicle != null) {
      ctx.drawImage(sprite, vehicle * 256, 0, 256, 256, -size / 2, -size * .88, size, size)
    } else if (sign) {
      ctx.drawImage(sprite, 768 + (object.kind === 'ANIMAL_SIGN' ? 128 : 0), 256, 128, 256,
        -size / 4, -size * .90, size / 2, size)
    } else {
      ctx.drawImage(sprite, tile * 256, 0, 256, 256, -size / 2, -size * .89, size, size)
    }
    if (object.kind === 'WORKER') drawWorkerTool(ctx, object, size, clock, ellipse)
    if (object.kind === 'WORK_BARRIER') {
      const light = clock ? .70 + Math.sin(clock / 340 + object.id) * .19 : .72
      const radius = size * light
      ellipse(ctx, '#ffcd6e44', 0, -.56 * size, radius * .36, radius * .29)
      ellipse(ctx, '#fff0a0', 0, -.56 * size, size * .045, size * .032)
    }
  }
  ctx.restore()
  return true
}

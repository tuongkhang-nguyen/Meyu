const clamp = value => Math.max(0, Math.min(1, value))
const tiles = { EXCAVATOR: 0, WORKER: 1, WORK_BARRIER: 2, WORK_MATERIALS: 3, WORKS_SIGN: 7, ANIMAL_SIGN: 7 }
const equipment = { BULLDOZER: 0, DUMP_TRUCK: 1, ROAD_ROLLER: 2, PIPES: 3 }
const sizes = { EXCAVATOR: .72, BULLDOZER: .61, DUMP_TRUCK: .68, ROAD_ROLLER: .54,
  WORKER: .34, OFFICER: .36, WORK_BARRIER: .25, WORK_MATERIALS: .30, PIPES: .32, GUIDE_CONE: .14, WORK_FENCE: .31 }
const workCrew = ['shovel', 'barrow', 'hammer', 'plans', 'wave']
const animals = {
  DUCK: { tile: 4, original: true, scales: [1, .60, .55, .61, .53], size: .134, foot: '#cb8049', hips: [-.14, .09], lag: .126, spacing: 6, steps: 11, sway: .079, bounce: .027 },
  SHEEP: { tile: 5, original: true, scales: [1, .83, .65], size: .198, foot: '#746466', hips: [-.25, -.13, .12, .22], lag: .128, spacing: 12, steps: 7, sway: .024, bounce: .019 },
  RABBIT: { tile: 6, original: true, scales: [1, .70, .56, .52], size: .151, foot: '#aa7980', hips: [-.20, .145], lag: .101, spacing: 9, steps: 7, sway: .040, hop: .20, pulse: .015 },
  COW: { tile: 0, scales: [1, .70, .66], size: .246, foot: '#82747a', hips: [-.29, -.14, .13, .26], lag: .153, spacing: 20, steps: 6, sway: .018, bounce: .017 },
  CHICKEN: { tile: 1, scales: [1, .51, .46, .56, .45, .49], size: .126, foot: '#cb8854', hips: [-.11, .12], lag: .094, spacing: 7, steps: 14, sway: .056, bounce: .036, pulse: .006 },
  PIG: { tile: 2, scales: [1, .68, .62, .72], size: .179, foot: '#b47483', hips: [-.25, -.13, .12, .22], lag: .118, spacing: 11, steps: 9, sway: .045, bounce: .023 },
  DEER: { tile: 3, scales: [1, .67, .73], size: .218, foot: '#986955', hips: [-.24, -.14, .11, .25], lag: .143, spacing: 15, steps: 8, sway: .025, hop: .075, pulse: .011 },
  HEDGEHOG: { tile: 4, scales: [1, .62, .55, .57, .50], size: .120, foot: '#9c706a', hips: [-.21, -.12, .14, .23], lag: .096, spacing: 6, steps: 13, sway: .037, bounce: .011 },
  GOOSE: { tile: 5, scales: [1, .89, .56, .58, .62], size: .173, foot: '#c38353', hips: [-.12, .09], lag: .121, spacing: 8, steps: 10, sway: .062, bounce: .020 },
  ELEPHANT: { tile: 6, scales: [1, .62, .77], size: .263, foot: '#8396a5', hips: [-.25, -.12, .12, .24], lag: .164, spacing: 22, steps: 5, sway: .036, bounce: .016 },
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

function drawAnimal(ctx, sprite, object, size, clock, ellipse) {
  const definition = animals[object.family]
  const walking = object.travel > 0 && object.travel < 1 && clock > 0
  const gait = object.travel * Math.PI * definition.steps * 2
  const hop = walking && definition.hop ? Math.max(0, Math.sin(gait)) * size * definition.hop : 0
  const bob = walking && !hop ? Math.sin(gait) * size * (definition.bounce ?? .021) : 0
  ellipse(ctx, '#28413862', 0, 0, size * (.37 - .7 * hop / size), size * .078)
  ctx.translate(0, -hop + bob)
  ctx.scale(object.direction, 1)
  ctx.lineWidth = size * .069
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = definition.foot
  for (let i = 0; i < definition.hips.length; i++) {
    const hip = definition.hips[i] * size
    const stride = walking ? Math.sin(gait + i * Math.PI * (definition.hips.length > 2 ? .70 : 1)) : 0
    const lift = Math.max(0, stride) * .11 * size
    const toe = hip + stride * .14 * size
    ctx.beginPath()
    ctx.moveTo(hip, -.22 * size)
    ctx.quadraticCurveTo(hip - stride * .085 * size, -.085 * size, toe, -.018 * size - lift)
    ctx.lineTo(toe + size * .078, -.018 * size - lift)
    ctx.stroke()
  }
  const tile = definition.tile
  ctx.rotate(walking ? Math.sin(gait) * definition.sway : 0)
  ctx.drawImage(sprite, tile % 4 * 256, Math.floor(tile / 4) * 256, 256, 256, -size / 2, -size, size, size)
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

function drawOfficerSignal(ctx, object, size, clock) {
  const released = ['CLEARING', 'ACCELERATING', 'COMPLETED'].includes(object.phase)
  const pulse = released && clock ? Math.sin(clock / 180) * .070 : 0
  // The officer stands on the verge. The sign is part of the sprite, not a HUD cue.
  const handX = -.19 - object.signal * .095 - (released ? .12 : 0)
  const handY = -.34 - object.signal * .24 + pulse
  ctx.lineWidth = size * .064
  ctx.strokeStyle = '#587fa9'
  ctx.beginPath()
  ctx.moveTo(-size * .08, -.425 * size)
  ctx.lineTo(-size * .17, size * (handY + .085))
  ctx.lineTo(handX * size, handY * size)
  ctx.stroke()
  ctx.strokeStyle = '#efb990'
  ctx.lineWidth = size * .040
  ctx.beginPath()
  ctx.moveTo((handX + .042) * size, handY * size)
  ctx.lineTo(handX * size, handY * size)
  ctx.stroke()
  if (released) return
  ctx.save()
  ctx.translate(handX * size, (handY - .18) * size)
  ctx.scale(object.side, 1)
  ctx.strokeStyle = '#7a6253'
  ctx.lineWidth = size * .023
  ctx.beginPath()
  ctx.moveTo(0, .18 * size)
  ctx.lineTo(0, 0)
  ctx.stroke()
  const radius = size * .133
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const turn = Math.PI * (i / 4 + 1 / 8)
    const x = Math.cos(turn) * radius
    const y = Math.sin(turn) * radius
    if (i) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.closePath()
  ctx.fillStyle = '#e17963'
  ctx.fill()
  ctx.lineWidth = size * .012
  ctx.strokeStyle = '#fff2d8'
  ctx.stroke()
  ctx.fillStyle = '#fff8e8'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `800 ${Math.max(2, size * .072)}px system-ui`
  ctx.fillText('STOP', 0, size * .003)
  ctx.restore()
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
    : officer || animal && !animal.original ? art.families : art.challenges
  if (!fence && (!sprite?.complete || !sprite.naturalWidth)) return true
  const sign = tile === 7
  const scale = animal?.size ?? sizes[object.kind] ?? .32
  const juvenile = animal?.scales[object.index] ?? 1
  const machine = object.kind === 'EXCAVATOR' || vehicle != null && object.kind !== 'PIPES'
  const size = Math.min(h * (.018 + scale * point.scale), w * point.half * (machine ? .96 : .58)) * juvenile
  if (size < 1) return true
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(point.x * w, point.y * h)
  if (animal) {
    drawAnimal(ctx, sprite, object, size, clock, ellipse)
  } else {
    ellipse(ctx, '#273c3a67', 0, 0, size * (sign ? .16 : .43), size * (sign ? .052 : .093))
    if (object.side) ctx.scale(object.side, 1)
    if (object.kind === 'EXCAVATOR') drawBoom(ctx, size, clock, ellipse)
    if (officer) {
      ctx.drawImage(sprite, 768, 256, 256, 256, -size / 2, -size * .90, size, size)
      drawOfficerSignal(ctx, object, size, clock)
    } else if (cone) {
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

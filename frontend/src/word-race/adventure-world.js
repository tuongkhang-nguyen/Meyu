import { challengeScenery, drawChallengeObject, paintWorkSurface } from './adventure-challenges.js'

export const adventureArt = '/art/word-race/adventure/'
export const roadHorizon = .38
export const roadTop = .035
export const roadBottom = .49
const sight = 570
const art = {}
const tiles = { CONE: 0, CRATE: 1, ROCK: 2, TIRES: 3, PUDDLE: 4, BALL: 5, BUBBLE: 6, WORK_SIGN: 7,
  STAR: 8, MINI_FUEL: 9, NITRO: 10, LEAVES: 11, MINI_REPAIR: 12 }
const floating = new Set(['STAR', 'MINI_FUEL', 'MINI_REPAIR', 'NITRO', 'BUBBLE'])
// Reference heights over the same ground plane, from verge details to buildings.
const roadsideHeight = { flower: .081, shrub: .19, sign: .26, tree: .67, cottage: .74, windmill: 1.3 }
const zones = [
  { from: 0, trees: [-1, 0, 3, 4], canopy: .34, tint: [186, 218, 111] },
  { from: .22, trees: [1, -1, 2], canopy: .72, tint: [103, 166, 123] },
  { from: .43, trees: [5, 2, -1], canopy: .49, tint: [111, 195, 159] },
  { from: .64, trees: [4, 0, 2], canopy: .31, tint: [204, 199, 107] },
  { from: .84, trees: [3, 4, 0], canopy: .28, tint: [193, 210, 132] },
]
export const adventureMilestones = [.25, .50, .75, .90]
let objectAtlas

export function preloadAdventureArt() {
  if (art.objects) return
  for (const [key, file] of Object.entries({
    objects: 'road-objects.svg', valley: 'valley.jpg', tree: 'tree.png', fuel: 'fuel-station.jpg', repair: 'repair-station.jpg',
    trees: 'scenery-trees.png', props: 'scenery-props.png', cloud: 'scenery-cloud.png', treasure: 'treasure-chest.svg',
    challenges: 'road-challenges.svg',
    families: 'road-animal-families.svg', construction: 'construction-vehicles.svg',
  })) {
    const image = new Image()
    image.decoding = 'async'
    image.fetchPriority = key === 'fuel' || key === 'repair' ? 'low' : 'high'
    image.src = adventureArt + file
    art[key] = image
  }
}

function drawable(image) {
  return image?.complete && image.naturalWidth
}

// Keep gameplay lanes in world space. Only the camera projection bends the road.
export function projectRoad(distance, lane, offset) {
  const depth = Math.max(-.035, Math.min(1, offset / sight))
  const scale = (1 - depth) / (1 + 1.8 * depth)
  const half = roadTop + (roadBottom - roadTop) * scale
  const bend = Math.sin((distance + offset * .62) / 590) * .155 * depth * depth
  return { x: .5 + bend + (lane - 1) * half * 2 / 3, y: roadHorizon + (1 - roadHorizon) * scale, scale, half }
}

export function roadLaneAt(distance, x, y) {
  const scale = (y - roadHorizon) / (1 - roadHorizon)
  if (scale < 0 || scale > 1) return
  const offset = sight * (1 - scale) / (1 + 1.8 * scale)
  const center = projectRoad(distance, 1, offset)
  const relative = (x - center.x) / center.half
  if (Math.abs(relative) <= 1) return Math.min(2, Math.floor((relative + 1) * 1.5))
}

function shape(ctx, color, points) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fill()
}

function ellipse(ctx, color, x, y, width, height, angle = 0) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, width, height, angle, 0, Math.PI * 2)
  ctx.fill()
}

function gradient(ctx, yStart, yEnd, ...colors) {
  const gradient = ctx.createLinearGradient(0, yStart, 0, yEnd)
  colors.forEach(([stop, color]) => gradient.addColorStop(stop, color))
  return gradient
}

function random(seed) {
  const hash = Math.imul(seed ^ (seed >>> 11), 0x45d9f3b)
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296
}

const clamp = value => Math.max(0, Math.min(1, value))

function zoneAt(progress) {
  for (let i = zones.length - 1; i > 0; i--) if (progress >= zones[i].from) return i
  return 0
}

function blendToZone(progress, index) {
  return clamp((progress - zones[index].from + .035) / .07)
}

function paintEnvironment(ctx, w, h, distance, finish, clock, gradients) {
  ctx.fillStyle = gradients.sky
  ctx.fillRect(0, 0, w, h)
  if (drawable(art.valley)) {
    const scale = Math.max(w * 1.09 / art.valley.naturalWidth, h * .63 / art.valley.naturalHeight)
    const width = art.valley.naturalWidth * scale
    const height = art.valley.naturalHeight * scale
    const left = (w - width) * (.5 + Math.sin(distance / 1380) * .27)
    ctx.drawImage(art.valley, left, -h * .025, width, height)
  }
  if (drawable(art.cloud)) {
    ctx.globalAlpha = .78
    for (let i = 0; i < 3; i++) {
      const x = ((.06 + i * .43 + clock * .000003 * (i + 1) + distance * .000021) % 1.35 - .23) * w
      const y = h * [.035, .092, .055][i]
      const width = Math.min(w * .22, h * .44) * (.78 + i * .12)
      ctx.drawImage(art.cloud, x, y, width, width * art.cloud.naturalHeight / art.cloud.naturalWidth)
    }
    ctx.globalAlpha = 1
  }
  paintBirds(ctx, w, h, clock)
  ctx.fillStyle = gradients.meadow
  ctx.fillRect(0, h * .46, w, h * .54)
  const progress = distance / finish
  const next = zones.findIndex(zone => zone.from > progress + .035)
  const index = next < 0 ? zones.length - 1 : Math.max(0, next - 1)
  const blend = index === 0 ? 1 : blendToZone(progress, index)
  const tint = zones[index].tint.map((channel, i) => Math.round(channel * blend + zones[Math.max(0, index - 1)].tint[i] * (1 - blend)))
  const drift = Math.sin(distance / 1040) * .035
  ctx.fillStyle = gradients.haze
  ctx.fillRect(0, h * .27, w, h * .19)
  for (const side of [-1, 1]) {
    ctx.save()
    if (side === 1) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    ctx.fillStyle = '#79b68b'
    ctx.beginPath()
    ctx.moveTo(0, h * (.32 + drift * side))
    ctx.bezierCurveTo(w * .15, h * .28, w * .31, h * .47, w * .53, h * .383)
    ctx.lineTo(w * .53, h * .64)
    ctx.lineTo(0, h * .64)
    ctx.fill()
    ctx.fillStyle = gradients.slope
    ctx.beginPath()
    ctx.moveTo(0, h * (.415 - drift * side))
    ctx.bezierCurveTo(w * .14, h * .347, w * .28, h * .51, w * .49, h * .39)
    ctx.lineTo(w * .49, h)
    ctx.lineTo(0, h)
    ctx.fill()
    ctx.fillStyle = `rgba(${tint.join(',')},.26)`
    ctx.fill()
    ctx.restore()
  }
  const river = blendToZone(progress, 2) * (1 - blendToZone(progress, 3))
  if (river > 0) paintRiver(ctx, w, h, distance, clock, river)
}

function paintBirds(ctx, w, h, clock) {
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#395f68ae'
  ctx.lineWidth = Math.max(1, h * .0024)
  for (let i = 0; i < 4; i++) {
    const x = ((.21 + i * .027 + clock / 68000) % 1.15 - .08) * w
    const y = h * (.12 + i % 3 * .016)
    const radius = h * (.008 - i * .0006)
    const wing = Math.sin(clock / 215 + i) * radius * .32
    ctx.beginPath()
    ctx.moveTo(x - radius, y - wing - radius * .3)
    ctx.quadraticCurveTo(x - radius * .45, y - radius * .65, x, y)
    ctx.quadraticCurveTo(x + radius * .48, y - radius * .65, x + radius, y - wing - radius * .3)
    ctx.stroke()
  }
}

function paintRiver(ctx, w, h, distance, clock, alpha) {
  const water = gradient(ctx, h * .36, h, [0, '#c3efe1'], [.55, '#65cbd7'], [1, '#3289ae'])
  ctx.save()
  ctx.globalAlpha = alpha * .83
  ctx.translate(w, 0)
  ctx.scale(-1, 1)
  function ribbon(width) {
    const bend = Math.sin(distance / 585) * w * .041
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(w * .40, h * .352)
    ctx.bezierCurveTo(w * .46, h * .43, w * .22 + bend, h * .44, w * .205, h * .60)
    ctx.bezierCurveTo(w * .18 - bend, h * .77, w * .001, h * .64, -w * .13, h)
    ctx.stroke()
  }
  ctx.strokeStyle = '#b7d3a2'
  ribbon(h * .069)
  ctx.strokeStyle = water
  ribbon(h * .052)
  ctx.strokeStyle = '#d4fff4a8'
  ctx.setLineDash([h * .051, h * .049])
  ctx.lineDashOffset = -(distance * .29 + clock / 80)
  ribbon(h * .004)
  ctx.restore()
}

function strip(ctx, color, project, w, h, far, near, lane) {
  far = Math.min(sight, far)
  if (far <= near) return
  const points = []
  const steps = Math.ceil((far - near) / 30)
  for (const side of [-1, 1]) {
    for (let i = 0; i <= steps; i++) {
      const ratio = (side < 0 ? i : steps - i) / steps
      const p = project(1 + lane * side, near + (far - near) * ratio)
      points.push([p.x * w, p.y * h])
    }
  }
  shape(ctx, color, points)
}

function paintRoad(ctx, w, h, distance, project, asphalt, edgeShade) {
  const { x: horizon, y } = project(1, sight)
  shape(ctx, '#9aafa0', [[w * (horizon - .015), h * (y - .022)], [w * (horizon + .015), h * (y - .022)],
    [w * (horizon + roadTop), h * y], [w * (horizon - roadTop), h * y]])
  strip(ctx, '#537e56', project, w, h, sight, 0, 1.73)
  strip(ctx, '#97ac78', project, w, h, sight, 0, 1.65)
  strip(ctx, '#d6c49e', project, w, h, sight, 0, 1.59)
  for (let i = Math.floor((distance + sight) / 25); i >= Math.floor(distance / 25); i--) {
    strip(ctx, i % 2 ? '#cf996d' : '#f9e8bb', project, w, h, (i + 1) * 25 - distance, Math.max(0, i * 25 - distance), 1.555)
  }
  strip(ctx, asphalt, project, w, h, sight, 0, 1.5)
  strip(ctx, edgeShade, project, w, h, sight, 0, 1.5)
  // World-space flecks grow with the road instead of sliding as a flat screen texture.
  for (let i = Math.floor(distance / 18); i <= Math.floor((distance + sight) / 18); i++) {
    for (let j = 0; j < 6; j++) {
      const seed = i * 193 + j * 47
      const offset = i * 18 + random(seed + 13) * 18 - distance
      if (offset < 0 || offset > sight) continue
      const point = project(-.43 + random(seed + 7) * 2.86, offset)
      const size = h * (.00025 + point.scale * .0019)
      ctx.fillStyle = j % 2 ? '#e1ebce29' : '#273d4a36'
      ctx.fillRect(w * point.x, h * point.y, size * 2.1, size)
    }
  }
  for (let i = Math.floor((distance + sight) / 53); i >= Math.floor(distance / 53); i--) {
    const near = Math.max(0, i * 53 - distance)
    const far = Math.max(0, i * 53 + 26 - distance)
    if (far === near) continue
    for (const lane of [.5, 1.5]) {
      const points = (offset, edge) => {
        const point = project(lane + edge, offset)
        return [point.x * w, point.y * h]
      }
      shape(ctx, '#253f5166', [points(far, -.034), points(far, .04), points(near, .04), points(near, -.034)])
      shape(ctx, '#fff4cf', [points(far, -.024), points(far, .025), points(near, .025), points(near, -.024)])
    }
  }
}

function flowerPatch(ctx, x, y, size, seed, sway) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(sway)
  const variety = Math.floor(random(seed + 268) * 3)
  for (let j = 0; j < 5; j++) {
    const dx = (random(seed + j * 19) - .5) * size * 1.5
    const dy = size * (.35 + random(seed + j * 31) * .6)
    ctx.strokeStyle = j % 2 ? '#477640' : '#60974e'
    ctx.lineWidth = Math.max(.65, size * .042)
    ctx.beginPath()
    ctx.moveTo(dx * .65, 0)
    ctx.quadraticCurveTo(dx * .8, -dy * .68, dx, -dy)
    ctx.stroke()
    if (j % 2) ellipse(ctx, '#ace07e', dx * .68, -dy * .45, size * .13, size * .058, -.5)
    const radius = size * .12
    if (variety === 1) {
      for (let tier = 0; tier < 3; tier++) {
        ellipse(ctx, tier % 2 ? '#d8c8f0' : '#a990c5', dx + (tier % 2 ? -1 : 1) * radius * .43,
          -dy - tier * radius * .63, radius * (1 - tier * .16), radius * .45, -.32)
      }
      continue
    }
    if (variety === 2) {
      ellipse(ctx, '#cfe093', dx - radius * .75, -dy * .78, radius * 1.83, radius * .43, .72)
      ellipse(ctx, '#9ac879', dx + radius * .6, -dy * .69, radius * 1.5, radius * .37, -.78)
      continue
    }
    const petal = ['#ffdf77', '#ffd0dc', '#fff4da', '#c7bcf7'][Math.floor(random(seed + 21) * 4)]
    for (let k = 0; k < 5; k++) {
      const angle = k * Math.PI * .4
      ellipse(ctx, petal, dx + Math.cos(angle) * radius, -dy + Math.sin(angle) * radius, radius *.71, radius *.71)
    }
    ellipse(ctx, '#eda94d', dx, -dy, radius * .59, radius * .59)
  }
  ctx.restore()
}

function roadsideFence(ctx, projectPoint, offset, step, side, h) {
  const front = projectPoint(offset, side, 1.84)
  const back = projectPoint(offset + step, side, 1.84)
  const high = h * (.008 + front.scale * .12)
  const farHigh = h * (.008 + back.scale * .12)
  for (const level of [.43, .79]) {
    const a = front.y - high * level
    const b = back.y - farHigh * level
    shape(ctx, '#9e6b4a', [[front.x, a], [back.x, b], [back.x, b + farHigh * .14], [front.x, a + high * .14]])
    shape(ctx, '#efbc81', [[front.x, a], [back.x, b], [back.x, b + farHigh * .045], [front.x, a + high * .045]])
  }
  ellipse(ctx, '#50674043', front.x + high * .12, front.y, high * .23, high * .09)
  ctx.fillStyle = '#885b3e'
  ctx.fillRect(front.x - high * .08, front.y - high, high * .16, high)
  ctx.fillStyle = '#e0a86e'
  ctx.fillRect(front.x - high * .07, front.y - high, high * .09, high)
}

function drawScenicSprite(ctx, image, index, x, y, size) {
  if (!drawable(image)) return
  ctx.save()
  ctx.translate(x, y)
  if (index < 0) {
    const width = size * image.naturalWidth / image.naturalHeight
    ctx.drawImage(image, -width * .5, -size * .97, width, size)
  }
  else {
    const tile = image.naturalWidth / 3
    ctx.drawImage(image, index % 3 * tile, Math.floor(index / 3) * tile, tile, tile, -size * .5, -size * .98, size, size)
  }
  ctx.restore()
}

function windmillSails(ctx, x, y, size, clock) {
  ctx.save()
  ctx.translate(x + size * .005, y - size * .581)
  ctx.rotate(clock / 1640)
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2)
    shape(ctx, '#78533d', [[-size * .01, 0], [-size * .013, -size * .34], [size * .06, -size * .339], [size * .092, -size * .074]])
    shape(ctx, '#f8e3a6', [[0, -size * .09], [-size * .002, -size * .32], [size * .048, -size * .318], [size * .071, -size * .086]])
    ctx.strokeStyle = '#bd9060'
    ctx.lineWidth = size * .006
    for (const height of [.13, .20, .27]) {
      ctx.beginPath()
      ctx.moveTo(0, -size * height)
      ctx.lineTo(size * (.08 - height * .10), -size * height)
      ctx.stroke()
    }
  }
  ellipse(ctx, '#ffcc78', 0, 0, size * .023, size * .023)
  ctx.restore()
}

function pennant(ctx, x, y, size, clock, seed) {
  const tip = Math.sin(clock / 205 + seed) * size * .10
  ctx.fillStyle = '#8a6344'
  ctx.fillRect(x - size * .025, y - size, size * .05, size)
  const colors = ['#e48775', '#f0c764', '#79bac9', '#c8a2d9']
  shape(ctx, colors[Math.floor(random(seed) * colors.length)],
    [[x, y - size], [x + size * .57, y - size * .86 + tip], [x, y - size * .68]])
}

function paintScenery(ctx, w, h, distance, finish, clock, entry, project) {
  const step = 52
  const landmark = finish * .715
  function pointAt(offset, side, edge) {
    const p = project(1 + side * edge, offset)
    return { x: p.x * w, y: p.y * h, scale: p.scale }
  }
  function prop(offset, side, lateral, kind, variation = 1) {
    const anchor = pointAt(offset, side, lateral)
    const verge = pointAt(offset, side, 1.66)
    const clearance = Math.abs(anchor.x - verge.x)
    const size = Math.min(h * roadsideHeight[kind] * (.055 + anchor.scale * .945) * variation, clearance * 1.83)
    return { ...anchor, size }
  }
  for (let i = Math.floor((distance + sight) / step); i >= Math.floor((distance - 40) / step); i--) {
    for (const side of [-1, 1]) {
      const seed = i * 812 + side * 131
      const mill = side < 0 && i === Math.floor(landmark / step)
      const world = mill ? landmark : i * step + random(seed + 9) * 25
      const offset = world - distance
      if (offset < -40 || offset > sight) continue
      const progress = (distance + offset) / finish
      const zoneIndex = zoneAt(progress + (random(seed + 72) - .5) * .045)
      const zone = zones[zoneIndex]
      const choose = random(seed + 37)
      const lateral = 1.99 + random(seed + 26) * .47
      const point = prop(offset, side, lateral, 'flower')
      const alpha = clamp((sight - offset) / 112) * clamp((offset + 40) / 32)
      const tree = choose < zone.canopy && i % 3 !== (side > 0 ? 0 : 1)
      const frame = Math.floor(random(seed + 82) * zone.trees.length)
      const previousSeed = seed - 812
      const prior = Math.floor(random(previousSeed + 82) * zone.trees.length)
      const variety = zone.trees[frame === prior ? (frame + 1) % zone.trees.length : frame]
      ctx.save()
      ctx.globalAlpha = alpha * (side > 0 && entry ? clamp((Math.abs(world - entry.distance) - 115) / 65) : 1)
      const fence = zoneIndex === 0 && (i + (side === 1 ? 3 : 0)) % 9 < 4
      if (mill) {
        const anchor = prop(offset, side, 3.8, 'windmill')
        ellipse(ctx, '#395a464f', anchor.x, anchor.y, anchor.size * .38, anchor.size * .063)
        drawScenicSprite(ctx, art.props, 3, anchor.x, anchor.y, anchor.size)
        if (drawable(art.props)) windmillSails(ctx, anchor.x, anchor.y, anchor.size, clock)
      } else if (fence) roadsideFence(ctx, pointAt, i * step - distance, step, side, h)
      else if (i % 19 === (side === 1 ? 4 : 11)) {
        const sign = prop(offset, side, lateral + .16, 'sign')
        ellipse(ctx, '#3e60434c', sign.x, sign.y, sign.size * .22, sign.size * .051)
        drawScenicSprite(ctx, art.props, 5, sign.x, sign.y, sign.size)
      } else if (tree || zoneIndex >= 3 && choose > .88) {
        const anchor = prop(offset, side, tree ? 3.05 + random(seed + 5) * .95 : 3.7,
          tree ? 'tree' : 'cottage', .78 + random(seed + 5) * .45)
        const { x, y, size } = anchor
        ellipse(ctx, '#395a464b', x + side * size * .06, y, size * .34, size * .06, -.08)
        if (tree) drawScenicSprite(ctx, variety < 0 ? art.tree : art.trees, variety, x, y, size)
        else drawScenicSprite(ctx, art.props, 2, x, y, size)
      } else {
        const size = point.size * .54
        if (choose < .52 || zoneIndex === 1 && choose < .75) {
          const shrub = prop(offset, side, lateral + .23, 'shrub', .68 + random(seed + 15) * .48)
          ellipse(ctx, '#49664751', shrub.x, shrub.y, shrub.size * .36, shrub.size * .075)
          drawScenicSprite(ctx, art.props, i % 3 ? 0 : 1, shrub.x, shrub.y, shrub.size)
        } else if (choose > .79 && zoneIndex >= 3) {
          if (i % 3) pennant(ctx, point.x, point.y, size * 2.4, clock, seed)
          else drawScenicSprite(ctx, art.props, 4, point.x, point.y, size * 3)
        } else if (choose > .76 || zoneIndex === 2 && choose > .58) {
          ellipse(ctx, '#52664766', point.x, point.y, size * .61, size * .21)
          ellipse(ctx, '#8e9f8c', point.x, point.y - size * .12, size * .42, size * .31, -.24)
          ellipse(ctx, '#c3c7a9', point.x - size * .12, point.y - size * .22, size * .24, size * .087, -.24)
        } else {
          flowerPatch(ctx, point.x, point.y, size * .62, seed, Math.sin(clock / 530 + i) * .10)
          if (zoneIndex !== 1 && choose < .66) flowerPatch(ctx, point.x + side * size * .5, point.y,
            size * .44, seed + 124, Math.sin(clock / 470 + i) * .09)
        }
      }
      ctx.restore()
    }
  }
}

function paintRoadsideLife(ctx, w, h, clock) {
  for (const side of [-1, 1]) {
    const span = clock / 4700 + (side + 1) * .2
    const beat = span % 1
    const x = w * (side < 0 ? .075 : .925) + w * .036 * Math.sin(span * 3)
    const y = h * (.48 + .16 * beat + .025 * Math.sin(span * 16))
    const size = h * .016
    const wing = size * (.42 + .58 * Math.abs(Math.cos(clock / 58)))
    ellipse(ctx, '#efb991dd', x - wing * .4, y, wing * .49, size * .44, -.52)
    ellipse(ctx, '#ffd5a9ee', x + wing * .4, y, wing * .49, size * .44, .52)
    if (Math.floor(span) % 3 !== 0 || beat > .64) continue
    const leafX = w * (side < 0 ? .13 : .86) + side * w * beat * .11
    const leafY = h * (.28 + beat * .56)
    ellipse(ctx, '#b2bc60bc', leafX, leafY, size * .54, size * .24, span * 3)
  }
}

function paintSpeedPad(ctx, w, h, project, lane, offset, length, clock) {
  const near = Math.max(-18, offset)
  const far = Math.min(sight - 1, offset + length)
  if (far <= near) return
  const point = (x, z) => {
    const p = project(lane + x, z)
    return [p.x * w, p.y * h]
  }
  const ribbon = (left, right, color) => {
    const edges = []
    for (let i = 0; i <= 7; i++) edges.push(point(left, near + (far - near) * i / 7))
    for (let i = 7; i >= 0; i--) edges.push(point(right, near + (far - near) * i / 7))
    shape(ctx, color, edges)
  }
  ctx.save()
  ctx.globalAlpha = clamp((sight - near) / 96)
  const ends = gradient(ctx, point(0, far)[1], point(0, near)[1], [0, '#3c858d'], [.68, '#216879'], [1, '#184e63'])
  ribbon(-.46, .46, '#293e51a8')
  ribbon(-.42, .42, ends)
  ribbon(-.405, -.352, '#7be7db')
  ribbon(.352, .405, '#86e9dc')
  ribbon(-.28, .28, '#45ced333')
  for (let i = 0; i < 3; i++) {
    const tail = offset + 6 + i * (length - 18) / 3
    const arrow = [[-.30, 1], [0, 9], [.30, 1], [.30, 6], [0, 15], [-.30, 6]]
      .map(([laneOffset, forward]) => point(laneOffset, Math.max(near, Math.min(far, tail + forward))))
    ctx.globalAlpha = clamp((sight - near) / 96) * (.78 + (clock ? .22 * Math.sin(clock / 170 - i * .9) : 0))
    shape(ctx, '#c6fff1', arrow)
  }
  ctx.restore()
}

function paintTreasure(ctx, size, clock, opening, sampleAdvance) {
  if (!drawable(art.treasure)) return
  const open = opening ? (clock ? clamp((opening.elapsedMs + sampleAdvance) / 190) : 1) : 0
  const settle = 1 - (1 - open) ** 3
  ellipse(ctx, '#213b3a73', 0, 0, size * .40, size * .095)
  const left = -size / 2
  const top = -size * .91
  const tile = art.treasure.naturalHeight
  ctx.drawImage(art.treasure, 0, 0, tile, tile, left, top, size, size)
  const glow = size * (.18 + settle * .31)
  const lightY = -size * (.45 + settle * .13)
  if (glow >= 1) {
    const light = ctx.createRadialGradient(0, lightY, 0, 0, lightY, glow)
    light.addColorStop(0, opening ? '#fff9b5df' : '#ffe89584')
    light.addColorStop(.46, opening ? '#ffd8637d' : '#f9ba492e')
    light.addColorStop(1, '#ffcb5300')
    ctx.fillStyle = light
    ctx.fillRect(-glow, lightY - glow, glow * 2, glow * 2)
  }
  const lidHeight = size * (1 - settle * .44)
  ctx.drawImage(art.treasure, tile, 0, tile, tile, left, top - size * settle * .28, size, lidHeight)
  if (!clock) return
  for (let i = 0; i < (opening ? 5 : 2); i++) {
    const pulse = .4 + .6 * Math.max(0, Math.sin(clock / 190 + i * 2.4))
    const x = (random(514 + i) - .5) * size * (opening ? 1.12 : .86)
    const y = lightY - size * (.13 + random(63 + i) * (opening ? .62 : .31))
    const r = size * (.028 + random(23 + i) * .033) * pulse
    shape(ctx, '#fff2b8', [[x, y - r], [x + r * .27, y - r * .2], [x + r, y],
      [x + r * .27, y + r * .2], [x, y + r], [x - r * .27, y + r * .2], [x - r, y], [x - r * .27, y - r * .2]])
  }
}

function paintObjects(ctx, w, h, distance, clock, objects, project, opening, sampleAdvance) {
  if (!drawable(art.objects)) return
  if (!objectAtlas) {
    objectAtlas = document.createElement('canvas')
    objectAtlas.width = objectAtlas.height = 1280
    objectAtlas.getContext('2d').drawImage(art.objects, 0, 0, objectAtlas.width, objectAtlas.height)
  }
  const tile = objectAtlas.width / 4
  for (let i = objects.length - 1; i >= 0; i--) {
    const { object, fade, impact } = objects[i]
    const offset = object.distance - distance
    if (offset < -45 || offset > sight) continue
    const point = project(object.lane, offset)
    const halfLane = (roadTop + (roadBottom - roadTop) * point.scale) * w / 3
    const chest = object.kind === 'TREASURE'
    const size = Math.min(h * (.030 + (chest ? .39 : .265) * point.scale), halfLane * 1.82)
    const x = point.x * w
    const y = point.y * h
    const alpha = clamp((sight - offset) / 85) * (fade == null ? clamp((offset + 45) / 24) : 1 - fade)
    if (!alpha) continue
    if (drawChallengeObject(ctx, art, object, point, w, h, clock, alpha, ellipse)) continue
    const index = tiles[object.kind]
    if (index == null && !chest) continue
    const collected = floating.has(object.kind)
    const float = collected ? Math.sin(clock / 300 + object.id) * size * .065 : 0
    ctx.save()
    ctx.globalAlpha = alpha
    if (chest) {
      ctx.translate(x, y)
      paintTreasure(ctx, size, clock, opening?.objectId === object.id ? opening : null, sampleAdvance)
      ctx.restore()
      continue
    }
    if (collected) ellipse(ctx, '#28464055', x, y, size * .30, size * .065)
    ctx.translate(x, y)
    if (impact) {
      if (object.kind === 'CONE' || object.kind === 'WORK_SIGN') ctx.rotate(fade * 1.4)
      if (object.kind === 'BALL') ctx.translate(fade * size * .8, -Math.sin(fade * Math.PI) * size * .45)
    }
    const spin = object.kind === 'STAR' ? 1 - Math.abs(Math.sin(clock / 650 + object.id)) * .20 : 1
    ctx.drawImage(objectAtlas, index % 4 * tile, Math.floor(index / 4) * tile, tile, tile,
      -size * .5 * spin, -size * (collected ? .88 : .84) + float, size * spin, size)
    if (fade == null && collected && object.kind !== 'BUBBLE' && Math.sin(clock / 280 + object.id) > .66) {
      const radius = size * .095
      const py = -size * .61 + float
      const px = size * .29
      shape(ctx, '#fffbd3', [[px, py - radius], [px + radius * .28, py - radius * .23], [px + radius, py],
        [px + radius * .28, py + radius * .23], [px, py + radius], [px - radius * .28, py + radius * .23],
        [px - radius, py], [px - radius * .28, py - radius * .23]])
    }
    ctx.restore()
  }
}

function paintStationEntry(ctx, w, h, distance, entry, phase, project) {
  if (!entry) return
  const offset = entry.distance - distance
  if (offset < -140 || offset > 385) return
  const repair = entry.type === 'REPAIR'
  ctx.save()
  ctx.globalAlpha = clamp((385 - offset) / 120)
  if (phase === 'STATION_APPROACH' || phase === 'DEPARTING') {
    const point = (lane, relative) => {
      const p = project(lane, offset + relative)
      return [p.x * w, p.y * h]
    }
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.min(w * .041, h * .10) * (.19 + project(2.9, offset).scale * .81)
    ctx.strokeStyle = '#acac83'
    ctx.beginPath()
    ctx.moveTo(...point(2.73, -55))
    ctx.bezierCurveTo(...point(2.89, -25), ...point(3.32, 2), ...point(3.77, 39))
    ctx.stroke()
  }
  const signOffset = offset - 69
  if (signOffset < -25) {
    ctx.restore()
    return
  }
  const sign = project(2.73, signOffset)
  const signSize = Math.min(w * .082, h * (.024 + sign.scale * .084))
  const signY = sign.y * h - signSize * 1.7
  const signX = sign.x * w - signSize * .15
  ctx.fillStyle = '#795c43'
  ctx.fillRect(signX, signY, signSize * .13, signSize * 1.7)
  shape(ctx, repair ? '#526e92' : '#287c69', [[signX - signSize * .45, signY], [signX + signSize * 2.35, signY],
    [signX + signSize * 2.70, signY + signSize * .38], [signX + signSize * 2.35, signY + signSize * .76],
    [signX - signSize * .45, signY + signSize * .76]])
  ctx.fillStyle = '#fff6d8'
  ctx.textAlign = 'center'
  ctx.font = `900 ${signSize * .37}px system-ui`
  ctx.fillText(repair ? 'REPAIR' : 'FUEL', signX + signSize, signY + signSize * .51)
  ctx.restore()
}

function paintMilestoneGates(ctx, w, h, distance, finish, clock, project) {
  for (let i = 0; i < adventureMilestones.length; i++) {
    const offset = finish * adventureMilestones[i] - distance
    if (offset < -12 || offset > 415) continue
    const left = project(-.62, offset)
    const right = project(2.62, offset)
    const y = left.y * h
    const height = h * (.027 + left.scale * .34)
    const x = left.x * w
    const span = (right.x - left.x) * w
    ctx.save()
    ctx.globalAlpha = clamp((415 - offset) / 120) * clamp((offset + 12) / 19)
    pennant(ctx, x, y, height, clock, 8 + i)
    pennant(ctx, x + span, y, height, clock, 17 + i)
    ctx.restore()
  }
}

function paintGate(ctx, w, h, offset, label, project, clock = 0) {
  if (offset >= 355 || offset < -10) return
  const finish = label === 'FINISH'
  const left = project(-.57, offset)
  const right = project(2.57, offset)
  const y = left.y * h
  const x = left.x * w
  const span = (right.x - left.x) * w
  const post = h * (.045 + left.scale * (finish ? .39 : .30))
  const broad = Math.max(3, post * (finish ? .10 : .07))
  const beam = post * .34
  ctx.save()
  ctx.globalAlpha = clamp((355 - offset) / 96) * clamp((offset + 10) / 21)
  ellipse(ctx, '#304f3d50', x, y, broad * 1.35, broad * .42)
  ellipse(ctx, '#304f3d50', x + span, y, broad * 1.35, broad * .42)
  if (finish) {
    const chalk = [-.5, -.07, .35, .78, 1.21, 1.64, 2.07, 2.5]
    for (let row = 0; row < 2; row++) for (let column = 0; column < chalk.length - 1; column++) {
      const point = (lane, delta) => {
        const p = project(lane, offset + delta)
        return [p.x * w, p.y * h]
      }
      const a = chalk[column]
      const b = chalk[column + 1]
      const far = 12 - row * 9
      shape(ctx, (column + row) % 2 ? '#304c56' : '#fff4d5',
        [point(a, far), point(b, far), point(b, far - 9), point(a, far - 9)])
    }
  }
  ctx.fillStyle = finish ? gradient(ctx, y - post, y, [0, '#fff1b1'], [.55, '#eac16d'], [1, '#b66f48']) : '#fff0bf'
  ctx.fillRect(x, y - post, broad, post)
  ctx.fillRect(x + span - broad, y - post, broad, post)
  if (finish) {
    const top = y - post
    ctx.fillStyle = '#bf7f42'
    ctx.beginPath()
    ctx.roundRect(x - broad * .22, top - broad * .16, span + broad * .44, beam + broad * .35, broad)
    ctx.fill()
    ctx.fillStyle = gradient(ctx, top, top + beam, [0, '#52ae90'], [1, '#235766'])
    ctx.beginPath()
    ctx.roundRect(x, top, span, beam, broad * .82)
    ctx.fill()
    ellipse(ctx, '#fff1ab', x + span * .5, top - broad * .15, broad * .76, broad * .76)
    shape(ctx, '#ad6c3d', Array.from({ length: 10 }, (_, i) => {
      const angle = i * Math.PI / 5 - Math.PI / 2
      const radius = broad * (i % 2 ? .24 : .56)
      return [x + span * .5 + Math.cos(angle) * radius, top - broad * .15 + Math.sin(angle) * radius]
    }))
    for (const side of [-1, 1]) {
      const p = project(1 + side * 1.91, offset + 14)
      const anchorX = p.x * w
      const anchorY = p.y * h - post * .65
      ctx.strokeStyle = '#806d56aa'
      ctx.lineWidth = Math.max(.6, post * .009)
      for (let n = 0; n < 3; n++) {
        const sway = Math.sin(clock / 520 + n) * post * .055
        const bx = anchorX + (n - 1) * post * .16 + sway
        const by = anchorY - post * (.22 + (n % 2) * .14)
        ctx.beginPath()
        ctx.moveTo(anchorX, anchorY + post * .12)
        ctx.quadraticCurveTo(bx + post * .047, anchorY, bx, by + post * .11)
        ctx.stroke()
        ellipse(ctx, ['#ffd77c', '#f6a6a4', '#80d0cb'][n], bx, by, post * .10, post * .13)
        ellipse(ctx, '#ffffff67', bx - post * .029, by - post * .043, post * .02, post * .036)
      }
    }
  } else {
    ctx.fillStyle = '#366b70'
    ctx.fillRect(x, y - post, span, beam)
  }
  ctx.fillStyle = '#ffedb5'
  const column = Math.min(beam / 3, span * .065)
  for (const side of [0, span - 3 * column]) for (let row = 0; row < 3; row++) for (let i = row % 2; i < 3; i += 2) {
    ctx.fillRect(x + side + i * column, y - post + row * beam / 3, column, beam / 3)
  }
  ctx.fillStyle = '#fff9e8'
  ctx.font = `900 ${post * .24}px system-ui`
  ctx.textAlign = 'center'
  ctx.fillText(label, x + span * .5, y - post * .74, span * .60)
  ctx.restore()
}

export function createAdventurePainter(ctx) {
  preloadAdventureArt()
  const roadItems = new Map()
  let lastTick
  let width, height, gradients
  return (w, h, distance, telemetry, clock, sampleAdvance) => {
    if (w !== width || h !== height) {
      width = w
      height = h
      const edge = ctx.createLinearGradient(0, 0, w, 0)
      for (const [stop, color] of [[0, '#5675675e'], [.23, '#647b613a'], [.48, '#e0dfbc03'], [.66, '#ffffff05'], [1, '#434e523f']]) edge.addColorStop(stop, color)
      gradients = {
        sky: gradient(ctx, 0, h * .5, [0, '#7fc5e7'], [.4, '#a9dce8'], [1, '#f5f5cf']),
        meadow: gradient(ctx, h * .44, h, [0, '#96c870'], [.5, '#a8ce6b'], [1, '#659951']),
        haze: gradient(ctx, h * .27, h * .46, [0, '#e1f4d800'], [.65, '#c6e9cd59'], [1, '#d4edc400']),
        slope: gradient(ctx, h * .33, h, [0, '#b3d78d'], [.37, '#96c571'], [1, '#65994d']),
        asphalt: gradient(ctx, h * roadHorizon, h, [0, '#aebeb0'], [.35, '#84969b'], [1, '#485e69']),
        edge,
      }
    }
    if (telemetry.tick !== lastTick) {
      lastTick = telemetry.tick
      const visible = new Set()
      for (const object of telemetry.objects) {
        visible.add(object.id)
        roadItems.set(object.id, { object })
      }
      for (const [id, item] of roadItems) {
        if (item.object.eventId != null && item.object.eventId !== telemetry.roadEvent?.id) {
          roadItems.delete(id)
          continue
        }
        if (!visible.has(id) && item.retired == null) {
          item.retired = clock
          item.impact = telemetry.impactId === id
        }
      }
    }
    const drawn = []
    const pads = []
    for (const [id, item] of roadItems) {
      const fade = item.retired == null ? null : clock ? (clock - item.retired) / (item.impact ? 380 : 180) : 1
      const end = item.object.distance + (item.object.kind === 'SPEED_PAD' ? telemetry.roadEvent?.padLength ?? 0 : 0)
      if (fade >= 1 || end < distance - 55) roadItems.delete(id)
      else if (item.object.kind === 'SPEED_PAD') pads.push(item.object)
      else drawn.push({ object: item.object, impact: item.impact, fade })
    }
    const project = (lane, offset) => projectRoad(distance, lane, offset)
    paintEnvironment(ctx, w, h, distance, telemetry.finish, clock, gradients)
    paintRoad(ctx, w, h, distance, project, gradients.asphalt, gradients.edge)
    if (telemetry.roadEvent?.works) paintWorkSurface(ctx, w, h, distance, project, telemetry.roadEvent.works.sections, shape)
    for (const pad of pads) paintSpeedPad(ctx, w, h, project, pad.lane, pad.distance - distance, telemetry.roadEvent.padLength, clock)
    paintStationEntry(ctx, w, h, distance, telemetry.entry, telemetry.phase, project)
    paintScenery(ctx, w, h, distance, telemetry.finish, clock, telemetry.entry, project)
    paintMilestoneGates(ctx, w, h, distance, telemetry.finish, clock, project)
    for (const object of challengeScenery(telemetry.roadEvent, sampleAdvance, clock)) drawn.push({ object })
    drawn.sort((a, b) => a.object.distance - b.object.distance)
    paintObjects(ctx, w, h, distance, clock, drawn, project, telemetry.roadEvent?.opening, sampleAdvance)
    if (clock) paintRoadsideLife(ctx, w, h, clock)
    paintGate(ctx, w, h, 68 - distance, 'START', project)
    paintGate(ctx, w, h, telemetry.finish - distance, 'FINISH', project, clock)
  }
}

export function adventureArtReady() {
  return Object.values(art).filter(drawable).length
}

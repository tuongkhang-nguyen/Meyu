// Low-poly rooms use a fixed orthographic camera. The mesh colours carry the lighting.
const vertexSource = `
  attribute vec3 position;
  attribute vec3 color;
  uniform vec2 scale;
  uniform vec2 offset;
  uniform bool straightBoard;
  varying vec3 shade;
  void main() {
    float across = straightBoard ? position.x : dot(position, vec3(.993, 0.0, -.12));
    float up = dot(position, straightBoard ? vec3(0.0, .848, -.53) : vec3(-.063, .848, -.526));
    float depth = dot(position, straightBoard ? vec3(0.0, .53, .848) : vec3(.102, .53, .842));
    gl_Position = vec4(vec2(across, up) * scale + offset, -depth * .045, 1.0);
    shade = color;
  }
`
const fragmentSource = `
  precision mediump float;
  varying vec3 shade;
  void main() { gl_FragColor = vec4(shade, 1.0); }
`
const fullTurn = Math.PI * 2
const clamp = value => Math.max(0, Math.min(1, value))

function triangle(mesh, a, b, c, color) {
  const u = b.map((value, i) => value - a[i])
  const v = c.map((value, i) => value - a[i])
  const x = u[1] * v[2] - u[2] * v[1]
  const y = u[2] * v[0] - u[0] * v[2]
  const z = u[0] * v[1] - u[1] * v[0]
  const light = .77 + .23 * Math.max(0, (x * .35 + y * .76 + z * .54) / (Math.hypot(x, y, z) || 1))
  const shade = color.map(value => Math.min(1, value * light + .035))
  mesh.push(...a, ...shade, ...b, ...shade, ...c, ...shade)
}

function quad(mesh, points, color) {
  triangle(mesh, points[0], points[1], points[2], color)
  triangle(mesh, points[0], points[2], points[3], color)
}

function box(mesh, [x, y, z], [w, h, d], color) {
  const vertices = [
    [x-w, y-h, z-d], [x+w, y-h, z-d], [x+w, y+h, z-d], [x-w, y+h, z-d],
    [x-w, y-h, z+d], [x+w, y-h, z+d], [x+w, y+h, z+d], [x-w, y+h, z+d],
  ]
  for (const face of [[0,3,2,1], [4,5,6,7], [0,4,7,3], [1,2,6,5], [3,7,6,2], [0,1,5,4]]) {
    quad(mesh, face.map(index => vertices[index]), color)
  }
}

function oval(mesh, [x, y, z], [w, h, d], color, tilt = 0) {
  function vertex(lat, lon) {
    const ring = Math.sin(lat)
    const across = w * ring * Math.cos(lon)
    const up = h * Math.cos(lat)
    return [
      x + across * Math.cos(tilt) - up * Math.sin(tilt),
      y + across * Math.sin(tilt) + up * Math.cos(tilt),
      z + d * ring * Math.sin(lon),
    ]
  }
  for (let band = 0; band < 7; band++) {
    const top = band * Math.PI / 7
    const bottom = (band + 1) * Math.PI / 7
    for (let segment = 0; segment < 12; segment++) {
      const left = segment * fullTurn / 12
      const right = (segment + 1) * fullTurn / 12
      quad(mesh, [vertex(top, left), vertex(bottom, left), vertex(bottom, right), vertex(top, right)], color)
    }
  }
}

function desk(width, height) {
  const mesh = []
  const depth = Math.max(2.5, (height - 1.15) * .95)
  const wood = [.78, .53, .29]
  box(mesh, [0, -.43, .05], [width * .45, .21, depth], wood)
  box(mesh, [0, -.20, .05], [width * .46, .085, depth], [1, .80, .49])
  box(mesh, [0, -.105, -.04], [width * .425, .013, depth * .89], [.72, .87, .77])
  box(mesh, [-width * .37, -.83, depth * .76], [.19, .32, .20], wood)
  box(mesh, [width * .37, -.83, depth * .76], [.19, .32, .20], wood)
  return mesh
}

function mascot(wave) {
  const mesh = []
  const cream = [1, .88, .66]
  const teal = [.28, .71, .64]
  const pink = [1, .61, .60]
  const dark = [.20, .25, .27]
  oval(mesh, [0, -.70, 0], [.63, .46, .35], teal)
  oval(mesh, [-.41, -.49, .04], [.20, .31, .15], cream, -.45)
  const arm = .65 + wave
  oval(mesh, [.42 + Math.sin(arm) * .28, -.48 + Math.cos(arm) * .28, .11], [.17, .37, .14], cream, -arm)
  oval(mesh, [0, .13, .07], [.68, .57, .45], cream)
  for (const side of [-1, 1]) {
    oval(mesh, [side * .34, .72, .02], [.178, .46, .15], cream, -side * .22)
    oval(mesh, [side * .35, .77, .13], [.082, .29, .043], pink, -side * .22)
    oval(mesh, [side * .24, .17, .49], [.071, .087, .047], dark)
    oval(mesh, [side * .40, .00, .43], [.10, .055, .034], pink)
  }
  oval(mesh, [0, .035, .52], [.075, .053, .041], [.63, .37, .38])
  return mesh
}

function umbrella(scale, rain) {
  const mesh = []
  const handle = [.34, .22, .40]
  const colors = [[.29, .60, .94], [.46, .46, .90], [.95, .47, .62], [.99, .68, .41]]
  const tip = [0, .90, 0]
  const rim = angle => [1.14 * scale * Math.cos(angle), .34 + (1 - scale) * .30, 1.14 * scale * Math.sin(angle)]
  const ridge = angle => [.76 * scale * Math.cos(angle), .70 + (1 - scale) * .12, .76 * scale * Math.sin(angle)]
  for (let i = 0; i < 12; i++) {
    const a = i * fullTurn / 12
    const b = (i + 1) * fullTurn / 12
    const color = colors[Math.floor(i / 3)]
    triangle(mesh, tip, ridge(a), ridge(b), color)
    quad(mesh, [ridge(a), rim(a), rim(b), ridge(b)], color)
  }
  box(mesh, [0, .03, 0], [.047, .88, .047], handle)
  for (let i = 0; i <= 10; i++) {
    const angle = i * Math.PI / 10
    oval(mesh, [.19 - Math.cos(angle) * .19, -.82 - Math.sin(angle) * .20, .02], [.058, .058, .058], handle)
  }
  if (rain) {
    for (const [x, y] of [[-.81,.73], [-.58,1.06], [.78,.86]]) {
      oval(mesh, [x, y, .34], [.04, .12, .041], [.35, .67, .92], -.35)
    }
  }
  return mesh
}

function compile(gl, kind, source) {
  const shader = gl.createShader(kind)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return shader
}

export function mountDeskScene(canvas, kind, onLost) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!gl) return null
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  const program = gl.createProgram()
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  const vertices = gl.createBuffer()
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
  for (const [name, offset] of [['position', 0], ['color', 12]]) {
    const location = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, offset)
  }
  const size = gl.getUniformLocation(program, 'scale')
  const shift = gl.getUniformLocation(program, 'offset')
  const straightBoard = gl.getUniformLocation(program, 'straightBoard')
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0)

  let frame
  let stopped = false
  let started
  let furniture
  let dimensions
  function draw(mesh, scaleX, scaleY, offsetX = 0, offsetY = 0, board = false) {
    gl.uniform2f(size, scaleX, scaleY)
    gl.uniform2f(shift, offsetX, offsetY)
    gl.uniform1i(straightBoard, board ? 1 : 0)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 6)
  }
  function render(now = performance.now()) {
    cancelAnimationFrame(frame)
    if (stopped || gl.isContextLost()) return
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    const density = Math.min(window.devicePixelRatio || 1, 1.5)
    const width = Math.round(bounds.width * density)
    const height = Math.round(bounds.height * density)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const progress = started == null ? 1 : clamp((now - started) / 780)
    if (kind === 'desk') {
      const scale = Math.min(width / 10, height / 4)
      const geometryKey = width + '/' + height
      if (geometryKey !== dimensions) {
        furniture = desk(width / scale, height / scale)
        dimensions = geometryKey
      }
      draw(furniture, 2 * scale / width, 2 * scale / height, 0, -.13, true)
      const rail = parseFloat(getComputedStyle(canvas.parentElement).getPropertyValue('--desk-rail')) * density
      if (rail > 0) {
        gl.clear(gl.DEPTH_BUFFER_BIT)
        const toyScale = Math.min(26 * density, width * .08, rail * .43)
        const waving = Math.sin(progress * fullTurn * 2) * Math.sin(progress * Math.PI) * .80
        draw(mascot(waving), 2 * toyScale / width, 2 * toyScale / height,
          1 - (2 * 49 * density / width), 1 - (2 * rail * .58 / height))
      }
    } else {
      const scale = Math.min(width, height) / 2.8
      draw(umbrella(.32 + .68 * (1 - (1 - progress) ** 3), kind === 'rain'), 2 * scale / width, 2 * scale / height)
    }
    if (progress < 1) frame = requestAnimationFrame(render)
  }
  const observer = new ResizeObserver(() => render())
  observer.observe(canvas)
  const lose = () => { stopped = true; cancelAnimationFrame(frame); onLost() }
  canvas.addEventListener('webglcontextlost', lose)
  return {
    present(animationAt) { started = animationAt; render() },
    destroy() {
      stopped = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('webglcontextlost', lose)
      gl.deleteBuffer(vertices)
      gl.deleteProgram(program)
    },
  }
}

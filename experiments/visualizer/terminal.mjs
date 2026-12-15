import { get } from 'node:http';
import { writeFileSync } from 'node:fs';

const tau = 2 * Math.PI;
const pointCount = 1100;
const fps = 15;
const shades = [[5, 12, 22], [13, 32, 57], [25, 66, 100], [35, 106, 148],
  [64, 164, 183], [113, 209, 208], [181, 243, 229], [239, 255, 249]];
const warm = [[5, 12, 22], [50, 25, 44], [96, 40, 60], [135, 56, 74],
  [195, 85, 95], [223, 136, 118], [245, 190, 158], [255, 246, 221]];
const signals = { compile: [1, 'Compiling'], execute: [2, 'Executing'],
  complete: [0, 'Complete'], fail: [2, 'Failure'] };
const formations = [[], [], []];
let x = .1, y = 0, z = 0;
function lorenz() {
  const dx = 10 * (y - x), dy = x * (28 - z) - y, dz = x * y - (8 / 3) * z;
  x += dx * .006; y += dy * .006; z += dz * .006;
  return [x * .065, (z - 25) * .066, y * .046];
}
for (let i = 0; i < 500; i++) lorenz();
for (let i = 0; i < pointCount; i++) {
  const a = i * Math.PI * (3 - Math.sqrt(5)), b = tau * ((i * .754877666) % 1);
  const h = 1 - 2 * (i + .5) / pointCount, r = Math.sqrt(1 - h * h);
  formations[0].push(r * Math.cos(a), h, r * Math.sin(a));
  formations[1].push((1 + .32 * Math.cos(b)) * Math.cos(a), .32 * Math.sin(b), (1 + .32 * Math.cos(b)) * Math.sin(a));
  formations[2].push(...lorenz());
}
const weights = [1, 0, 0], velocity = [0, 0, 0];
let clock = 0, target = 0, auto = true, paused = false, pulse = 0, heat = 0, label = 'Ambient', changeAt = 6;
function advance(dt) {
  clock += dt;
  if (clock >= changeAt) {
    if (auto && label === 'Ambient') target = (target + 1) % 3;
    label = 'Ambient'; changeAt = clock + 6;
  }
  for (let i = 0; i < 3; i++) {
    velocity[i] = (velocity[i] + ((i === target ? 1 : 0) - weights[i]) * dt * 11) * Math.exp(-4.5 * dt);
    weights[i] += velocity[i] * dt;
  }
  pulse *= Math.exp(-dt * 1.4);
  heat *= Math.exp(-dt * .75);
}
function render(width, height) {
  const pixels = new Uint8Array(width * height);
  const scale = Math.min(width, height) * .33;
  const a = clock * .39, b = .35 + .18 * Math.sin(clock * .26);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  function point(px, py, pz, intensity) {
    const rx = ca * px + sa * pz, rz = ca * pz - sa * px;
    const ry = cb * py - sb * rz, depth = sb * py + cb * rz;
    const perspective = 5 / (5 - depth);
    const col = Math.floor(width / 2 + rx * perspective * scale);
    const row = Math.floor(height / 2 - ry * perspective * scale);
    if (col < 0 || col >= width || row < 0 || row >= height) return;
    const offset = row * width + col;
    pixels[offset] = Math.min(7, pixels[offset] + Math.max(1, Math.round(intensity + depth)));
  }
  for (let i = 0; i < pointCount * 3; i += 3) {
    const swell = 1 + .07 * (1 + pulse) * Math.sin(i * .14 + clock * 1.7);
    const mix = index => (formations[0][index] * weights[0] + formations[1][index] * weights[1] +
      formations[2][index] * weights[2]) * swell;
    point(mix(i), mix(i + 1), mix(i + 2), i % 19 ? 2 : 5);
  }
  for (let ring = 0; ring < 3; ring++) {
    const radius = 1.22 + ring * .14;
    for (let i = 0; i < 95; i++) {
      const a = tau * i / 95;
      point(radius * Math.cos(a), .24 * Math.sin(a + ring) + (ring - 1) * .17, radius * Math.sin(a), 1);
    }
  }
  return pixels;
}

const argv = process.argv.slice(2);
if (argv[0] === '--snapshot') {
  if (!argv[1]) throw Error('Supply a PPM output file');
  const width = 88, height = 52;
  const first = render(width, height);
  let image;
  const starts = performance.now();
  for (let i = 0; i < 180; i++) { advance(1 / fps); image = render(width, height); }
  const bytes = Buffer.from(Array.from(image).flatMap(value => shades[value]));
  writeFileSync(argv[1], Buffer.concat([Buffer.from('P6\n' + width + ' ' + height + '\n255\n'), bytes]));
  console.log(JSON.stringify({ frames: 180, width, height, renderMsPerFrame: (performance.now() - starts) / 180,
    litPixels: image.filter(Boolean).length, changedPixels: image.filter((v,i) => v !== first[i]).length }));
} else if (!process.stdout.isTTY || !process.stdin.isTTY) {
  console.error('Open a terminal pane to run Field, or use --snapshot FILE.ppm.');
  process.exitCode = 2;
} else {
  const esc = '\x1b[';
  let closed = false, request, retry, previous = [], lastSize = '', inFlight = false, lastTick = performance.now();
  const colorCodes = palette => palette.map(rgb => [esc + '38;2;' + rgb.join(';') + 'm', esc + '48;2;' + rgb.join(';') + 'm']);
  const palettes = [colorCodes(shades), colorCodes(warm)];
  let signalsReceived = 0;
  let remaining = argv[0] === '--frames' && /^\d+$/.test(argv[1] ?? '') ? Number(argv[1]) : Infinity;
  function draw() {
    if (closed || inFlight) return;
    const now = performance.now();
    if (!paused) advance(Math.min((now - lastTick) / 1000, .12));
    lastTick = now;
    const width = Math.max(1, Math.min(88, process.stdout.columns - 1));
    const rows = Math.max(1, Math.min(27, process.stdout.rows - 2));
    const pixels = render(width, rows * 2);
    const size = width + 'x' + rows;
    let output = '';
    if (size !== lastSize) { output = esc + '2J'; previous = []; lastSize = size; }
    const palette = palettes[heat > .24 ? 1 : 0];
    for (let r = 0; r < rows; r++) {
      let line = '', top = -1, bottom = -1;
      for (let c = 0; c < width; c++) {
        const a = pixels[2 * r * width + c], b = pixels[(2 * r + 1) * width + c];
        if (a !== top) { line += palette[a][0]; top = a; }
        if (b !== bottom) { line += palette[b][1]; bottom = b; }
        line += '▀';
      }
      if (line !== previous[r]) {
        output += esc + (r + 1) + ';1H' + line + esc + '0m';
        previous[r] = line;
      }
    }
    const status = (' INDRO / FIELD   ' + (paused ? 'Paused' : label) + '    1 Sphere  2 Torus  3 Lorenz  A Auto  Space  Q').slice(0, width);
    if (status !== previous[rows]) {
      output += esc + (rows + 1) + ';1H' + esc + '2K' + status;
      previous[rows] = status;
    }
    if (output && !process.stdout.write(output)) {
      inFlight = true;
      process.stdout.once('drain', () => { inFlight = false; });
    }
    if (--remaining <= 0) close();
  }
  function connect() {
    const url = 'http://127.0.0.1:' + (process.env.INDRO_FIELD_PORT || 8787) + '/events';
    const reconnect = () => { if (!closed) retry = setTimeout(connect, 1600); };
    request = get(url, response => {
      if (response.statusCode !== 200) { response.resume(); response.once('end', reconnect); return; }
      let pending = '';
      response.setEncoding('utf8');
      response.on('error', () => { /* close schedules retry */ });
      response.on('data', chunk => {
        pending += chunk;
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const {phase} = JSON.parse(line.slice(6));
            if (!Object.hasOwn(signals, phase)) continue;
            signalsReceived++;
            const [shape, text] = signals[phase];
            if (auto) target = shape;
            label = text; changeAt = clock + 5; pulse = 1;
            if (phase === 'fail') heat = 1;
          } catch { /* An invalid local event does not stop the viewer. */ }
        }
      });
      response.once('close', reconnect);
    });
    request.once('error', reconnect);
  }
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(timer); clearTimeout(retry); request?.destroy();
    process.stdin.setRawMode(false); process.stdin.pause();
    process.stdout.write(esc + '0m' + esc + '?25h' + esc + '?1049l');
    if (argv[0] === '--frames') console.log('Field smoke: ' + signalsReceived + ' activity events');
  }
  process.stdout.write(esc + '?1049h' + esc + '?25l');
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  process.stdin.on('data', keys => {
    // Only accept isolated printable keys. Escape sequences are terminal control input.
    if (keys === 'q' || keys === '\x03') close();
    else if (keys === ' ') paused = !paused;
    else if (/^[123]$/.test(keys)) { target = Number(keys) - 1; auto = false; }
    else if (keys === 'a') { auto = true; changeAt = clock + 6; }
  });
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  const timer = setInterval(draw, 1000 / fps);
  connect();
  draw();
}

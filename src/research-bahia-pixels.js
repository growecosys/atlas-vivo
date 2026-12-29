const endpoint = '/api/research/bahia-pixels/v1';
const byId = id => document.getElementById('pixels-' + id);
const palette = {
  fire: '#f29847', loss: '#f7e185', overlap: '#ee6263', water: '#57baf0', near: '#ed8cdb',
};
const isEnglish = () => document.documentElement.lang === 'en';
const message = (pt, en) => isEnglish() ? en : pt;

let startup;
export function showBahiaPixels() {
  if (startup) return startup;
  const status = byId('status');
  status.hidden = false;
  status.textContent = message('Carregando o mapa…', 'Loading the map…');
  startup = fetch(endpoint).then(async response => {
    if (!response.ok) throw new Error('Data unavailable');
    const data = await response.json();
    status.hidden = true;
    byId('content').hidden = false;
    initialize(data);
  }).catch(() => {
    status.hidden = false;
    status.textContent = message('O mapa não carregou. Atualize a página para tentar de novo.', 'The map could not load. Refresh the page to try again.');
    startup = null;
  });
  return startup;
}

function initialize(data) {
  const canvas = byId('map');
  const ctx = canvas.getContext('2d', { alpha: false });
  const format = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 });
  const layerNames = {
    fire: message('Área queimada', 'Burned area'),
    loss: message('Perda de vegetação nativa', 'Native vegetation loss'),
    overlap: message('Fogo e perda no mesmo pixel', 'Fire and loss in the same pixel'),
    water: message('Recuo da água', 'Surface water loss'),
    near: message('Recuo a até 1 km da coincidência', 'Water loss within 1 km of overlap'),
  };
  const lossSource = data.lossSource === 'mapbiomas11';
  byId('source-loss').textContent = lossSource
    ? message('MapBiomas Desmatamento · Coleção 11', 'MapBiomas Deforestation · Collection 11')
    : 'PRODES · INPE';
  byId('source-loss').href = lossSource
    ? 'https://brasil.mapbiomas.org/iniciativas-e-produtos/cobertura-e-uso-da-terra/desmatamento/anual/'
    : 'https://terrabrasilis.dpi.inpe.br/downloads/';
  byId('prodes-note').hidden = lossSource;
  for (const [name, count] of Object.entries(data.stats)) {
    byId('stat-' + name).textContent = format.format(count * data.pixel * data.pixel / 10000) + ' ha';
  }

  const tiles = new Set(data.tiles);
  const cache = new Map();
  const controls = [...byId('layers').querySelectorAll('input')];
  const viewport = { x: data.width / 2, y: data.height / 2, zoom: 1 };
  let frame = 0;
  let pointer;
  let selected = null;
  let pending = 0;
  let hadError = false;
  let mode = 0;
  const tilePrefix = endpoint + '/tile/';

  function view() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const fit = Math.min((w - 32) / data.width, (h - 32) / data.height);
    const scale = fit * viewport.zoom;
    return {
      w, h, scale, left: viewport.x - w / (2 * scale), top: viewport.y - h / (2 * scale),
      level: Math.max(0, Math.min(data.levels - 1, Math.round(Math.log2(1 / scale)))),
    };
  }

  function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function loadTile(key) {
    const entry = { raw: null, variant: -1 };
    cache.set(key, entry);
    pending++;
    fetch(tilePrefix + key).then(async response => {
      if (!response.ok) throw new Error('Tile unavailable');
      const decoded = response.body.pipeThrough(new DecompressionStream('deflate'));
      const raw = new Uint8Array(await new Response(decoded).arrayBuffer());
      if (raw.length !== data.tile ** 2) throw new Error('Invalid tile size');
      entry.raw = raw;
    }).catch(() => {
      hadError = true;
    }).finally(() => {
      pending--;
      redraw();
    });
    return entry;
  }

  const rgb = Object.fromEntries(Object.entries(palette).map(([key, color]) =>
    [key, [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16))]));

  function drawTile(entry) {
    if (entry.variant === mode) return entry.image;
    const img = entry.image ?? document.createElement('canvas');
    img.width = img.height = data.tile;
    const surface = img.getContext('2d');
    const pixels = surface.createImageData(data.tile, data.tile);
    const colors = Array.from({ length: 32 }, (_, value) => {
      if ((value & 8) && (mode & 4)) return rgb.near;
      if ((value & 16) && (mode & 3) === 3) return rgb.overlap;
      if ((value & 4) && (mode & 4)) return rgb.water;
      if ((value & 2) && (mode & 2)) return rgb.loss;
      if ((value & 1) && (mode & 1)) return rgb.fire;
      return null;
    });
    for (let i = 0; i < entry.raw.length; i++) {
      const color = colors[entry.raw[i]];
      if (!color) continue;
      pixels.data.set(color, i * 4);
      pixels.data[i * 4 + 3] = 255;
    }
    surface.putImageData(pixels, 0, 0);
    entry.image = img;
    entry.variant = mode;
    return img;
  }

  function draw() {
    frame = 0;
    const { w, h, scale, left, top, level } = view();
    if (w < 40 || h < 40) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelsWide = Math.round(w * ratio), pixelsHigh = Math.round(h * ratio);
    if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
      canvas.width = pixelsWide;
      canvas.height = pixelsHigh;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#132a25';
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = .65;
    ctx.strokeStyle = '#708c78';
    ctx.fillStyle = '#284439';
    const position = (x, y) => [(x - left) * scale, (y - top) * scale];
    for (const ring of data.borders) {
      ctx.beginPath();
      ctx.moveTo(...position(ring[0], ring[1]));
      for (let i = 2; i < ring.length; i += 2) ctx.lineTo(...position(ring[i], ring[i + 1]));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    const tileWidth = data.tile * 2 ** level;
    const startX = Math.max(0, Math.floor(left / tileWidth));
    const startY = Math.max(0, Math.floor(top / tileWidth));
    const endX = Math.ceil(Math.min(data.width, left + w / scale) / tileWidth);
    const endY = Math.ceil(Math.min(data.height, top + h / scale) / tileWidth);
    ctx.imageSmoothingEnabled = false;
    for (let ty = startY; ty < endY; ty++) {
      for (let tx = startX; tx < endX; tx++) {
        const key = level + '/' + tx + '/' + ty;
        if (!tiles.has(key) || !mode) continue;
        const entry = cache.get(key) ?? (pending < 18 ? loadTile(key) : null);
        if (!entry?.raw) continue;
        const [sx, sy] = position(tx * tileWidth, ty * tileWidth);
        const [ex, ey] = position((tx + 1) * tileWidth, (ty + 1) * tileWidth);
        ctx.drawImage(drawTile(entry), Math.round(sx), Math.round(sy),
          Math.round(ex) - Math.round(sx), Math.round(ey) - Math.round(sy));
        cache.delete(key);
        cache.set(key, entry);
      }
    }
    while (cache.size > 100) cache.delete(cache.keys().next().value);

    if (selected && level === 0) {
      const [sx, sy] = position(selected.x + .5, selected.y + .5);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx - 5, sy - 5, 10, 10);
    }

    if (w > 500) {
      ctx.font = '600 12px system-ui';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#132a25';
      ctx.fillStyle = '#fcfff1';
      const placed = [];
      for (const [label, x, y] of data.landmarks) {
        if (viewport.zoom < 2 && label === 'São Desidério') continue;
        const [sx, sy] = position(x, y);
        const right = sx + 9 + ctx.measureText(label).width;
        if (sx < 5 || sy < 15 || right >= w || sy >= h - 12) continue;
        if (placed.some(p => Math.abs(p.y - sy) < 16 && sx < p.right && right > p.left)) continue;
        placed.push({left:sx, right, y:sy});
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeText(label, sx + 5, sy - 4);
        ctx.fillText(label, sx + 5, sy - 4);
      }
    }
    const resolution = level === 0
      ? message('Grade de 30 m · clique para consultar um pixel', '30 m grid · click to inspect a pixel')
      : message('Visão geral · aproxime para ver os pixels de 30 m', 'Overview · zoom in to see 30 m pixels');
    setText('resolution', resolution);
    const status = hadError
      ? message('Alguns dados do mapa ficaram indisponíveis. Recarregue a página.', 'Some map data could not load. Refresh the page.')
      : pending ? message('Carregando mapa…', 'Loading map…') : '';
    setText('tile-status', status);
    const distance = Math.max(30, 10 ** Math.floor(Math.log10(110 * data.pixel / scale)));
    const bar = byId('bar');
    bar.style.width = Math.round(distance * scale / data.pixel) + 'px';
    bar.textContent = distance < 1000 ? distance + ' m' : distance / 1000 + ' km';
    updateInspection(level);
  }

  function setText(id, value) {
    const element = byId(id);
    if (element.textContent !== value) element.textContent = value;
  }

  function updateInspection(level) {
    if (level || !selected) return;
    const key = '0/' + Math.floor(selected.x / data.tile) + '/' + Math.floor(selected.y / data.tile);
    const entry = cache.get(key);
    const value = entry?.raw?.[(selected.y % data.tile) * data.tile + selected.x % data.tile];
    const names = ['fire', 'loss', 'water', 'near', 'overlap'];
    const labels = names.filter((_, bit) => value & (1 << bit)).map(name => layerNames[name]);
    const result = value === undefined && tiles.has(key)
      ? message('Consultando o pixel…', 'Reading the pixel…')
      : labels.join(' · ') || message('Nenhuma ocorrência mapeada nas camadas analisadas neste ponto.', 'No mapped occurrence in the analyzed layers at this point.');
    setText('inspection', result);
  }

  function setZoom(factor) {
    selected = null;
    byId('inspection').textContent = '';
    viewport.zoom = Math.max(1, Math.min(280, viewport.zoom * factor));
    redraw();
  }
  function pan(dx, dy) {
    viewport.x = Math.max(0, Math.min(data.width, viewport.x + dx));
    viewport.y = Math.max(0, Math.min(data.height, viewport.y + dy));
    redraw();
  }
  function updateMode() {
    mode = controls.reduce((bits, input) => input.checked ? bits | Number(input.value) : bits, 0);
    redraw();
  }
  for (const input of controls) input.addEventListener('change', updateMode);
  byId('in').addEventListener('click', () => setZoom(2));
  byId('out').addEventListener('click', () => setZoom(.5));
  byId('reset').addEventListener('click', () => {
    viewport.x = data.width / 2;
    viewport.y = data.height / 2;
    viewport.zoom = 1;
    setZoom(1);
  });
  function focus([x, y]) {
    viewport.x = (x + .5) * data.tile;
    viewport.y = (y + .5) * data.tile;
    const fit = view().scale / viewport.zoom;
    viewport.zoom = 1;
    setZoom(1.15 / fit);
  }
  byId('example').addEventListener('click', () => {
    controls[0].checked = controls[1].checked = true;
    updateMode();
    focus(data.focusTile);
  });
  if (data.nearTile) {
    byId('near').hidden = false;
    byId('near').addEventListener('click', () => {
      controls[2].checked = true;
      updateMode();
      focus(data.nearTile);
    });
  }

  canvas.addEventListener('pointerdown', ev => {
    pointer = { x: ev.offsetX, y: ev.offsetY, moved: false };
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', ev => {
    if (!pointer) return;
    const dx = ev.offsetX - pointer.x, dy = ev.offsetY - pointer.y;
    if (!pointer.moved && Math.hypot(dx, dy) < 4) return;
    const { scale } = view();
    pan(-dx / scale, -dy / scale);
    pointer = { x: ev.offsetX, y: ev.offsetY, moved: true };
  });
  canvas.addEventListener('pointerup', ev => {
    const { scale, left, top, level } = view();
    if (pointer && !pointer.moved && level === 0) {
      selected = { x: Math.floor(left + ev.offsetX / scale), y: Math.floor(top + ev.offsetY / scale) };
      redraw();
    }
    pointer = null;
  });
  canvas.addEventListener('pointercancel', () => { pointer = null; });
  canvas.addEventListener('dblclick', ev => {
    const { scale, left, top } = view();
    viewport.x = Math.max(0, Math.min(data.width, left + ev.offsetX / scale));
    viewport.y = Math.max(0, Math.min(data.height, top + ev.offsetY / scale));
    setZoom(2);
  });
  canvas.addEventListener('keydown', ev => {
    const unit = 72 / view().scale;
    const movements = { ArrowLeft: [-unit, 0], ArrowRight: [unit, 0], ArrowUp: [0, -unit], ArrowDown: [0, unit] };
    if (movements[ev.key]) pan(...movements[ev.key]);
    else if (ev.key === '+' || ev.key === '=') setZoom(2);
    else if (ev.key === '-') setZoom(.5);
    else return;
    ev.preventDefault();
  });
  new ResizeObserver(redraw).observe(canvas);
  updateMode();
}

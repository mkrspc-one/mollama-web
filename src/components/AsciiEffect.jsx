import React, { useEffect, useRef } from 'react';

// ASCII effects for the background layer (BackgroundEffect in Page.jsx): `llamas` and `flowers`. A creature or a flower
// is never a picture slid about: it is a shape asked, cell by cell on a grid of characters, what is there, and the
// answer picks a character from one ramp of ink. Every picture is worked out once and kept, so after the first moments
// an effect costs only the putting of text on the page. They read the layer they stand in: its tone, strength and fade
// are styles in Page.css; its size and speed are read here; a still layer (motion "none", a model at work, reduced
// motion) draws once or not at all, and nothing runs while the tab is hidden.
export const ASCII_EFFECTS = ['llamas', 'flowers'];
const RAMP = '.:-=+*%#@';
const between = (low, high) => low + Math.random() * (high - low);
const smooth = (value) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const grain = (col, row) => {
    const value = Math.sin(col * 12.9898 + row * 78.233) * 43758.5453;
    return value - Math.floor(value);
};
const capsule = (x, y, ax, ay, bx, by, r) => {
    const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - dx * t, py - dy * t) - r;
};
const ellipse = (x, y, cx, cy, rx, ry) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const SAMPLES = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
// A character is 0.6 of the font size wide and one font size tall, so a cell is that much taller than it is wide.
const TALL = 1 / 0.6;

// ---- llamas: small herds on a flat land from the foot of the layer back to a horizon half-way up it.
const COLS = 30;
const ROWS = 18;
const HORIZON = 0.5;
const FAR = 0.3;
// Herds at once, the wait before the first, and between one and the next: often on the home page, seldom elsewhere.
const HERDS = { home: [3, 1500, 3000, 9000], other: [1, 30000, 90000, 200000] };
const TONES = ['text', 'text', 'primary', 'secondary', 'tertiary'];
const SLOTS = [[0, 0], [0.085, 0.018], [-0.075, 0.03], [0.02, -0.03]];

// How far a point is from the llama (negative inside), in its own space: x forward, y up from the ground.
const llamaAt = (x, y, walk, nod, young) => {
    const leg = young ? 11.5 : 10;
    const step = (offset) => Math.sin(walk + offset) * 2.1;
    const lift = (offset) => Math.max(0, Math.cos(walk + offset)) * 1.1;
    const headX = 22 + nod * 1.5, headY = (young ? 24 : 25.2) - nod * 3;
    let nearest = ellipse(x, y, 12, leg + 3.4, young ? 7.2 : 8.2, young ? 4 : 4.7);
    nearest = Math.min(nearest, capsule(x, y, 18, leg + 4.5, headX - 1.6, headY - 1.2, young ? 1.9 : 2.1));
    nearest = Math.min(nearest, ellipse(x, y, headX, headY, young ? 3.5 : 3.2, young ? 2.3 : 2));
    nearest = Math.min(nearest, capsule(x, y, headX - 1.8, headY + 1.3, headX - 2.3, headY + 3.8, 0.6));
    nearest = Math.min(nearest, capsule(x, y, headX - 0.4, headY + 1.5, headX - 0.2, headY + 3.9, 0.6));
    nearest = Math.min(nearest, ellipse(x, y, 4, leg + 5.4, 1.7, 1.5));
    for (const [hip, offset] of [[7, 0], [9.2, Math.PI], [15.6, Math.PI * 0.5], [17.8, Math.PI * 1.5]]) {
        nearest = Math.min(nearest, capsule(x, y, hip, leg + 1, hip + step(offset), 0.7 + lift(offset), 1));
    }
    return nearest;
};
const drawLlama = (walk, nod, young, left) => {
    const rows = [];
    for (let row = 0; row < ROWS; row += 1) {
        let line = '';
        for (let col = 0; col < COLS; col += 1) {
            const at = left ? COLS - 1 - col : col;
            let inside = 0, depth = 0;
            for (const [ox, oy] of SAMPLES) {
                const distance = llamaAt(at + (left ? 1 - ox : ox), (ROWS - row - oy) * (30 / ROWS), walk, nod, young);
                if (distance < 0) { inside += 1; depth += -distance; }
            }
            if (!inside) { line += ' '; continue; }
            const ink = inside < 4 ? inside * 0.09 : 0.42 + Math.min(1, depth / 4 / 2.6) * 0.38 + grain(at, row) * 0.2;
            line += RAMP[Math.min(RAMP.length - 1, Math.floor(ink * RAMP.length))];
        }
        rows.push(line);
    }
    return rows.join('\n');
};
const llamaPictures = new Map();
const llamaPicture = (walk, nod, young, left) => {
    const stride = Math.round((((walk % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 12) % 12;
    const dip = Math.round(nod * 5);
    const key = `${stride}:${dip}:${young ? 1 : 0}:${left ? 1 : 0}`;
    if (!llamaPictures.has(key)) llamaPictures.set(key, drawLlama(stride / 12 * Math.PI * 2, dip / 5, young, left));
    return llamaPictures.get(key);
};
const sizeAt = (d) => 1 / (1 + (1 / FAR - 1) * d);
// Seen along the foot and up the two sides; toward the middle, where the content is, they fade away.
const shownAt = (u, d) => Math.max(smooth((Math.abs(u) - 0.6) / 0.22), smooth((0.2 - d) / 0.14));
const spot = (from) => {
    const side = from && Math.abs(from[0]) > 0.7 && Math.random() < 0.6 ? Math.sign(from[0]) : Math.random() < 0.5 ? -1 : 1;
    if (from && Math.abs(from[0]) > 0.7 && side === Math.sign(from[0])) return [side * between(0.76, 0.94), from[1] > 0.4 ? between(0.02, 0.25) : between(0.5, 0.85)];
    return Math.random() < 0.4 ? [between(-0.9, 0.9), between(0, 0.1)] : [side * between(0.76, 0.94), between(0.1, 0.85)];
};
const offEdge = (side) => [side * 1.3, between(0, 0.85)];
const millAbout = () => [between(-0.095, 0.095), between(-0.035, 0.035)];

const runLlamas = (layer, { pace, cell, home }) => {
    const wide = COLS * cell, high = ROWS * cell * TALL;
    const [most, first, least, longest] = home ? HERDS.home : HERDS.other;
    let frame = 0, last = 0, drawn = 0, next = performance.now() + first, herds = [];
    const gather = () => {
        const side = Math.random() < 0.5 ? -1 : 1;
        const [u, d] = offEdge(side);
        const count = 2 + Math.floor(Math.random() * 3);
        // Seen from the side, a herd never climbs or comes down the land more steeply than it crosses it.
        const across = layer.clientWidth / 2, up = layer.clientHeight * HORIZON;
        const gentle = (from, to) => {
            const steep = Math.abs(to[0] - from[0]) * across * 0.7 / up;
            return [to[0], Math.max(0, from[1] + Math.max(-steep, Math.min(steep, to[1] - from[1])))];
        };
        const stops = [];
        for (let index = 0, from = [u, d]; index < 2 + Math.floor(Math.random() * 2); index += 1) stops.push(from = gentle(from, spot(from)));
        const members = Array.from({ length: count }, (_, index) => {
            const node = document.createElement('pre');
            node.className = `ascii-piece ascii-${TONES[Math.floor(Math.random() * TONES.length)]}`;
            layer.appendChild(node);
            return { node, young: index > 0 && (index === count - 1 || Math.random() < 0.5), u: u + side * index * 0.07, d: Math.max(0, d + SLOTS[index][1]), left: side > 0, walk: between(0, 6), sway: between(0, 6), moving: true, slot: SLOTS[index], turn: between(2, 6) };
        });
        herds.push({ u, d, path: [...stops, gentle(stops.at(-1), offEdge(Math.random() < 0.5 ? -1 : 1))], rest: 0, members });
    };
    const tick = (now) => {
        frame = requestAnimationFrame(tick);
        const passed = Math.min(0.1, (now - last) / 1000) * pace;
        last = now;
        if (document.hidden) return;
        if (herds.length < most && now > next) {
            gather();
            next = now + between(least, longest) / pace;
        }
        const width = layer.clientWidth, height = layer.clientHeight;
        const redraw = now - drawn > 110;
        if (redraw) drawn = now;
        herds = herds.filter((herd) => {
            if (herd.rest > 0) herd.rest -= passed;
            else if (herd.path.length) {
                const [tu, td] = herd.path[0];
                const step = sizeAt(herd.d) * 46 * passed;
                const du = (tu - herd.u) * width / 2, dd = (td - herd.d) * height * HORIZON;
                const far = Math.hypot(du, dd);
                if (Math.abs(du) > 0.5) herd.left = du < 0;
                if (far <= step) {
                    herd.path.shift();
                    herd.rest = herd.path.length ? between(4, 9) : 0;
                    herd.members.forEach((llama, index) => { llama.slot = index ? millAbout() : [0, 0]; });
                } else {
                    herd.u += (du / far) * step / (width / 2);
                    herd.d += (dd / far) * step / (height * HORIZON);
                }
            }
            let seen = false;
            herd.members.forEach((llama) => {
                const wantU = herd.u + llama.slot[0] * sizeAt(herd.d), wantD = Math.max(0, herd.d + llama.slot[1]);
                const du = (wantU - llama.u) * width / 2, dd = (wantD - llama.d) * height * HORIZON;
                const far = Math.hypot(du, dd);
                const size = sizeAt(llama.d) * (llama.young ? 0.62 : 1);
                const step = sizeAt(llama.d) * (far > 60 ? 58 : 46) * passed;
                // One a little ahead of its place waits for the herd, so none ever steps backward.
                const ahead = herd.rest <= 0 && herd.left !== undefined && Math.abs(du) > 2 && (du < 0) !== herd.left && far < 60;
                llama.moving = far > 4 && !ahead;
                if (llama.moving) {
                    llama.u += (du / far) * Math.min(step, far) / (width / 2);
                    llama.d += (dd / far) * Math.min(step, far) / (height * HORIZON);
                    if (herd.rest <= 0 && herd.left !== undefined) llama.left = herd.left;
                    else if (Math.abs(du) > 6) llama.left = du < 0;
                    llama.walk += passed * (llama.young ? 7.4 : 5.6);
                }
                const shown = shownAt(llama.u, llama.d) * (0.45 + 0.55 * sizeAt(llama.d));
                if (Math.abs(llama.u) < 1.25) seen = true;
                llama.node.style.opacity = (shown * (llama.young ? 0.8 : 0.6)).toFixed(3);
                if (shown < 0.02) return;
                if (!llama.moving && herd.rest > 0) {
                    llama.turn -= passed;
                    if (llama.turn <= 0) {
                        llama.turn = between(2.5, 6);
                        llama.away = Math.random() < 0.25;
                        llama.down = Math.random() < 0.55;
                    }
                    if (Math.abs(llama.u - herd.u) > 0.004) llama.left = (llama.u > herd.u) !== Boolean(llama.away);
                }
                if (redraw) {
                    const nod = llama.moving ? (Math.sin(now / 1700 + llama.sway) + 1) * 0.12 : llama.down ? 0.8 : 0.1;
                    const picture = llamaPicture(llama.moving ? llama.walk : 0.8, nod, llama.young, llama.left);
                    if (picture !== llama.picture) { llama.picture = picture; llama.node.textContent = picture; }
                }
                const x = width / 2 + llama.u * width / 2 - wide / 2;
                const y = height - (1 - sizeAt(llama.d)) / (1 - FAR) * height * HORIZON - high - (llama.moving ? Math.abs(Math.sin(llama.walk)) * 1.5 : 0);
                llama.node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${size.toFixed(3)})`;
                llama.node.style.zIndex = String(100 - Math.round(llama.d * 100));
            });
            if (seen || herd.path.length) return true;
            herd.members.forEach((llama) => llama.node.remove());
            return false;
        });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
};

// ---- flowers: round blooms seen from above, like a dahlia, along every edge of the layer. Each has rings of pointed
// petals around a heart; it opens from the heart outward, stays open a while, then closes and fades. Each ring is a
// picture of its own laid on the others, so every ring and the heart take a colour of the theme's own.
const BLOOM = { cols: 34, rows: 20 };
const RADIUS = 15.5;
// Kinds of bloom: petals in each ring, outermost first, and how far round each ring is turned.
const KINDS = [
    { rings: [16, 12, 8], turn: [0, 0.13, 0.31] },
    { rings: [20, 14, 10], turn: [0.05, 0.2, 0.4] },
    { rings: [12, 9, 6], turn: [0, 0.18, 0.27] }
];
// The theme's colours for the rings, outermost first, then the heart.
const SCHEMES = [
    ['tertiary', 'secondary', 'secondary', 'warning'],
    ['warning', 'tertiary', 'secondary', 'secondary'],
    ['primary', 'tertiary', 'secondary', 'warning'],
    ['secondary', 'tertiary', 'warning', 'secondary']
];
const LIFE = { open: 2.6, hold: [4, 8], close: 2.2 };

// Which part of a bloom a point is in: 0 nothing, 1 to 3 a ring from the outside in, 4 the heart; with how much ink
// (more along the middle of a petal and toward its base).
const bloomAt = (x, y, open, kind) => {
    const reach = Math.hypot(x, y), angle = Math.atan2(y, x);
    const heart = RADIUS * 0.22 * Math.min(1, open * 1.6);
    if (reach < heart) return [4, 0.55 + 0.4 * (1 - reach / heart)];
    let found = [0, 0];
    kind.rings.forEach((petals, ring) => {
        // An inner ring opens first; an outer one only once the bloom is well open.
        const showing = smooth((open - (2 - ring) * 0.22) / 0.4);
        const outer = RADIUS * (1 - ring * 0.25) * showing;
        if (outer < 0.6) return;
        const wave = Math.abs(Math.cos((petals * (angle + kind.turn[ring] * Math.PI)) / 2));
        const edge = outer * (0.62 + 0.38 * wave ** 0.55);
        if (reach < edge) found = [ring + 1, 0.3 + 0.45 * wave + 0.25 * (1 - reach / edge)];
    });
    return found;
};
const drawBloom = (open, kind) => {
    const layers = [[], [], [], []];
    for (let row = 0; row < BLOOM.rows; row += 1) {
        const lines = ['', '', '', ''];
        for (let col = 0; col < BLOOM.cols; col += 1) {
            const counts = [0, 0, 0, 0, 0], ink = [0, 0, 0, 0, 0];
            for (const [ox, oy] of SAMPLES) {
                const [part, amount] = bloomAt(col + ox - BLOOM.cols / 2, (row + oy - BLOOM.rows / 2) * TALL, open, kind);
                counts[part] += 1;
                ink[part] += amount;
            }
            let part = 0;
            for (let one = 4; one >= 1; one -= 1) if (counts[one] && (counts[one] >= 2 || !part)) { part = one; break; }
            for (let layer = 0; layer < 4; layer += 1) {
                if (part !== layer + 1) { lines[layer] += ' '; continue; }
                const amount = counts[part] < 3 ? 0.15 + counts[part] * 0.07 : (ink[part] / counts[part]) + grain(col, row) * 0.15;
                lines[layer] += RAMP[Math.min(RAMP.length - 1, Math.floor(amount * RAMP.length))];
            }
        }
        lines.forEach((line, layer) => layers[layer].push(line));
    }
    return layers.map((lines) => lines.join('\n'));
};
const bloomPictures = new Map();
const bloomPicture = (open, kind) => {
    const step = Math.round(open * 12);
    const key = `${KINDS.indexOf(kind)}:${step}`;
    if (!bloomPictures.has(key)) bloomPictures.set(key, drawBloom(step / 12, kind));
    return bloomPictures.get(key);
};

const runFlowers = (layer, { pace, cell, still, strength }) => {
    const height = () => layer.clientHeight, width = () => layer.clientWidth;
    const want = () => Math.round(Math.max(5, Math.min(14, ((width() + height()) * 2) / 280)) * strength);
    const across = BLOOM.cols * cell, tall = BLOOM.rows * cell * TALL;
    let flowers = [], frame = 0, last = 0, next = 0;
    const plant = (open = false) => {
        const sides = ['bottom', 'top', 'left', 'right'];
        const lengths = sides.map((side) => (side === 'left' || side === 'right' ? height() : width()));
        for (let tries = 0; tries < 12; tries += 1) {
            let pick = Math.random() * lengths.reduce((sum, one) => sum + one, 0), side = sides[0];
            for (let index = 0; index < sides.length; index += 1) { pick -= lengths[index]; if (pick <= 0) { side = sides[index]; break; } }
            const size = between(0.65, 1.35);
            // Its centre near the edge, a little inside or a little past it, so some are cut by the edge of the page.
            const inward = between(-0.15, 0.45) * across * size;
            const along = side === 'left' || side === 'right' ? between(0, height()) : between(0, width());
            const x = side === 'left' ? inward : side === 'right' ? width() - inward : along;
            const y = side === 'top' ? inward : side === 'bottom' ? height() - inward : along;
            if (flowers.some((one) => Math.hypot(one.x - x, one.y - y) < (one.size + size) * across * 0.42)) continue;
            const scheme = SCHEMES[Math.floor(Math.random() * SCHEMES.length)];
            const nodes = scheme.map((tone, index) => {
                const node = document.createElement('pre');
                node.className = `ascii-piece ascii-${index === 3 ? 'heart' : 'petal'} ascii-${tone}`;
                node.style.transformOrigin = '50% 50%';
                node.style.transform = `translate3d(${(x - across / 2).toFixed(1)}px, ${(y - tall / 2).toFixed(1)}px, 0) scale(${size.toFixed(3)})`;
                layer.appendChild(node);
                return node;
            });
            const flower = { x, y, size, nodes, kind: KINDS[Math.floor(Math.random() * KINDS.length)], age: open ? LIFE.open : between(0, 0.3), hold: between(...LIFE.hold), shown: null };
            flowers.push(flower);
            return flower;
        }
        return null;
    };
    const show = (flower) => {
        const { age, hold } = flower;
        const opened = age < LIFE.open ? smooth(age / LIFE.open) : age < LIFE.open + hold ? 1 : 1 - smooth((age - LIFE.open - hold) / LIFE.close);
        const fading = Math.max(0, age - LIFE.open - hold - LIFE.close * 0.35) / (LIFE.close * 0.65);
        const opacity = Math.min(1, age / 0.5) * (1 - Math.min(1, fading));
        const pictures = bloomPicture(opened, flower.kind);
        if (pictures !== flower.shown) {
            flower.shown = pictures;
            flower.nodes.forEach((node, index) => { node.textContent = pictures[index]; });
        }
        for (const node of flower.nodes) node.style.opacity = opacity.toFixed(3);
        return age < LIFE.open + hold + LIFE.close;
    };
    if (still) {
        for (let index = 0; index < want(); index += 1) {
            const flower = plant(true);
            if (flower) show(flower);
        }
        return () => {};
    }
    const tick = (now) => {
        frame = requestAnimationFrame(tick);
        const passed = Math.min(0.1, (now - last) / 1000) * pace;
        last = now;
        if (document.hidden) return;
        if (flowers.length < want() && now > next) {
            plant();
            next = now + between(500, 1500) / pace;
        }
        flowers = flowers.filter((flower) => {
            flower.age += passed;
            if (show(flower)) return true;
            flower.nodes.forEach((node) => node.remove());
            return false;
        });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
};

// Mounted inside the effect layer; the layer's classes say how it is set. `look` changes whenever one of its settings
// does (from the theme or Appearance, or a model starting work), and the effect starts again with it.
const AsciiEffect = ({ kind, look = '' }) => {
    const ref = useRef(null);
    useEffect(() => {
        const layer = ref.current;
        const host = layer?.parentElement;
        if (!layer || !host) return undefined;
        const has = (name) => host.classList.contains(name);
        const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
        const still = has('bg-effect-still') || reduced;
        const cell = (parseFloat(getComputedStyle(layer).fontSize) || 9) * 0.6;
        const settings = {
            pace: has('bg-pace-slow') ? 0.5 : has('bg-pace-fast') ? 2 : 1,
            cell,
            still,
            strength: has('bg-intensity-subtle') ? 0.7 : has('bg-intensity-strong') ? 1.4 : 1,
            home: window.location.pathname === '/'
        };
        // A still layer shows no llamas (they only make sense walking) and the flowers fully open.
        const stop = kind === 'flowers' ? runFlowers(layer, settings) : still ? () => {} : runLlamas(layer, settings);
        return () => {
            stop();
            layer.replaceChildren();
        };
    }, [kind, look]);
    return <span ref={ref} className={`ascii-layer ascii-${kind}`} />;
};

export default AsciiEffect;

/**
 * Built from scratch: a tower of thin plates (the model's blocks) beside a scale.
 * The weight on the scale's pan stands for the model's mistakes. The slider is
 * training: the plates drop onto the base one by one, then the weight sinks, fast
 * at first and slowly after, following the loss curve. The pointer picks a plate
 * (tested against the plates' rest heights); the plates above it part to show it.
 * Size changes the number of plates and their width.
 */
const DEFAULT = {
  steps: 10000, loss: [9.0, 6.2, 4.8, 4.0, 3.5, 3.2, 3.0, 2.85, 2.75, 2.68, 2.63],
  writes: [{ step: 0, text: "random letters and broken word pieces" }, { step: 500, text: "common words in a jumble" },
    { step: 2000, text: "short phrases that almost make sense" }, { step: 10000, text: "simple sentences that tell a little story" }],
  sizes: [{ name: "Very small", blocks: 6, width: 384, params: 10000000 }, { name: "Small", blocks: 8, width: 512, params: 30000000 },
    { name: "Medium", blocks: 12, width: 768, params: 85000000 }],
  compare: { model: "qwen3:8b", params: 8190735360 },
};
const D = typeof LAB !== "undefined" ? LAB : DEFAULT;
const {
  Cam, clamp, facing, fit, hull, lerp, proj, prism, rings, seg, spring, stepS, tset, tval, tdone, tween,
  disposer, mk, place, pointer, put, register, solid,
} = HL;

const MAXN = Math.max(...D.sizes.map((s) => s.blocks)), PITCH = 4.2, T = 2.8, CX = 24, CY = 20, BUILD = 0.2, STEP = 45;
const WMIN = Math.min(...D.sizes.map((s) => s.width)), WMAX = Math.max(...D.sizes.map((s) => s.width));
const half = (w) => 12 + (WMAX > WMIN ? ((w - WMIN) / (WMAX - WMIN)) * 9 : 4);
const LMIN = Math.min(...D.loss), LMAX = Math.max(...D.loss);
const PX = 104, PY = 20, PAN0 = 18, RISE = 24, WH = 12, TOP = MAXN * PITCH + 6;
const loss = (v) => { const f = clamp(v, 0, 1) * (D.loss.length - 1), i = Math.min(Math.floor(f), D.loss.length - 2); return lerp(D.loss[i], D.loss[i + 1], f - i); };
const norm = (v) => (LMAX > LMIN ? (loss(v) - LMIN) / (LMAX - LMIN) : 0);
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const mil = (n) => (n / 1e6 >= 10 ? Math.round(n / 1e6) : Math.round(n / 1e5) / 10) + " M";
const two = (n) => { const m = 10 ** (Math.floor(Math.log10(n)) - 1); return Math.round(n / m) * m; };

function mount({ stage, svg, read, controls = {} }, value) {
  const bag = disposer();
  let v = clamp(value, 0, 1), act = -1, touched = false, shown = "status";
  const k0 = D.sizes.findIndex((s) => s.name === controls.size);
  let size = D.sizes[k0 < 0 ? Math.floor(D.sizes.length / 2) : k0];

  const C = Cam(45, 0.5, 2.3);
  fit(C, [[-4, -4, -4], [54, 44, TOP], [54, -4, -4], [136, 44, -4], [134, 5, TOP], [80, 35, PAN0 + RISE + WH + 4]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  const box = (x0, y0, x1, y1, z0, z1, r, b) => {
    const [ring, inner] = rings(x0, y0, x1, y1, r, b), s = solid(g);
    put(s, prism(P, front, ring, inner, z0, z1));
    return s;
  };

  // The base the tower is built on: a slab with dim grooves along its front edges.
  box(-4, -4, 54, 44, -4, 0, 5, 1.6);
  mk("path", { d: seg(P(2, 41, 0), P(48, 41, 0)) + seg(P(51, 2, 0), P(51, 38, 0)), class: "nf lo" }, g);
  const tower = mk("g", {}, g);

  // The scale: a rail at the back with a tick for each level, a housing, a post, a pan and the weight.
  box(131, 5, 134, 8, 0, TOP, 1.2, 0.5);
  mk("path", { d: [0, 1, 2, 3, 4, 5].map((k) => seg(P(134, 5.4, PAN0 + 1 + (k * RISE) / 5), P(134, 7.6, PAN0 + 1 + (k * RISE) / 5))).join(""), class: "nf lo" }, g);
  box(82, 7, 126, 33, 0, 12, 4, 1.4);
  mk("path", { d: [3, 6, 9].map((z) => seg(P(86, 33, z), P(108, 33, z))).join(""), class: "nf lo" }, g);
  const post = solid(g), pan = solid(g), wt = solid(g);
  const dot = mk("circle", { r: 1.6, class: "dot m" }, g);
  const sink = spring(norm(v));

  const built = (i) => (i < size.blocks && v >= ((i + 0.5) / size.blocks) * BUILD ? 1 : 0);
  const plates = [];
  for (let i = 0; i < MAXN; i++) {
    const el = solid(g);
    el.g.remove();
    const slot = mk("path", { class: "nf lo" }, el.g), tb = built(i);
    plates.push({ el, slot, b: tween(tb), xo: tween(0), zo: tween(0), tb, key: "" });
  }
  const wd = tween(half(size.width));

  /** Retargets plate builds and spreading, staggered by distance from plate a. */
  function settle(a) {
    const now = performance.now();
    plates.forEach((p, i) => {
      const d = Math.abs(i - a) * STEP, b = built(i);
      if (b !== p.tb) tset(p.b, b, now, d);
      p.tb = b;
      tset(p.xo, act === i ? 7 : 0, now, d);
      tset(p.zo, act >= 0 && i > act ? 2.6 : 0, now, d);
    });
    B.wake();
  }

  let lastS = NaN;
  const B = register(stage, (dt, now) => {
    let moving = stepS(sink, dt);
    const h = tval(wd, now), list = [];
    if (!tdone(wd, now)) moving = true;
    plates.forEach((p, i) => {
      const b = tval(p.b, now), xo = tval(p.xo, now), zo = tval(p.zo, now);
      if (!tdone(p.b, now) || !tdone(p.xo, now) || !tdone(p.zo, now)) moving = true;
      if (b <= 0.001) { if (p.el.g.isConnected) p.el.g.remove(); return; }
      list.push(p);
      const key = [b, xo, zo, h].join();
      if (key === p.key) return;
      p.key = key;
      const z = i * PITCH + zo + (1 - b) * 16, x0 = CX - h + xo, x1 = CX + h + xo;
      const [ring, inner] = rings(x0, CY - h * 0.85, x1, CY + h * 0.85, 3, 1.1);
      put(p.el, prism(P, front, ring, inner, z, z + T));
      p.slot.setAttribute("d", seg(P(x1, CY - 4, z + T / 2), P(x1, CY + 4, z + T / 2)));
    });
    if (list.length !== tower.children.length || list.some((p, j) => tower.children[j] !== p.el.g)) for (const p of list) tower.append(p.el.g);
    if (sink.x !== lastS) {
      lastS = sink.x;
      const pz = PAN0 + sink.x * RISE;
      const [pr, pi] = rings(PX - 24, PY - 15, PX + 24, PY + 15, 3, 1.2), [wr, wi] = rings(PX - 9, PY - 9, PX + 9, PY + 9, 3, 1.2), [qr, qi] = rings(PX - 3, PY - 3, PX + 3, PY + 3, 1.5, 0.6);
      put(post, prism(P, front, qr, qi, 12, pz));
      put(pan, prism(P, front, pr, pi, pz, pz + 2));
      put(wt, prism(P, front, wr, wi, pz + 2, pz + 2 + WH));
      place(dot, P(134, 6.5, pz + 1));
    }
    return moving;
  });
  bag.add(B.unregister);

  const status = () => {
    const step = v * D.steps, w = D.writes.reduce((a, c) => (Math.abs(c.step - step) < Math.abs(a.step - step) ? c : a));
    return `Step ${fmt(step)} of ${fmt(D.steps)} · mistakes ${loss(v).toFixed(1)} · writes: ${w.text}`;
  };
  const sizeLine = () => `${size.name}: ${size.blocks} blocks, ${fmt(size.width)} numbers per word, about ${mil(size.params)} parameters, ${fmt(two(D.compare.params / size.params))} times smaller than ${D.compare.model}`;

  /** One bright place: the weight at rest and over the scale, else the plate chosen. */
  function light() {
    plates.forEach((p, i) => p.el.sil.classList.toggle("hi", act === i));
    wt.sil.classList.toggle("hi", act < 0);
    read.textContent = act >= 0 ? `Block ${act + 1} of ${size.blocks}: about ${mil(size.params / size.blocks)} parameters`
      : act === -2 ? status() : touched ? (shown === "status" ? status() : sizeLine()) : "rest";
    B.wake();
  }

  // Hit volumes at rest: the tower's full column and the weight with its whole travel. They never move.
  const column = (x0, y0, x1, y1, z0, z1) => hull([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [P(x, y, z0), P(x, y, z1)]));
  const inside = (pg, [x, y]) => {
    const sg = pg.map((a, k) => { const b = pg[(k + 1) % pg.length]; return Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])); });
    return sg.every((s) => s >= 0) || sg.every((s) => s <= 0);
  };
  const scaleZone = column(PX - 9, PY - 9, PX + 9, PY + 9, PAN0 + 2, PAN0 + RISE + 2 + WH);
  function hit(p) {
    if (inside(scaleZone, p)) return -2;
    const hh = half(size.width);
    if (!inside(column(CX - hh, CY - hh, CX + hh, CY + hh, 0, size.blocks * PITCH), p)) return -1;
    let best = -1, bd = Infinity;
    for (let i = 0; i < size.blocks; i++) {
      if (!plates[i].tb) continue;
      const d = Math.abs(P(CX, CY, i * PITCH + T / 2)[1] - p[1]);
      if (d < bd) { best = i; bd = d; }
    }
    return best;
  }
  const choose = (k) => {
    if (k === act) return;
    const from = k >= 0 ? k : act;
    act = k;
    settle(from >= 0 ? from : 0);
    light();
  };
  bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }));
  bag.add(() => svg.replaceChildren());
  light();

  return {
    set: (x) => {
      v = clamp(x, 0, 1); touched = true; shown = "status";
      const flips = plates.map((p, i) => i).filter((i) => built(i) !== plates[i].tb);
      sink.t = norm(v);
      settle(flips.length ? (built(flips[0]) ? flips[0] : flips[flips.length - 1]) : 0);
      light();
    },
    input: (id, val) => {
      if (id !== "size") return;
      const k = D.sizes.findIndex((s) => s.name === val);
      if (k >= 0) size = D.sizes[k];
      touched = true; shown = "size";
      tset(wd, half(size.width), performance.now(), 0);
      settle(size.blocks);
      light();
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "scratch",
  means: "A tiny model made from nothing: its blocks stack up, then the weight of its mistakes sinks as it trains.",
  rules: [1, 2, 3, 4, 5, 6, 9],
  range: [0, 0.5, 1],
  label: "training steps",
  controls: [{ id: "size", kind: "select", label: "size", options: ["Very small", "Small", "Medium"], value: "Small" }],
  tour: [[100, 95], [222, 133], [102, 135], null],
  mount,
});

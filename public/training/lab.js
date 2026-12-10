/**
 * Training Lab as islands in space, one station each, left to right like an Arena plan: book -> helper cabinet (empty
 * until a helper model is chosen; the exercise stands on top as a recipe card, and while it writes a page lies in its
 * slot and a card on its ledge) -> tray of lesson cards, each with its exercise's mark -> the model, benches of tinted
 * glass frames (a frame a layer, a pane a weight matrix at its real shape, tiles tinted by sign and size; a lamp is the
 * token embedding table, a screen of words the output head, mirrors carry the light between benches) -> exam -> a
 * spare frame (adding layers). Film strips on the panes the adapter reached are the adapter, as wide as the training
 * really changed each layer's matrix when the page gives notes.change.
 *
 * The person carries things (book onto helper, cards onto model, model onto exam; on.accepts, on.drag, on.drop), drags
 * any island like a Flow node (on.change({ isles }), given back as data.isles), points (on.hover) and clicks (on.pick).
 * Islands drift with the stage; the page draws flow links between them from links(). The colours are the theme's only.
 *
 * mount({ HL, S, host, data, on }) -> { update(data), destroy(), stage(name, snap), back(), select(kind), anchors(),
 * targets(), pieces(), state(), flip(side) }. The host's parent has the size.
 * data: a model shape (model, params, blocks, width, ffn, heads, kv, ctx, vocab?, experts?, used?) plus
 *   exercises [{id, name, teaches, soon?}], exercise (id of the one the helper follows), helper {model},
 *   writing (the helper is writing now), book (one was given), marks [exercise index of each card in the tray, up to 12],
 *   lessons (how many were written), exam {tests:[{name, before, after}]}, notes {attention: share} once the model is
 *   trained (adapter sheets clip onto every layer; its own numbers stay), stage, inset {l, r, t, b} (pixels the page
 *   keeps free), insetLevel (the same while a layer is open) and states {book, helper, tray, model, exam, blank}:
 *   each 'wait' (not reached yet, drawn plain), 'now' (the person's turn, primary), 'done' (success), 'warn' or 'err'.
 * on.read(text), on.pick(payload|null), on.hover(payload|null), on.change({exam}), on.drag(info|null), on.drop({what, on}),
 * on.accepts(what) -> [places], on.frame().
 */
function mount({ HL, S, host, data, on = {} }) {
  const { spring, stepS, tset } = HL;
  const PI = Math.PI;
  const emit = (name, ...a) => on[name] && on[name](...a);
  const clock = () => performance.now();
  const cues = [];

  // ---- the model, in real numbers
  const fmt = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' B' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? (n / 1e3).toFixed(0) + ' K' : String(Math.round(n)));
  const shapeOf = (D) => {
    const w = D.width, hd = w / D.heads, kvd = hd * D.kv, E = D.experts || 0;
    const attn = [['query', 'attn_q', w, w], ['key', 'attn_k', kvd, w], ['value', 'attn_v', kvd, w], ['out', 'attn_output', w, w]].map(([name, tensor, rows, cols]) => ({ name, tensor, part: 'attention', rows, cols, params: rows * cols }));
    const ffn = [['gate', 'ffn_gate', D.ffn, w], ['up', 'ffn_up', D.ffn, w], ['down', 'ffn_down', w, D.ffn]].map(([name, tensor, rows, cols]) => ({ name, tensor, part: 'ffn', rows, cols, params: rows * cols }));
    const A = attn.reduce((s, f) => s + f.params, 0), Fe = ffn.reduce((s, f) => s + f.params, 0), F = E ? E * Fe : Fe;
    const emb = D.vocab ? D.vocab * w : Math.max(0, D.params - D.blocks * (A + F));
    return { attn, ffn, A, F, Fe, E, used: Math.min(D.used || 0, E), share: A / (A + F), emb, max: Math.max(...attn.map((f) => f.params), ...ffn.map((f) => f.params)) };
  };

  // ---- the model, measured: an optical bench of glass frames. A frame is a layer; the light (the question) shines
  // through every frame in order, from the lamp to the screen of words. A bench holds eighteen frames, so a large model
  // stands on several benches in a row, the light carried from one to the next by a relay lens.
  const FT = 1.4, FY = 34, FZ = 32, FP = 8.5, END = 9, TS = 14, RAIL = 1.6, FZ0 = TS + RAIL, TZ = FZ0 + FZ, OUT = 40;
  const PER = 18, COLS = 1, BD = FY + 12, Y0 = (BD - FY) / 2, CW = PER * FP + 2 * END, PITCH = CW + 16, BEAM_Z = FZ0 + FZ * 0.55, BEAM_Y = BD / 2, BSTEP = BD + 30, MIR = 11;
  const benchY = (i) => -i * BSTEP, slotX = (i, r) => (i % 2 ? CW - END - (r + 1) * FP + (FP - FT) / 2 : END + r * FP + (FP - FT) / 2);
  const MD = { per: PER, CW, bd: BD, TZ, cellX: (r) => END + r * FP + (FP - FT) / 2, cellZ: () => FZ0 };
  const FLOOR = 2.4;
  const WIN = { y0: 2.2, y1: FY - 2.2, z0: 2.2, z1: FZ - 2.2 };

  // ---- the helper: a small cabinet, drawn as before (it is a model too, but here it only writes cards)
  const H_DW = 22, H_DH = 17, H_GAP = 0.8, H_OW = H_DW + 2 * H_GAP, H_OH = H_DH + 2 * H_GAP, H_MUL = 1.6, H_SHF = 1.6, H_SIDE = 2.4, H_EDGE = 1.8, FH = 1.8, PLH = 5, H_TT = 2.4, FRONT = 2.2;
  const hdims = (cols, rows, bd) => {
    const CW_ = cols * H_OW + (cols - 1) * H_MUL + 2 * H_SIDE, BH = rows * H_OH + (rows - 1) * H_SHF + 2 * H_EDGE, BZ0 = FH + PLH, BZ1 = BZ0 + BH;
    return { cols, rows, bd, CW: CW_, BH, BZ0, BZ1, TZ: BZ1 + H_TT, cellX: (c) => H_SIDE + c * (H_OW + H_MUL) + H_GAP, cellZ: (r) => BZ1 - H_EDGE - (r + 1) * H_OH - r * H_SHF + H_GAP };
  };
  const HC = hdims(2, 3, 40);

  // ---- the room: where each station stands
  const X_BP = 0, X_BOOK = 0, X_HELP = 0, X_TRAY = 0, Y_TRAY = 0, X_MODEL = 0, Y_BACK = -14, Y_BLANK = 0;
  const EXAM_W = 134, EXAM_Y = 6, CARD_MAX = 12;
  const SLOT_Z = HC.TZ + 3;

  // ---- geometry shared by every frame, and the helper's
  const G = {
    card: S.box(-8, -5.25, 0, 8, 5.25, 0.5, { r: 0.8, b: 0.15 }),
    hFront: S.box(0, 0, 0, H_DW, 1.4, H_DH, { r: 1, b: 0.4 }),
    postL: S.box(0, 0, 0, FT, 2, FZ, { r: 0.3, b: 0.2 }),
    postR: S.box(0, FY - 2, 0, FT, FY, FZ, { r: 0.3, b: 0.2 }),
    barT: S.box(0, 2, FZ - 2, FT, FY - 2, FZ, { b: 0.2 }),
    barB: S.box(0, 2, 0, FT, FY - 2, 2, { b: 0.2 }),
    foot: S.box(-1.2, 3, -RAIL, FT + 1.2, FY - 3, 0, { r: 0.4, b: 0.2 }),
    pulse: S.lathe(Array.from({ length: 7 }, (_, i) => { const t = -PI / 2 + i / 6 * PI; return [1.3 * Math.cos(t), 1.3 + 1.3 * Math.sin(t)]; }), { n: 12 })
  };
  S.mark(G.card, '+z', [[-6, 2.6], [6, 2.6]]);
  S.mark(G.card, '+z', [[-6, 0.6], [6, 0.6]]);
  S.mark(G.card, '+z', [[-6, -1.4], [2, -1.4]]);
  {
    const g = G.hFront;
    for (let q = 1; q < 4; q++) S.mark(g, '+y', [[2 + q * (H_DW - 4) / 4, 2], [2 + q * (H_DW - 4) / 4, H_DH - 2]], { tone: 'lo' });
    for (let q = 1; q < 3; q++) S.mark(g, '+y', [[2, 2 + q * (H_DH - 4) / 3], [H_DW - 2, 2 + q * (H_DH - 4) / 3]], { tone: 'lo' });
    S.mark(g, '+y', [[2, 2], [H_DW - 2, 2], [H_DW - 2, H_DH - 2], [2, H_DH - 2]], { closed: true });
  }
  const hash = (...a) => { let h = 2166136261; for (const v of a) { h ^= Math.round(v * 977) + 0x9e3779b9; h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };
  // One tile's tint: a weight is a signed number, so a tile leans toward the primary colour when it is above zero and the
  // secondary when below, light to strong by how large it is; near zero the glass stays clear.
  const tintOf = (u) => { const v = u * 2 - 1, a = Math.abs(v); return a < 0.25 ? null : `${v > 0 ? 'p' : 'n'}${a < 0.55 ? 1 : a < 0.82 ? 2 : 3}`; };
  const tile = (g, key, y0, z0, y1, z1, u) => { const t = tintOf(u); if (t) S.mark(g, key, [[y0, z0], [y1, z0], [y1, z1], [y0, z1]], { tint: t }); };
  // Hatching for one tile: its shade is how many strokes it carries (0 to 3), the way a pane's tile is darker or lighter.
  const hatch = (g, key, y0, z0, y1, z1, shade) => {
    const w = y1 - y0, h = z1 - z0;
    for (let k = 1; k <= shade; k++) {
      const f = k / (shade + 1), a = [y0 + w * f, z0], b = [y0, z0 + h * f], c = [y1, z0 + h * f], d = [y0 + w * f, z1];
      S.mark(g, key, f <= 0.5 ? [[y0 + w * 2 * f, z0], [y0, z0 + h * 2 * f]] : [[y1, z0 + h * (2 * f - 1)], [y0 + w * (2 * f - 1), z1]], { tone: 'lo' });
      void a; void b; void c; void d;
    }
  };
  // Where the panes sit in a frame's window, each with its tensor's real shape (columns across, rows up), to one scale.
  const paneLayout = () => {
    const w = D.width, hd = w / D.heads, kvd = hd * D.kv, ffn = D.ffn, W = WIN.y1 - WIN.y0, H = WIN.z1 - WIN.z0, gp = 0.9;
    const attn = M.attn.map((f) => ({ ...f, cw: f.cols, rh: f.rows }));
    const rowA = attn.reduce((t, f) => t + f.cw, 0), hA = Math.max(...attn.map((f) => f.rh));
    let ffnSet, rowF, hF;
    if (M.E) {
      const shown = Math.min(M.E, 8);
      ffnSet = Array.from({ length: shown }, (_, e) => ({ e, files: M.ffn }));
      rowF = shown * (M.ffn.reduce((t, f) => t + f.cols, 0)); hF = Math.max(...M.ffn.map((f) => f.rows));
    } else { rowF = M.ffn.reduce((t, f) => t + f.cols, 0); hF = Math.max(...M.ffn.map((f) => f.rows)); }
    const nA = attn.length, nF = M.E ? Math.min(M.E, 8) * 3 : M.ffn.length;
    const k = Math.min((W - (nA - 1) * gp) / rowA, (W - (nF - 1) * gp) / rowF, (H - gp * 1.6) / (hA + hF));
    const out = { attention: [], ffn: [], experts: [], k };
    let y = WIN.y0; const zTop = WIN.z1;
    for (const f of attn) { out.attention.push({ f, y0: y, y1: y + f.cw * k, z1: zTop, z0: zTop - f.rh * k }); y += f.cw * k + gp; }
    const zF = zTop - hA * k - gp * 1.6;
    y = WIN.y0;
    if (M.E) {
      for (let e = 0; e < Math.min(M.E, 8); e++) {
        const panes = [];
        for (const f of M.ffn) { panes.push({ f, y0: y, y1: y + f.cols * k, z1: zF, z0: zF - f.rows * k }); y += f.cols * k + gp; }
        out.experts.push({ e, panes, y0: panes[0].y0, y1: panes[panes.length - 1].y1, z0: zF - hF * k, z1: zF });
      }
    } else for (const f of M.ffn) { out.ffn.push({ f, y0: y, y1: y + f.cols * k, z1: zF, z0: zF - f.rows * k }); y += f.cols * k + gp; }
    const flip = (q) => { const a = FY - q.y1, b = FY - q.y0; q.y0 = a; q.y1 = b; };
    for (const q of [...out.attention, ...out.ffn, ...out.experts.flatMap((x) => x.panes)]) flip(q);
    for (const x of out.experts) { const a = FY - x.y1, b = FY - x.y0; x.y0 = a; x.y1 = b; }
    return out;
  };
  // A closed frame's glass: the same panes, as outlines with a little shading, so every layer reads as tinted glass.
  const glassOf = (lay, many) => {
    const g = S.box(0, 0, 0, FT, FY, FZ, { r: 0.4, b: 0.25 });
    for (const key of ['+x', '-x']) S.mark(g, key, [[2, 2], [FY - 2, 2], [FY - 2, FZ - 2], [2, FZ - 2]], { closed: true, tone: 'mid' });
    const all = [...lay.attention, ...lay.ffn, ...lay.experts.flatMap((x) => x.panes)];
    for (const [i, p] of all.entries()) {
      S.mark(g, '+x', [[p.y0, p.z0], [p.y1, p.z0], [p.y1, p.z1], [p.y0, p.z1]], { closed: true, tone: 'lo' });
      const n = Math.max(1, Math.min(many ? 4 : 2, Math.round((p.y1 - p.y0) / (many ? 3 : 5)))), m = Math.max(1, Math.min(many ? 5 : 3, Math.round((p.z1 - p.z0) / (many ? 3 : 5))));
      for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
        const y0 = p.y0 + (p.y1 - p.y0) * a / n, y1 = p.y0 + (p.y1 - p.y0) * (a + 1) / n, z0 = p.z0 + (p.z1 - p.z0) * b / m, z1 = p.z0 + (p.z1 - p.z0) * (b + 1) / m;
        tile(g, '+x', y0 + 0.25, z0 + 0.25, y1 - 0.25, z1 - 0.25, hash(i, a, b));
      }
    }
    return g;
  };
  let GLASS = null;
  const frames = new Map();
  const frameGeoms = (d) => {
    const key = `${d.cols}.${d.rows}.${d.bd}`;
    if (frames.has(key)) return frames.get(key);
    const body = S.box(0, 0, d.BZ0, d.CW, d.bd, d.BZ1, { r: 1.2, b: 0.5 });
    for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) {
      const x0 = H_SIDE + c * (H_OW + H_MUL), z0 = d.BZ1 - H_EDGE - (r + 1) * H_OH - r * H_SHF;
      S.mark(body, '+y', [[x0, z0], [x0 + H_OW, z0], [x0 + H_OW, z0 + H_OH], [x0, z0 + H_OH]], { closed: true });
    }
    S.mark(body, '+y', [[3.5, d.BZ0 + 0.6], [d.CW - 3.5, d.BZ0 + 0.6]], { tone: 'mid' });
    const g = {
      body,
      top: S.box(-1.4, -1, d.BZ1, d.CW + 1.4, d.bd + FRONT + 0.2, d.TZ, { r: 2, b: 0.8 }),
      plinth: S.box(3, 3, FH, d.CW - 3, d.bd - 3, d.BZ0, { r: 1, b: 0.3 }),
      skidA: S.box(4, 5, 0, d.CW - 4, 12, FH, { r: 1, b: 0.3 }),
      skidB: S.box(4, d.bd - 12, 0, d.CW - 4, d.bd - 5, FH, { r: 1, b: 0.3 })
    };
    frames.set(key, g);
    return g;
  };
  // A bench: a table with a slotted rail the frames stand in.
  const benchGeoms = (() => {
    const top = S.box(0, 0, TS - 2, CW, BD, TS, { r: 1.6, b: 0.6 });
    S.mark(top, '+y', [[3, TS - 1], [CW - 3, TS - 1]], { tone: 'mid' });
    const rail = S.box(END - 3, BEAM_Y - FY / 2 + 1, TS, CW - END + 3, BEAM_Y + FY / 2 - 1, FZ0, { r: 0.8, b: 0.3 });
    for (let r = 0; r <= PER; r++) { const x = END + r * FP; S.mark(rail, '+z', [[x, BEAM_Y - FY / 2 + 2.5], [x, BEAM_Y + FY / 2 - 2.5]], { tone: 'lo' }); }
    S.mark(rail, '+y', Array.from({ length: PER }, (_, r) => [END + r * FP + FP / 2, FZ0 - 0.8]).flatMap((p) => [p]), {});
    const leg = (x, y) => S.box(x, y, 0, x + 3.4, y + 3.4, TS - 2, { r: 0.6, b: 0.3 });
    const brace = S.box(6.4, 3.8, 4, CW - 6.4, 5.6, 6, { b: 0.2 }), brace2 = S.box(6.4, BD - 5.6, 4, CW - 6.4, BD - 3.8, 6, { b: 0.2 });
    return { top, rail, legs: [leg(3, 3), leg(CW - 6.4, 3), leg(3, BD - 6.4), leg(CW - 6.4, BD - 6.4)], brace, brace2 };
  })();

  // ---- state
  let D, M, LAYOUT = null, beam = { parts: [] }, pulse = null, sc, root, mroot, floor = null, mat = null, cabs = [], list = [], words = null, tray = null, shelf = null, blank = null;
  let book = null, helper = null, trayS = null, exam = null, scratch = null, cards = [];
  let floorKey = '', endsOn = 0, st = { sel: null, cab: -1, drawer: null, folder: null, file: -1 }, hovered = null, preview = null, added = 0, serial = 0;
  let notes = { A: 0, F: 0 }, input = null, exT = { side: 0, sp: null, last: -1 };
  const MAX_ADD = 6;
  const L = { n: 1, xEnd: 0, xBlank: 0, xExam: 0, matY0: 0, matY1: 0, matD: 0 };
  const exercises = () => data.exercises || [];
  const tests = () => (data.exam && data.exam.tests) || [];

  const own = (p, m) => { p.m = m; return p; };
  const add = (node, geom, id, m, o = {}) => own(sc.add(node, geom, { id, ...o }), { cab: -1, drawer: null, folder: null, file: -1, role: 'frame', ...m });
  const reg = (list_, p) => { list_.push(p); return p; };

  const cabinetCount = (extra = 0) => Math.max(1, Math.ceil((list.length + extra) / PER));
  const layout = () => {
    L.n = Math.max(cabs.length, cabinetCount());
    L.matD = 22 + 12 * Math.log2(Math.max(D.ctx || 8192, 8192) / 8192);
  };

  // ---- islands: no floor. Each station floats on its own island at a fixed place in space; what a step is about
  // drifts toward the station it meets (the cards to the helper, then to the model; the exam desk to the model).
  const ISLE = {};
  const MOVED = {};   // how far the person has moved each island from where the step puts it
  const RECT = {
    book: [-8, 0, 68, 60], helper: [-8, -8, 74, 52], tray: [-8, -8, 58, 38], spare: [-6, -2, 42, 54], exam: [-8, -8, EXAM_W + 8, 52]
  };
  const modelRect = () => { const n = Math.max(1, L.n); return [LAMP_X - 26, benchY(n - 1) - 8, CW + MIR + 16, BD + 14 + L.matD + 8]; };
  const homes = () => {
    const mr = modelRect(), mx = 400, right = mx + mr[2] + 70;
    return { book: [0, 0, 0], helper: [140, -110, 18], tray: [240, 60, -12], model: [mx, -30, 0], spare: [right, -150 - (L.n - 1) * 20, 28], exam: [right + 20, 40, 8] };
  };
  const STAGE_AT = {
    lessons: (H) => ({ tray: [H.helper[0] + 100, H.helper[1] + 30, H.helper[2] + 4] }),
    // Beside the bench, to the left of its lamp and level with its front, so the cards are carried a short way.
    train: (H) => { const mr = modelRect(); return { tray: [H.model[0] + mr[0] - RECT.tray[2] - 46, H.model[1] + mr[3] - RECT.tray[3] - 10, H.model[2] + 4] }; },
    exam: (H) => ({ exam: [H.model[0] + modelRect()[2] + 34, H.model[1] + 30, H.model[2] + 4] }),
    result: (H) => ({ exam: [H.model[0] + modelRect()[2] + 34, H.model[1] + 30, H.model[2] + 4] })
  };
  const isleParts = (x0, y0, x1, y1) => {
    const r = 6, top = S.rr(x0, y0, x1, y1, r, 4), w = x1 - x0, d = y1 - y0, k = 0.3;
    const under = S.rr(x0 + w * k, y0 + d * k, x1 - w * k, y1 - d * k, r * 0.6, 4);
    const slab = S.prism(top, -3.2, 0, { b: 0.8 });
    S.mark(slab, '+z', S.rr(x0 + 3, y0 + 3, x1 - 3, y1 - 3, r * 0.6, 4), { closed: true, tone: 'lo' });
    const rock = S.prism(under, -3.2 - Math.min(18, Math.min(w, d) * 0.35), -3.2, { top, b: 0 });
    return [slab, rock];
  };
  function buildIsles() {
    layout();
    const key = [L.n, L.matD.toFixed(1)].join();
    if (key === floorKey) return;
    floorKey = key;
    const H = homes(), rect = { ...RECT, model: modelRect() };
    for (const name of Object.keys(H)) {
      const old = ISLE[name];
      const node = old ? old.node : sc.node(root, { pos: H[name] });
      if (old) for (const p of old.parts) sc.remove(p);
      const parts = isleParts(...rect[name]).map((g, k) => add(node, g, `isle.${name}.${k}`, { station: 'floor', role: 'floor', piece: `island-${name}` }, { bg: true }));
      sc.hits = sc.hits.filter((h) => !(h.data.kind === 'isle' && h.data.name === name));
      const r = rect[name], hit = sc.hit(node, [r[0], r[1], -20], [r[2], r[3], 0.6], { kind: 'isle', name, low: true, drag: true, main: parts[0], at: [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 0] });
      ISLE[name] = { node, home: H[name], parts, rect: r, hit };
    }
    // the working space, on the model's island in front of the first bench: one line a doubling of the context
    if (mat) sc.remove(mat);
    const mx0 = LAMP_X - 18, mx1 = CW + 4, y0 = BD + 8, y1 = y0 + L.matD;
    const g = S.box(mx0, y0, 0, mx1, y1, 0.9, { r: 3, b: 0.4 });
    for (let j = 0; ; j++) { const y = y0 + 22 + 12 * j; if (y > y1 - 2) break; S.mark(g, '+z', [[mx0 + 3, y], [mx1 - 3, y]]); }
    S.mark(g, '+z', [[mx0 + 4, y0 + 4], [mx1 - 4, y0 + 4], [mx1 - 4, y1 - 4], [mx0 + 4, y1 - 4]], { closed: true, tone: 'mid' });
    mat = add(ISLE.model.node, g, 'mat', { station: 'floor', role: 'mat', piece: 'desk-mat' }, { bg: true });
    L.mat = [mx0, y0, mx1, y1];
    sc.hits = sc.hits.filter((h) => h.data.kind !== 'desk');
    sc.hit(ISLE.model.node, [mx0, y0, 0], [mx1, y1, 1.2], { kind: 'desk', main: mat, low: true, at: [(mx0 + mx1) / 2, (y0 + y1) / 2, 0.9] });
  }
  // Where each island is for this step: home, or drifted to the station it meets.
  function driftIsles(now, snap) {
    const H = homes(), at = (STAGE_AT[stageName] || (() => ({})))(H);
    for (const [name, I] of Object.entries(ISLE)) {
      const base = at[name] || H[name], off = MOVED[name] || [0, 0], to = [base[0] + off[0], base[1] + off[1], base[2]];
      I.target = base;
      ['x', 'y', 'z'].forEach((k, j) => (snap ? I.node.set(k, to[j]) : I.node.go(k, to[j], now, { dur: GLIDE })));
    }
  }
  // An island's box in the world, where it is going.
  const isleBox = (name) => {
    const I = ISLE[name], t = I.node.tgt || I.node.cur, r = I.rect;
    const top = { book: 36, helper: SLOT_Z + 16, tray: 14, model: TZ + 12, spare: FZ + 10, exam: 32 }[name];
    return [t.x + r[0], t.y + r[1], t.z - 6, t.x + r[2], t.y + r[3], t.z + top];
  };
  const boxOfIsles = (names) => { const b = names.map(isleBox); return [0, 1, 2].map((k) => Math.min(...b.map((x) => x[k]))).concat([3, 4, 5].map((k) => Math.max(...b.map((x) => x[k])))); };
  const wpt = (name, p) => { const t = ISLE[name].node.cur; return [t.x + p[0], t.y + p[1], t.z + p[2]]; };
  // The process from beginning to end, island to island, for the page to draw as flow links: each runs from the edge of
  // one island facing the next to the edge of that one, in a low arc, sampled on screen.
  const LINKS = [['book', 'helper'], ['helper', 'tray'], ['tray', 'model'], ['model', 'exam'], ['spare', 'model']];
  function links() {
    if (!sc || !ISLE.book) return [];
    const edge = (name, toward) => {
      const I = ISLE[name], t = I.node.cur, r = I.rect, c = [t.x + (r[0] + r[2]) / 2, t.y + (r[1] + r[3]) / 2];
      const dx = toward[0] - c[0], dy = toward[1] - c[1], hx = (r[2] - r[0]) / 2, hy = (r[3] - r[1]) / 2, k = Math.min(hx / Math.abs(dx || 1e-6), hy / Math.abs(dy || 1e-6));
      return [c[0] + dx * k, c[1] + dy * k, t.z + 0.4];
    };
    const mid = (name) => { const I = ISLE[name], t = I.node.cur, r = I.rect; return [t.x + (r[0] + r[2]) / 2, t.y + (r[1] + r[3]) / 2]; };
    return LINKS.map(([a, b]) => {
      const pa = edge(a, mid(b)), pb = edge(b, mid(a)), lift = Math.min(40, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * 0.18);
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const u = i / 16, z = pa[2] + (pb[2] - pa[2]) * u + lift * 4 * u * (1 - u);
        pts.push(sc.project([pa[0] + (pb[0] - pa[0]) * u, pa[1] + (pb[1] - pa[1]) * u, z]).map((v) => Math.round(v * 10) / 10));
      }
      return { id: `${a}-${b}`, pts };
    });
  }

  // ---- benches
  function buildCabinet(i) {
    const node = sc.node(mroot, { pos: [0, benchY(i), 0] });
    const cab = { i, node, parts: [], full: false };
    const m = { station: 'model', cab: i, piece: `bench-${i + 1}` };
    const A = (geom, id, o) => cab.parts.push(add(node, geom, `cab${i}.${id}`, m, o));
    A(benchGeoms.top, 'top'); A(benchGeoms.rail, 'rail'); A(benchGeoms.brace, 'brace'); A(benchGeoms.brace2, 'brace2');
    benchGeoms.legs.forEach((g, k) => A(g, `leg${k}`));
    cab.beam = [];
    cab.hit = sc.hit(node, [0, 0, 0], [CW, BD, TZ + 1], { kind: 'cabinet', i, main: cab.parts[0], low: true, at: [CW / 2, BD, TS] });
    cabs[i] = cab;
    return cab;
  }
  // The light between frames: one short piece per gap, so every piece sorts with the glass on either side of it.
  function buildBeam() {
    for (const p of beam.parts) sc.remove(p);
    beam.parts = [];
    const n = list.length, nb = Math.max(1, Math.ceil(n / PER));
    const bar = (a, b, id) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.4) return; const p = own(sc.bar(mroot, [a[0], a[1], BEAM_Z], [b[0], b[1], BEAM_Z], 0.32, { id: `beam.${id}`, n: 8, tone: 'pri', free: true }), { station: 'model', role: 'beam', cab: -1, drawer: null, folder: null, file: -1, piece: 'light' }); beam.parts.push(p); };
    let seg = 0, at = [LAMP_X + 6.2, BEAM_Y];
    for (let i = 0; i < nb; i++) {
      const y = benchY(i) + BEAM_Y, xs = [];
      for (let r = 0; r < PER && i * PER + r < n; r++) { const x = slotX(i, r); xs.push(i % 2 ? [x + FT, x] : [x, x + FT]); }
      for (const [a, b] of xs) { bar(at, [a, y], seg++); at = [b, y]; }
      const last = i === nb - 1, end = i % 2 ? -MIR : CW + MIR;
      if (last) { bar(at, [screenX() + (i % 2 ? 2.3 : -0.7), y], seg++); break; }
      bar(at, [end + (i % 2 ? 1.2 : -1.2), y], seg++);
      bar([end, y - 1.2], [end, benchY(i + 1) + BEAM_Y + 1.2], seg++);
      at = [end + (i % 2 ? 1.2 : -1.2), benchY(i + 1) + BEAM_Y];
    }
  }

  // ---- frames: one a layer, standing in the bench's rail
  function buildDrawer(d, cab, r) {
    const node = sc.node(cab.node, { pos: [slotX(cab.i, r), Y0, FZ0], pivot: [FT / 2, FY / 2, 0] });
    d.node = node; d.cab = cab;
    d.parts = [];
    const m = { station: 'model', cab: cab.i, drawer: d, role: 'front', piece: `bench-${cab.i + 1}` };
    d.front = own(sc.add(node, GLASS.lite, { id: `${d.id}.glass` }), m);
    d.parts.push(d.front);
    d.hit = sc.hit(node, [-0.6, -0.4, -RAIL], [FT + 0.6, FY + 0.4, FZ + 0.4], { kind: 'drawer', d, main: d.front, at: [FT, FY / 2, FZ * 0.6] });
    d.tray = sc.hit(node, [-0.6, -0.4, -RAIL], [FT + 0.6, FY + 0.4, FZ + 0.4], { kind: 'drawer', d, main: d.front, low: true, skip: true, at: [FT, FY / 2, FZ / 2] });
    d.full = undefined;
    setFace(d);
  }
  function setFace(d) {
    const full = d.cab.full;
    if (d.full === full) return;
    d.full = full;
    if (!d.inner) d.front.geom = full ? GLASS.full : GLASS.lite;
    setDrawerNote(d);
  }
  function placeDrawers(animate) {
    const now = clock();
    list.forEach((d, idx) => {
      const slot = idx + (preview !== null && idx >= preview ? 1 : 0);
      const ci = Math.floor(slot / PER), r = slot % PER;
      const cab = cabs[ci];
      if (!d.node) buildDrawer(d, cab, r);
      const n = d.node;
      if (d.cab !== cab) {
        d.cab = cab;
        n.parent = cab.node;
        for (const p of [...d.parts, ...(d.inner || [])]) { p.m.cab = cab.i; p.m.piece = `bench-${cab.i + 1}`; }
        setFace(d);
      }
      if (animate) n.go('x', slotX(ci, r), now, { dur: 700 }); else n.set('x', slotX(ci, r));
      d.slot = slot;
    });
  }
  // Opening a layer: the frame slides out of the rail toward the person, rises, and turns its glass to face them.
  function openDrawer(d, open) {
    const now = clock();
    d.node.go('z', open ? FZ0 + FZ + 8 : FZ0, now, { dur: 1200 });
    d.node.go('y', open ? Y0 + 10 : Y0, now, { delay: open ? 200 : 300, dur: 1100 });
    d.node.go('yaw', open ? PI / 2 : 0, now, { delay: open ? 500 : 0, dur: 1100 });
    if (open && !d.inner) buildInterior(d);
    if (!open) cue(1500, () => { if (st.drawer !== d) dropInterior(d); });
  }

  // ---- inside an open frame: its panes, each a weight matrix of tinted tiles to its real shape
  function buildInterior(d) {
    const node = d.node, inner = (d.inner = []);
    d.front.show = false;
    const m = (extra) => ({ station: 'model', cab: d.cab.i, drawer: d, role: 'tray', piece: `bench-${d.cab.i + 1}`, ...extra });
    for (const k of ['postL', 'postR', 'barT', 'barB']) inner.push(own(sc.add(node, G[k], { id: `${d.id}.${k}` }), m({ role: 'front' })));
    inner.push(own(sc.add(node, GLASS.back, { id: `${d.id}.back` }), m({ role: 'front' })));
    const lay = LAYOUT, li = layerOf(d);
    d.folders = [];
    const mkPane = (f, pane, j, FN, key, seed) => {
      const { y0, y1, z0, z1 } = pane, fl = pane.f;
      const fnode = sc.node(FN, { pos: [0, 0, 0] });
      const g = S.box(FT * 0.3, y0, z0, FT * 0.7, y1, z1, { b: 0.04 });
      const n = Math.max(2, Math.min(12, Math.round((y1 - y0) / 1.5))), mm = Math.max(2, Math.min(14, Math.round((z1 - z0) / 1.5)));
      for (let a = 1; a < n; a++) S.mark(g, '+x', [[y0 + (y1 - y0) * a / n, z0], [y0 + (y1 - y0) * a / n, z1]], { tone: 'lo' });
      for (let b = 1; b < mm; b++) S.mark(g, '+x', [[y0, z0 + (z1 - z0) * b / mm], [y1, z0 + (z1 - z0) * b / mm]], { tone: 'lo' });
      for (let a = 0; a < n; a++) for (let b = 0; b < mm; b++) {
        const ya = y0 + (y1 - y0) * a / n, yb = y0 + (y1 - y0) * (a + 1) / n, za = z0 + (z1 - z0) * b / mm, zb = z0 + (z1 - z0) * (b + 1) / mm;
        tile(g, '+x', ya + 0.12, za + 0.12, yb - 0.12, zb - 0.12, hash(li, seed, j, a, b));
      }
      S.mark(g, '+x', [[y0, z0], [y1, z0], [y1, z1], [y0, z1]], { closed: true });
      const p = own(sc.add(fnode, g, { id: `${d.id}.${key}.${fl.name}`, free: true }), m({ role: 'file', folder: key, file: j }));
      inner.push(p);
      const file = { j, node: fnode, part: p, plain: g, gridded: g, data: fl, pane };
      file.hit = sc.hit(fnode, [0, y0, z0], [FT * 1.2, y1, z1], { kind: 'file', d, f, file, main: p, at: [FT, (y0 + y1) / 2, (z0 + z1) / 2] });
      file.hit.on = true;
      f.files.push(file);
    };
    const group = (key, kind, panes, label, extra = {}) => {
      const FN = sc.node(node, {});
      const f = { key, kind, node: FN, files: [], parts: [], label, ...extra };
      panes.forEach((pane, j) => mkPane(f, pane, j, FN, key, kind === 'attention' ? 1 : 2 + (extra.e || 0)));
      f.main = f.files[0].part;
      f.parts = f.files.map((x) => x.part);
      const y0 = Math.min(...panes.map((q) => q.y0)), y1 = Math.max(...panes.map((q) => q.y1)), z0 = Math.min(...panes.map((q) => q.z0)), z1 = Math.max(...panes.map((q) => q.z1));
      Object.assign(f, { y0, y1, z0, z1 });
      f.hit = sc.hit(FN, [0, y0 - 0.4, z0 - 0.4], [FT * 1.3, y1 + 0.4, z1 + 0.4], { kind: 'folder', d, f, main: f.main, low: true, at: [FT, y0 + 1.5, z1 - 1] });
      d.folders.push(f);
      return f;
    };
    group('attention', 'attention', lay.attention, 'attention');
    if (M.E) lay.experts.forEach((x) => group(`expert${x.e}`, 'expert', x.panes, `expert ${x.e + 1}`, { e: x.e, used: x.e < M.used }));
    else group('ffn', 'ffn', lay.ffn, 'feed-forward');
    setFolderNotes(d);
    tonesNow();
  }
  function dropInterior(d) {
    if (!d.inner) return;
    for (const p of d.inner) sc.remove(p);
    const gone = new Set((d.folders || []).flatMap((f) => [f.node, ...f.files.map((x) => x.node)]));
    sc.hits = sc.hits.filter((h) => !gone.has(h.node));
    sc.nodes = sc.nodes.filter((n) => !gone.has(n));
    d.inner = null; d.folders = null; d.ftags = [];
    d.front.show = true;
    d.front.geom = d.cab.full ? GLASS.full : GLASS.lite;
  }

  // ---- film: the adapter. Two thin strips laid on each pane the training reached (rows x rank down its side, rank x
  // columns across its top); the glass underneath is not touched. A closed frame wears one strip on its top bar.
  const reachedOf = () => (notes.reached && notes.reached.length ? notes.reached : [...(notes.A > 0 ? ['query', 'value'] : []), ...(notes.F > 0 ? ['gate', 'up', 'down'] : [])]);
  const noteR = () => (notes.A + notes.F > 0 ? notes.A / (notes.A + notes.F) : 0.5);
  function setDrawerNote(d) {
    for (const t of d.tags || []) { sc.remove(t); d.parts.splice(d.parts.indexOf(t), 1); }
    d.tags = [];
    if (notes.A + notes.F <= 0 || !d.node) return;
    const m = { station: 'model', cab: d.cab.i, drawer: d, role: 'front', note: true, piece: `bench-${d.cab.i + 1}` };
    const t = own(sc.add(d.node, S.box(-0.25, 5, FZ, FT + 0.25, FY - 5, FZ + 0.9, { r: 0.4, b: 0.1 }), { id: `${d.id}.film` }), m);
    d.tags.push(t); d.parts.push(t);
  }
  function setFolderNotes(d) {
    for (const t of d.ftags || []) { if (d.inner) d.inner.splice(d.inner.indexOf(t), 1); sc.remove(t); }
    d.ftags = [];
    if (notes.A + notes.F <= 0 || !d.folders) return;
    const reached = reachedOf(), rk = notes.rank || 16, kk = LAYOUT.k, li = layerOf(d) - 1, ch = notes.change || null;
    // Measured after the run: how much training changed this layer's matrix, against the most any matrix changed.
    const most = ch ? Math.max(1e-9, ...Object.values(ch).flatMap((one) => one.layers || [one.mean || 0])) : 1;
    const amount = (name) => (ch && ch[name] ? Math.min(1, ((ch[name].layers || [])[li] ?? ch[name].mean ?? 0) / most) : 1);
    for (const f of d.folders) for (const file of f.files) {
      if (!reached.includes(file.data.name)) continue;
      const a = 0.35 + 0.65 * amount(file.data.name), { y0, y1, z0, z1 } = file.pane;
      const sw = Math.max(0.6, Math.min((y1 - y0) * 0.3, rk * kk * 6) * a), sh = Math.max(0.6, Math.min((z1 - z0) * 0.3, rk * kk * 6) * a);
      // A pane too short for both strips wears only the top one.
      const sideTop = z1 - sh - 0.35, strips = [[S.box(FT * 0.75, y0, z1 - sh, FT * 0.95, y1, z1, { b: 0.03 }), 'top']];
      if (sideTop > z0 + 0.4) strips.unshift([S.box(FT * 0.75, y0, z0, FT * 0.95, y0 + sw, sideTop, { b: 0.03 }), 'side']);
      for (const [g, id] of strips) {
        const p = own(sc.add(file.node, g, { id: `${d.id}.${f.key}.${file.data.name}.film${id}`, tone: 'pri' }), { station: 'model', cab: d.cab.i, drawer: d, role: 'folder', folder: f.key, note: true, piece: `bench-${d.cab.i + 1}` });
        d.inner.push(p); d.ftags.push(p); f.parts.push(p);
      }
    }
  }
  // A dot of light from the lamp through every frame to the screen, where its word lights up. It runs while the
  // person is on a stage about the model, and never under reduced motion.
  const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shining = 0;
  function shine() {
    if (!sc || still() || !tray) return;
    const x0 = LAMP_X + 6.2, nb = lastBench() + 1, path = [[x0, BEAM_Y]];
    for (let i = 0; i < nb; i++) {
      const y = benchY(i) + BEAM_Y;
      if (i === nb - 1) { path.push([screenX() + (i % 2 ? 2.3 : -1.4), y]); break; }
      const end = i % 2 ? -MIR : CW + MIR;
      path.push([end, y], [end, benchY(i + 1) + BEAM_Y]);
    }
    if (!pulse) pulse = own(sc.add(sc.node(mroot, { pos: [x0, BEAM_Y, BEAM_Z - 1.3] }), G.pulse, { id: 'beam.pulse', tone: 'pri', free: true }), { station: 'model', role: 'beam', cab: -1, drawer: null, folder: null, file: -1, piece: 'light' });
    const n = pulse.node, run = (shining += 1), legs = path.slice(1).map((p, k) => Math.hypot(p[0] - path[k][0], p[1] - path[k][1])), total = legs.reduce((a, b) => a + b, 0), DUR = 1600 + 900 * nb;
    pulse.show = true;
    n.set('x', x0); n.set('y', BEAM_Y);
    let t = 0;
    path.slice(1).forEach((p, k) => { const dur = Math.max(40, DUR * legs[k] / (total || 1)); cue(t, () => { if (run !== shining || !pulse) return; const c = clock(); n.go('x', p[0], c, { dur }); n.go('y', p[1], c, { dur }); }); t += dur; });
    cue(DUR, () => { if (run !== shining || !tray) return; pulse.show = false; tray.spot.setTone('hi', true); cue(700, () => tray && tray.spot.setTone('hi', false)); });
  }
  const SHINE_ON = ['train', 'exam', 'result'];
  function shineLoop() {
    if (!sc) return;
    if (SHINE_ON.includes(stageName) && !st.drawer) shine();
    cue(4200, shineLoop);
  }
  const refreshNotes = () => { for (const d of list) if (d.node) { setDrawerNote(d); if (d.inner) setFolderNotes(d); } tonesNow(); };

  // ---- the lamp before the first bench (the token embedding table turns each word into light) and the screen of
  // words after the last (the output head: where the light lands is the next word)
  const LAMP_X = -22;
  const lastBench = () => Math.max(0, Math.ceil(list.length / PER) - 1);
  const screenX = () => (lastBench() % 2 ? -12 : CW + 12);
  function buildEnds() {
    for (const p of [...(words ? words.parts : []), ...(tray ? tray.parts : [])]) sc.remove(p);
    for (const g of [words, tray]) if (g) { sc.hits = sc.hits.filter((h) => h.node !== g.node); sc.nodes = sc.nodes.filter((n) => n !== g.node); }
    const last = cabs[cabs.length - 1];
    endsOn = last.i;
    words = { parts: [], node: sc.node(mroot, {}) };
    const lb = lastBench(), flip = lb % 2 === 1;
    const W = (geom, id, o) => { const p = add(words.node, geom, `words.${id}`, { station: 'model', cab: 0, role: 'words', piece: 'lamp' }, o); words.parts.push(p); return p; };
    const lx = LAMP_X - 18;
    W(S.box(lx, BEAM_Y - 9, 0, lx + 16, BEAM_Y + 9, 2.4, { r: 1.4, b: 0.5 }), 'base');
    W(S.cyl(0, 0, 1.6, 2.4, BEAM_Z - 6, { n: 12, b: 0.3 }), 'post', { pos: [lx + 8, BEAM_Y, 0] });
    const house = S.box(lx, BEAM_Y - 7, BEAM_Z - 6, lx + 16, BEAM_Y + 7, BEAM_Z + 7, { r: 2, b: 0.6 });
    for (let q = 0; q < 4; q++) S.mark(house, '+y', [[lx + 3 + q * 2.6, BEAM_Z + 2], [lx + 3 + q * 2.6, BEAM_Z + 5.4]], { tone: 'lo' });
    words.main = W(house, 'house');
    W(S.cyl(0, 0, 4.6, 0, 4, { n: 18, b: 0.5 }), 'lens', { pos: [lx + 16, BEAM_Y, BEAM_Z], R: S.frameZ([1, 0, 0]) });
    // the slide holder: the words go in here and come out as light
    const SX = LAMP_X + 4.2, slide = S.box(SX - 0.8, BEAM_Y - 6, BEAM_Z - 6, SX + 0.8, BEAM_Y + 6, BEAM_Z + 6, { r: 0.5, b: 0.15 });
    for (let q = 0; q < 4; q++) S.mark(slide, '+x', [[BEAM_Y - 4, BEAM_Z + 3.6 - q * 2.4], [BEAM_Y + 4 - (q % 2) * 2.4, BEAM_Z + 3.6 - q * 2.4]]);
    W(slide, 'slide');
    W(S.box(SX - 2.4, BEAM_Y - 3, 0, SX + 2.4, BEAM_Y + 3, 2, { r: 0.6, b: 0.3 }), 'slideFoot');
    W(S.box(SX - 0.7, BEAM_Y - 0.9, 2, SX + 0.7, BEAM_Y + 0.9, BEAM_Z - 6, { b: 0.2 }), 'slideStem');
    words.hit = sc.hit(words.node, [lx, BEAM_Y - 9, 0], [SX + 2.4, BEAM_Y + 9, BEAM_Z + 8], { kind: 'words', main: words.main, at: [lx + 8, BEAM_Y + 7, BEAM_Z] });
    tray = { parts: [], node: sc.node(mroot, { pos: [0, benchY(lb), 0] }) };
    const face = flip ? '+x' : '-x';
    const Tt = (geom, id, o) => { const p = add(tray.node, geom, `guess.${id}`, { station: 'model', cab: last.i, role: 'guess', piece: 'screen' }, o); tray.parts.push(p); return p; };
    const sx = screenX(), sy0 = BEAM_Y - 22, sy1 = BEAM_Y + 22, sz0 = TS - 4, sz1 = TZ + 10;
    const scr = S.box(sx, sy0, sz0, sx + 1.6, sy1, sz1, { r: 1, b: 0.3 });
    // rows of words on the screen; the light lands on one
    for (let r = 0; r < 7; r++) for (let c = 0; c < 3; c++) {
      const z = sz1 - 6 - r * 5, y = sy0 + 4 + c * 13.5, w = 6 + 5 * hash(r, c);
      S.mark(scr, face, [[y, z], [y + w, z]], { tone: r === 3 && c === 1 ? 'mid' : 'lo' });
    }
    S.mark(scr, face, [[sy0 + 1.5, sz0 + 1.5], [sy1 - 1.5, sz0 + 1.5], [sy1 - 1.5, sz1 - 1.5], [sy0 + 1.5, sz1 - 1.5]], { closed: true });
    tray.main = Tt(scr, 'screen');
    Tt(S.box(sx - 4, sy0 + 2, 0, sx + 5, sy0 + 7, 2.4, { r: 0.8, b: 0.3 }), 'footA'); Tt(S.box(sx - 4, sy1 - 7, 0, sx + 5, sy1 - 2, 2.4, { r: 0.8, b: 0.3 }), 'footB');
    Tt(S.box(sx + 1.6, sy0 + 3.6, 2.4, sx + 3, sy0 + 5.4, sz0 + 6, { b: 0.2 }), 'legA'); Tt(S.box(sx + 1.6, sy1 - 5.4, 2.4, sx + 3, sy1 - 3.6, sz0 + 6, { b: 0.2 }), 'legB');
    tray.spot = Tt(S.cyl(0, 0, 2.4, 0, 0.4, { n: 16, b: 0.1 }), 'spot', { pos: [flip ? sx + 2 : sx - 0.4, BEAM_Y, BEAM_Z], R: S.frameZ([flip ? 1 : -1, 0, 0]), tone: 'pri' });
    tray.hit = sc.hit(tray.node, [sx - 4, sy0, 0], [sx + 5, sy1, sz1], { kind: 'guess', main: tray.main, at: [sx, BEAM_Y, BEAM_Z] });
    const Mr = (geom, id, o) => { const p = add(mroot, geom, `light.${id}`, { station: 'model', cab: 0, role: 'guess', piece: 'mirrors' }, o); tray.parts.push(p); return p; };
    // two mirrors at the end of each bench turn the light onto the next one
    for (const c of cabs) {
      if (c.i >= lb) continue;
      const x = c.i % 2 ? -MIR : CW + MIR;
      for (const [k, y, a] of [[0, benchY(c.i) + BEAM_Y, c.i % 2 ? -1 : 1], [1, benchY(c.i + 1) + BEAM_Y, c.i % 2 ? 1 : -1]]) {
        const R = [Math.cos(PI / 4 * a), -Math.sin(PI / 4 * a), 0, Math.sin(PI / 4 * a), Math.cos(PI / 4 * a), 0, 0, 0, 1];
        Mr(S.box(x - 3.4, y - 3.4, 0, x + 3.4, y + 3.4, 2, { r: 0.8, b: 0.3 }), `mirrorFoot${c.i}${k}`);
        Mr(S.cyl(0, 0, 0.9, 2, BEAM_Z - 4, { n: 10, b: 0.2 }), `mirrorPost${c.i}${k}`, { pos: [x, y, 0] });
        Mr(S.box(-0.5, -4, -3.6, 0.5, 4, 3.6, { r: 0.6, b: 0.2 }), `mirror${c.i}${k}`, { pos: [x, y, BEAM_Z], R });
      }
    }
    buildBeam();
  }

  // ---- the shelf and its blank drawer
  function buildShelf() {
    if (shelf) { for (const p of shelf.parts) sc.remove(p); sc.hits = sc.hits.filter((h) => h.node !== shelf.node && h.node.parent !== shelf.node); sc.nodes = sc.nodes.filter((n) => n !== shelf.node && n.parent !== shelf.node); }
    shelf = { parts: [], node: sc.node(ISLE.spare.node, { pos: [0, 0, 0] }), x0: 0 };
    const Sh = (geom, id, o) => { const p = add(shelf.node, geom, `shelf.${id}`, { station: 'blank', role: 'shelf', piece: 'drawer-shelf' }, o); shelf.parts.push(p); return p; };
    Sh(S.box(0, 4, FH, 36, 48, 4.6, { r: 1.5, b: 0.6 }), 'stand');
    Sh(S.box(8, 6, 4.6, 28, 46, 6.2, { r: 1, b: 0.4 }), 'top');
    Sh(S.box(3, 6, 0, 33, 13, FH, { r: 1, b: 0.3 }), 'skidA');
    Sh(S.box(3, 39, 0, 33, 46, FH, { r: 1, b: 0.3 }), 'skidB');
    buildBlank();
  }
  function buildBlank() {
    if (blank) { for (const p of blank.parts) sc.remove(p); sc.hits = sc.hits.filter((h) => h !== blank.hit); sc.nodes = sc.nodes.filter((nn) => nn !== blank.node); blank = null; }
    if (added >= MAX_ADD) return;
    const node = sc.node(shelf.node, { pos: [17.3, 43, 6.2] });
    blank = { node, parts: [], rest: [17.3, 43, 6.2] };
    const m = { station: 'blank', role: 'blank', piece: 'blank-drawer' };
    const B = (geom, id, o) => { const p = own(sc.add(node, geom, { id: `blank.${id}`, free: true, ...o }), m); blank.parts.push(p); return p; };
    for (const k of ['postL', 'postR', 'barT', 'barB']) B(G[k], k, { pos: [0, -FY + 4, 0], tone: 'pri' });
    blank.main = B(GLASS.clear, 'glass', { pos: [0, -FY + 4, 0] });
    blank.hit = sc.hit(node, [-0.5, -FY + 4, 0], [FT + 0.5, 4, FZ], { kind: 'blank', main: blank.main, at: [FT, -FY / 2 + 4, FZ / 2] });
  }

  // ---- the book on its stand
  function buildBook() {
    const node = sc.node(ISLE.book.node, { pos: [0, 8, 0] });
    book = { parts: [], node, x: 0, y: 8 };
    const m = { station: 'book', role: 'book', piece: 'book-and-stand' };
    const B = (nd, geom, id, o, extra = {}) => reg(book.parts, own(sc.add(nd, geom, { id: `book.${id}`, ...o }), { ...m, ...extra, cab: -1, drawer: null, folder: null, file: -1 }));
    B(node, S.box(0, 0, 0, 60, 44, 2.4, { r: 2, b: 0.6 }), 'base');
    B(node, S.box(14, 30, 2.4, 46, 36.5, 14.4, { r: 0.8, b: 0.3 }), 'block');
    const lean = sc.node(node, { pos: [30, 10, 14.4], pivot: [0, 26, 0], tilt: -0.36 });
    book.lean = lean;
    B(lean, S.box(-16, 0, -21.5, 16, 3, 0, { b: 0.3 }), 'leg');
    book.board = B(lean, S.box(-27, 0, 0, 27, 26, 2, { r: 1.2, b: 0.5 }), 'rest');
    B(lean, S.box(-25, 23.6, 2, 25, 26, 4.4, { r: 0.6, b: 0.2 }), 'ledge');
    const vol = (book.vol = sc.node(lean, {}));
    B(vol, S.box(-24.6, 2, 2, -0.6, 23.4, 2.8, { r: 0.5, b: 0.15 }), 'coverL', { free: true });
    B(vol, S.box(0.6, 2, 2, 24.6, 23.4, 2.8, { r: 0.5, b: 0.15 }), 'coverR', { free: true });
    const pl = S.box(-24, 3, 2.8, -1, 23, 8.4, { r: 0.4, b: 0.2 }), pr = S.box(1, 3, 2.8, 24, 23, 6.6, { r: 0.4, b: 0.2 });
    for (let i = 1; i < 6; i++) S.mark(pl, '+y', [[-23.2, 2.8 + i * 0.93], [-1.8, 2.8 + i * 0.93]]);
    for (let i = 0; i < 12; i++) S.mark(pr, '+x', [[4.4 + i * 1.3, 3.1], [4.4 + i * 1.3, 3.1 + 3.1 * (i % 3 === 0 ? 1 : 0.7)]].map(([y, z]) => [y, z]));
    B(vol, pl, 'pagesL', { free: true }); B(vol, pr, 'pagesR', { free: true });
    B(vol, S.box(-1, 2, 2.8, 1, 23.4, 8.8, { b: 0.2 }), 'spine', { free: true });
    book.sheetNode = sc.node(vol, { pos: [12.5, 13, 6.6] });
    book.sheet = B(book.sheetNode, S.box(-10.1, -8.5, 0, 10.1, 8.5, 0.3, { r: 0.5, b: 0.1 }), 'sheet', { free: true });
    book.hit = sc.hit(node, [0, 0, 0], [60, 44, 34], { kind: 'book', main: book.board, at: [30, 20, 20] });
  }

  // ---- marks: one glyph for each exercise, drawn on its recipe card and on every lesson card written for it
  const ring = (cx, cz, r, n = 16) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / n * 2 * PI), cz + r * Math.sin(i / n * 2 * PI)]);
  const GLYPHS = [
    (cx, cz, r) => [{ p: ring(cx, cz, r), c: true }],
    (cx, cz, r) => [{ p: [[cx - r, cz - r], [cx + r, cz - r], [cx + r, cz + r], [cx - r, cz + r]], c: true }],
    (cx, cz, r) => [{ p: [[cx - r, cz - r * 0.8], [cx + r, cz - r * 0.8], [cx, cz + r]], c: true }],
    (cx, cz, r) => [{ p: [[cx - r, cz], [cx, cz - r], [cx + r, cz], [cx, cz + r]], c: true }],
    (cx, cz, r) => [{ p: [[cx - r, cz], [cx + r, cz]] }, { p: [[cx, cz - r], [cx, cz + r]] }],
    (cx, cz, r) => [{ p: [[cx - r, cz + r * 0.45], [cx + r, cz + r * 0.45]] }, { p: [[cx - r, cz - r * 0.45], [cx + r, cz - r * 0.45]] }],
    (cx, cz, r) => [{ p: [[cx - r, cz - r * 0.5], [cx - r * 0.5, cz + r * 0.5], [cx, cz - r * 0.5], [cx + r * 0.5, cz + r * 0.5], [cx + r, cz - r * 0.5]] }],
    (cx, cz, r) => [{ p: ring(cx, cz, r, 6), c: true }],
    (cx, cz, r) => [-1, 0, 1].map((k) => ({ p: ring(cx + k * r * 0.8, cz, r * 0.32, 8), c: true })),
    (cx, cz, r) => [{ p: [...ring(cx, cz, r, 12).filter(([x, z]) => z >= cz - 1e-6), [cx - r, cz]], c: true }]
  ];
  const markOf = () => exercises().findIndex((e) => e.id === data.exercise);
  const cardGeoms = new Map();
  const cardGeom = (i) => {
    if (!(i >= 0) || !GLYPHS[i]) return G.card;
    if (!cardGeoms.has(i)) {
      const g = S.box(-8, -5.25, 0, 8, 5.25, 0.5, { r: 0.8, b: 0.15 });
      for (const one of GLYPHS[i](-4.4, 0, 2.3)) S.mark(g, '+z', one.p, { closed: !!one.c });
      S.mark(g, '+z', [[-0.4, 1.8], [6, 1.8]]);
      S.mark(g, '+z', [[-0.4, -0.2], [6, -0.2]]);
      S.mark(g, '+z', [[-0.4, -2.2], [3.4, -2.2]]);
      cardGeoms.set(i, g);
    }
    return cardGeoms.get(i);
  };

  // ---- the helper cabinet: its drawers are there once a helper model is chosen, the exercise it follows stands on
  // top as a recipe card, and while it writes a page of the book lies in its slot and a card on its ledge
  const LEDGE = [HC.CW + 8.3, 30, 31.4];
  function buildHelper() {
    const node = sc.node(ISLE.helper.node, { pos: [0, 0, 0] });
    helper = { parts: [], fronts: [], node, recipe: null, mark: -2 };
    const G2 = frameGeoms(HC), m = { station: 'helper', role: 'helper', piece: 'helper-cabinet' };
    const H = (geom, id, o, extra = {}) => reg(helper.parts, own(sc.add(node, geom, { id: `helper.${id}`, ...o }), { ...m, ...extra, cab: -1, drawer: null, folder: null, file: -1 }));
    helper.main = H(G2.body, 'body'); H(G2.top, 'top'); H(G2.plinth, 'plinth'); H(G2.skidA, 'skidA'); H(G2.skidB, 'skidB');
    for (let r = 0; r < HC.rows; r++) for (let c = 0; c < HC.cols; c++) helper.fronts.push(H(G.hFront, `d${r}${c}`, { pos: [HC.cellX(c), HC.bd, HC.cellZ(r)] }));
    const slot = S.box(3, 8, HC.TZ, 27, 26, SLOT_Z, { r: 1, b: 0.3 });
    S.mark(slot, '+z', [[6.5, 15], [23.5, 15], [23.5, 19], [6.5, 19]], { closed: true });
    H(slot, 'slot');
    helper.page = H(S.box(5, 9.5, SLOT_Z, 25, 24.5, SLOT_Z + 0.3, { r: 0.5, b: 0.1 }), 'page', { free: true });
    H(S.box(HC.CW, 21, 30, HC.CW + 15, 39, 31.4, { r: 1, b: 0.3 }), 'ledge'); H(S.box(HC.CW, 23, 26.4, HC.CW + 8, 37, 30, { b: 0.2 }), 'bracket');
    helper.out = H(G.card, 'out', { pos: LEDGE, free: true }, { card: true });
    H(S.box(31, 30, HC.TZ, 51, 34, HC.TZ + 1.6, { r: 0.6, b: 0.2 }), 'holder');
    helper.hit = sc.hit(node, [-1.4, -1, 0], [HC.CW + 12, HC.bd + 3, SLOT_Z], { kind: 'helper', main: helper.main, at: [HC.CW / 2, HC.bd + FRONT, 30] });
  }
  function setHelper() {
    const chosen = !!(data.helper && data.helper.model), i = markOf(), writing = !!data.writing;
    for (const p of helper.fronts) p.show = chosen;
    helper.page.show = writing && !!data.book && !!(exercises()[i] && exercises()[i].needs === 'book');
    if (book) book.sheet.show = !helper.page.show;
    helper.out.show = writing;
    helper.out.geom = cardGeom(i);
    if (helper.mark === i) return;
    helper.mark = i;
    if (helper.recipe) { sc.remove(helper.recipe); helper.parts.splice(helper.parts.indexOf(helper.recipe), 1); helper.recipe = null; }
    if (i < 0 || !GLYPHS[i]) return;
    const g = S.box(33, 31.4, HC.TZ + 1.6, 49, 32.6, HC.TZ + 15, { r: 0.8, b: 0.2 });
    for (const one of GLYPHS[i](41, HC.TZ + 9.4, 3.6)) S.mark(g, '+y', one.p, { closed: !!one.c });
    S.mark(g, '+y', [[35.5, HC.TZ + 3.6], [46.5, HC.TZ + 3.6]], { tone: 'mid' });
    helper.recipe = reg(helper.parts, own(sc.add(helper.node, g, { id: 'helper.recipe' }), { station: 'helper', role: 'helper', piece: 'recipe-card', recipe: true, cab: -1, drawer: null, folder: null, file: -1 }));
  }

  // ---- the tray where the lesson cards land, and the cards: each carries the mark of the exercise it was written for
  function buildTray() {
    const node = sc.node(ISLE.tray.node, { pos: [0, 0, 0] });
    trayS = { parts: [], node, lessons: null, turn: 0 };
    const m = { station: 'tray', role: 'tray', piece: 'lesson-tray' };
    const T = (geom, id, o) => reg(trayS.parts, own(sc.add(node, geom, { id: `tray.${id}`, ...o }), { ...m, cab: -1, drawer: null, folder: null, file: -1 }));
    trayS.main = T(S.box(0, 0, 0, 50, 30, 1.2, { r: 1.2, b: 0.4 }), 'floor');
    T(S.box(0, 0, 1.2, 50, 1.2, 7.4, { r: 0.5, b: 0.2 }), 'back');
    T(S.box(0, 1.2, 1.2, 1.2, 30, 7.4, { r: 0.4, b: 0.2 }), 'left');
    T(S.box(48.8, 1.2, 1.2, 50, 30, 7.4, { r: 0.4, b: 0.2 }), 'right');
    T(S.box(1.2, 28.8, 1.2, 48.8, 30, 3.6, { r: 0.4, b: 0.2 }), 'lip');
    trayS.stack = sc.node(ISLE.tray.node, { pos: [25, 15, 0] });
    trayS.count = 0;
    cards = [];
    for (let k = 0; k <= CARD_MAX; k++) {
      const nd = sc.node(trayS.stack, { pos: [0, 0, 1.2 + k * 0.6] });
      const p = own(sc.add(nd, G.card, { id: `card${k}`, free: true }), { ...m, station: 'tray', cab: -1, drawer: null, folder: null, file: -1, card: true });
      p.show = false;
      cards.push({ node: nd, part: p });
    }
    trayS.coming = cards.pop();
    trayS.hit = sc.hit(node, [0, 0, 0], [50, 30, 7.4], { kind: 'tray', main: trayS.main, low: true, at: [25, 15, 3] });
    trayS.cardsHit = sc.hit(trayS.stack, [-8, -6, 0], [8, 6, 9], { kind: 'cards', main: trayS.main, at: [0, 0, 4] });
    trayS.cardsHit.on = false;
  }
  const stackAt = (k) => 1.2 + k * 0.6;
  const showCards = () => {
    const marks = data.marks || [];
    cards.forEach((c, k) => { c.part.show = k < trayS.count; if (k < trayS.count) c.part.geom = cardGeom(marks[k]); });
    trayS.cardsHit.on = trayS.count > 0;
    trayS.cardsHit.max[2] = 2 + stackAt(Math.max(1, trayS.count));
  };
  // A card the helper has just written slides from its ledge onto the stack.
  function cardComes() {
    const c = trayS.coming, now = clock(), top = stackAt(Math.min(CARD_MAX, trayS.count));
    c.part.geom = cardGeom(markOf());
    c.part.show = true;
    const hw = worldPos(helper.node), sw = worldPos(trayS.stack);
    c.node.set('x', hw[0] + LEDGE[0] - sw[0]); c.node.set('y', hw[1] + LEDGE[1] - sw[1]); c.node.set('z', hw[2] + LEDGE[2] - sw[2]);
    c.node.go('x', 0, now, { dur: 900 }); c.node.go('y', 0, now, { dur: 900 }); c.node.go('z', top, now, { dur: 900 });
    const turn = (trayS.turn += 1);
    cue(950, () => { if (trayS && trayS.turn === turn) { c.part.show = false; sc.wake(); } });
  }

  // ---- the exam desk: a score board of beads, a handle that flips before / after, and the two report stacks
  const RAIL0 = 6, RAILW = 68;
  function buildExam() {
    if (exam) { for (const p of exam.parts) sc.remove(p); sc.hits = sc.hits.filter((h) => h.node !== exam.node && h.node.parent !== exam.node && !exam.nodes.includes(h.node)); sc.nodes = sc.nodes.filter((n) => n !== exam.node && !exam.nodes.includes(n)); }
    const node = sc.node(ISLE.exam.node, { pos: [0, 0, 0] });
    exam = { parts: [], nodes: [], node, beads: [] };
    const m = { station: 'exam', role: 'exam', piece: 'exam-desk', cab: -1, drawer: null, folder: null, file: -1 };
    const E = (nd, geom, id, o, extra = {}) => reg(exam.parts, own(sc.add(nd, geom, { id: `exam.${id}`, ...o }), { ...m, ...extra }));
    exam.main = E(node, S.box(0, 0, 22, EXAM_W, 44, 25, { r: 2, b: 0.8 }), 'top');
    E(node, S.box(4, 4, 0, 10, 40, 22, { r: 0.6, b: 0.3 }), 'legL'); E(node, S.box(EXAM_W - 10, 4, 0, EXAM_W - 4, 40, 22, { r: 0.6, b: 0.3 }), 'legR');
    E(node, S.box(10, 34, 8, EXAM_W - 10, 38, 11, { b: 0.2 }), 'brace');
    const T = tests();
    const bg = S.box(0, 0, 0, 82, 25, 1.8, { r: 1.2, b: 0.5 });
    for (let i = 0; i < Math.max(1, T.length); i++) S.mark(bg, '+z', [[RAIL0, 3.2 + i * 3.4], [RAIL0 + RAILW + 2, 3.2 + i * 3.4]]);
    for (let q = 0; q <= 4; q++) S.mark(bg, '+z', [[RAIL0 + RAILW * q / 4, 1.6], [RAIL0 + RAILW * q / 4, 3.2 + Math.max(0, T.length - 1) * 3.4 + 1.6]], { tone: 'mid' });
    exam.board = sc.node(node, { pos: [26, 8, 25], pivot: [0, 25, 0], tilt: -0.5 });
    E(exam.board, bg, 'board', {}, { station: 'exam' });
    E(node, S.box(22, 25.4, 25, 24, 31, 28, { b: 0.2 }), 'stopL'); E(node, S.box(108, 25.4, 25, 110, 31, 28, { b: 0.2 }), 'stopR');
    T.forEach((t, i) => {
      const nd = sc.node(exam.board, { pos: [RAIL0 + RAILW * t.before / 100, 3.2 + i * 3.4, 1.8] });
      const p = E(nd, S.box(-1.5, -1.3, 0, 1.5, 1.3, 2.2, { r: 0.5, b: 0.3 }), `bead${i}`, { free: true }, { bead: i });
      const hit = sc.hit(nd, [-2, -1.8, -0.2], [2, 1.8, 2.6], { kind: 'bead', i, main: p, at: [0, 0, 1] });
      exam.beads.push({ i, node: nd, part: p, hit, t });
    });
    E(node, S.box(8, 36.5, 25, EXAM_W - 8, 42, 26.4, { r: 0.8, b: 0.3 }), 'track');
    exam.handleNode = sc.node(node, { pos: [10, 39.2, 26.4] });
    exam.handle = E(exam.handleNode, S.lathe([[0, 0], [2.6, 0], [2.6, 1.2], [1.6, 3.2], [0, 3.8]], { n: 14 }), 'handle', { free: true }, { handle: true });
    exam.handleHit = sc.hit(exam.handleNode, [-3.2, -3.2, 0], [3.2, 3.2, 4.2], { kind: 'handle', main: exam.handle, drag: true, at: [0, 0, 2] });
    exam.stackL = E(node, (() => { const g = S.box(3, 14, 25, 19, 26, 29.4, { r: 0.8, b: 0.3 }); for (let q = 1; q < 4; q++) S.mark(g, '+y', [[4.2, 25 + q * 1.1], [17.8, 25 + q * 1.1]]); return g; })(), 'stackL');
    exam.stackR = E(node, (() => { const g = S.box(EXAM_W - 19, 14, 25, EXAM_W - 3, 26, 29.4, { r: 0.8, b: 0.3 }); for (let q = 1; q < 4; q++) S.mark(g, '+y', [[EXAM_W - 17.8, 25 + q * 1.1], [EXAM_W - 4.2, 25 + q * 1.1]]); return g; })(), 'stackR');
    exam.hit = sc.hit(node, [0, 0, 0], [EXAM_W, 44, 30], { kind: 'exam', main: exam.main, low: true, at: [60, 22, 26] });
    sc.hit(node, [3, 14, 25], [19, 26, 29.6], { kind: 'stack', side: 0, main: exam.stackL, at: [11, 20, 28] });
    sc.hit(node, [EXAM_W - 19, 14, 25], [EXAM_W - 3, 26, 29.6], { kind: 'stack', side: 1, main: exam.stackR, at: [EXAM_W - 11, 20, 28] });
    exam.nodes.push(exam.board, exam.handleNode, ...exam.beads.map((b) => b.node));
    exT.sp = exT.sp || spring(0, { k: 110, c: 19, eps: 0.002 });
    exT.last = -1;
    applyExam();
  }
  const trackX = (t) => 10 + t * (EXAM_W - 20);
  function applyExam() {
    if (!exam) return;
    const t = Math.min(1, Math.max(0, exT.sp.x));
    if (Math.abs(t - exT.last) < 1e-4) return;
    exT.last = t;
    exam.handleNode.set('x', trackX(t));
    for (const b of exam.beads) b.node.set('x', RAIL0 + RAILW * (b.t.before + (b.t.after - b.t.before) * t) / 100);
    const side = t > 0.5 ? 1 : 0;
    if (exT.side !== side || exT.toned === undefined) { exT.side = side; exT.toned = true; tonesNow(); }
  }

  // ---- camera framing: one view for each stage of the Lab, and one for a layer that is looked into
  const boxPts = (x0, y0, z0, x1, y1, z1, dx = 0, dy = 0, dz = 0) => [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => [x + dx, y + dy, z + dz])));
  const GLIDE = 2600, EL0 = 30;
  // Set viewpoints, every one a three-quarter view (35.26 degrees up at 45 is true isometric), never a flat front or side,
  // and a higher look down into an open drawer. A turn left near one glides onto it.
  // Three set views a turn is pulled onto (the steps' three-quarter view from either side and true isometric); anywhere
  // else the room stays where it is left. DOWN is the look into an open drawer, glided to, never snapped to.
  const ISO = 35.26, VIEWS = [{ az: 30, el: 30 }, { az: -30, el: 30 }, { az: 45, el: ISO }], DOWN = { az: 12, el: 18 };
  let AZ0 = 30, stageName = 'room';
  const STAGES = {
    room: { isles: ['book', 'helper', 'tray', 'model', 'spare', 'exam'], margin: 0.94 },
    materials: { az: 30, el: 30, isles: ['book', 'helper', 'model'] },
    lessons: { az: 30, el: 30, isles: ['book', 'helper', 'tray'] },
    train: { az: 45, el: ISO, isles: ['tray', 'model'] },
    exam: { az: 30, el: 30, isles: ['model', 'exam'] },
    result: { az: 45, el: ISO, isles: ['model', 'exam', 'spare'] }
  };
  // The quick buttons fly to one island; the room stays as it is.
  const VISIT = { book: ['book'], helper: ['helper'], tray: ['tray'], model: ['model'], exam: ['exam'], blank: ['spare'], room: ['book', 'helper', 'tray', 'model', 'spare', 'exam'] };
  function visit(name) {
    if (!VISIT[name] || !sc) return false;
    if (st.cab >= 0) leaveModel();
    const now = clock();
    sc.look({ az: sc.cam.az.t * 180 / PI, el: Math.max(24, sc.cam.el.t * 180 / PI) }, now, { dur: 1600 });
    frameTo(boxPts(...boxOfIsles(VISIT[name])), 1600, name === 'room' ? 0.98 : name === 'model' ? 0.86 : 0.7, 5.4, null, false);
    return true;
  }
  function levelPts() {
    const cab = cabs[st.cab], m = ISLE.model.node.tgt || ISLE.model.node.cur, d = st.drawer;
    const fx = m.x + mroot.cur.x + d.node.tgt.x + FT / 2, fy = m.y + mroot.cur.y + cab.node.tgt.y + Y0 + 10 + FY / 2, fz = m.z + FZ0 + FZ + 8;
    return boxPts(fx - FY / 2 - 2, fy - 3, fz - 2, fx + FY / 2 + 2, fy + 3, fz + FZ + 3);
  }
  // The page says how much of the stage its floating cards cover (data.inset, in pixels); the view is framed in what is left.
  function frameTo(pts, dur, margin, max, inset, whole) {
    const ins = { l: 0, r: 0, t: 0, b: 0, ...(inset || data.inset || {}) }, now = clock(), W = sc.w, H = sc.h;
    const fw = Math.max(220, W - ins.l - ins.r), fh = Math.max(180, H - ins.t - ins.b);
    sc.w = fw; sc.h = fh;
    sc.fit(pts, now, { margin, dur, max });
    sc.w = W; sc.h = H;
    const cam = sc.cam, S_ = cam.scale.to, az = cam.az.t, k = Math.sin(cam.el.t), X = -((ins.l - ins.r) / 2) / S_, Y = -((ins.t - ins.b) / 2) / (S_ * k);
    tset(cam.tx, cam.tx.to + Math.cos(az) * X + Math.sin(az) * Y, now, 0);
    tset(cam.ty, cam.ty.to - Math.sin(az) * X + Math.cos(az) * Y, now, 0);
    if (whole) keepRoomIn(ins, now, dur, margin, pts);
    sc.wake();
  }
  // On a step's view the whole room stays between what the page keeps free at its sides (its rails): it is made smaller
  // if it is wider than that, and centred there.
  function keepRoomIn(ins, now, dur, margin, pts) {
    if (!sc.projectTo || !(ins.l || ins.r)) return;
    const room = boxPts(...boxOfIsles(STAGES.room.isles)), W = sc.w, left = ins.l + 16, right = W - ins.r - 16, free = right - left;
    const span = () => { const xs = room.map((p) => sc.projectTo(p)[0]); return [Math.min(...xs), Math.max(...xs)]; };
    const [a, b] = span();
    if (b - a > free && free > 0 && !keepRoomIn.again) {
      keepRoomIn.again = true;
      frameTo(pts, dur, margin, sc.cam.scale.to * (free / (b - a)) * 0.98, ins, true);
      keepRoomIn.again = false;
      return;
    }
    const shift = (left + right) / 2 - (a + b) / 2;
    if (Math.abs(shift) < 1) return;
    const cam = sc.cam, az = cam.az.t, X = -shift / cam.scale.to;
    tset(cam.tx, cam.tx.to + Math.cos(az) * X, now, 0);
    tset(cam.ty, cam.ty.to - Math.sin(az) * X, now, 0);
  }
  /** The camera glides, slowly, to the part of the room a stage is about. Nothing else ever moves it. */
  function stage(name, snap) {
    stageName = STAGES[name] ? name : 'room';
    if (st.cab >= 0) leaveModel();
    st.sel = null;
    view(snap);
    tonesNow();
    announce();
  }
  function view(snap) {
    const s = STAGES[stageName];
    driftIsles(clock(), snap);
    sc.look({ az: s.az ?? AZ0, el: s.el ?? EL0 }, clock(), snap ? true : { dur: GLIDE });
    frameTo(boxPts(...boxOfIsles(s.isles)), snap ? 1 : GLIDE, s.margin || 0.84, 5.4, null, false);
  }
  const glideLevel = () => {
    if (!st.drawer) { view(); return; }
    sc.look({ az: DOWN.az, el: DOWN.el }, clock(), { dur: 1900 });
    frameTo(levelPts(), 1900, 0.86, 14, data.insetLevel);
  };

  // ---- tones: what dims, what is bright, where a dragged item can go
  const TARGETS = { helper: ['helper'], model: ['cabinet', 'drawer', 'words', 'guess'], exam: ['exam', 'bead', 'handle', 'stack'] };
  function dimmed(m) {
    if (m.station === 'floor') return false;
    if (dragging) return false;
    if (st.cab >= 0 && st.drawer) {
      if (m.station !== 'model') return true;
      if (m.cab >= 0 && m.cab !== st.cab) return true;
      if (m.cab === st.cab) {
        if (m.drawer && m.drawer !== st.drawer) return true;
        if (!m.drawer && ['frame', 'words', 'guess'].includes(m.role)) return true;
      }
      if (st.folder && m.drawer === st.drawer) {
        if (m.folder && m.folder !== st.folder.key) return true;
      }
      return false;
    }
    return false;
  }
  function tonesNow() {
    if (!sc) return;
    const side = exT.side, busy = !!data.writing;
    for (const p of sc.parts) {
      const m = p.m;
      if (!m) continue;
      const dim = dimmed(m), hot = !!(hovered && hovered.data.main === p);
      const glow = !!(m.role === 'front' && m.drawer && m.drawer.glow);
      const can = !!(dragging && dragging.targets.includes(m.station)), on = can && dragging.over === m.station;
      // Where each thing stands, while the whole room is in view and nothing is being carried or pointed at.
      const plain = !m.note && !m.recipe && m.bead === undefined && !(m.role === 'front' && m.drawer && m.drawer.added);
      const state = plain && !dim && !hot && !dragging && st.cab < 0 ? (data.states || {})[m.station] : null;
      let hi = hot || glow || (m.used && !dim) || (busy && m.station === 'helper' && !!m.card);
      if (m.handle) hi = hot || !!p.dragging;
      if (exam && p === exam.stackL) hi = hot || side === 0;
      if (exam && p === exam.stackR) hi = hot || side === 1;
      p.setTone('dim', (dim && !hot) || state === 'wait');
      p.setTone('hi', !!hi);
      if (m.note || m.recipe) p.setTone('pri', !dim);
      else if (m.role === 'front' && m.drawer) p.setTone('pri', (m.drawer.added && !dim && !glow) || (can && !on));
      else p.setTone('pri', (can && !on) || state === 'now');
      let ok = on || state === 'done', warn = state === 'warn';
      if (m.bead !== undefined && exam) {
        const t = exam.beads[m.bead].t, dl = t.after - t.before, moved = side === 1 && Math.abs(dl) >= 0.5;
        ok = ok || (moved && dl > 0 && !dim); warn = moved && dl < 0 && !dim;
      }
      p.setTone('ok', ok); p.setTone('warn', warn); p.setTone('err', state === 'err');
    }
  }

  // ---- what each thing is, in the model's real names and numbers
  const layerOf = (d) => list.indexOf(d) + 1;
  const tensorOf = (d, f, fl) => `blk.${layerOf(d) - 1}.${fl.tensor}${f.kind === 'expert' ? '_exps' : ''}.weight`;
  const readOf = (data_) => {
    switch (data_.kind) {
      case 'cabinet': { const a = data_.i * PER + 1, b = Math.min(list.length, (data_.i + 1) * PER); return `Layers ${a} to ${b} · a bench only holds ${PER} frames, so the room fits`; }
      case 'drawer': return `Layer ${layerOf(data_.d)} of ${list.length} · one frame of glass · look-back panes ${fmt(M.A)} numbers, thinking panes ${fmt(M.F)}${M.E ? ` in ${M.E} experts` : ''}`;
      case 'folder': return data_.f.kind === 'attention' ? `Look-back panes (attention) · weigh the earlier words · ${fmt(M.A)} numbers` : data_.f.kind === 'ffn' ? `Thinking panes (feed-forward) · where most of what it knows is kept · ${fmt(M.Fe)} numbers` : `Expert ${data_.f.e + 1} of ${M.E} · ${fmt(M.Fe)} numbers`;
      case 'file': return `${tensorOf(data_.d, data_.f, data_.file.data)} · a pane of ${data_.file.data.rows.toLocaleString('en-US')} × ${data_.file.data.cols.toLocaleString('en-US')} tiles · each tile is one number, tinted one way above zero and the other below`;
      case 'words': return `Lamp · token_embd.weight turns each word into light · ${fmt(M.emb)} numbers`;
      case 'guess': return 'Screen of words · the output head: where the light lands is the next word';
      case 'blank': return 'A spare frame · new layers that learn instead of film on the glass';
      case 'book': return 'Your book or notes';
      case 'helper': return `Helper model${data.helper && data.helper.model ? ` · ${data.helper.model}` : ''} · it writes the lesson cards`;
      case 'tray': case 'cards': return `Lesson cards · ${data.lessons || 0} written`;
      case 'exam': case 'stack': case 'handle': return `Exam desk · ${exT.side ? 'after' : 'before'} training`;
      case 'bead': { const t = tests()[data_.i]; return t ? `${t.name} · ${t.before}% before, ${t.after}% after` : ''; }
      case 'desk': return `Working space · ${(D.ctx || 0).toLocaleString('en-US')} tokens read at once`;
    }
    return '';
  };
  const restRead = () => `${D.model} · ${fmt(D.params)} numbers · ${list.length} layers`;
  // What a thing is, for the page: its kind, a key that stays the same while it is the same thing, and its own numbers.
  const payloadOf = (data_) => {
    const base = { kind: data_.kind, key: data_.kind, model: D.model };
    const tensors = (d, files) => files.map((fl) => ({ name: fl.name, tensor: `blk.${layerOf(d) - 1}.${fl.tensor}${M.E && fl.part === 'ffn' ? '_exps' : ''}.weight`, part: fl.part, rows: fl.rows, cols: fl.cols, params: fl.params }));
    switch (data_.kind) {
      case 'cabinet': return { ...base, key: `cabinet.${data_.i}`, index: data_.i, layers: [data_.i * PER + 1, Math.min(list.length, (data_.i + 1) * PER)], of: list.length };
      case 'drawer': return { ...base, key: `layer.${layerOf(data_.d)}`, layer: layerOf(data_.d), of: list.length, attention: M.A, feedForward: M.F, experts: M.E || undefined, used: M.used || undefined, share: M.share, width: D.width, open: st.drawer === data_.d, files: tensors(data_.d, [...M.attn, ...M.ffn]) };
      case 'folder': return { ...base, key: `layer.${layerOf(data_.d)}.${data_.f.key}`, layer: layerOf(data_.d), of: list.length, part: data_.f.kind === 'expert' ? 'ffn' : data_.f.kind, expert: data_.f.e, params: data_.f.kind === 'attention' ? M.A : M.Fe, share: M.share, heads: D.heads, files: tensors(data_.d, data_.f.files.map((fl) => fl.data)) };
      case 'file': return { ...base, key: `layer.${layerOf(data_.d)}.${data_.f.key}.${data_.file.data.name}`, layer: layerOf(data_.d), part: data_.f.kind === 'expert' ? 'ffn' : data_.f.kind, name: data_.file.data.name, tensor: tensorOf(data_.d, data_.f, data_.file.data), rows: data_.file.data.rows, cols: data_.file.data.cols, params: data_.file.data.params };
      case 'words': return { ...base, tensor: 'token_embd.weight', params: M.emb, vocab: D.vocab, width: D.width };
      case 'guess': return { ...base, tensor: 'output.weight', width: D.width, vocab: D.vocab };
      case 'tray': case 'cards': return { ...base, kind: 'tray', key: 'tray' };
      case 'exam': case 'handle': case 'stack': return { ...base, kind: 'exam', key: 'exam', side: exT.side ? 'after' : 'before' };
      case 'bead': return { ...base, key: `bead.${data_.i}`, side: exT.side ? 'after' : 'before', test: tests()[data_.i] };
      case 'desk': return { ...base, ctx: D.ctx };
    }
    return base;
  };
  const selData = () => (st.sel ? st.sel.data : null);
  const currentRead = () => { const c = selData(); return c ? readOf(c) : restRead(); };
  const announce = () => {
    const c = selData();
    emit('pick', c ? payloadOf(c) : null); emit('read', c ? readOf(c) : restRead());
  };

  // ---- a layer opens when it is clicked: its drawer slides out, and a folder shows its matrices
  function folderState(f, open, now) {
    f.node.go('x', open ? 3.2 : 0, now, { dur: 900 });
    f.files.forEach((fl, j) => fl.node.go('x', open ? 0.8 + j * 0.25 : 0, now, { delay: open ? 300 : 0, dur: 900 }));
  }
  function setFolder(f) {
    const now = clock();
    if (st.folder && st.folder !== f) folderState(st.folder, false, now);
    st.folder = f;
    if (f) folderState(f, true, now);
  }
  function setDrawer(d) {
    if (st.drawer && st.drawer !== d) { if (st.folder) setFolder(null); openDrawer(st.drawer, false); }
    st.drawer = d;
    if (d) openDrawer(d, true);
  }
  function setCab(i) {
    if (st.cab >= 0 && st.cab !== i && st.drawer) { setFolder(null); setDrawer(null); }
    st.cab = i;
    setLite();
  }
  function setLite() {
    for (const c of cabs) {
      const full = c.i === st.cab;
      if (c.full !== full) { c.full = full; for (const d of list) if (d.cab === c) setFace(d); }
    }
  }
  const leaveModel = () => { if (st.cab >= 0) { setFolder(null); setDrawer(null); setCab(-1); } };

  // ---- dragging: the person carries each thing to where it is used. Nothing travels on its own; a thing let go of
  // settles back in its place, and the page is told where it was dropped.
  const accepts = (what) => (on.accepts ? on.accepts(what) || [] : []);
  const worldPos = (nd) => { const M0 = nd.mat(); return [M0.t[0], M0.t[1], M0.t[2]]; };
  function toRoot(nd) { const M0 = nd.mat(); nd.parent = root; nd.set('x', M0.t[0]); nd.set('y', M0.t[1]); nd.set('z', M0.t[2]); }
  let dragging = null;
  const whatOf = (h) => ({ book: 'book', cards: 'cards', cabinet: 'model', drawer: 'model', words: 'model', guess: 'model', handle: 'handle', isle: 'isle' }[h.data.kind]);
  const overTarget = (p) => {
    const kinds = dragging.targets.flatMap((t) => TARGETS[t] || []);
    const h = kinds.length ? sc.pick(p[0], p[1], (x) => kinds.includes(x.data.kind)) : null;
    return h ? dragging.targets.find((t) => TARGETS[t].includes(h.data.kind)) || null : null;
  };
  const tellDrag = () => emit('drag', dragging && dragging.what !== 'handle' && dragging.what !== 'isle' ? { what: dragging.what, targets: dragging.targets, over: dragging.over } : null);
  function syncDrags() {
    if (!sc) return;
    const model = accepts('model').length > 0;
    if (book) book.hit.drag = accepts('book').length > 0;
    if (trayS) trayS.cardsHit.drag = accepts('cards').length > 0;
    for (const c of cabs) c.hit.drag = model;
    for (const d of list) if (d.hit) d.hit.drag = model && !st.drawer;
    if (words) words.hit.drag = model;
    if (tray) tray.hit.drag = model;
    for (const h of sc.hits) if (ISLE_OF[h.data.kind] && !(h.data.kind === 'drawer' && st.drawer)) h.drag = true;
  }
  const drag = {
    start(h, p) {
      hovered = null;
      let what = whatOf(h), isle = h.data.name;
      if (what !== 'handle' && what !== 'isle' && !accepts(what).length && ISLE_OF[h.data.kind]) { isle = ISLE_OF[h.data.kind]; what = 'isle'; }
      if (!what && ISLE_OF[h.data.kind]) { isle = ISLE_OF[h.data.kind]; what = 'isle'; }
      dragging = { what, targets: what === 'handle' || what === 'isle' ? [] : accepts(what), over: null, p };
      if (what === 'isle') { const I = ISLE[isle], g = sc.ground(p[0], p[1], I.node.cur.z); dragging.isle = isle; dragging.from = [I.node.cur.x - g[0], I.node.cur.y - g[1]]; tellDrag(); return; }
      if (what === 'handle') { exam.handle.dragging = true; exT.drag = true; }
      else if (what === 'model') { const g = sc.ground(p[0], p[1], 0); dragging.from = [mroot.cur.x - g[0], mroot.cur.y - g[1]]; }
      else {
        const nd = what === 'book' ? book.vol : trayS.stack;
        if (what === 'book') { const tilt = book.lean.cur.tilt; toRoot(nd); nd.set('tilt', tilt); } else toRoot(nd);
        const w = sc.rayPlane(p[0], p[1], 'y', nd.cur.y);
        dragging.node = nd; dragging.off = [nd.cur.x - w[0], nd.cur.z - w[2]];
      }
      tellDrag(); tonesNow();
    },
    move(h, p) {
      if (!dragging) return;
      dragging.p = p;
      if (dragging.what === 'isle') { const I = ISLE[dragging.isle], g = sc.ground(p[0], p[1], I.node.cur.z); I.node.set('x', g[0] + dragging.from[0]); I.node.set('y', g[1] + dragging.from[1]); sc.wake(); return; }
      if (dragging.what === 'handle') {
        const w = sc.rayPlane(p[0], p[1], 'z', worldPos(exam.node)[2] + 26.4 + 2);
        exT.sp.t = Math.min(1, Math.max(0, (w[0] - worldPos(exam.node)[0] - 10) / (EXAM_W - 20)));
        sc.wake();
        return;
      }
      if (dragging.what === 'model') { const g = sc.ground(p[0], p[1], 0); mroot.set('x', g[0] + dragging.from[0]); mroot.set('y', g[1] + dragging.from[1]); }
      else { const w = sc.rayPlane(p[0], p[1], 'y', dragging.node.cur.y); dragging.node.set('x', w[0] + dragging.off[0]); dragging.node.set('z', Math.max(0, w[2] + dragging.off[1])); }
      const over = overTarget(p);
      if (over !== dragging.over) { dragging.over = over; tellDrag(); tonesNow(); }
      sc.wake();
    },
    end(h, p, cancel) {
      const was = dragging, now = clock();
      if (!was) return;
      dragging = null;
      if (was.what === 'isle') {
        const I = ISLE[was.isle], base = I.target || I.home;
        MOVED[was.isle] = [I.node.cur.x - base[0], I.node.cur.y - base[1]];
        emit('change', { isles: { ...MOVED } });
        sc.wake();
        return;
      }
      if (was.what === 'handle') {
        exam.handle.dragging = false; exT.drag = false;
        const to = exT.sp.t > 0.5 ? 1 : 0;
        exT.sp.t = to;
        emit('change', { exam: to ? 'after' : 'before' });
        tonesNow(); sc.wake();
        return;
      }
      const over = cancel ? null : was.over;
      if (was.what === 'model') { mroot.go('x', 0, now, { dur: 1100 }); mroot.go('y', 0, now, { dur: 1100 }); }
      else if (was.what === 'book') {
        const nd = was.node, M0 = book.lean.mat(), t = Math.cos(book.lean.cur.tilt), s_ = Math.sin(book.lean.cur.tilt), dy = nd.cur.y - M0.t[1], dz = nd.cur.z - M0.t[2];
        nd.parent = book.lean; nd.set('tilt', 0);
        nd.set('x', nd.cur.x - M0.t[0]); nd.set('y', dy * t + dz * s_); nd.set('z', -dy * s_ + dz * t);
        for (const k of ['x', 'y', 'z']) nd.go(k, 0, now, { dur: 1000 });
      } else if (was.what === 'cards') {
        const nd = was.node;
        const home = wpt('tray', [25, 15, 0]);
        nd.go('x', home[0], now, { dur: 1000 }); nd.go('y', home[1], now, { dur: 1000 }); nd.go('z', home[2], now, { dur: 1000 });
        cue(1050, () => { if (dragging && dragging.node === nd) return; nd.parent = ISLE.tray.node; nd.set('x', 25); nd.set('y', 15); nd.set('z', 0); sc.wake(); });
      }
      emit('drag', null);
      if (over) emit('drop', { what: was.what, on: over });
      if (over === 'model') shine();
      tonesNow();
    }
  };

  // ---- picking: a click selects a thing, and the page opens its panel beside it; a layer and a folder also open
  const ACTS = ['handle', 'stack', 'isle'];
  // The island each thing stands on: pressing on a thing that cannot be carried right now moves its island instead.
  const ISLE_OF = { book: 'book', helper: 'helper', tray: 'tray', cards: 'tray', cabinet: 'model', drawer: 'model', words: 'model', guess: 'model', desk: 'model', exam: 'exam', stack: 'exam', bead: 'exam', blank: 'spare' };
  function choose(d_, hit) {
    const k = d_.kind;
    if (k === 'drawer') {
      setCab(d_.d.cab.i);
      if (st.drawer === d_.d) { if (st.folder) setFolder(null); else { setDrawer(null); setCab(-1); } } else setDrawer(d_.d);
      st.sel = st.drawer ? st.drawer.hit : null;
      syncDrags(); glideLevel(); tonesNow(); announce();
      return;
    }
    if (k === 'folder') { if (st.folder === d_.f) setFolder(null); else setFolder(d_.f); st.sel = st.folder ? st.folder.hit : st.drawer.hit; glideLevel(); tonesNow(); announce(); return; }
    if (k === 'file') { st.sel = hit; tonesNow(); announce(); return; }
    if (st.cab >= 0) { leaveModel(); syncDrags(); glideLevel(); }
    st.sel = hit;
    tonesNow(); announce();
  }
  function back() {
    const level = !!st.drawer;
    if (st.sel && st.sel.data.kind === 'file') st.sel = st.folder ? st.folder.hit : st.drawer.hit;
    else if (st.folder) { setFolder(null); st.sel = st.drawer.hit; }
    else if (st.drawer) { setDrawer(null); setCab(-1); st.sel = null; }
    else if (st.sel) st.sel = null;
    else return false;
    syncDrags();
    if (level) glideLevel();
    tonesNow();
    announce();
    return true;
  }
  const filter = (h) => {
    const k = h.data.kind;
    if (k === 'file') return st.drawer === h.data.d && h.on;
    if (k === 'drawer' && st.drawer === h.data.d) return false;
    if (k === 'folder') return st.drawer === h.data.d;
    if (k === 'cards') return trayS.count > 0;
    return true;
  };
  function hover(h) {
    hovered = h;
    tonesNow();
    emit('read', h ? readOf(h.data) : currentRead());
    emit('hover', h && !ACTS.includes(h.data.kind) ? payloadOf(h.data) : null);
  }
  function click(h) {
    if (!h) { back(); return; }
    const k = h.data.kind;
    if (k === 'stack') { exT.sp.t = h.data.side; emit('change', { exam: h.data.side ? 'after' : 'before' }); sc.wake(); return; }
    if (k === 'handle' || k === 'isle') return;
    choose(h.data, h);
  }
  /** The page selects a thing itself (the one a stage is about): 'book', 'helper', 'tray', 'cabinet', 'exam'; nothing clears it. */
  function select(kind) {
    const h = kind ? sc.hits.find((x) => x.on && !x.data.skip && x.data.kind === kind && filter(x)) : null;
    if (h) { choose(h.data, h); return true; }
    while (st.sel || st.drawer) back();
    return false;
  }

  // ---- labels: where each thing is on screen now, for the page's own labels
  function anchors() {
    if (!sc) return [];
    const out = [], A = (id, p, show = true) => { const s = sc.project(p); out.push({ id, x: s[0], y: s[1], on: show && s[0] > -40 && s[0] < sc.w + 40 && s[1] > -20 && s[1] < sc.h + 20 }); };
    const mx = mroot.cur.x, my = mroot.cur.y, level = !!st.drawer;
    const M_ = (p) => wpt('model', [mx + p[0], my + p[1], p[2]]), lb = lastBench();
    A('book', wpt('book', [30, 30, 34]), !level);
    A('helper', wpt('helper', [14, 10, SLOT_Z + 8]), !level);
    A('tray', wpt('tray', [25, 15, 13]), !level);
    A('recipe', wpt('helper', [41, 32, HC.TZ + 18]), !level && helper.mark >= 0);
    A('model', M_([CW / 2, benchY(L.n - 1), TZ + 8]), !level);
    A('layer', M_([slotX(0, PER - 1) + FT, Y0 + FY, FZ0 + FZ + 2]), !level);
    A('words', M_([LAMP_X - 10, BEAM_Y, BEAM_Z + 12]), !level);
    A('guess', M_([screenX(), benchY(lb) + BEAM_Y, TZ + 14]), !level);
    A('mat', wpt('model', [(L.mat[0] + L.mat[2]) / 2, L.mat[3] - 6, 1]), !level);
    A('exam', wpt('exam', [EXAM_W / 2, EXAM_Y + 22, 46]), !level);
    A('blank', wpt('spare', [18, 30, FZ + 10]), !level);
    if (level && st.drawer.folders) {
      const d = st.drawer, Mx = d.node.mat(), at = (y, z) => { const R = Mx.R, x = FT; return [R[0] * x + R[1] * y + R[2] * z + Mx.t[0], R[3] * x + R[4] * y + R[5] * z + Mx.t[1], R[6] * x + R[7] * y + R[8] * z + Mx.t[2]]; };
      for (const f of d.folders) if (f.kind !== 'expert' || f.e === 0) A(f.kind === 'attention' ? 'attention' : 'ffn', at((f.y0 + f.y1) / 2, f.z1 + 1.6));
      if (notes.A + notes.F > 0 && d.ftags && d.ftags.length) A('notes', at(WIN.y1 - 3, WIN.z0 - 1));
      A('drawer', at(FY / 2, -2));
    }
    // The screen box of what is pointed at and of what is selected, for the page to put a panel beside it.
    const boxOf = (id, hits) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const h of hits) {
        const M0 = h.node.targetMat(), R = M0.R;
        for (const x of [h.min[0], h.max[0]]) for (const y of [h.min[1], h.max[1]]) for (const z of [h.min[2], h.max[2]]) {
          const s = sc.project([R[0] * x + R[1] * y + R[2] * z + M0.t[0], R[3] * x + R[4] * y + R[5] * z + M0.t[1], R[6] * x + R[7] * y + R[8] * z + M0.t[2]]);
          x0 = Math.min(x0, s[0]); x1 = Math.max(x1, s[0]); y0 = Math.min(y0, s[1]); y1 = Math.max(y1, s[1]);
        }
      }
      out.push({ id, x: (x0 + x1) / 2, y: (y0 + y1) / 2, box: [x0, y0, x1, y1], on: true });
    };
    const whole = (h) => (h.data.kind === 'drawer' && st.drawer === h.data.d ? [h, h.data.d.tray] : h.data.kind === 'cards' ? [trayS.hit, h] : [h]);
    if (st.sel && sc.hits.includes(st.sel)) boxOf('sel', whole(st.sel));
    if (hovered && sc.hits.includes(hovered)) boxOf('hov', whole(hovered));
    return out;
  }

  // ---- the frame loop: springs that follow input, and a word to the page after every frame drawn
  function hookFrame() {
    const base = sc.frame;
    sc.frame = (dt, now) => {
      let moving = false;
      const t = clock();
      if (cues.length) {
        cues.sort((a, b) => a.at - b.at);
        while (cues.length && cues[0].at <= t) { const c = cues.shift(); c.fn(); }
        if (cues.length) moving = true;
      }
      if (exT.sp && stepS(exT.sp, dt)) moving = true;
      if (exT.sp) applyExam();
      const more = base(dt, now) || moving;
      emit('frame');
      return more;
    };
  }
  function cue(ms, fn) { cues.push({ at: clock() + ms, fn }); if (sc) sc.wake(); }

  // ---- build and tear down
  const size = () => { const p = host.parentElement || host; return [Math.max(300, Math.round(p.clientWidth || 900)), Math.max(260, Math.round(p.clientHeight || 520))]; };
  // Where the person put the islands before (the page keeps it): taken once, and whenever the page gives it again.
  let islesTaken = '';
  const takeIsles = () => {
    const given = data.isles && typeof data.isles === 'object' ? data.isles : null, key = JSON.stringify(given || {});
    if (key === islesTaken) return;
    islesTaken = key;
    for (const k of Object.keys(MOVED)) delete MOVED[k];
    for (const [name, off] of Object.entries(given || {})) if (Array.isArray(off) && off.length === 2 && off.every(Number.isFinite)) MOVED[name] = off;
    if (Object.keys(ISLE).length) driftIsles(clock(), true);
  };
  const applyData = () => {
    takeIsles();
    const lessons = data.lessons || 0, came = trayS.lessons !== null && lessons > trayS.lessons;
    trayS.lessons = lessons;
    trayS.count = Math.min(CARD_MAX, (data.marks || []).length);
    showCards();
    setHelper();
    if (came) cardComes();
    const share = data.notes ? Math.min(1, Math.max(0, data.notes.attention ?? 0.5)) : null, next = share === null ? { A: 0, F: 0 } : { A: share, F: 1 - share, reached: data.notes.reached || null, rank: data.notes.rank || null, change: data.notes.change || null };
    if (next.A !== notes.A || next.F !== notes.F || String(next.reached) !== String(notes.reached) || next.rank !== notes.rank || JSON.stringify(next.change) !== JSON.stringify(notes.change)) { notes = next; refreshNotes(); }
    syncDrags(); tonesNow(); sc.wake();
  };
  function build() {
    M = shapeOf(D);
    LAYOUT = paneLayout();
    GLASS = { full: glassOf(LAYOUT, true), lite: glassOf(LAYOUT, false), clear: S.box(FT * 0.42, 2, 2, FT * 0.58, FY - 2, FZ - 2, { b: 0.03 }), back: S.box(FT * 0.05, 2, 2, FT * 0.22, FY - 2, FZ - 2, { b: 0.03 }) };
    beam = { parts: [] }; pulse = null;
    const [w, h] = size();
    const roomW = X_MODEL + (Math.max(1, Math.ceil(D.blocks / PER)) - 1) * PITCH + CW + 106 + EXAM_W - X_BP;
    cardGeoms.clear();
    // The room turns only far enough to see the sides of the cabinets, tilts between a low and a high look, and its
    // target stays inside the room; each limit is come to softly.
    sc = S.scene(host, { w, h, az: 20, el: EL0, scale: 1.2, limits: { az: [-52, 58], el: [16, 60], zoom: [0.35, 4.5], pan: Math.max(1200, roomW * 2) }, snap: VIEWS, snapWithin: 7, snapPan: 40, label: `${D.model} and the Training Lab drawn as one room: the model is a bench of tinted glass frames` });
    hookFrame();
    root = sc.node(null);
    list = Array.from({ length: D.blocks }, (_, i) => ({ id: `d${serial++}`, added: false, cab: null }));
    added = 0; preview = null; st = { sel: null, cab: -1, drawer: null, folder: null, file: -1 };
    notes = { A: 0, F: 0 }; exT = { side: 0, sp: null, last: -1 }; dragging = null; floorKey = '';
    cabs = []; mat = null;
    for (const k of Object.keys(ISLE)) delete ISLE[k];
    layout();
    buildIsles();
    mroot = sc.node(ISLE.model.node, { pos: [0, 0, 0] });
    layout();
    const n = cabinetCount();
    for (let i = 0; i < n; i++) buildCabinet(i);
    layout();
    placeDrawers(false);
    buildEnds(); buildShelf(); buildBook(); buildHelper(); buildTray(); buildExam();
    stage(data.stage || stageName, true);
    sc.render(clock());
    input = S.input(host, sc, { filter, hover, click, drag, glide: 1500, home: () => glideLevel(), key: (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (!back()) host.blur(); } });
    applyData();
    emit('read', restRead());
    cue(1200, shineLoop);
  }
  function teardown() {
    cues.length = 0;
    input = null; dragging = null;
    sc.destroy();
    sc = null;
    cabs = []; list = []; shelf = blank = words = tray = floor = mat = book = helper = trayS = exam = scratch = pulse = null; cards = []; beam = { parts: [] };
  }
  const same = (a, b) => ['model', 'params', 'blocks', 'width', 'ffn', 'heads', 'kv', 'ctx', 'experts', 'used', 'vocab'].every((k) => a[k] === b[k]);

  D = data;
  let examData = data.exam;
  const ro = new ResizeObserver(() => { if (!sc) return; const [w, h] = size(); if (w !== sc.w || h !== sc.h) { sc.resize(w, h); if (st.drawer) frameTo(levelPts(), 1, 0.86, 14, data.insetLevel); else view(true); } });
  ro.observe(host.parentElement || host);
  build();

  return {
    update(next) {
      const merged = { ...D, ...next };
      if (!same(D, merged)) { const kind = st.sel && !st.drawer ? st.sel.data.kind : null; D = merged; data = merged; examData = merged.exam; teardown(); build(); if (kind) select(kind); return; }
      const framed = next.inset && JSON.stringify(next.inset) !== JSON.stringify(D.inset);
      D = merged; data = merged;
      if (framed && !st.drawer) view(true);
      if (next.exam && next.exam !== examData && exam) { examData = next.exam; buildExam(); }
      applyData();
    },
    destroy() { ro.disconnect(); teardown(); },
    scene: () => sc,
    stage: (name, snap) => { if (sc) stage(name, snap); },
    back: () => (sc ? back() : false),
    select: (kind) => (sc ? select(kind) : false),
    anchors,
    targets() {
      const out = [];
      for (const h of sc.hits) {
        if (!h.on || h.data.skip || !filter(h)) continue;
        const k = h.data.kind, c = sc.hitCenter(h);
        const index = k === 'cabinet' ? h.data.i : k === 'drawer' ? list.indexOf(h.data.d) : k === 'folder' ? h.data.d.folders.indexOf(h.data.f) : k === 'file' ? h.data.file.j : k === 'bead' ? h.data.i : k === 'stack' ? h.data.side : 0;
        out.push({ kind: k, index, x: c[0], y: c[1], drag: !!h.drag });
      }
      return out;
    },
    pieces() {
      const out = {};
      for (const p of sc.parts) { const name = p.m && p.m.piece; if (!name) continue; (out[name] = out[name] || []).push(p); }
      return out;
    },
    state: () => ({ st, stage: stageName, selected: st.sel ? st.sel.data.kind : null, notes: { ...notes }, cards: trayS.count, helper: helper.fronts[0].show, recipe: helper.mark, exam: exT.side, dragging: dragging ? { what: dragging.what, over: dragging.over } : null }),
    flip(side) { exT.sp.t = side === undefined ? (exT.sp.t > 0.5 ? 0 : 1) : side ? 1 : 0; sc.wake(); },
    shine: () => shine(),
    visit: (name) => visit(name),
    links: () => links()
  };
}

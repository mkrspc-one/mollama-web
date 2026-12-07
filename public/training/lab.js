/**
 * Training Lab: one room that reads left to right like an Arena plan, in one row, so nothing stands behind anything.
 *   book on a stand -> helper cabinet (empty until a helper model is chosen; the exercise it follows stands on top as a
 *   recipe card, and while it writes a page of the book lies in its slot and a card on its ledge) -> tray of lesson cards,
 *   each carrying its exercise's mark -> the model, a row of card-catalogue cabinets (a drawer is one layer, its two
 *   folders are attention and feed-forward, the files in them its weight matrices; the index box on the first cabinet is
 *   the token embedding table, the out-tray on the last the output head) -> exam desk.
 * Also: a desk mat whose depth follows the context length, and two things that are not possible yet and only say so: a
 * blank drawer (adding a layer) and a blueprint (a model from nothing).
 *
 * The person carries things: the book onto the helper, the lesson cards onto the model, the model onto the exam desk.
 * While a thing is carried the places it can go are drawn in the primary colour, the page is told (on.drag) so it can
 * label the drop, and on.drop says where it was let go; the thing then settles back in its place. The one thing that
 * moves by itself is a lesson card sliding from the helper's ledge to the tray when the helper has really written one.
 * Pointing at a thing tells the page (on.hover); a click selects it (on.pick) and the page opens its panel beside it,
 * at the screen box anchors() gives for 'hov' and 'sel'. A layer also opens (its drawer slides out) and a folder fans
 * its matrices out. The camera glides, slowly, only between stages (stage(name)) and onto a layer that is opened; the
 * person turns, pans and zooms it otherwise.
 *
 * mount({ HL, S, host, data, on }) -> { update(data), destroy(), stage(name, snap), back(), select(kind), anchors(),
 * targets(), pieces(), state(), flip(side) }. The host's parent has the size.
 * data: a model shape (model, params, blocks, width, ffn, heads, kv, ctx, vocab?, experts?, used?) plus
 *   exercises [{id, name, teaches, soon?}], exercise (id of the one the helper follows), helper {model},
 *   writing (the helper is writing now), book (one was given), marks [exercise index of each card in the tray, up to 12],
 *   lessons (how many were written), exam {tests:[{name, before, after}]}, notes {attention: share} once the model is
 *   trained (adapter sheets clip onto every layer; its own numbers stay), stage, inset {l, r, t, b} (pixels the page
 *   keeps free), insetLevel (the same while a layer is open) and states {book, helper, tray, model, exam, scratch, blank}:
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

  // ---- one cabinet's measures, in world units
  const DW = 22, DH = 17, GAP = 0.8, OW = DW + 2 * GAP, OH = DH + 2 * GAP, MUL = 1.6, SHF = 1.6, SIDE = 2.4, EDGE = 1.8;
  const FH = 1.8, PLH = 5, TT = 2.4, FRONT = 2.2, TL = 44, OUT = 41.5, FWD = 18;
  const dims = (cols, rows, bd) => {
    const CW = cols * OW + (cols - 1) * MUL + 2 * SIDE, BH = rows * OH + (rows - 1) * SHF + 2 * EDGE, BZ0 = FH + PLH, BZ1 = BZ0 + BH;
    return { cols, rows, bd, per: cols * rows, CW, BH, BZ0, BZ1, TZ: BZ1 + TT, cellX: (c) => SIDE + c * (OW + MUL) + GAP, cellZ: (r) => BZ1 - EDGE - (r + 1) * OH - r * SHF + GAP };
  };
  const MD = dims(3, 4, 50), HC = dims(2, 3, 40), PER = MD.per, COLS = MD.cols, BD = MD.bd, CW = MD.CW, PITCH = CW + 18;
  const FW = 17, LEAF = 0.5, SPINE = 3, FLOOR = 2.4, MAXFOLD = 34, TZ = MD.TZ;

  // ---- the room: where each station stands
  const X_BP = 0, X_BOOK = 0, X_HELP = 88, X_TRAY = 168, Y_TRAY = 24, X_MODEL = 244, Y_BACK = -14, Y_BLANK = 30;
  const EXAM_W = 134, EXAM_Y = 6, CARD_MAX = 12;
  const SLOT_Z = HC.TZ + 3;

  // ---- geometry shared by every drawer
  const G = {
    front: S.box(0, 0, 0, DW, FRONT, DH, { r: 1, b: 0.5 }),
    frontLite: S.box(0, 0, 0, DW, 1.4, DH, { r: 1, b: 0.4 }),
    holder: S.box(DW / 2 - 6.4, FRONT, DH - 6.8, DW / 2 + 6.4, FRONT + 0.7, DH - 2, { r: 0.7, b: 0.2 }),
    knob: S.lathe([[0, 0], [2.1, 0], [2.1, 0.5], [1.3, 1.5], [0, 1.9]], { n: 14 }),
    floor: S.box(2.1, -TL + 0.9, 1.6, DW - 2.1, 0, FLOOR, { b: 0.2 }),
    wallL: S.box(1.2, -TL + 0.9, 1.6, 2.1, 0, 14, { b: 0.2 }),
    wallR: S.box(DW - 2.1, -TL + 0.9, 1.6, DW - 1.2, 0, 14, { b: 0.2 }),
    wallB: S.box(1.2, -TL, 1.6, DW - 1.2, -TL + 0.9, 14, { r: 0.3, b: 0.2 }),
    runL: S.box(0.4, -TL + 2, 5.5, 1.2, -2, 7.2, { b: 0.15 }),
    runR: S.box(DW - 1.2, -TL + 2, 5.5, DW - 0.4, -2, 7.2, { b: 0.15 }),
    card: S.box(-8, -5.25, 0, 8, 5.25, 0.5, { r: 0.8, b: 0.15 })
  };
  S.mark(G.card, '+z', [[-6, 2.6], [6, 2.6]]);
  S.mark(G.card, '+z', [[-6, 0.6], [6, 0.6]]);
  S.mark(G.card, '+z', [[-6, -1.4], [2, -1.4]]);
  const cardMarks = (g) => {
    const cx = DW / 2, z0 = DH - 6.8, z1 = DH - 2;
    S.mark(g, '+y', [[cx - 5.5, z0 + 0.9], [cx + 5.5, z0 + 0.9], [cx + 5.5, z1 - 0.9], [cx - 5.5, z1 - 0.9]], { closed: true });
    S.mark(g, '+y', [[cx - 4, z0 + 2.4], [cx + 3, z0 + 2.4]]);
    S.mark(g, '+y', [[cx - 4, z0 + 3.4], [cx + 1, z0 + 3.4]]);
    return g;
  };
  cardMarks(G.holder);
  {
    const g = G.frontLite;
    S.mark(g, '+y', [[DW / 2 - 6.4, DH - 6.8], [DW / 2 + 6.4, DH - 6.8], [DW / 2 + 6.4, DH - 2], [DW / 2 - 6.4, DH - 2]], { closed: true });
    S.mark(g, '+y', [[DW / 2 - 5.5, DH - 5.9], [DW / 2 + 5.5, DH - 5.9], [DW / 2 + 5.5, DH - 2.9], [DW / 2 - 5.5, DH - 2.9]], { closed: true });
    S.mark(g, '+y', Array.from({ length: 14 }, (_, i) => [DW / 2 + 2 * Math.cos(i / 14 * 6.2832), 5 + 2 * Math.sin(i / 14 * 6.2832)]), { closed: true });
  }
  const frames = new Map();
  const frameGeoms = (d) => {
    const key = `${d.cols}.${d.rows}.${d.bd}`;
    if (frames.has(key)) return frames.get(key);
    const body = S.box(0, 0, d.BZ0, d.CW, d.bd, d.BZ1, { r: 1.2, b: 0.5 });
    for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) {
      const x0 = SIDE + c * (OW + MUL), z0 = d.BZ1 - EDGE - (r + 1) * OH - r * SHF;
      S.mark(body, '+y', [[x0, z0], [x0 + OW, z0], [x0 + OW, z0 + OH], [x0, z0 + OH]], { closed: true });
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

  // ---- state
  let D, M, sc, root, mroot, floor = null, mat = null, cabs = [], list = [], words = null, tray = null, shelf = null, blank = null;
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
    L.xModelEnd = X_MODEL + (L.n - 1) * PITCH + CW;
    L.xBlank = L.xModelEnd + 16;
    L.xExam = L.xBlank + 36 + 22;
    L.xEnd = L.xExam + EXAM_W;
    L.matD = 22 + 12 * Math.log2(Math.max(D.ctx || 8192, 8192) / 8192);
    L.matY0 = BD + 22; L.matY1 = L.matY0 + L.matD;
  };

  // ---- floor and mat
  function buildFloor() {
    layout();
    const key = [L.n, L.matY1.toFixed(1)].join();
    if (key === floorKey) return;
    floorKey = key;
    for (const p of [floor, mat]) if (p) sc.remove(p);
    const x0 = X_BP - 24, x1 = L.xEnd + 18, y0 = Y_BACK - 14, y1 = Math.max(L.matY1, 112) + 14;
    floor = add(root, S.box(x0, y0, -1.4, x1, y1, 0, { r: 6, b: 0.5 }), 'floor', { station: 'floor', role: 'floor', piece: 'floor' }, { bg: true });
    S.mark(floor.geom, '+z', [[x0 + 6, y0 + 6], [x1 - 6, y0 + 6], [x1 - 6, y1 - 6], [x0 + 6, y1 - 6]], { closed: true });
    const mx0 = X_MODEL - 8, mx1 = L.xModelEnd + 8;
    const g = S.box(mx0, L.matY0, 0, mx1, L.matY1, 0.9, { r: 3, b: 0.4 });
    for (let j = 0; ; j++) {
      const y = L.matY0 + 22 + 12 * j;
      if (y > L.matY1 - 2) break;
      S.mark(g, '+z', [[mx0 + 3, y], [mx1 - 3, y]]);
    }
    S.mark(g, '+z', [[mx0 + 4, L.matY0 + 4], [mx1 - 4, L.matY0 + 4], [mx1 - 4, L.matY1 - 4], [mx0 + 4, L.matY1 - 4]], { closed: true, tone: 'mid' });
    mat = add(root, g, 'mat', { station: 'floor', role: 'mat', piece: 'desk-mat' }, { bg: true });
    sc.hits = sc.hits.filter((h) => h.data.kind !== 'desk');
    sc.hit(root, [mx0, L.matY0, 0], [mx1, L.matY1, 1.2], { kind: 'desk', main: mat, low: true, at: [(mx0 + mx1) / 2, (L.matY0 + L.matY1) / 2, 0.9] });
  }

  // ---- cabinets
  function buildCabinet(i) {
    const node = sc.node(mroot, { pos: [i * PITCH, 0, 0] });
    const cab = { i, node, parts: [], full: false };
    const G2 = frameGeoms(MD), m = { station: 'model', cab: i, piece: `cabinet-${i + 1}` };
    const A = (geom, id, o) => cab.parts.push(add(node, geom, `cab${i}.${id}`, m, o));
    A(G2.body, 'body'); A(G2.top, 'top'); A(G2.plinth, 'plinth'); A(G2.skidA, 'skidA'); A(G2.skidB, 'skidB');
    cab.hit = sc.hit(node, [-1.4, -1, 0], [CW + 1.4, BD + FRONT + 2.4, TZ], { kind: 'cabinet', i, main: cab.parts[0], low: true, at: [CW / 2, BD + FRONT, MD.BZ0 + MD.BH * 0.5] });
    cabs[i] = cab;
    return cab;
  }

  // ---- drawers
  function buildDrawer(d, cab, r, c) {
    const node = sc.node(cab.node, { pos: [MD.cellX(c), BD, MD.cellZ(r)] });
    d.node = node; d.cab = cab;
    d.clip = { N: [0, 1, 0], get d() { return d.cab.node.cur.y + BD; } };
    d.parts = [];
    d.front = own(sc.add(node, G.frontLite, { id: `${d.id}.front` }), { station: 'model', cab: cab.i, drawer: d, role: 'front', piece: `cabinet-${cab.i + 1}` });
    d.parts.push(d.front);
    d.hit = sc.hit(node, [-0.5, -0.5, -0.5], [DW + 0.5, FRONT + 3.2, DH + 0.5], { kind: 'drawer', d, main: d.front, at: [DW / 2, FRONT, DH / 2] });
    d.tray = sc.hit(node, [0.5, -TL, 0.5], [DW - 0.5, -0.5, 14], { kind: 'drawer', d, main: d.front, low: true, skip: true, at: [DW / 2, -TL / 2, 8] });
    d.full = undefined;
    setFace(d);
  }
  function setFace(d) {
    const full = d.cab.full;
    if (d.full === full) return;
    d.full = full;
    for (const p of d.face || []) { sc.remove(p); d.parts.splice(d.parts.indexOf(p), 1); }
    d.face = [];
    d.front.geom = full ? G.front : G.frontLite;
    if (full) {
      const m = { station: 'model', cab: d.cab.i, drawer: d, role: 'front', piece: `cabinet-${d.cab.i + 1}` };
      const h = own(sc.add(d.node, G.holder, { id: `${d.id}.holder` }), m);
      const k = own(sc.add(d.node, G.knob, { id: `${d.id}.knob`, pos: [DW / 2, FRONT, 5], R: S.frameZ([0, 1, 0]) }), m);
      d.face.push(h, k);
      d.parts.push(h, k);
    }
    setDrawerNote(d);
  }
  function placeDrawers(animate) {
    const now = clock();
    list.forEach((d, idx) => {
      const slot = idx + (preview !== null && idx >= preview ? 1 : 0);
      const ci = Math.floor(slot / PER), r = Math.floor((slot % PER) / COLS), c = slot % COLS;
      const cab = cabs[ci];
      if (!d.node) buildDrawer(d, cab, r, c);
      const n = d.node;
      if (d.cab !== cab) {
        const from = d.cab, wx = from.node.cur.x + n.cur.x, wy = from.node.cur.y + n.cur.y;
        d.cab = cab;
        n.parent = cab.node;
        n.set('x', wx - cab.node.cur.x); n.set('y', wy - cab.node.cur.y);
        n.go('y', BD + 7, now, { dur: 330 });
        cue(320, () => { if (d.cab === cab) n.go('y', BD + (st.drawer === d ? OUT : 0), clock(), { dur: 400 }); });
        for (const p of [...d.parts, ...(d.inner || [])]) { p.m.cab = cab.i; p.m.piece = `cabinet-${cab.i + 1}`; }
        setFace(d);
      }
      if (animate) { n.go('x', MD.cellX(c), now, { dur: 700 }); n.go('z', MD.cellZ(r), now, { dur: 700 }); } else { n.set('x', MD.cellX(c)); n.set('z', MD.cellZ(r)); }
      d.slot = slot;
    });
  }
  function openDrawer(d, open) {
    d.node.go('y', BD + (open ? OUT : 0), clock(), { dur: 1300 });
    if (open && !d.inner) buildInterior(d);
    if (!open) cue(1500, () => { if (st.drawer !== d) dropInterior(d); });
  }

  // ---- inside a drawer: tray, folders, files
  function buildInterior(d) {
    const node = d.node, inner = (d.inner = []);
    const m = (extra) => ({ station: 'model', cab: d.cab.i, drawer: d, role: 'tray', piece: `cabinet-${d.cab.i + 1}`, ...extra });
    const T = (geom, id, extra = {}) => { const p = own(sc.add(node, geom, { id: `${d.id}.${id}`, clip: d.clip }), m(extra)); inner.push(p); return p; };
    for (const k of ['floor', 'wallL', 'wallR', 'wallB', 'runL', 'runR']) T(G[k], k);
    d.folders = [];
    // guide cards between the folders, and the follower block that holds the cards upright at the back
    const divider = (yc, tabX, id) => {
      const g = S.box(2.4, yc - 0.1, FLOOR, DW - 2.4, yc + 0.1, FLOOR + 11.6, { b: 0.1 });
      S.mark(g, '+y', [[3.4, FLOOR + 1.2], [DW - 3.4, FLOOR + 1.2]], { tone: 'mid' });
      T(g, id);
      const tg = S.box(tabX, yc - 0.1, FLOOR + 11.6, tabX + 4.6, yc + 0.1, FLOOR + 13.6, { r: 0.4, b: 0.1 });
      S.mark(tg, '+y', [[tabX + 0.8, FLOOR + 12.2], [tabX + 3.8, FLOOR + 12.2], [tabX + 3.8, FLOOR + 13], [tabX + 0.8, FLOOR + 13]], { closed: true });
      T(tg, `${id}Tab`);
    };
    const follower = (yf) => {
      const yb = Math.max(yf - 1.8, -TL + 1.2), g = S.box(2.4, yb, FLOOR, DW - 2.4, yb + 1.8, FLOOR + 9, { r: 0.3, b: 0.2 });
      S.mark(g, '+y', [[5, FLOOR + 2], [DW - 5, FLOOR + 2], [DW - 5, FLOOR + 6.5], [5, FLOOR + 6.5]], { closed: true });
      T(g, 'follower');
    };
    const y1 = -1.4, thick = (share, floor_) => Math.max(floor_, MAXFOLD * share), tA = thick(M.share, 2.4);
    const mkFolder = (key, kind, y0, y1_, files, label) => {
      const f = { key, kind, node: sc.node(node, {}), files: [], parts: [], label, y0, y1: y1_ };
      const FN = f.node;
      const P = (geom, id, extra = {}) => { const p = own(sc.add(FN, geom, { id: `${d.id}.${key}.${id}`, clip: d.clip, free: true }), m({ role: 'folder', folder: key, ...extra })); inner.push(p); f.parts.push(p); return p; };
      const fx0 = (DW - FW) / 2, fx1 = fx0 + FW, t = y1_ - y0, backH = 12.5, frontH = 8.8, topZ = SPINE + backH;
      P(S.box(fx0, y0, FLOOR, fx1, y1_, SPINE, { b: 0.15 }), 'spine');
      const backG = S.box(fx0, y0, SPINE, fx1, y0 + LEAF, topZ, { r: 0.4, b: 0.2 });
      S.mark(backG, '+y', [[fx0 + 1, topZ - 1.4], [fx1 - 1, topZ - 1.4]]);
      f.main = P(backG, 'back');
      const frontG = S.box(fx0, y1_ - LEAF, SPINE, fx1, y1_, SPINE + frontH, { r: 0.4, b: 0.2 });
      S.mark(frontG, '+y', [[fx0 + 1, SPINE + frontH - 1.4], [fx1 - 1, SPINE + frontH - 1.4]]);
      P(frontG, 'front');
      const tabX = kind === 'attention' ? fx0 + 1.5 : fx1 - 6.7, tabG = S.box(tabX, y0, topZ, tabX + 5.2, y0 + LEAF, topZ + 2.2, { r: 0.5, b: 0.15 });
      S.mark(tabG, '+y', [[tabX + 0.8, topZ + 0.6], [tabX + 4.4, topZ + 0.6], [tabX + 4.4, topZ + 1.6], [tabX + 0.8, topZ + 1.6]], { closed: true });
      P(tabG, 'tab');
      const gap = t - 2 * LEAF - 0.3, n = files.length;
      files.forEach((fl, j) => {
        const r = Math.sqrt(fl.params / M.max), wf = Math.max(3.6, (FW - 2) * r), hf = Math.max(3.4, 10.4 * r);
        const yj = y0 + LEAF + 0.15 + (j + 1) * gap / (n + 1);
        const fnode = sc.node(FN, { pos: [DW / 2, yj, SPINE] });
        const geom = S.box(-wf / 2, 0, 0, wf / 2, 0.18, hf, { r: 0.4, b: 0.1 });
        const gridded = S.box(-wf / 2, 0, 0, wf / 2, 0.18, hf, { r: 0.4, b: 0.1 });
        fileEdge(geom, wf, hf);
        const cells = Math.round(3 + 4 * r);
        for (let q = 1; q < cells; q++) {
          S.mark(gridded, '+y', [[-wf / 2 + 0.8 + (wf - 1.6) * q / cells, 0.8], [-wf / 2 + 0.8 + (wf - 1.6) * q / cells, hf - 0.8]]);
          S.mark(gridded, '+y', [[-wf / 2 + 0.8, 0.8 + (hf - 1.6) * q / cells], [wf / 2 - 0.8, 0.8 + (hf - 1.6) * q / cells]]);
        }
        S.mark(gridded, '+y', [[-wf / 2 + 0.8, 0.8], [wf / 2 - 0.8, 0.8], [wf / 2 - 0.8, hf - 0.8], [-wf / 2 + 0.8, hf - 0.8]], { closed: true });
        const p = own(sc.add(fnode, geom, { id: `${d.id}.${key}.${fl.name}`, free: true }), m({ role: 'file', folder: key, file: j }));
        inner.push(p);
        const file = { j, node: fnode, part: p, plain: geom, gridded, data: fl, hf, wf, yj };
        file.hit = sc.hit(fnode, [-wf / 2 - 0.3, -0.5, 0], [wf / 2 + 0.3, 0.9, hf + 0.4], { kind: 'file', d, f, file, main: p, at: [0, 0.1, hf - 1] });
        file.hit.on = false;
        f.files.push(file);
      });
      const hd = { kind: 'folder', d, f, main: f.main };
      f.hit = sc.hit(FN, [fx0, y0 - 0.2, SPINE], [fx1, y1_ + 0.2, topZ + 0.3], { ...hd, at: [fx0 + 3, y0 + 0.25, topZ - 0.5] });
      sc.hit(FN, [tabX, y0 - 0.2, topZ], [tabX + 5.2, y0 + LEAF + 0.2, topZ + 2.4], { ...hd, skip: true });
      d.folders.push(f);
      return f;
    };
    if (M.E) {
      const used0 = (e) => e < M.used, total = MAXFOLD * (1 - M.share), pitch = Math.min(total / M.E, 1.6), th = Math.min(1.2, Math.max(0.3, pitch * 0.72));
      let y = y1;
      mkFolder('attention', 'attention', y - tA, y, M.attn, 'attention');
      y = y - tA - 0.5;
      for (let e = 0; e < M.E; e++) {
        const used = e < M.used, hgt = 11 + (e % 3) + (used0(e) ? 1.8 : 0), FN = sc.node(node, {}), key = `expert${e}`, fx0 = (DW - FW) / 2, y0 = y - th;
        const p = own(sc.add(FN, S.box(fx0, y0, FLOOR, fx0 + FW, y, FLOOR + hgt, { r: 0.4, b: 0.15 }), { id: `${d.id}.${key}`, clip: d.clip, free: true }), m({ role: 'folder', folder: key, used }));
        inner.push(p);
        const f = { key, kind: 'expert', e, used, node: FN, files: [], parts: [p], main: p, label: `expert ${e + 1}`, y0, y1: y, top: FLOOR + hgt };
        const mkFile = (fl, j) => {
          const r = Math.sqrt(fl.params / M.max), wf = Math.max(3.6, (FW - 2) * r), hf = Math.max(3.4, 10.4 * r);
          const fnode = sc.node(FN, { pos: [DW / 2, y0 + 0.02 + j * 0.3, FLOOR + 0.2] });
          const zclip = { N: [0, 0, 1], get d() { return d.cab.node.cur.z + d.node.cur.z + FN.cur.z + f.top; } };
          const geom = S.box(-wf / 2, 0, 0, wf / 2, 0.18, hf, { r: 0.4, b: 0.1 });
          fileEdge(geom, wf, hf);
          const pp = own(sc.add(fnode, geom, { id: `${d.id}.${key}.${fl.name}`, clip: zclip, free: true }), m({ role: 'file', folder: key, file: j }));
          inner.push(pp);
          const file = { j, node: fnode, part: pp, plain: geom, gridded: geom, data: fl, hf, wf, yj: y0 };
          file.hit = sc.hit(fnode, [-wf / 2 - 0.3, -0.5, 0], [wf / 2 + 0.3, 0.9, hf + 0.4], { kind: 'file', d, f, file, main: pp, at: [0, 0.1, hf - 1] });
          file.hit.on = false;
          f.files.push(file);
        };
        M.ffn.forEach(mkFile);
        f.hit = sc.hit(FN, [fx0, y0 - 0.2, FLOOR], [fx0 + FW, y + 0.2, FLOOR + hgt + 0.3], { kind: 'folder', d, f, main: p, at: [DW / 2, y0 + th / 2, FLOOR + hgt - 0.5] });
        d.folders.push(f);
        y = y0 - (pitch - th);
      }
      divider(y + (pitch - th) - 0.3, 10.5, 'dividerB');
      follower(y + (pitch - th) - 0.8);
    } else {
      mkFolder('attention', 'attention', y1 - tA, y1, M.attn, 'attention');
      const tF = Math.max(2.4, MAXFOLD * (1 - M.share));
      mkFolder('ffn', 'ffn', y1 - tA - 0.6 - tF, y1 - tA - 0.6, M.ffn, 'feed-forward');
      divider(y1 - tA - 0.45, 3.5, 'dividerA');
      const back = y1 - tA - 0.6 - tF;
      divider(back - 0.9, 10.5, 'dividerB');
      follower(back - 1.4);
    }
    setFolderNotes(d);
    tonesNow();
  }
  // a sheet's margin and the two holes of the rod it hangs on
  function fileEdge(g, wf, hf) {
    S.mark(g, '+y', [[-wf / 2 + 0.5, 0.5], [wf / 2 - 0.5, 0.5], [wf / 2 - 0.5, hf - 0.5], [-wf / 2 + 0.5, hf - 0.5]], { closed: true });
    if (wf > 6) for (const k of [-1, 1]) S.mark(g, '+y', ring(k * wf * 0.24, hf - 1.4, 0.4, 8), { closed: true });
  }
  function dropInterior(d) {
    if (!d.inner) return;
    for (const p of d.inner) sc.remove(p);
    const gone = new Set((d.folders || []).flatMap((f) => [f.node, ...f.files.map((x) => x.node)]));
    sc.hits = sc.hits.filter((h) => !gone.has(h.node));
    sc.nodes = sc.nodes.filter((n) => !gone.has(n));
    d.inner = null; d.folders = null; d.ftags = [];
  }

  // ---- adapter sheets: clipped onto the parts of every layer the training gave an adapter. The model's own numbers stay.
  const noteR = () => (notes.A + notes.F > 0 ? notes.A / (notes.A + notes.F) : 0.5);
  function setDrawerNote(d) {
    for (const t of d.tags || []) { sc.remove(t); d.parts.splice(d.parts.indexOf(t), 1); }
    d.tags = [];
    if ((!d.cab.full && list.length > 48) || notes.A + notes.F <= 0 || !d.node) return;
    const r = noteR(), ha = 2.6 + 6.4 * r, hf = 2.6 + 6.4 * (1 - r), y0 = d.cab.full ? FRONT : 1.4, m = { station: 'model', cab: d.cab.i, drawer: d, role: 'front', note: true, piece: `cabinet-${d.cab.i + 1}` };
    for (const [x0, h, id] of [[1, ha, 'tagA'], [DW - 7.4, hf, 'tagF']].filter((one, k) => (k ? notes.F : notes.A) > 0)) {
      const t = own(sc.add(d.node, S.box(x0, y0, 0.8, x0 + 6.4, y0 + 0.6, 0.8 + h, { r: 0.6, b: 0.15 }), { id: `${d.id}.${id}` }), m);
      d.tags.push(t); d.parts.push(t);
    }
  }
  function setFolderNotes(d) {
    for (const t of d.ftags || []) { if (d.inner) d.inner.splice(d.inner.indexOf(t), 1); sc.remove(t); }
    d.ftags = [];
    if (notes.A + notes.F <= 0 || !d.folders) return;
    const r = noteR();
    for (const f of d.folders) {
      if (f.kind === 'expert' || (f.kind === 'attention' ? notes.A : notes.F) <= 0) continue;
      const share = f.kind === 'attention' ? r : 1 - r, fx0 = (DW - FW) / 2, fx1 = fx0 + FW, topZ = SPINE + 12.5, y0 = f.y0, h = 3 + 6.5 * share, nx0 = f.kind === 'attention' ? fx1 - 9.6 : fx0 + 1.2;
      const plate = S.box(nx0, y0 - 0.3, topZ - h, nx0 + 8.4, y0, topZ, { r: 0.7, b: 0.1 });
      const bar = S.box(nx0, y0 - 0.3, topZ, nx0 + 8.4, y0 + LEAF + 0.5, topZ + 0.7, { b: 0.1 });
      for (const [g, id] of [[plate, 'tag'], [bar, 'clip']]) {
        const p = own(sc.add(f.node, g, { id: `${d.id}.${f.key}.${id}`, tone: 'pri', clip: d.clip }), { station: 'model', cab: d.cab.i, drawer: d, role: 'folder', folder: f.key, note: true, piece: `cabinet-${d.cab.i + 1}` });
        d.inner.push(p); d.ftags.push(p); f.parts.push(p);
      }
    }
  }
  const refreshNotes = () => { for (const d of list) if (d.node) { setDrawerNote(d); if (d.inner) setFolderNotes(d); } tonesNow(); };

  // ---- the index box on the first cabinet and the out-tray on the last
  function buildEnds() {
    for (const p of [...(words ? words.parts : []), ...(tray ? tray.parts : [])]) sc.remove(p);
    for (const g of [words, tray]) if (g) { sc.hits = sc.hits.filter((h) => h.node !== g.node); sc.nodes = sc.nodes.filter((n) => n !== g.node); }
    const last = cabs[cabs.length - 1];
    endsOn = last.i;
    words = { parts: [], node: sc.node(cabs[0].node, {}) };
    const W = (geom, id, o) => { const p = add(words.node, geom, `words.${id}`, { station: 'model', cab: 0, role: 'words', piece: 'index-box' }, o); words.parts.push(p); return p; };
    const bx0 = 10, bx1 = 40, by0 = 12, by1 = 33;
    words.main = W(S.box(bx0, by0, TZ, bx1, by1, TZ + 0.9, { r: 0.6, b: 0.2 }), 'floor');
    W(S.box(bx0, by0, TZ + 0.9, bx1, by0 + 1, TZ + 7.4, { r: 0.5, b: 0.2 }), 'back');
    W(S.box(bx0, by1 - 1, TZ + 0.9, bx1, by1, TZ + 4.4, { r: 0.5, b: 0.2 }), 'front');
    W(S.box(bx0, by0 + 1, TZ + 0.9, bx0 + 1, by1 - 1, TZ + 7.4, { b: 0.2 }), 'left');
    W(S.box(bx1 - 1, by0 + 1, TZ + 0.9, bx1, by1 - 1, TZ + 7.4, { b: 0.2 }), 'right');
    for (let i = 0; i < 5; i++) {
      const y = by0 + 3 + i * 3.6;
      W(S.box(bx0 + 1.4, y, TZ + 0.9, bx1 - 1.4, y + 0.5, TZ + 5 + (i % 3) * 0.9, { r: 0.4, b: 0.1 }), `card${i}`);
    }
    words.hit = sc.hit(words.node, [bx0, by0, TZ], [bx1, by1, TZ + 8.5], { kind: 'words', main: words.main });
    tray = { parts: [], node: sc.node(last.node, {}) };
    const Tt = (geom, id, o) => { const p = add(tray.node, geom, `guess.${id}`, { station: 'model', cab: last.i, role: 'guess', piece: 'out-tray' }, o); tray.parts.push(p); return p; };
    const tx0 = 10, tx1 = 42, ty0 = 12, ty1 = 34;
    tray.main = Tt(S.box(tx0, ty0, TZ, tx1, ty1, TZ + 0.9, { r: 1, b: 0.2 }), 'floor');
    Tt(S.box(tx0, ty0, TZ + 0.9, tx1, ty0 + 0.9, TZ + 5, { r: 0.5, b: 0.2 }), 'back');
    Tt(S.box(tx0, ty0 + 0.9, TZ + 0.9, tx0 + 0.9, ty1, TZ + 5, { r: 0.5, b: 0.2 }), 'left');
    Tt(S.box(tx1 - 0.9, ty0 + 0.9, TZ + 0.9, tx1, ty1, TZ + 5, { r: 0.5, b: 0.2 }), 'right');
    for (let i = 0; i < 3; i++) Tt(S.box(tx0 + 2 + (i % 2) * 1.2, ty0 + 2.6 + i * 1.1, TZ + 0.9 + i * 0.32, tx1 - 2 - ((i + 1) % 2) * 1.2, ty1 - 1.6, TZ + 1.2 + i * 0.32, { r: 0.4, b: 0.08 }), `sheet${i}`);
    tray.hit = sc.hit(tray.node, [tx0, ty0, TZ], [tx1, ty1, TZ + 5.5], { kind: 'guess', main: tray.main });
  }

  // ---- the shelf and its blank drawer
  function buildShelf() {
    if (shelf) { for (const p of shelf.parts) sc.remove(p); sc.hits = sc.hits.filter((h) => h.node !== shelf.node && h.node.parent !== shelf.node); sc.nodes = sc.nodes.filter((n) => n !== shelf.node && n.parent !== shelf.node); }
    shelf = { parts: [], node: sc.node(root, { pos: [L.xBlank, Y_BLANK, 0] }), x0: L.xBlank };
    const Sh = (geom, id, o) => { const p = add(shelf.node, geom, `shelf.${id}`, { station: 'blank', role: 'shelf', piece: 'drawer-shelf' }, o); shelf.parts.push(p); return p; };
    Sh(S.box(0, 4, FH, 36, 48, 28, { r: 1.5, b: 0.6 }), 'stand');
    Sh(S.box(-1.5, 2.5, 28, 37.5, 49.5, 30.4, { r: 2, b: 0.8 }), 'top');
    Sh(S.box(3, 6, 0, 33, 13, FH, { r: 1, b: 0.3 }), 'skidA');
    Sh(S.box(3, 39, 0, 33, 46, FH, { r: 1, b: 0.3 }), 'skidB');
    S.mark(shelf.parts[0].geom, '+y', [[3, 20], [33, 20], [33, 26], [3, 26]], { closed: true });
    buildBlank();
  }
  function buildBlank() {
    if (blank) { for (const p of blank.parts) sc.remove(p); sc.hits = sc.hits.filter((h) => h !== blank.hit); sc.nodes = sc.nodes.filter((nn) => nn !== blank.node); blank = null; }
    if (added >= MAX_ADD) return;
    const node = sc.node(shelf.node, { pos: [7, 47, 30.4] });
    blank = { node, parts: [], rest: [7, 47, 30.4] };
    const m = { station: 'blank', role: 'blank', piece: 'blank-drawer' };
    const B = (geom, id, o) => { const p = own(sc.add(node, geom, { id: `blank.${id}`, free: true, ...o }), m); blank.parts.push(p); return p; };
    blank.main = B(G.front, 'front');
    B(G.holder, 'holder', { tone: 'pri' });
    B(G.knob, 'knob', { pos: [DW / 2, FRONT, 5], R: S.frameZ([0, 1, 0]), tone: 'pri' });
    for (const k of ['floor', 'wallL', 'wallR', 'wallB']) B(G[k], k);
    blank.hit = sc.hit(node, [-0.5, -TL, -0.5], [DW + 0.5, FRONT + 3.2, DH + 0.5], { kind: 'blank', main: blank.main, at: [DW / 2, FRONT, DH / 2] });
  }

  // ---- the book on its stand
  function buildBook() {
    const node = sc.node(root, { pos: [X_BOOK, 8, 0] });
    book = { parts: [], node, x: X_BOOK, y: 8 };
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
  const LEDGE = [HC.CW + 5.5, 30, 31.4];
  function buildHelper() {
    const node = sc.node(root, { pos: [X_HELP, 0, 0] });
    helper = { parts: [], fronts: [], node, recipe: null, mark: -2 };
    const G2 = frameGeoms(HC), m = { station: 'helper', role: 'helper', piece: 'helper-cabinet' };
    const H = (geom, id, o, extra = {}) => reg(helper.parts, own(sc.add(node, geom, { id: `helper.${id}`, ...o }), { ...m, ...extra, cab: -1, drawer: null, folder: null, file: -1 }));
    helper.main = H(G2.body, 'body'); H(G2.top, 'top'); H(G2.plinth, 'plinth'); H(G2.skidA, 'skidA'); H(G2.skidB, 'skidB');
    for (let r = 0; r < HC.rows; r++) for (let c = 0; c < HC.cols; c++) helper.fronts.push(H(G.frontLite, `d${r}${c}`, { pos: [HC.cellX(c), HC.bd, HC.cellZ(r)] }));
    const slot = S.box(3, 8, HC.TZ, 27, 26, SLOT_Z, { r: 1, b: 0.3 });
    S.mark(slot, '+z', [[6.5, 15], [23.5, 15], [23.5, 19], [6.5, 19]], { closed: true });
    H(slot, 'slot');
    helper.page = H(S.box(5, 9.5, SLOT_Z, 25, 24.5, SLOT_Z + 0.3, { r: 0.5, b: 0.1 }), 'page', { free: true });
    H(S.box(HC.CW, 21, 30, HC.CW + 11, 39, 31.4, { r: 1, b: 0.3 }), 'ledge'); H(S.box(HC.CW, 23, 26.4, HC.CW + 8, 37, 30, { b: 0.2 }), 'bracket');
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
    const node = sc.node(root, { pos: [X_TRAY, Y_TRAY, 0] });
    trayS = { parts: [], node, lessons: null, turn: 0 };
    const m = { station: 'tray', role: 'tray', piece: 'lesson-tray' };
    const T = (geom, id, o) => reg(trayS.parts, own(sc.add(node, geom, { id: `tray.${id}`, ...o }), { ...m, cab: -1, drawer: null, folder: null, file: -1 }));
    trayS.main = T(S.box(0, 0, 0, 50, 30, 1.2, { r: 1.2, b: 0.4 }), 'floor');
    T(S.box(0, 0, 1.2, 50, 1.2, 7.4, { r: 0.5, b: 0.2 }), 'back');
    T(S.box(0, 1.2, 1.2, 1.2, 30, 7.4, { r: 0.4, b: 0.2 }), 'left');
    T(S.box(48.8, 1.2, 1.2, 50, 30, 7.4, { r: 0.4, b: 0.2 }), 'right');
    T(S.box(1.2, 28.8, 1.2, 48.8, 30, 3.6, { r: 0.4, b: 0.2 }), 'lip');
    trayS.stack = sc.node(root, { pos: [X_TRAY + 25, Y_TRAY + 15, 0] });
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
    c.node.set('x', X_HELP + LEDGE[0] - (X_TRAY + 25)); c.node.set('y', LEDGE[1] - (Y_TRAY + 15)); c.node.set('z', LEDGE[2]);
    c.node.go('x', 0, now, { dur: 900 }); c.node.go('y', 0, now, { dur: 900 }); c.node.go('z', top, now, { dur: 900 });
    const turn = (trayS.turn += 1);
    cue(950, () => { if (trayS && trayS.turn === turn) { c.part.show = false; sc.wake(); } });
  }

  // ---- the exam desk: a score board of beads, a handle that flips before / after, and the two report stacks
  const RAIL0 = 6, RAILW = 68;
  function buildExam() {
    if (exam) { for (const p of exam.parts) sc.remove(p); sc.hits = sc.hits.filter((h) => h.node !== exam.node && h.node.parent !== exam.node && !exam.nodes.includes(h.node)); sc.nodes = sc.nodes.filter((n) => n !== exam.node && !exam.nodes.includes(n)); }
    const node = sc.node(root, { pos: [L.xExam, EXAM_Y, 0] });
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

  // ---- the blueprint and the tiny model it builds from scratch
  function buildScratch() {
    const node = sc.node(root, { pos: [X_BP, 0, 0] });
    scratch = { node, size: -1, parts: [], frame: null, drawers: [], bp: [] };
    const m = { station: 'scratch', role: 'scratch', piece: 'blueprint', cab: -1, drawer: null, folder: null, file: -1 };
    const sheet = S.box(0, 62, 0, 62, 104, 0.7, { r: 1, b: 0.25 });
    for (let i = 1; i < 6; i++) S.mark(sheet, '+z', [[i * 10.3, 64], [i * 10.3, 102]]);
    for (let i = 1; i < 4; i++) S.mark(sheet, '+z', [[2, 62 + i * 10.5], [60, 62 + i * 10.5]]);
    S.mark(sheet, '+z', [[14, 70], [48, 70], [48, 96], [14, 96]], { closed: true, tone: 'mid' });
    scratch.sheet = reg(scratch.bp, own(sc.add(node, sheet, { id: 'blueprint.sheet' }), m));
    reg(scratch.bp, own(sc.add(node, S.cyl(0, 0, 3.2, 0, 42, { n: 16, b: 0.4 }), { id: 'blueprint.roll', pos: [-6, 62, 3.2], R: S.frameZ([0, 1, 0]) }), m));
    scratch.hit = sc.hit(node, [-9.5, 62, 0], [62, 104, 6.4], { kind: 'scratch', main: scratch.sheet, at: [30, 83, 1] });
  }

  // ---- camera framing: one view for each stage of the Lab, and one for a layer that is looked into
  const boxPts = (x0, y0, z0, x1, y1, z1, dx = 0, dy = 0, dz = 0) => [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => [x + dx, y + dy, z + dz])));
  const GLIDE = 2600, EL0 = 30;
  // Set viewpoints, every one a three-quarter view (35.26 degrees up at 45 is true isometric), never a flat front or side,
  // and a higher look down into an open drawer. A turn left near one glides onto it.
  // Three set views a turn is pulled onto (the steps' three-quarter view from either side and true isometric); anywhere
  // else the room stays where it is left. DOWN is the look into an open drawer, glided to, never snapped to.
  const ISO = 35.26, VIEWS = [{ az: 30, el: 30 }, { az: -30, el: 30 }, { az: 45, el: ISO }], DOWN = { az: 30, el: 48 };
  let AZ0 = 30, stageName = 'room';
  const STAGES = {
    room: { box: () => [X_BP - 12, Y_BACK - 8, 0, L.xEnd + 4, Math.max(L.matY1, 112) + 6, Math.max(TZ + 12, 80)], margin: 0.92 },
    materials: { az: 30, el: 30, box: () => [X_BOOK - 4, -4, 0, X_MODEL + CW + 4, Y_TRAY + 34, TZ + 6] },
    lessons: { az: 30, el: 30, box: () => [X_BOOK + 20, -4, 0, X_TRAY + 58, Y_TRAY + 34, SLOT_Z + 14] },
    train: { az: 45, el: ISO, box: () => [X_TRAY - 6, Y_TRAY - 8, 0, L.xModelEnd + 6, BD + 26, TZ + 14] },
    exam: { az: 30, el: 30, box: () => [L.xModelEnd - CW - 8, -4, 0, L.xExam + EXAM_W + 6, 60, TZ + 10] },
    result: { az: 45, el: ISO, box: () => [X_MODEL - 8, -4, 0, L.xExam + EXAM_W + 6, BD + 26, TZ + 14] }
  };
  function levelPts() {
    const cab = cabs[st.cab], cx = mroot.cur.x + cab.node.tgt.x, cy = cab.node.tgt.y;
    const d = st.drawer, dx = cx + d.node.tgt.x, dz = d.node.tgt.z, yf = BD + cy + OUT;
    if (!st.folder) return boxPts(dx - 3, yf - 38, dz - 2, dx + DW + 3, yf + FRONT + 4, dz + DH + 14);
    const f = st.folder, yc = yf + (f.y0 + f.y1) / 2, top = f.kind === 'expert' ? 12 + 14 + f.top + 2 + 10.4 : 14 + 13.4 + SPINE + 10.4 + 6;
    return boxPts(dx + 1, yc - 11, dz + 1, dx + DW - 1, yc + 11, dz + top + 4).concat(boxPts(dx, yf, dz, dx + DW, yf + FRONT + 3, dz + DH));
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
    const room = boxPts(X_BP - 24, Y_BACK - 14, -1.4, L.xEnd + 18, Math.max(L.matY1, 112) + 14, Math.max(TZ + 12, 80)), W = sc.w, left = ins.l + 16, right = W - ins.r - 16, free = right - left;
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
    sc.look({ az: s.az ?? AZ0, el: s.el ?? EL0 }, clock(), snap ? true : { dur: GLIDE });
    frameTo(boxPts(...s.box()), snap ? 1 : GLIDE, s.margin || 0.82, 5.4, null, true);
  }
  const glideLevel = () => {
    if (!st.drawer) { view(); return; }
    sc.look({ az: DOWN.az, el: DOWN.el }, clock(), { dur: 1900 });
    frameTo(levelPts(), 1900, 0.78, 14, data.insetLevel);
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
      case 'cabinet': { const a = data_.i * PER + 1, b = Math.min(list.length, (data_.i + 1) * PER); return `Layers ${a} to ${b} · a cabinet is only a group of layers, so the room fits`; }
      case 'drawer': return `Layer ${layerOf(data_.d)} of ${list.length} · one transformer block · attention ${fmt(M.A)} numbers, feed-forward ${fmt(M.F)}${M.E ? ` in ${M.E} experts` : ''}`;
      case 'folder': return data_.f.kind === 'attention' ? `Attention · looks back at the earlier words · ${fmt(M.A)} numbers` : data_.f.kind === 'ffn' ? `Feed-forward · where most of what it knows is kept · ${fmt(M.Fe)} numbers` : `Expert ${data_.f.e + 1} of ${M.E} · ${fmt(M.Fe)} numbers`;
      case 'file': return `${tensorOf(data_.d, data_.f, data_.file.data)} · ${data_.file.data.rows.toLocaleString('en-US')} × ${data_.file.data.cols.toLocaleString('en-US')} · ${fmt(data_.file.data.params)} numbers`;
      case 'words': return `Index box · token_embd.weight, the token embedding table · ${fmt(M.emb)} numbers`;
      case 'guess': return 'Out-tray · the output head, which turns the last layer into a guess at the next word';
      case 'blank': return 'A blank drawer · new layers that learn instead of an adapter';
      case 'book': return 'Your book or notes';
      case 'helper': return `Helper model${data.helper && data.helper.model ? ` · ${data.helper.model}` : ''} · it writes the lesson cards`;
      case 'tray': case 'cards': return `Lesson cards · ${data.lessons || 0} written`;
      case 'exam': case 'stack': case 'handle': return `Exam desk · ${exT.side ? 'after' : 'before'} training`;
      case 'bead': { const t = tests()[data_.i]; return t ? `${t.name} · ${t.before}% before, ${t.after}% after` : ''; }
      case 'desk': return `Working space · ${(D.ctx || 0).toLocaleString('en-US')} tokens read at once`;
      case 'scratch': return 'Blueprint · building a model from nothing is not possible yet';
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
    const lift = f.kind === 'expert' ? 12 + 14 : 14, n = f.files.length;
    f.node.go('z', open ? lift : 0, now, { dur: 1100 });
    f.files.forEach((fl, j) => {
      const spread = (j - (n - 1) / 2), rise = f.kind === 'expert' ? (f.top - FLOOR + 1.6) : 13.4;
      fl.node.go('z', (f.kind === 'expert' ? FLOOR + 0.2 : SPINE) + (open ? rise : 0), now, { delay: open ? 380 : 0, dur: 1100 });
      fl.node.go('tilt', open ? -spread * 0.23 : 0, now, { delay: open ? 620 : 0, dur: 1100 });
      fl.node.go('x', DW / 2 + (open ? spread * 1.6 : 0), now, { delay: open ? 620 : 0, dur: 1100 });
      fl.hit.on = open;
    });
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
  const whatOf = (h) => ({ book: 'book', cards: 'cards', cabinet: 'model', drawer: 'model', words: 'model', guess: 'model', handle: 'handle' }[h.data.kind]);
  const overTarget = (p) => {
    const kinds = dragging.targets.flatMap((t) => TARGETS[t] || []);
    const h = kinds.length ? sc.pick(p[0], p[1], (x) => kinds.includes(x.data.kind)) : null;
    return h ? dragging.targets.find((t) => TARGETS[t].includes(h.data.kind)) || null : null;
  };
  const tellDrag = () => emit('drag', dragging && dragging.what !== 'handle' ? { what: dragging.what, targets: dragging.targets, over: dragging.over } : null);
  function syncDrags() {
    if (!sc) return;
    const model = accepts('model').length > 0;
    if (book) book.hit.drag = accepts('book').length > 0;
    if (trayS) trayS.cardsHit.drag = accepts('cards').length > 0;
    for (const c of cabs) c.hit.drag = model;
    for (const d of list) if (d.hit) d.hit.drag = model && !st.drawer;
    if (words) words.hit.drag = model;
    if (tray) tray.hit.drag = model;
  }
  const drag = {
    start(h, p) {
      hovered = null;
      const what = whatOf(h);
      dragging = { what, targets: what === 'handle' ? [] : accepts(what), over: null, p };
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
      if (dragging.what === 'handle') {
        const w = sc.rayPlane(p[0], p[1], 'z', 26.4 + 2);
        exT.sp.t = Math.min(1, Math.max(0, (w[0] - L.xExam - 10) / (EXAM_W - 20)));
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
      if (was.what === 'handle') {
        exam.handle.dragging = false; exT.drag = false;
        const to = exT.sp.t > 0.5 ? 1 : 0;
        exT.sp.t = to;
        emit('change', { exam: to ? 'after' : 'before' });
        tonesNow(); sc.wake();
        return;
      }
      const over = cancel ? null : was.over;
      if (was.what === 'model') { mroot.go('x', X_MODEL, now, { dur: 1100 }); mroot.go('y', 0, now, { dur: 1100 }); }
      else if (was.what === 'book') {
        const nd = was.node, M0 = book.lean.mat(), t = Math.cos(book.lean.cur.tilt), s_ = Math.sin(book.lean.cur.tilt), dy = nd.cur.y - M0.t[1], dz = nd.cur.z - M0.t[2];
        nd.parent = book.lean; nd.set('tilt', 0);
        nd.set('x', nd.cur.x - M0.t[0]); nd.set('y', dy * t + dz * s_); nd.set('z', -dy * s_ + dz * t);
        for (const k of ['x', 'y', 'z']) nd.go(k, 0, now, { dur: 1000 });
      } else if (was.what === 'cards') {
        const nd = was.node;
        nd.go('x', X_TRAY + 25, now, { dur: 1000 }); nd.go('y', Y_TRAY + 15, now, { dur: 1000 }); nd.go('z', 0, now, { dur: 1000 });
      }
      emit('drag', null);
      if (over) emit('drop', { what: was.what, on: over });
      tonesNow();
    }
  };

  // ---- picking: a click selects a thing, and the page opens its panel beside it; a layer and a folder also open
  const ACTS = ['handle', 'stack'];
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
    if (st.sel && st.sel.data.kind === 'file') st.sel = st.folder.hit;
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
    if (k === 'file') return st.folder === h.data.f && h.on;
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
    if (k === 'handle') return;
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
    A('book', [X_BOOK + 30, 30, 34], !level);
    A('helper', [X_HELP + 14, 10, SLOT_Z + 8], !level);
    A('tray', [X_TRAY + 25, Y_TRAY + 15, 13], !level);
    A('recipe', [X_HELP + 41, 32, HC.TZ + 18], !level && helper.mark >= 0);
    A('model', [mx + (L.xModelEnd - X_MODEL) / 2, my + BD / 2, TZ + 22], !level);
    A('layer', [mx + MD.cellX(COLS - 1) + DW / 2, my + BD + FRONT + 1, MD.cellZ(0) + DH / 2], !level);
    A('words', [mx + 25, my + 22, TZ + 10], !level);
    A('guess', [mx + (cabs.length - 1) * PITCH + 26, my + 23, TZ + 8], !level);
    A('mat', [(X_MODEL + L.xModelEnd) / 2, L.matY1 - 6, 1], !level);
    A('exam', [L.xExam + EXAM_W / 2, EXAM_Y + 22, 46], !level);
    A('blank', [L.xBlank + 18, Y_BLANK + 30, 50], !level);
    A('scratch', [X_BP + 30, 86, 4], !level);
    if (level && st.drawer.folders) {
      const d = st.drawer, w = worldPos(d.node);
      for (const f of d.folders) if (f.kind !== 'expert' || f.e === 0) A(f.kind === 'attention' ? 'attention' : 'ffn', [w[0] + (f.kind === 'attention' ? 3 : DW - 3), w[1] + (f.y0 + f.y1) / 2, w[2] + f.node.cur.z + SPINE + 16]);
      if (notes.A + notes.F > 0 && d.ftags && d.ftags.length) A('notes', [w[0] + DW / 2, w[1] + d.folders[0].y0 - 1, w[2] + d.folders[0].node.cur.z + SPINE + 8]);
      A('drawer', [w[0] + DW / 2, w[1] + FRONT + 1, w[2] + 2]);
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
  const applyData = () => {
    const lessons = data.lessons || 0, came = trayS.lessons !== null && lessons > trayS.lessons;
    trayS.lessons = lessons;
    trayS.count = Math.min(CARD_MAX, (data.marks || []).length);
    showCards();
    setHelper();
    if (came) cardComes();
    const share = data.notes ? Math.min(1, Math.max(0, data.notes.attention ?? 0.5)) : null, next = share === null ? { A: 0, F: 0 } : { A: share, F: 1 - share };
    if (next.A !== notes.A || next.F !== notes.F) { notes = next; refreshNotes(); }
    syncDrags(); tonesNow(); sc.wake();
  };
  function build() {
    M = shapeOf(D);
    const [w, h] = size();
    const roomW = X_MODEL + (Math.max(1, Math.ceil(D.blocks / PER)) - 1) * PITCH + CW + 74 + EXAM_W - X_BP;
    cardGeoms.clear();
    // The room turns only far enough to see the sides of the cabinets, tilts between a low and a high look, and its
    // target stays inside the room; each limit is come to softly.
    sc = S.scene(host, { w, h, az: 20, el: EL0, scale: 1.2, limits: { az: [-52, 58], el: [16, 60], zoom: [0.6, 4.5], pan: Math.max(140, roomW * 0.5) }, snap: VIEWS, snapWithin: 7, snapPan: 40, label: `${D.model} and the Training Lab drawn as one room` });
    hookFrame();
    root = sc.node(null);
    mroot = sc.node(root, { pos: [X_MODEL, 0, 0] });
    list = Array.from({ length: D.blocks }, (_, i) => ({ id: `d${serial++}`, added: false, cab: null }));
    added = 0; preview = null; st = { sel: null, cab: -1, drawer: null, folder: null, file: -1 };
    notes = { A: 0, F: 0 }; exT = { side: 0, sp: null, last: -1 }; dragging = null; floorKey = '';
    cabs = [];
    layout();
    const n = cabinetCount();
    for (let i = 0; i < n; i++) buildCabinet(i);
    layout();
    buildFloor();
    placeDrawers(false);
    buildEnds(); buildShelf(); buildBook(); buildHelper(); buildTray(); buildExam(); buildScratch();
    shelf.node.set('x', L.xBlank); exam.node.set('x', L.xExam);
    stage(data.stage || stageName, true);
    sc.render(clock());
    input = S.input(host, sc, { filter, hover, click, drag, glide: 1500, home: () => glideLevel(), key: (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (!back()) host.blur(); } });
    applyData();
    emit('read', restRead());
  }
  function teardown() {
    cues.length = 0;
    input = null; dragging = null;
    sc.destroy();
    sc = null;
    cabs = []; list = []; shelf = blank = words = tray = floor = mat = book = helper = trayS = exam = scratch = null; cards = [];
  }
  const same = (a, b) => ['model', 'params', 'blocks', 'width', 'ffn', 'heads', 'kv', 'ctx', 'experts', 'used', 'vocab'].every((k) => a[k] === b[k]);

  D = data;
  let examData = data.exam;
  const ro = new ResizeObserver(() => { if (!sc) return; const [w, h] = size(); if (w !== sc.w || h !== sc.h) { sc.resize(w, h); if (st.drawer) frameTo(levelPts(), 1, 0.78, 14, data.insetLevel); else view(true); } });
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
    flip(side) { exT.sp.t = side === undefined ? (exT.sp.t > 0.5 ? 0 : 1) : side ? 1 : 0; sc.wake(); }
  };
}

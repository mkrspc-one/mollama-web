/** Reader: a book, the helper model's station and a tray. Pages turn, cards come out and stack by chapter; a checker arm turns cards it cannot find in the book hollow and sends them to a reject pile. */
const { Cam, clamp, facing, fillet, fit, hull, lerp, poly, proj, prism, rad, rings, rrect, seg, tset, tval, tdone, tween, disposer, mk, place, pointer, put, register, solid } = HL;
const DEFAULT = { chapters: 12, perChapter: 150, rejected: 23, pagesPerChapter: 30, helpers: ["qwen3:14b on Studio PC", "Cloud (uses credit)", "Rented card (uses credit)"] };
const L = typeof LAB !== "undefined" ? LAB : DEFAULT;
const NC = 12, K = 4, N = NC * K, CW = 12, CD = 9, CT = 1.3, LY = 27, TX = 110, PX = 15, PY = 12, XS = 23, PG = 260, GAP = 320;
const KINDS = ["question", "fact", "step"], SLOT = [84, LY - CD / 2, 2.4];
const nBad = clamp(Math.round(L.rejected / 5), 1, 8);
const BAD = new Set(Array.from({ length: nBad }, (_, j) => 6 + Math.floor((j * (N - 6)) / nBad)));
const shape = fillet([[0, 10], [15, 10], [15, 44], [0, 44]], [0.6, 2.5, 2.5, 0.6]);
const hl = (f) => 2.2 + 2.2 * f, hr = (f) => 4.4 - 2.2 * f;
const pileAt = (c) => [TX + 4.5 + PX * (c >> 2), 4.5 + PY * (c & 3)];
function mount({ stage, svg, read, controls = {} }, value) {
  const bag = disposer();
  let done = clamp(Math.round(value), 0, NC), chk = controls.checker ?? true, act = "", note = "", lf = -1;
  const C = Cam(45, 0.5, 2.5);
  fit(C, [[0, 5, 0], [0, 49, 0], [161, 0, 0], [161, 54, 0], [86, 63, 0], [XS, 27, 20], [92, -4, 14], [120, 27, 17], [84, 13, 16]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg), lay = () => mk("g", {}, g);
  const blk = (s, x0, y0, x1, y1, z0, z1, r, b) => { const [ring, inner] = rings(x0, y0, x1, y1, r, b); put(s, prism(P, front, ring, inner, z0, z1)); return s; };
  const box = (par, ...a) => blk(solid(par), ...a);
  const line = (par, d, cls) => mk("path", { d, class: cls }, par);
  const flat = (x0, y0, x1, y1, r, z) => poly(rrect(x0, y0, x1, y1, r, 3).map((q) => P(q.u, q.v, z)));
  const bk = lay(), slab = box(bk, 0, 5, 46, 49, 0, 2, 3, 1), left = solid(bk), right = solid(bk);
  const pages = [0, 1, 2, 3, 4].map((k) => ({ el: mk("path", { class: "sil" }, bk), th: tween(8), live: k < 2, d: "" }));
  pages.slice(2).forEach((p) => p.el.remove());
  const pagePath = (th, f) => {
    const zh = lerp(2 + hr(f), 2 + hl(f), th / 180) + 0.5, c = Math.cos(rad(th)), s = Math.sin(rad(th));
    return poly(shape.map(([u, v]) => P(XS + u * c, v, zh + u * s)));
  };
  const fT = tween(done / NC);
  box(g, 46, 22, 60, 32, 0, 1.2, 1, 0.4); box(g, 84, 22, 110, 32, 0, 1.2, 1, 0.4);
  const post = box(g, 88, -4, 94, 2, 0, 14, 1.6, 0.6), rd = lay(), rS = box(rd, 60, 13, 84, 41, 0, 16, 3, 1.4);
  const slot = line(rd, flat(66, 17, 78, 37, 2, 16), "nf hi"), bar = line(rd, "", "nf lo"), scan = tween(0);
  line(rd, poly(rrect(19, 2, 35, 5.5, 1.2, 3).map((q) => P(84, q.u, q.v))), "nf lo");
  line(rd, [5, 8, 11].map((z) => seg(P(64, 41, z), P(76, 41, z))).join(""), "nf lo");
  [66, 70, 74].forEach((x, k) => place(mk("circle", { r: 1.1, class: k ? "dot off" : "dot m" }, rd), P(x, 41, 13.5)));
  const tray = box(g, TX, 0, TX + 51, 54, 0, 2, 4, 1.4), bin = box(g, 86, 47, 104, 63, 0, 2, 3, 1);
  line(g, Array.from({ length: NC }, (_, c) => flat(pileAt(c)[0] - 1.5, pileAt(c)[1] - 1.5, pileAt(c)[0] + CW + 1.5, pileAt(c)[1] + CD + 1.5, 2, 2)).join(""), "nf lo");
  const cl = lay(), ar = lay(), arm = box(ar, 88, -4, 95, 33, 11, 14, 1.6, 0.6);
  line(ar, flat(89.5, 22, 93.5, 31, 1, 14), "nf lo");
  const cards = Array.from({ length: N }, (_, i) => {
    const el = solid(cl);
    el.g.remove();
    const dots = Array.from({ length: (i % 3) + 1 }, () => mk("circle", { r: 0.9, class: "dot off" }, el.g));
    return { i, c: i >> 2, kind: i % 3, el, dots, p: tween(1), lf: tween(0), t0: 0, from: [0, 0, 0], to: [0, 0, 0], cur: [0, 0, 0], on: false, shown: false, gone: false, bin: false, was: false, hi: false, k: "" };
  });
  const live = (j) => cards[j].on && !cards[j].gone, out = (j) => BAD.has(j) && chk;
  function goal(i) {
    const jx = ((i * 7) % 5 - 2) * 0.35, jy = ((i * 3) % 5 - 2) * 0.3;
    if (out(i)) { let m = 0; for (let j = 0; j < i; j++) if (BAD.has(j) && live(j)) m++; return [89 + jx * 2, 50 + jy * 2, 2 + m * 1.7, true]; }
    const c = i >> 2, [px, py] = pileAt(c); let lv = 0;
    for (let j = c * K; j < i; j++) if (live(j) && !out(j)) lv++;
    return [px + jx, py + jy, 2 + lv * 1.5, false];
  }
  function send(cd, t, now, d) {
    cd.from = cd.cur.slice(); cd.to = t.slice(0, 3); cd.was = cd.bin; cd.bin = !!t[3];
    cd.p = tween(0); cd.t0 = now + d; tset(cd.p, 1, now, d);
  }
  for (let i = 0; i < done * K; i++) cards[i].on = true;
  cards.forEach((cd) => { if (cd.on) { const t = goal(cd.i); cd.from = cd.to = cd.cur = t.slice(0, 3); cd.bin = cd.was = t[3]; } });
  function draw(cd, now) {
    const t = tval(cd.p, now), lift = tval(cd.lf, now), [x0, y0, z0] = cd.from, [x1, y1, z1] = cd.to;
    const arc = clamp(Math.hypot(x1 - x0, y1 - y0) * 0.28, 0, 14) * 4 * t * (1 - t);
    const x = lerp(x0, x1, t), y = lerp(y0, y1, t), z = lerp(z0, z1, t) + arc;
    cd.cur = [x, y, z];
    const hollow = cd.was !== cd.bin ? (cd.bin ? t > 0.3 : t < 0.3) : cd.bin, k = [x, y, z, lift, hollow, cd.hi].join();
    if (k === cd.k) return;
    cd.k = k;
    const [ring, inner] = rings(x, y, x + CW, y + CD, 1.4, 0.5), pr = prism(P, front, ring, inner, z + lift, z + lift + CT);
    put(cd.el, hollow ? { sil: pr.sil, crease: "" } : pr);
    cd.el.sil.setAttribute("class", hollow ? "nf lo" : cd.hi ? "sil hi" : "sil");
    cd.dots.forEach((d, j) => {
      place(d, P(x + CW / 2 + (j - (cd.dots.length - 1) / 2) * 2.6, y + CD / 2, z + lift + CT));
      d.setAttribute("class", cd.hi && !hollow ? "dot m" : "dot off");
    });
  }
  const key = (c) => c.cur[0] + c.cur[1] + c.cur[2] * 2.2;
  function order() {
    const s = cards.filter((c) => c.shown).sort((a, b) => key(a) - key(b));
    if (s.some((c, j) => cl.children[j] !== c.el.g)) s.forEach((c) => cl.append(c.el.g));
  }
  const B = register(stage, (_dt, now) => {
    let mv = !tdone(fT, now) || !tdone(scan, now);
    const f = tval(fT, now), s = tval(scan, now);
    if (f !== lf) { lf = f; blk(left, 4, 8, XS, 46, 2, 2 + hl(f), 2.5, 1); blk(right, XS, 8, 42, 46, 2, 2 + hr(f), 2.5, 1); }
    if (!tdone(scan, now)) bar.setAttribute("d", seg(P(67, lerp(18, 36, 1 - Math.abs(2 * s - 1)), 16), P(77, lerp(18, 36, 1 - Math.abs(2 * s - 1)), 16)));
    pages.forEach((p, k) => {
      if (!p.live) return;
      const d = pagePath(k === 0 ? 8 : k === 1 ? 172 : tval(p.th, now), f);
      if (d !== p.d) { p.d = d; p.el.setAttribute("d", d); }
      if (k > 1) { if (tdone(p.th, now)) { p.live = false; p.el.remove(); } else mv = true; }
    });
    cards.forEach((cd) => {
      if (!cd.on) return;
      const v = now >= cd.t0;
      if (v !== cd.shown) { cd.shown = v; if (v) cl.append(cd.el.g); else cd.el.g.remove(); }
      if (!v) { mv = true; return; }
      draw(cd, now);
      if (!tdone(cd.p, now) || !tdone(cd.lf, now)) mv = true;
      if (cd.gone && tdone(cd.p, now)) { cd.on = cd.gone = cd.shown = false; cd.el.g.remove(); }
    });
    order();
    return mv;
  });
  bag.add(B.unregister);
  const sum = () => `${done} chapter${done === 1 ? "" : "s"} read · ${(done * L.perChapter).toLocaleString("en-US")} lessons`
    + (done === NC && chk ? ` · ${L.rejected} the checker could not find in the book` : "");
  const helperLine = () => `Helper: ${L.helpers[0]}${/credit/.test(L.helpers[0]) ? "" : ", free"}`;
  const topOf = (c) => { for (let j = c * K + K - 1; j >= c * K; j--) if (live(j) && !out(j)) return j; return -1; };
  function say() {
    if (act.startsWith("pile")) {
      const c = +act.slice(4), t = topOf(c), pp = L.pagesPerChapter;
      if (t < 0) return `Chapter ${c + 1} · not read yet`;
      return `Chapter ${c + 1} · ${KINDS[cards[t].kind]} card` + (pp ? ` · from page ${c * pp + 1 + Math.floor(((t % K) * pp) / K)}` : "");
    }
    if (act === "book") return sum();
    if (act === "reader") return helperLine();
    if (act === "check") return chk ? "Checker on" : "Checker off";
    if (act === "bin") return !chk ? "Checker off · nothing is checked" : done === NC ? `${L.rejected} the checker could not find in the book` : "The checker could not find these in the book";
    return note || "rest";
  }
  function light() {
    slot.setAttribute("class", act ? "nf" : "nf hi");
    [[slab, "book"], [rS, "reader"], [arm, "check"], [bin, "bin"]].forEach(([s, a]) => s.sil.classList.toggle("hi", act === a));
    const t = act.startsWith("pile") ? topOf(+act.slice(4)) : -1;
    cards.forEach((cd) => { const h = cd.i === t; if (h !== cd.hi) tset(cd.lf, h ? 4 : 0, performance.now(), 0); cd.hi = h; });
    read.textContent = say();
    B.wake();
  }
  function settle(from0, step) {
    const now = performance.now();
    cards.forEach((cd, i) => {
      if (!live(i)) return;
      const t = goal(i);
      if (t.some((v, a) => a < 3 && v !== cd.to[a])) send(cd, t, now, Math.abs(i - from0) * step);
    });
  }
  function goTo(m) {
    const now = performance.now(), n = clamp(Math.round(m), 0, NC);
    if (n === done) return;
    if (n < done) {
      cards.forEach((cd, i) => { if (cd.on && i >= n * K) { cd.gone = true; send(cd, SLOT, now, (i - n * K) * 22); } });
      tset(fT, n / NC, now, 300);
    } else {
      const base = done * K;
      pages.slice(2).forEach((p, k) => { p.th = tween(8); p.live = true; bk.append(p.el); tset(p.th, 172, now, k * PG); });
      tset(fT, n / NC, now, 700);
      const fresh = cards.slice(base, n * K);
      fresh.forEach((cd) => { cd.on = true; cd.gone = false; cd.cur = SLOT.slice(); cd.bin = false; });
      fresh.forEach((cd) => send(cd, goal(cd.i), now, 1100 + (cd.i - base) * GAP));
    }
    done = n; note = sum(); light();
  }
  const zone = (x0, y0, x1, y1, h) => hull([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [P(x, y, 0), P(x, y, h)]));
  const zones = [["book", zone(0, 5, 46, 49, 8)], ["reader", zone(60, 13, 84, 41, 16)], ["check", zone(88, -4, 95, 33, 14)], ["bin", zone(86, 47, 104, 63, 6)]];
  const mid = (z) => z.reduce((m, q) => [m[0] + q[0] / z.length, m[1] + q[1] / z.length], [0, 0]);
  const inside = (pg, [x, y]) => {
    const sg = pg.map((a, k) => { const b = pg[(k + 1) % pg.length]; return Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])); });
    return sg.every((v) => v >= 0) || sg.every((v) => v <= 0);
  };
  const piles = Array.from({ length: NC }, (_, c) => P(pileAt(c)[0] + CW / 2, pileAt(c)[1] + CD / 2, 5));
  function hit(p) {
    let best = -1, bd = 8;
    piles.forEach((q, c) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { best = c; bd = d; } });
    if (best >= 0) return "pile" + best;
    let a = "", ad = Infinity;
    zones.forEach(([name, z]) => { const m = mid(z), d = Math.hypot(p[0] - m[0], p[1] - m[1]); if (inside(z, p) && d < ad) { a = name; ad = d; } });
    return a;
  }
  bag.add(pointer(stage, { move: (p) => { const a = hit(p); if (a !== act) { act = a; light(); } }, leave: () => { note = ""; act = ""; light(); } }));
  bag.add(() => svg.replaceChildren());
  light();
  return {
    set: (v) => goTo(v),
    input: (id, v) => {
      if (id === "read") return goTo(done >= NC ? 0 : done + 1);
      if (id === "checker") { chk = v; settle(0, 90); note = chk ? sum() : "Checker off · no card is checked against the book"; }
      light();
    },
    destroy: bag.dispose,
  };
}
hairline({
  name: "reader",
  means: "A helper model reads a book and makes lesson cards stacked by chapter; a checker sets aside cards it cannot find in the book.",
  rules: [1, 2, 4, 5, 10],
  range: [0, 6, 12],
  label: "chapters read",
  controls: [
    { id: "read", kind: "button", label: "read a chapter" },
    { id: "checker", kind: "switch", label: "checker", value: true },
  ],
  tour: [[90, 102], [180, 124], [256, 196], [172, 195], null],
  mount,
});

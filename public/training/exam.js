/**
 * Exam: two racks of test tubes on a bench, one tube per test, filled to its score. The left rack is the
 * model before training, the right one (standing on a plinth) after. The pointer over a tube lifts it and its
 * partner and the read-out compares them. Training fills the after rack from the before levels to the after
 * ones, so a test that got worse visibly drops; the switch shows or hides the benchmark tubes.
 */
const DEFAULT = { tests: [
  { name: "Your book", before: 45, after: 78, of: 40 }, { name: "What it knew", before: 100, after: 93, of: 15 },
  { name: "IFEval", before: 75, after: 74, bench: true }, { name: "BFCL", before: 90, after: 90, bench: true },
  { name: "MMLU-Pro", before: 67, after: 64, bench: true }, { name: "GSM8K", before: 93, after: 93, bench: true }] };
const TESTS = (typeof LAB !== "undefined" ? LAB : DEFAULT).tests;

const { Cam, circ, clamp, facing, fit, lerp, poly, prism, proj, put, rings, rrect, seg, tdone, tset, tval, tween,
  disposer, mk, place, pointer, register, solid } = HL;

const STAG = 40, H = 40, TR = 4.2, PITCH = 15, X0 = -5, YA = 0, YB = 58, LIFT = 12, HALF = 8;
const N = TESTS.length, XS = TESTS.map((_, i) => 8 + i * PITCH), X1 = XS[N - 1] + 11;
const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function mount({ stage, svg, read, controls = {} }, value) {
  const bag = disposer();
  let train = value, bench = controls.bench ?? true, act = -1;

  const C = Cam(45, 0.5, 2.0);
  fit(C, [[X0, YB + 8, -3], [X1, YB + 8, 0], [X0, YA - 8, -6], [X1, YA - 8, 0], [X0, YB, H + LIFT + 4], [X1, YA, H + LIFT + 4]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  const block = (x0, y0, x1, y1, r, b, z0, z1) => { const s = solid(g), [o, i] = rings(x0, y0, x1, y1, r, b); put(s, prism(P, front, o, i, z0, z1)); return s; };
  const at = (ring, x, y) => ring.map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
  const wide = circ(TR, 12), core = circ(TR - 1, 12), liq = circ(TR - 0.9, 12), liqIn = circ(TR - 1.9, 12);

  /** A rack at y: base, an end post and a back rail before its tubes, a front rail and the other post after them. */
  const tubes = [];
  function rack(y, side) {
    if (side) block(X0 - 3, y - 11, X1 + 3, y + 11, 4, 1.4, -4, -0.2);
    const base = block(X0, y - 8, X1, y + 8, 3, 1.2, 0, 3);
    for (const x of XS) place(mk("circle", { r: 1.1, class: "dot off" }, g), P(x, y, 3));
    block(X0 + 0.5, y - 7, X0 + 3.5, y + 7, 1.2, 0.5, 3, 17);
    block(X0 + 3.5, y - 6.6, X1 - 0.5, y - 5, 0.7, 0.3, 9, 12.5);
    TESTS.forEach((t, i) => {
      const gl = solid(g), lq = solid(g);
      gl.sil.setAttribute("class", "lo"); gl.cr.setAttribute("class", "lo"); lq.sil.setAttribute("class", "sil");
      const l0 = (side ? lerp(t.before, t.after, train) : t.before) / 100;
      tubes.push({ i, side, gl, lq, x: XS[i], y, wr: at(wide, XS[i], y), cr: at(core, XS[i], y), lr: at(liq, XS[i], y), li: at(liqIn, XS[i], y),
        l: tween(l0), z: tween(0), v: tween(t.bench && !bench ? 0 : 1), key: "" });
    });
    block(X0 + 3.5, y + 5, X1 - 0.5, y + 6.6, 0.7, 0.3, 9, 12.5);
    block(X1 - 3.5, y - 7, X1 - 0.5, y + 7, 1.2, 0.5, 3, 17);
    return base;
  }
  rack(YA, true); rack(YB, false);

  function draw(t, now) {
    const z = tval(t.z, now), v = tval(t.v, now), l = tval(t.l, now), key = [z, v, l].map((n) => n.toFixed(3)).join();
    if (key === t.key) return; t.key = key;
    const h = Math.max(H * v, 0.1), lh = (H - 9) * clamp(l, 0, 1) * v;
    t.gl.g.setAttribute("display", v < 0.03 ? "none" : "inline");
    t.lq.g.setAttribute("display", v < 0.03 || lh < 0.6 ? "none" : "inline");
    put(t.gl, prism(P, front, t.wr, t.cr, z, z + h));
    if (lh >= 0.6) put(t.lq, prism(P, front, t.lr, t.li, z + 1.4, z + 1.4 + lh));
  }
  const B = register(stage, (_dt, now) => {
    let moving = false;
    for (const t of tubes) { draw(t, now); if (!tdone(t.l, now) || !tdone(t.z, now) || !tdone(t.v, now)) moving = true; }
    return moving;
  });
  bag.add(B.unregister);

  const cnt = (t, pct) => Math.round((pct / 100) * t.of);
  /** What the pair says: the test, its score before and after (as far as training has gone), and what training cost. */
  function words(i) {
    const t = TESTS[i], aft = Math.round(lerp(t.before, t.after, train));
    if (!t.of) return t.name + ": " + t.before + " before, " + aft + " after" + (aft < t.before ? ": down " + (t.before - aft) : "");
    const b = cnt(t, t.before), a = cnt(t, aft), lost = b - a;
    return t.name + ": " + b + " of " + t.of + " before, " + a + " after" + (lost > 0 ? ": training cost " + (WORDS[lost] || lost) : "");
  }

  /** One bright place: the pair under the pointer, else the first test's after tube. */
  function light() {
    for (const t of tubes) {
      const on = act >= 0 ? t.i === act : t.side && t.i === 0;
      t.gl.sil.classList.toggle("hi", on); t.lq.sil.classList.toggle("hi", on);
    }
    read.textContent = act < 0 ? "rest" : words(act);
  }
  function refill() {
    const now = performance.now(), a = Math.max(act, 0);
    for (const t of tubes) if (t.side) tset(t.l, lerp(TESTS[t.i].before, TESTS[t.i].after, train) / 100, now, Math.abs(t.i - a) * STAG);
    light(); B.wake();
  }
  function choose(k) {
    if (k === act) return;
    const now = performance.now();
    act = k;
    for (const t of tubes) tset(t.z, t.i === k ? LIFT : 0, now, 0);
    light(); B.wake();
  }

  /** Picks from the tubes' rest poses: the pair whose upright axis on screen is nearest the pointer. */
  function hit(p) {
    let best = -1, bd = HALF;
    for (const t of tubes) {
      if (TESTS[t.i].bench && !bench) continue;
      const a = P(t.x, t.y, 2), b = P(t.x, t.y, H), vx = b[0] - a[0], vy = b[1] - a[1];
      const u = clamp(((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy), 0, 1);
      const d = Math.hypot(p[0] - a[0] - u * vx, p[1] - a[1] - u * vy);
      if (d < bd) { bd = d; best = t.i; }
    }
    return best;
  }

  bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }));
  bag.add(() => svg.replaceChildren());
  light();

  return {
    set: (v) => { train = v; refill(); },
    input: (id, v) => {
      if (id === "bench") {
        bench = v;
        const now = performance.now(), a = Math.max(act, 0);
        tubes.forEach((t) => TESTS[t.i].bench && tset(t.v, v ? 1 : 0, now, Math.abs(t.i - a) * STAG));
        if (!v && act >= 0 && TESTS[act].bench) choose(-1);
        B.wake();
      }
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "exam",
  means: "Two racks of test tubes, before and after training, filled to each test's score; training fills the right rack and some tubes drop.",
  rules: [1, 2, 4, 8],
  range: [0, 0.5, 1],
  label: "training",
  physics: { stiffness: 1, damping: 1, speed: 1 },
  controls: [
    { id: "bench", kind: "switch", label: "benchmarks", value: true },
  ],
  tour: [[107, 151], [129, 162], [192, 194], null],
  mount,
});

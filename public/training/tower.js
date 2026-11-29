/**
 * Tower: a model as a stack of thin plates on a word-table base, capped by the output layer. The pointer picks the plate at its
 * rest height; it slides out like a drawer and shows its chambers: attention posts and a wide feed-forward chamber. Clip-ons mark
 * where an adapter attaches; new blocks slot fresh plates in. LAB gives the real sizes.
 */
const DEFAULT = { model: "qwen3:8b", params: 8190735360, blocks: 36, width: 4096, ffn: 12288, heads: 32, kv: 8, vocab: 151936, ctx: 40960 };
const LB = typeof LAB !== "undefined" ? LAB : DEFAULT;
const { Cam, clamp, facing, fit, hull, poly, proj, prism, rings, rrect, seg, tset, tval, tdone, tween, disposer, mk, place, pointer, put, register, solid, reflect } = HL;

const N = LB.blocks, HD = LB.heads, KV = LB.kv, EX = LB.experts || 0, USED = Math.min(LB.used || 0, 16), MAXK = 8;
const W = 72, D = 44, BX = 5, BT = 7, PH = 92, Z0 = BT + 1.2, OPEN = 3.4, FAR = 112;
const KVD = LB.width / HD * KV, ATT = 2 * LB.width * LB.width + 2 * LB.width * KVD, FF = 3 * LB.width * LB.ffn * (EX || 1);
const ada = (a, b) => 64 * (a + b);
const ADA = ada(LB.width, LB.width) * 2 + ada(LB.width, KVD) * 2 + (EX ? 0 : ada(LB.width, LB.ffn) * 3);
const EMB = LB.vocab ? LB.vocab * LB.width : 0, PCT = (N * ADA / LB.params * 100).toFixed(1), TAIL = LB.params - N * (ATT + FF) - EMB;
const fmt = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + " B" : (n / 1e6).toFixed(1) + " M");
const RR = clamp(LB.ffn / LB.width, 1.2, 5), WA = (W - 16) / (1 + RR), AX0 = 6, AX1 = 6 + WA, FX0 = AX1 + 4, FX1 = W - 6;
const XA = (AX0 + AX1) / 2, XF = (FX0 + FX1) / 2, isKV = (i) => i === 0 || Math.floor(i * KV / HD) !== Math.floor((i - 1) * KV / HD);
const bits = () => `attention ${fmt(ATT)} · feed-forward ${fmt(FF)}` + (EX ? ` in ${EX} experts${USED ? `, ${USED} used per word` : ""}` : "");

function say(a, k, clips) {
  if (!a) {
    const t = [clips && `Training clips on every block: ${fmt(ADA)} numbers each, ${PCT}% of the model`, k && `${k} new block${k > 1 ? "s" : ""} learn; the other ${N} stay as they were`].filter(Boolean);
    return t.join(" · ") || "rest";
  }
  if (a.kind === "base") return "Word table" + (LB.vocab ? ` · ${LB.vocab.toLocaleString("en-US")} words · ${fmt(EMB)} numbers` : "");
  if (a.kind === "cap") return "Output layer · picks the next word" + (EMB ? (TAIL > 0.4 * EMB ? ` · ${fmt(TAIL)}` : " · shares the word table") : "");
  if (a.kind === "new") return `New block ${a.i + 1} of ${k} · it learns · ${bits()}`;
  return `Block ${a.i + 1} of ${N} · ${bits()}` + (clips ? ` · training clips on here: ${fmt(ADA)} numbers, ${PCT}% of the model in all` : "") + (k ? " · stays as it was" : "");
}

function mount({ stage, svg, read, controls = {} }, value) {
  const bag = disposer();
  let gap = value, clips = controls.clips ?? false, k = clamp(Math.round(controls.blocks ?? 0), 0, MAXK), act = null, M = N, pitch = 1, th = 1, ver = 0, capZ = 0, tower;

  const C = Cam(45, 0.5, 1.9), TOP = Z0 + PH + 16;
  fit(C, [[-BX, -BX, 0], [W + BX, D + BX, 0], [-BX, -BX, TOP], [W + BX, D + BX, TOP], [2 * W + 20, D, Z0], [2 * W + 20, 0, Z0 + PH + OPEN]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, rrect(-BX, -BX, W + BX, D + BX, 6, 6), 0, 14);
  const line = (d, cls, parent) => mk("path", { d, class: cls }, parent || g);

  // base: the word table, a slab with a slot for every word along its faces
  const [bRing, bInner] = rings(-BX, -BX, W + BX, D + BX, 5, 1.6), baseS = solid(g);
  put(baseS, prism(P, front, bRing, bInner, 0, BT));
  let slots = "";
  for (let u = -BX + 5; u < W + BX - 3; u += 3.4) slots += seg(P(u, D + BX, 1.7), P(u, D + BX, BT - 1.7));
  for (let v = -BX + 5; v < D + BX - 3; v += 3.4) slots += seg(P(W + BX, v, 1.7), P(W + BX, v, BT - 1.7));
  line(slots, "nf lo");
  const baseObj = { kind: "base", slot: -1 }, capObj = { kind: "cap", get slot() { return M; }, z: tween(0) };
  const layer = mk("g", {}, g);

  // the plates: the model's blocks, and up to eight new ones waiting off to the side
  const mkPlate = (kind, i) => { const grp = mk("g", {}, layer); return { kind, i, grp, s: solid(grp), clip: mk("path", { class: "sil" }, grp), x: tween(0), z: tween(0), tz: 0, slot: 0, dx: NaN, dz: NaN, dv: -1, on: kind === "orig" }; };
  const plates = Array.from({ length: N }, (_, i) => mkPlate("orig", i)), news = Array.from({ length: MAXK }, (_, j) => mkPlate("new", j)), all = plates.concat(news);
  news.forEach((p) => p.grp.remove());
  const mid = plates[N >> 1], isPlate = (a) => !!(a && a.grp);
  let bySlot = [];
  const capS = solid(g), capT = solid(g);
  const zone = (x0, y0, x1, y1, z0, z1) => hull([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [P(x, y, z0), P(x, y, z1)]));
  function layout() {
    M = N + k; pitch = PH / M; th = Math.min(pitch * 0.62, 2.4); ver++;
    let s = 0, ni = 0;
    const slotIn = (p) => { p.slot = s; p.tz = Z0 + s++ * pitch; };
    plates.forEach((p, i) => { slotIn(p); while (ni < k && i + 1 >= Math.round((ni + 1) * N / (k + 1))) slotIn(news[ni++]); });
    news.forEach((p, j) => { p.on = j < k; if (!p.on) { p.tz = Z0 + M * pitch; p.slot = M; } });
    bySlot = all.filter((p) => p.on).sort((a, b) => a.slot - b.slot);
    capZ = Z0 + M * pitch + 0.8;
    tower = zone(-BX - 1, -BX - 1, W + BX + 1, D + BX + 1, 0, capZ + 16);
  }
  const xGoal = (p) => (!p.on ? FAR : p === act ? W + gap : p === mid && !act && !k ? 6 : p.kind === "orig" ? Math.sin(p.i * 2.3) * 0.7 : 0);
  const zGoal = (p) => p.tz + (isPlate(act) && p.on && p.slot > act.slot ? OPEN : 0);
  const capGoal = () => capZ + (isPlate(act) ? OPEN : 0) + (act === capObj ? 5 : 0);

  function settle(from) {
    const now = performance.now();
    for (const p of all) { const d = Math.abs(p.slot - from) * 22; tset(p.z, zGoal(p), now, d); tset(p.x, xGoal(p), now, p === act ? 0 : d); }
    tset(capObj.z, capGoal(), now, 0);
    B.wake();
  }

  // the picked plate's chambers
  const det = mk("g", {}), attO = line("", "nf lo", det), ffO = line("", "nf lo", det), bars = line("", "nf lo", det), stems = line("", "nf lo", det), cells = line("", "nf lo", det);
  const posts = Array.from({ length: HD }, (_, i) => mk("circle", { r: 0.85, class: "dot " + (isKV(i) ? "" : "off") }, det));
  const pick = Array.from({ length: USED }, () => mk("circle", { r: 0.85, class: "dot" }, det));
  const CW = Math.ceil(Math.sqrt(EX * (FX1 - FX0 - 4) / (D - 16))) || 1, CR = Math.ceil(EX / CW) || 1;
  function drawDetail(x, z1) {
    const f = (u0, v0, u1, v1, r) => poly(rrect(x + u0, v0, x + u1, v1, r, 3).map((q) => P(q.u, q.v, z1)));
    attO.setAttribute("d", f(AX0, 6, AX1, D - 6, 3)); ffO.setAttribute("d", f(FX0, 6, FX1, D - 6, 3));
    let st = "";
    posts.forEach((el, i) => {
      const a = i / HD * Math.PI * 2, u = x + XA + (WA / 2 - 2.4) * Math.cos(a), v = D / 2 + ((D - 12) / 2 - 2.4) * Math.sin(a);
      st += seg(P(u, v, z1), P(u, v, z1 + 2.6)); place(el, P(u, v, z1 + 2.6));
    });
    stems.setAttribute("d", st);
    let cs = "", bs = "";
    if (EX) {
      const cw = (FX1 - FX0 - 4) / CW, ch = (D - 16) / CR, mids = [];
      for (let e = 0; e < EX; e++) {
        const u0 = FX0 + 2 + (e % CW) * cw, v0 = 8 + Math.floor(e / CW) * ch;
        cs += poly(rrect(x + u0 + 0.4, v0 + 0.4, x + u0 + cw - 0.4, v0 + ch - 0.4, 0.9, 1).map((q) => P(q.u, q.v, z1)));
        mids.push([x + u0 + cw / 2, v0 + ch / 2]);
      }
      pick.forEach((el, i) => { const m = mids[Math.floor((i + 0.5) * EX / USED)]; place(el, P(m[0], m[1], z1)); });
    } else for (const v of [9.5, 18.5, 27.5]) bs += f(FX0 + 3, v, FX1 - 3, v + 7, 2.2);
    cells.setAttribute("d", cs); bars.setAttribute("d", bs);
  }

  function drawPlate(p, x, z) {
    const [ring, inner] = rings(x, 0, x + W, D, 3, Math.min(0.9, th * 0.45 + 0.2));
    put(p.s, prism(P, front, ring, inner, z, z + th));
    if (M > 48) p.s.cr.setAttribute("d", "");
    const on = clips && p.kind === "orig";
    p.clip.setAttribute("d", on ? [XA, XF].map((u) => poly(rrect(x + u - 2.6, z - 0.5, x + u + 2.6, z + th + 0.5, 0.8, 2).map((q) => P(q.u, D + 0.7, q.v)))).join("") : "");
    if (p === act) drawDetail(x, z + th);
  }
  let capDrawn = NaN;
  const B = register(stage, (_dt, now) => {
    let moving = false;
    for (const p of all) {
      if (!p.grp.isConnected) continue;
      const x = tval(p.x, now), z = tval(p.z, now);
      if (x !== p.dx || z !== p.dz || p.dv !== ver) { p.dx = x; p.dz = z; p.dv = ver; drawPlate(p, x, z); }
      if (!tdone(p.x, now) || !tdone(p.z, now)) moving = true; else if (!p.on) p.grp.remove();
    }
    const cz = tval(capObj.z, now), [r1, i1] = rings(5, 5, W - 5, D - 5, 5, 1.2), [r2, i2] = rings(20, 13, W - 20, D - 13, 4, 1);
    if (cz !== capDrawn) { capDrawn = cz; put(capS, prism(P, front, r1, i1, cz, cz + 4)); put(capT, prism(P, front, r2, i2, cz + 4, cz + 9.5)); }
    if (!tdone(capObj.z, now)) moving = true;
    const l = all.filter((p) => p.grp.isConnected).sort((a, b) => a.dz - b.dz);
    if (l.some((p, i) => layer.children[i] !== p.grp)) l.forEach((p) => layer.append(p.grp));
    return moving;
  });
  bag.add(B.unregister);

  function look() {
    for (const p of all) {
      p.s.sil.setAttribute("class", p === act || p.kind === "new" || (p === mid && !act && !k) ? "sil hi" : "sil"); p.clip.setAttribute("class", p === act ? "hi" : "sil");
    }
    for (const [s, a] of [[baseS, baseObj], [capS, capObj], [capT, capObj]]) s.sil.setAttribute("class", act === a ? "sil hi" : "sil");
    if (isPlate(act)) { act.grp.append(det); act.dx = NaN; } else det.remove();
    read.textContent = say(act, k, clips); B.wake();
  }

  // hit zones, all at rest heights
  const inside = (pg, [x, y]) => {
    const sg = pg.map((a, i) => { const b = pg[(i + 1) % pg.length]; return Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])); });
    return sg.every((v) => v >= 0) || sg.every((v) => v <= 0);
  };
  const O = P(0, 0, 0), vec = (a) => [a[0] - O[0], a[1] - O[1]], ex = vec(P(1, 0, 0)), ey = vec(P(0, 1, 0)), ez = vec(P(0, 0, 1)), cornerX = P(W, D, 0)[0];
  /** The height of the tower face under a screen point: the right face when the point is right of the front corner, else the left one. */
  function heightAt([sx, sy]) {
    const right = sx >= cornerX, o = right ? P(W, 0, 0) : P(0, D, 0), a = right ? ey : ex, r = [sx - o[0], sy - o[1]];
    return (a[0] * r[1] - a[1] * r[0]) / (a[0] * ez[1] - a[1] * ez[0]);
  }
  function hit(q) {
    if (isPlate(act) && inside(zone(W + gap - 1, -1, 2 * W + gap + 1, D + 1, act.tz - 1, act.tz + th + 4), q)) return act;
    if (!inside(tower, q)) return null;
    const z = heightAt(q);
    return z < Z0 - 0.5 ? baseObj : z > Z0 + M * pitch ? capObj : bySlot[clamp(Math.floor((z - Z0) / pitch), 0, M - 1)];
  }
  function choose(a) {
    if (a === act) return;
    const from = a ? a.slot : act.slot; act = a; look(); settle(from);
  }
  function setK(n) {
    k = clamp(Math.round(n), 0, MAXK);
    if (act && act.kind === "new" && act.i >= k) act = null;
    layout();
    news.forEach((p, j) => { if (j < k && !p.grp.isConnected) { layer.append(p.grp); p.x = tween(FAR); p.z = tween(p.tz); p.dx = NaN; } });
    settle(N >> 1); look();
  }

  layout();
  for (const p of all) { p.x = tween(xGoal(p)); p.z = tween(zGoal(p)); if (p.on && p.kind === "new") layer.append(p.grp); }
  capObj.z = tween(capGoal()); look();
  bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(null) })); bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { gap = v; if (isPlate(act)) { tset(act.x, xGoal(act), performance.now(), 0); B.wake(); } },
    input: (id, v) => {
      if (id === "clips") { clips = v; all.forEach((p) => { p.dv = -1; }); look(); }
      if (id === "blocks" && Math.round(v) !== k) setK(v);
    },
    destroy: bag.dispose,
  };
}

hairline({
  name: "tower",
  means: "A model as a tower of thin plates, one per block; the plate under the pointer slides out to show its attention and feed-forward chambers.",
  rules: [1, 2, 4, 5, 10],
  range: [8, 12, 20],
  label: "pull out",
  physics: { stiffness: 1, damping: 1.1, speed: 0.9 },
  controls: [{ id: "clips", kind: "switch", label: "clip-ons", value: false }, { id: "blocks", kind: "slider", label: "new blocks", min: 0, max: 8, step: 1, value: 0 }],
  tour: [[164, 262], [157, 190], [157, 117], null],
  mount,
});

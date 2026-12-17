/* NL Bank v2 — question bank helpers and round sampling (spec §1–§3) */
(function () {
  const NL = window.NL, S = window.Store;
  const SECS = NL.sections, SEC = Object.fromEntries(SECS.map(s => [s.id, s]));
  const QS = NL.questions, Q = Object.fromEntries(QS.map(q => [q.id, q]));
  const BY_CONCEPT = {}; QS.forEach(q => (BY_CONCEPT[q.concept] = BY_CONCEPT[q.concept] || []).push(q));
  const EXAM_COLOR = { NL1: "#9400D3", NL2: "#1CB2FC", MED: "#C084FC" };

  const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const examOf = q => SEC[q.sec].exam;
  const bpSecOf = q => SEC[q.sec].exam === "MED" ? SEC[q.sec].bpSec : q.sec;
  const isPast = q => SEC[q.sec].exam === "MED" || !!q.year;
  const isParallel = q => q.source === "Parallel";
  const inScope = (q, scope) => scope === "All" || (scope === "NL1" ? examOf(q) === "NL1" || examOf(q) === "MED" : examOf(q) === scope);
  const inSource = (q, source) => source === "Past" ? isPast(q) : source === "Parallel" ? isParallel(q) : true;
  const playable = q => (q.answer !== null && q.answer !== undefined) || !!q.open;
  const pool = (scope, source) => QS.filter(q => playable(q) && inScope(q, scope) && inSource(q, source));
  const bpSections = scope => SECS.filter(s => s.bp && (scope === "All" ? true : s.exam === scope));
  const topicKey = q => q.sec + "|" + q.topic;

  /* ---------- per-topic stats (Focus next, Browse) ---------- */
  function topicStats(scope = "All") {
    const t = {}, eod = endOfToday();
    QS.filter(q => inScope(q, scope)).forEach(q => {
      const k = topicKey(q); const r = t[k] || (t[k] = { key: k, sec: q.sec, topic: q.topic, exam: examOf(q), concepts: new Set(), years: new Set(), n: 0, seen: 0, right: 0, last: 0 });
      r.n++; r.concepts.add(q.concept); if (q.year) r.years.add(q.year);
      const it = S.item(q.id); if (it) { r.seen += it.seen; r.right += it.right; r.last = Math.max(r.last, it.last || 0); }
    });
    return Object.values(t).map(r => {
      const boxes = [...r.concepts].map(c => (S.concept(c) || {}).box || 0);
      const due = [...r.concepts].filter(c => { const p = S.concept(c); return p && p.due <= eod; }).length;
      const m = { new: 0, learning: 0, solid: 0, mastered: 0 }; boxes.forEach(b => { if (!b) m.new++; else if (b <= 2) m.learning++; else if (b <= 4) m.solid++; else m.mastered++; });
      return Object.assign(r, { concepts: r.concepts.size, years: r.years.size, due, acc: r.seen ? r.right / r.seen : null, mastery: m });
    });
  }
  /* Priority: more due → lower accuracy → tested in more years */
  function byPriority(rows) {
    return rows.slice().sort((a, b) => (b.due - a.due) || ((a.acc ?? 0.5) - (b.acc ?? 0.5)) || (b.years - a.years) || (b.n - a.n));
  }
  function dueConcepts(scope, source) {
    const eod = endOfToday(), keys = new Set();
    pool(scope, source).forEach(q => { const p = S.concept(q.concept); if (p && p.due <= eod) keys.add(q.concept); });
    return [...keys].sort((a, b) => S.concept(a).due - S.concept(b).due);
  }

  /* ---------- picking an item for a concept (spec §2.1) ---------- */
  function pickFromConcept(c, source, avoid) {
    const items = (BY_CONCEPT[c] || []).filter(q => inSource(q, source) && !avoid.has(q.id));
    if (!items.length) return null;
    const unseen = items.filter(q => !S.item(q.id) || !S.item(q.id).seen);
    if (unseen.length) return unseen[Math.random() * unseen.length | 0];
    return items.slice().sort((a, b) => (S.item(a.id).last || 0) - (S.item(b.id).last || 0))[0];
  }
  /* Orders candidates inside one section: due concepts first, then never-seen items, then the longest unseen */
  function rankInSection(list) {
    const eod = endOfToday();
    const score = q => { const p = S.concept(q.concept), it = S.item(q.id); if (p && p.due <= eod) return 0; if (!it || !it.seen) return 1; return 2; };
    return shuffle(list).sort((a, b) => score(a) - score(b) || (((S.item(a.id) || {}).last || 0) - ((S.item(b.id) || {}).last || 0)));
  }
  function takeUniqueConcepts(list, n, used) {
    const out = [];
    for (const q of list) { if (out.length >= n) break; if (used.has(q.concept)) continue; used.add(q.concept); out.push(q); }
    return out;
  }

  /* ---------- quotas: largest remainder; ties go to the section practised least recently ---------- */
  function sectionLast(secId) { let t = 0; QS.forEach(q => { if (bpSecOf(q) === secId) { const it = S.item(q.id); if (it) t = Math.max(t, it.last || 0); } }); return t; }
  function quotas(secs, n) {
    const total = secs.reduce((a, s) => a + s.bp, 0);
    const rows = secs.map(s => { const exact = n * s.bp / total; return { sec: s.id, exact, want: Math.floor(exact), frac: exact - Math.floor(exact), last: sectionLast(s.id) }; });
    let left = n - rows.reduce((a, r) => a + r.want, 0);
    rows.slice().sort((a, b) => (b.frac - a.frac) || (a.last - b.last)).forEach(r => { if (left > 0 && r.frac > 0) { r.want++; left--; } });
    return rows;
  }

  /* ---------- round builders ---------- */
  function buildQuick(scope, source, n = 10) {
    const used = new Set(), avoid = new Set(), out = [];
    for (const c of dueConcepts(scope, source)) { if (out.length >= n) break; const q = pickFromConcept(c, source, avoid); if (q && inScope(q, scope)) { used.add(c); out.push(q); } }
    if (out.length < n) {
      const weak = topicStats(scope).filter(r => r.acc !== null).sort((a, b) => a.acc - b.acc).map(r => r.sec);
      const weakSec = weak[0];
      if (weakSec) out.push(...takeUniqueConcepts(rankInSection(pool(scope, source).filter(q => q.sec === weakSec)), Math.min(3, n - out.length), used));
    }
    if (out.length < n) out.push(...takeUniqueConcepts(rankInSection(pool(scope, source)), n - out.length, used));
    return { items: shuffle(out), plan: null };
  }
  function buildBlueprint(scope, source, n) {
    const secs = bpSections(scope), plan = quotas(secs, n), used = new Set(), out = [];
    plan.forEach(r => {
      const cand = rankInSection(pool(scope, source).filter(q => bpSecOf(q) === r.sec));
      const got = takeUniqueConcepts(cand, r.want, used); r.have = got.length; r.inBank = cand.length; out.push(...got);
    });
    return { items: out, plan };
  }
  function buildSet(scope, source, n = 30) {
    const r = buildBlueprint(scope, source, n);
    if (r.items.length < n) { const used = new Set(r.items.map(q => q.concept)); r.items.push(...takeUniqueConcepts(rankInSection(pool(scope, source)), n - r.items.length, used)); }
    r.items = shuffle(r.items); return r;
  }
  function buildFull(exam, source) {
    const r = buildBlueprint(exam, source, 150); r.items = shuffle(r.items);
    r.short = r.plan.filter(p => p.have < p.want); return r;
  }
  function buildTopic(key, n = 10) {
    const [sec, topic] = key.split("|");
    const used = new Set(); return { items: shuffle(takeUniqueConcepts(rankInSection(QS.filter(q => playable(q) && q.sec === sec && q.topic === topic)), n, used)), plan: null };
  }
  function buildSection(secId, n = 10) {
    const used = new Set(); return { items: shuffle(takeUniqueConcepts(rankInSection(QS.filter(q => playable(q) && (q.sec === secId || bpSecOf(q) === secId))), n, used)), plan: null };
  }

  /* ---------- custom rounds: any playable list, one item per concept ---------- */
  const concepts = list => new Set(list.map(q => q.concept)).size;
  function buildFrom(list, n) { return { items: shuffle(takeUniqueConcepts(rankInSection(list.filter(playable)), n, new Set())), plan: null }; }

  /* ---------- past papers, kept in their original order ---------- */
  const paperOrder = (a, b) => (a.part || 0) - (b.part || 0) || (a.num || 0) - (b.num || 0);
  function papers() {
    const t = {};
    QS.forEach(q => { if (q.kind !== "past" || !q.year) return; const k = q.paper + "|" + q.year; (t[k] = t[k] || { key: k, exam: q.paper, year: q.year, all: [] }).all.push(q); });
    return Object.values(t).map(p => {
      p.all.sort(paperOrder); p.play = p.all.filter(playable);
      const seen = p.play.filter(q => (S.item(q.id) || {}).seen).length;
      return Object.assign(p, { seen });
    }).sort((a, b) => b.year - a.year);
  }
  function buildPaper(key, n) {
    const p = papers().find(x => x.key === key); if (!p) return { items: [], plan: null };
    const pick = n >= p.play.length ? p.play : shuffle(p.play).slice(0, n).sort(paperOrder);
    return { items: pick, plan: null, ordered: true };
  }

  /* ---------- session object ---------- */
  function newSession({ size, scope, source, label, built, reveal, timeLimitMs }) {
    return {
      id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), label, size, scope, source,
      reveal: reveal || (size === 150 ? "end" : "each"),
      timeLimitMs: timeLimitMs !== undefined ? timeLimitMs : size === 150 ? 260 * 6e4 : 0,
      items: built.items.map(q => ({ id: q.id, ord: q.choices ? (S.settings().shuffleChoices === false ? q.choices.map((_, i) => i) : shuffle(q.choices.map((_, i) => i))) : null })),
      plan: built.plan, i: 0, answers: {}, elapsedMs: 0, startedAt: Date.now()
    };
  }

  window.Bank = { NL, SECS, SEC, QS, Q, BY_CONCEPT, EXAM_COLOR, examOf, bpSecOf, isPast, isParallel, inScope, pool, topicStats, byPriority, dueConcepts, quotas,
    buildQuick, buildSet, buildFull, buildTopic, buildSection, buildFrom, buildPaper, papers, concepts, playable, newSession, endOfToday, shuffle };
})();

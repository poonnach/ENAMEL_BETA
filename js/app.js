/* ENAMEL — app shell, Home (layout A), Browse and the question player (layout C), results, settings. */
(async function () {
  const S = window.Store, B = window.Bank;
  const app = document.getElementById("app");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SRC = { Mixed: "ทั้งหมด", Past: "ข้อสอบย้อนหลัง", Parallel: "ข้อสอบเทียบเคียง" };
  const SCOPE = { All: "ทั้งหมด", NL1: "NL1", NL2: "NL2" };
  const DAYS = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];

  await S.init();
  applyFont();

  /* ---------- routing ---------- */
  function route() {
    const v = (location.hash || "#home").slice(1).split("/")[0] || "home";
    if (v !== "play") stopTimer();
    document.body.classList.toggle("playing", v === "play");
    document.querySelectorAll("#tabs a").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#" + v ? "page" : "false"));
    ({ home, browse, past, play, result,
       mistakes: () => later("ข้อที่ตอบผิด", "ข้อที่ตอบผิดและข้อที่ทำเครื่องหมายไว้จะแสดงที่นี่"),
       mocks: () => later("ผลสอบจำลอง", "ผลการสอบจำลอง 150 ข้อแต่ละครั้งจะแสดงที่นี่") }[v] || home)();
    updateStatus();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  /* ---------- status: sidebar backup card + dot + banner ---------- */
  function backupDue() {
    const s = S.settings(); const since = s.lastBackupAt || s.createdAt || 0;
    const daysUsed = Object.entries(s.daily || {}).filter(([d, n]) => n > 0 && new Date(d + "T23:59:59").getTime() > since).length;
    return (s.answersSinceBackup || 0) >= 200 || daysUsed >= 7;
  }
  function ago(t) {
    if (!t) return "ยังไม่เคยสำรอง";
    const d = Math.floor((Date.now() - t) / S.DAY);
    return d <= 0 ? "ล่าสุดวันนี้" : `ล่าสุด ${d} วันที่แล้ว`;
  }
  function updateStatus() {
    const st = S.status(), s = S.settings(), dot = document.getElementById("syncDot"), ban = document.getElementById("saveBanner");
    dot.className = "dot" + (!st.saving ? " bad" : backupDue() ? " warn" : "");
    document.getElementById("backupCard").innerHTML = `<b>สำรองข้อมูล</b><span>${ago(s.lastBackupAt)}</span><button data-act="backup">สำรองข้อมูล</button>`;
    const wrong = S.allItems().filter(i => i.lastOk === false || i.flagged).length, mc = document.getElementById("mistakeCount");
    mc.hidden = !wrong; mc.textContent = wrong;
    if (!st.saving) { ban.hidden = false; ban.innerHTML = `<span>อุปกรณ์นี้ไม่ได้บันทึกความคืบหน้า</span><button class="btn" data-act="backup">สำรองข้อมูล</button>`; }
    else ban.hidden = true;
  }

  /* ---------- home ---------- */
  function weekDays() {
    const d = new Date(), day = (d.getDay() + 6) % 7, out = [], daily = S.settings().daily || {};
    for (let i = 0; i < 7; i++) { const x = new Date(d); x.setDate(d.getDate() - day + i); out.push({ on: (daily[S.dayKey(x.getTime())] || 0) > 0, today: i === day }); }
    return out;
  }
  function readiness(exam) {
    let n = 0, ok = 0;
    S.allItems().forEach(it => {
      const q = B.Q[it.k.slice(2)]; if (!q || it.firstOk === undefined) return;
      const e = B.examOf(q) === "MED" ? "NL1" : B.examOf(q); if (e !== exam) return;
      n++; if (it.firstOk) ok++;
    });
    return n ? Math.round(ok / n * 100) : null;
  }
  function lvl(m, tot) {
    const filled = tot ? Math.round(((m.learning * 1 + m.solid * 2 + m.mastered * 3) / (tot * 3)) * 4) : 0;
    const col = filled >= 4 ? "var(--m-done)" : filled === 3 ? "var(--m-solid)" : "var(--m-learn)";
    return `<span class="lvl" aria-label="ระดับความจำ">${[0, 1, 2, 3].map(i => `<i style="${i < filled ? "background:" + col : ""}"></i>`).join("")}</span>`;
  }
  function home() {
    const st = S.settings(), pick = st.start, inflight = S.inflight();
    const due = B.dueConcepts(pick.scope, pick.source).length;
    const rows = B.byPriority(B.topicStats(pick.scope)).slice(0, 5);
    const today = (st.daily || {})[S.dayKey(Date.now())] || 0, goal = st.dailyGoal || 30;
    const date = new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const exam = st.examDate ? Math.ceil((new Date(st.examDate + "T00:00:00") - Date.now()) / S.DAY) : null;
    const r1 = readiness("NL1"), r2 = readiness("NL2");

    const heroBody = inflight ? `
        <span class="label">ทำต่อจากรอบที่ค้างไว้</span>
        <div class="figure"><b>${inflight.i + 1}</b><span>/ ${inflight.items.length} ข้อ</span><em>${esc(inflight.label)}</em></div>
        <div class="bar"><i style="width:${(Object.keys(inflight.answers || {}).length / inflight.items.length) * 100}%"></i></div>
        <div class="acts"><button class="btn primary big" data-act="continue">ทำต่อ</button><button class="btn big" data-act="newround">เริ่มรอบใหม่</button></div>`
      : `
        <span class="label">ถึงกำหนดทบทวน</span>
        <div class="figure"><b>${due}</b><span>หัวข้อ</span><em>ประมาณ 15 นาที</em></div>
        <div class="acts"><button class="btn primary big" data-act="quick">เริ่มทบทวน</button><button class="btn big" data-act="set">ชุดฝึกคละหมวด</button><button class="btn big" data-act="full">สอบจำลอง 150 ข้อ</button></div>
        <span class="src">แหล่งข้อสอบ: ${SRC[pick.source]} · <button data-act="source">เปลี่ยน</button></span>`;

    app.innerHTML = `
    <div class="head">
      <div><h1>ภาพรวม</h1><div class="sub">${esc(date)} · ${exam === null ? `<a href="#" data-act="examdate">กำหนดวันสอบ</a>` : exam >= 0 ? `<a href="#" data-act="examdate">สอบในอีก ${exam} วัน</a>` : `<a href="#" data-act="examdate">กำหนดวันสอบ</a>`}</div></div>
      <div class="seg" role="group" aria-label="ชุดข้อสอบ">${Object.entries(SCOPE).map(([v, l]) => `<button data-scope="${v}" aria-pressed="${pick.scope === v}">${l}</button>`).join("")}</div>
    </div>
    <section class="card hero"><div class="hero-body">${heroBody}</div><div class="pup-space"></div><div class="arch"></div><img class="pup" src="img/brand/puppy.webp" alt=""></section>
    <div class="home-grid">
      <section>
        <div class="sec-head"><h2>หัวข้อที่ควรทบทวน</h2><a href="#browse">ดูทั้งหมด</a></div>
        <div class="card rows">${rows.map(r => `<button class="row" data-topic="${esc(r.key)}">
            <span><span class="t">${esc(r.topic)}</span><span class="s">${esc(B.SEC[r.sec].name)}${r.years ? ` · ออกสอบ ${r.years} ปี` : ""}</span></span>
            ${lvl(r.mastery, r.concepts)}<span class="n num ${r.due ? "" : "zero"}">${r.due ? r.due + " ข้อ" : "–"}</span></button>`).join("") || `<div class="empty">ยังไม่มีข้อสอบในชุดนี้</div>`}</div>
      </section>
      <div class="stack">
        <section class="card box"><div class="top"><h2>สัปดาห์นี้</h2><span class="small mute">เป้าหมาย 5 วัน</span></div>
          <div class="week">${weekDays().map((d, i) => `<span><i class="${d.on ? "on" : ""} ${d.today ? "today" : ""}"></i>${DAYS[i]}</span>`).join("")}</div>
          <div class="meter"><div class="k"><span>วันนี้ ${today} / ${goal} ข้อ</span></div><div class="track"><i style="width:${Math.min(100, today / goal * 100)}%"></i></div></div></section>
        <section class="card box"><h2>ความพร้อม</h2>
          ${[["NL1", r1], ["NL2", r2]].map(([k, v]) => `<div class="meter"><div class="k"><span>${k}</span><span class="num">${v === null ? "–" : v + "%"}</span></div><div class="track"><i style="width:${v || 0}%"></i></div></div>`).join("")}
          <span class="small mute">คำนวณจากการทำครั้งแรก</span></section>
      </div>
    </div>`;
  }

  /* ---------- browse (คลังข้อสอบ): sections → topics, pick topics, start a round ---------- */
  const BR = { sec: "", sel: new Set() };
  function browse() {
    const parts = (location.hash.split("/")[1] || "").split(":");
    const exam = parts[0] === "NL2" ? "NL2" : "NL1";
    const secs = B.SECS.filter(s => (exam === "NL1" ? (s.exam === "NL1" || s.exam === "MED") : s.exam === "NL2") && B.QS.some(q => q.sec === s.id));
    const cur = secs.find(s => s.id === parts[1]) || secs[0];
    if (BR.sec !== cur.id) { BR.sec = cur.id; BR.sel = new Set(); }
    if (parts[2]) BR.sel.add(cur.id + "|" + decodeURIComponent(parts[2]));
    const stats = B.topicStats("All");
    const ring = f => { const C = 2 * Math.PI * 12; return `<svg class="ring" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="12" fill="none" stroke="#EAE4F0" stroke-width="4"/><circle cx="15" cy="15" r="12" fill="none" stroke="var(--ac)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}" transform="rotate(-90 15 15)"/></svg>`; };
    const secInfo = s => {
      const rows = stats.filter(r => r.sec === s.id), conc = rows.reduce((a, r) => a + r.concepts, 0), solid = rows.reduce((a, r) => a + r.mastery.solid + r.mastery.mastered, 0);
      return { n: B.QS.filter(q => q.sec === s.id).length, frac: conc ? solid / conc : 0 };
    };
    const qs = B.QS.filter(q => q.sec === cur.id), play = qs.filter(B.playable);
    const playBy = {}; play.forEach(q => { const k = cur.id + "|" + q.topic; playBy[k] = (playBy[k] || 0) + 1; });
    const seenN = play.filter(q => (S.item(q.id) || {}).seen).length;
    const tried = stats.filter(r => r.sec === cur.id).reduce((a, r) => ({ s: a.s + r.seen, r: a.r + r.right }), { s: 0, r: 0 });
    const rows = stats.filter(r => r.sec === cur.id).sort((a, b) => (b.years - a.years) || (b.n - a.n) || String(a.topic).localeCompare(String(b.topic)));
    [...BR.sel].forEach(k => { if (!playBy[k]) BR.sel.delete(k); });
    const selN = [...BR.sel].reduce((a, k) => a + (playBy[k] || 0), 0);
    const check = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>`;

    app.innerHTML = `
    <div class="head"><div><h1>คลังข้อสอบ</h1><div class="sub">เลือกหมวด แล้วจัดชุดข้อสอบจากทั้งหมวดหรือเฉพาะเรื่องที่ต้องการ</div></div></div>
    <div class="browse">
      <nav class="card secs" aria-label="หมวด">
        <div class="seg" role="group" aria-label="ชุดข้อสอบ"><button data-go="#browse/NL1" aria-pressed="${exam === "NL1"}">NL1</button><button data-go="#browse/NL2" aria-pressed="${exam === "NL2"}">NL2</button></div>
        ${secs.map(s => { const x = secInfo(s); return `<button class="sec-item" data-go="#browse/${exam}:${s.id}" aria-current="${s.id === cur.id}"><span class="nm"><b>${esc(s.name)}</b><span>${x.n ? x.n + " ข้อ" : "ยังไม่มีข้อ"}</span></span>${ring(x.frac)}</button>`; }).join("")}
      </nav>
      <section class="card detail">
        <div class="dh">
          <div><h1>${esc(cur.name)}</h1><p>${cur.bp ? `ออกสอบจริงประมาณ ${cur.bp} จาก 300 ข้อ` : "ข้อสอบย้อนหลังแพทย์ ใช้ทบทวนวิทยาศาสตร์การแพทย์พื้นฐาน"}</p></div>
          <button class="btn primary" data-act="secround" ${play.length ? "" : "disabled"}>ทำข้อสอบทั้งหมวด</button>
        </div>
        <div class="prog">
          <div class="pk"><span>ทำแล้ว <b class="num">${seenN}</b> จาก <span class="num">${play.length}</span> ข้อ</span><span>${tried.s ? `ตอบถูก <b class="num">${Math.round(tried.r / tried.s * 100)}%</b>` : "ยังไม่ได้เริ่มทำ"}</span></div>
          <div class="track"><i style="width:${play.length ? seenN / play.length * 100 : 0}%"></i></div>
          ${qs.length - play.length ? `<span class="pnote">อีก ${qs.length - play.length} ข้อยังไม่มีเฉลย จึงยังไม่นำมาจัดชุด</span>` : ""}
        </div>
        <div class="selbar ${BR.sel.size ? "on" : ""}">${BR.sel.size
          ? `<span>เลือก <b class="num">${BR.sel.size}</b> เรื่อง รวม <b class="num">${selN}</b> ข้อ</span><button class="btn sm ghost" data-act="selclear">ล้างที่เลือก</button><button class="btn sm primary" data-act="selround">ทำข้อสอบเรื่องที่เลือก</button>`
          : `<span>${rows.length} เรื่อง เรียงตามจำนวนปีที่ออกสอบ แตะเพื่อเลือกหลายเรื่อง</span>`}</div>
        ${rows.length ? `<table class="t topics"><thead><tr><th class="ck"></th><th>เรื่อง</th><th class="r">ข้อ</th><th class="r">ออกสอบ</th><th class="r">ตอบถูก</th><th>ความจำ</th></tr></thead><tbody>
          ${rows.map(r => { const on = BR.sel.has(r.key), np = playBy[r.key] || 0;
            return `<tr class="${np ? "pick" : "off"}" ${np ? `data-tsel="${esc(r.key)}" tabindex="0" role="checkbox" aria-checked="${on}"` : ""}>
              <td class="ck"><span class="cbox">${on ? check : ""}</span></td>
              <td><span class="tn">${esc(r.topic)}</span>${r.due ? `<span class="due">ถึงรอบ ${r.due}</span>` : ""}${np ? "" : `<span class="due wait">รอเฉลย</span>`}</td>
              <td class="r num">${np}${np < r.n ? `<small>/${r.n}</small>` : ""}</td>
              <td class="r num">${r.years ? r.years + " ปี" : "–"}</td>
              <td class="r num">${r.acc === null ? "–" : Math.round(r.acc * 100) + "%"}</td>
              <td>${lvl(r.mastery, r.concepts)}</td></tr>`; }).join("")}
        </tbody></table>` : `<div class="empty">ยังไม่มีข้อสอบในหมวดนี้</div>`}
      </section>
    </div>`;
  }
  function toggleTopic(k) { BR.sel.has(k) ? BR.sel.delete(k) : BR.sel.add(k); const y = window.scrollY; browse(); window.scrollTo(0, y); }

  /* ---------- past papers (ข้อสอบย้อนหลัง): whole recalled sets in their original order ---------- */
  function past() {
    const exam = (location.hash.split("/")[1] || "") === "NL2" ? "NL2" : "NL1";
    const list = B.papers().filter(p => p.exam === exam);
    app.innerHTML = `
    <div class="head"><div><h1>ข้อสอบย้อนหลัง</h1><div class="sub">ชุดที่รวบรวมจากผู้เข้าสอบแต่ละปี ทำตามลำดับข้อในต้นฉบับ</div></div>
      <div class="seg" role="group" aria-label="ชุดข้อสอบ"><button data-go="#past/NL1" aria-pressed="${exam === "NL1"}">NL1</button><button data-go="#past/NL2" aria-pressed="${exam === "NL2"}">NL2</button></div></div>
    <div class="papers">${list.map(p => {
      const n = p.play.length, wait = p.all.length - n;
      return `<button class="paper ${exam === "NL2" ? "n2" : ""}" ${n ? `data-paper="${p.key}"` : "disabled"}>
        <span class="spine"></span>
        <span class="pb">
          <span class="py"><small>พ.ศ.</small><b class="num">${p.year}</b></span>
          <span class="pc">${n ? `<span><b class="num">${n}</b> ข้อ</span>${wait ? `<em>อีก ${wait} ข้อยังไม่มีเฉลย</em>` : ""}` : `<em>กำลังจัดทำเฉลย</em>`}</span>
          ${n ? `<span class="pp"><span class="track"><i style="width:${p.seen / n * 100}%"></i></span><span class="num">${p.seen ? `ทำแล้ว ${p.seen}/${n}` : "ยังไม่ได้ทำ"}</span></span>` : ""}
        </span></button>`; }).join("") || `<div class="empty">ยังไม่มีชุดข้อสอบ</div>`}</div>`;
  }

  function srcLabel(q) {
    if (q.source === "Parallel") return "ข้อสอบเทียบเคียง";
    const m = /^Medical NL1 (\d{4}) · ข้อ (\d+)/.exec(q.source || "");
    if (m) return "ข้อสอบย้อนหลังแพทย์ พ.ศ. " + (+m[1] + 543) + " · ข้อ " + m[2];
    return q.source;
  }
  function qCard(q, k) {
    const years = (q.years || []).length > 1 ? `<span class="chip">ออกสอบ ${q.years.length} ปี</span>` : "";
    const status = q.answer === null ? `<span class="chip wait">รอเฉลย</span>` : /u/.test(q.flags) ? `<span class="chip wait">เฉลยรอตรวจสอบ</span>` : "";
    const ch = q.choices ? `<ol class="ch">${q.choices.map((c, i) => `<li class="${q.answer === i ? "ok" : ""}">${esc(c)}</li>`).join("")}</ol>` : `<p class="mute small" style="margin:0">ไม่มีตัวเลือกในต้นฉบับ</p>`;
    const ans = q.answer !== null ? `<div class="ans"><b>เฉลย ${q.answer + 1}</b>${q.by === "enamel" ? `<button class="mark" data-act="markinfo" aria-label="เฉลยโดย ENAMEL">◇</button>` : ""}${q.explanation ? `<span>${esc(q.explanation)}</span>` : ""}</div>` : "";
    return `<article class="qc"><div class="chips"><span class="chip ${q.source === "Parallel" ? "" : "past"}">${esc(srcLabel(q))}</span>${years}${status}${q.img ? `<button class="chip linkchip" data-img="${esc(q.img)}">ดูภาพต้นฉบับ</button>` : ""}</div>
      ${q.group ? `<p class="grp-stem">${esc(q.group)}</p>` : ""}<p class="stem">${esc(q.stem)}</p>${ch}${ans}</article>`;
  }
  /* ---------- starting a round: one setup dialog for every kind of round ---------- */
  const PER_Q = 260 / 150; // minutes per question in the real exam (150 ข้อ, 4 ชั่วโมง 20 นาที)
  const hm = m => m >= 60 ? `${Math.floor(m / 60)} ชั่วโมง${m % 60 ? ` ${m % 60} นาที` : ""}` : `${m} นาที`;
  function startRound(kind, arg) {
    const p = S.settings().start, inSec = id => q => q.sec === id && B.playable(q);
    if (kind === "full") return pickFullExam();
    if (kind === "topic") { const [sec, topic] = arg.split("|"); return setupDlg({ title: topic, sub: B.SEC[sec].name, list: B.QS.filter(q => inSec(sec)(q) && String(q.topic) === topic) }); }
    if (kind === "sec") return setupDlg({ title: B.SEC[arg].name, sub: "ทั้งหมวด", list: B.QS.filter(inSec(arg)) });
    if (kind === "sel") { const keys = [...BR.sel]; return setupDlg({ title: B.SEC[BR.sec].name, sub: `${keys.length} เรื่องที่เลือก`, label: `${B.SEC[BR.sec].name} · ${keys.length} เรื่อง`, list: B.QS.filter(q => inSec(BR.sec)(q) && BR.sel.has(q.sec + "|" + q.topic)) }); }
    if (kind === "paper") { const pp = B.papers().find(x => x.key === arg); return setupDlg({ title: `ข้อสอบ ${pp.exam} พ.ศ. ${pp.year}`, sub: "เรียงตามลำดับข้อในต้นฉบับ", label: `${pp.exam} พ.ศ. ${pp.year}`, list: pp.play, sources: false, remember: false, scope: pp.exam, source: "Past", build: (l, n) => B.buildPaper(arg, n), defaults: { n: 1e4, tm: "real", reveal: "end" } }); }
    const scope = p.scope, source = p.source, list = B.pool(scope, source);
    if (kind === "quick") return setupDlg({ title: "ทบทวนประจำวัน", sub: "เริ่มจากหัวข้อที่ถึงรอบ แล้วเติมด้วยหมวดที่ยังอ่อน", list, sources: false, scope, source, build: (l, n) => B.buildQuick(scope, source, n), defaults: { n: 10 } });
    if (kind === "set") return setupDlg({ title: "ชุดฝึกคละหมวด", sub: "สัดส่วนหมวดตามข้อสอบจริง", list, sources: false, scope, source, build: (l, n) => B.buildSet(scope, source, n), defaults: { n: 30 } });
  }
  function setupDlg(cfg) {
    const pref = Object.assign({ n: 20, tm: "none", mins: 30, reveal: "each", src: "Mixed" }, cfg.remember === false ? {} : S.settings().roundPrefs || {}, cfg.defaults || {});
    const bySrc = { Mixed: cfg.list, Past: cfg.list.filter(B.isPast), Parallel: cfg.list.filter(B.isParallel) };
    const cnt = Object.fromEntries(Object.entries(bySrc).map(([k, l]) => [k, B.concepts(l)]));
    const showSrc = cfg.sources !== false && cnt.Past > 0 && cnt.Parallel > 0;
    if (!cnt.Mixed) return say("ยังไม่มีข้อที่ทำได้", "ข้อในชุดนี้ยังไม่มีเฉลย");
    const st = { src: showSrc && cnt[pref.src] ? pref.src : "Mixed", n: pref.n, tm: pref.tm, mins: pref.mins, rv: pref.reveal === "end" ? "end" : "each" };
    const max = () => cnt[st.src];
    const clampN = () => { st.n = Math.max(1, Math.min(max(), Math.round(+st.n) || 1)); };
    const clampM = () => { st.mins = Math.max(1, Math.min(600, Math.round(+st.mins) || 1)); };
    clampN(); clampM();
    const realM = () => Math.ceil(st.n * PER_Q);
    const limit = () => st.tm === "real" ? realM() : st.tm === "custom" ? st.mins : 0;
    const summary = () => `<b class="num">${st.n}</b> ข้อ<i></i>${limit() ? hm(limit()) : "ไม่จับเวลา"}<i></i>${st.rv === "end" ? "เฉลยเมื่อทำครบ" : "เฉลยทันที"}`;
    const presets = () => [10, 20, 30, 50, 100].filter(v => v < max());
    const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, l, dis]) => `<button type="button" data-sx="${key}:${v}" aria-pressed="${st[key] === v}" ${dis ? "disabled" : ""}>${l}</button>`).join("")}</div>`;
    const stepper = (id, val, unit, lo, hi) => `<div class="stepper"><button type="button" data-sx="${id}:-" aria-label="ลด" ${val <= lo ? "disabled" : ""}>−</button><input id="sx-${id}" type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${val}" aria-label="${unit}"><span>${unit}</span><button type="button" data-sx="${id}:+" aria-label="เพิ่ม" ${val >= hi ? "disabled" : ""}>+</button></div>`;
    const body = () => `
      <div class="srow"><div class="sl"><b>จำนวนข้อ</b><span>มีให้ทำ ${max()} ข้อ</span></div>
        <div class="sc">${stepper("n", st.n, "ข้อ", 1, max())}
          <div class="quick">${presets().map(v => `<button type="button" data-sx="n:${v}" aria-pressed="${st.n === v}">${v}</button>`).join("")}<button type="button" data-sx="n:${max()}" aria-pressed="${st.n === max()}">ทั้งหมด</button></div></div></div>
      <div class="srow"><div class="sl"><b>เวลา</b><span>${st.tm === "real" ? "ข้อละ 1.7 นาที เท่าสนามจริง" : st.tm === "custom" ? "หมดเวลาแล้วส่งคำตอบอัตโนมัติ" : "ทำได้ไม่จำกัดเวลา"}</span></div>
        <div class="sc">${seg("tm", [["none", "ไม่จับเวลา"], ["real", "เท่าสนามจริง"], ["custom", "กำหนดเอง"]])}
          ${st.tm === "real" ? `<p class="sval">${hm(realM())}</p>` : st.tm === "custom" ? stepper("mins", st.mins, "นาที", 1, 600) : ""}</div></div>
      ${showSrc ? `<div class="srow"><div class="sl"><b>ที่มาของข้อ</b><span>${st.src === "Past" ? "เฉพาะข้อจากสนามสอบจริง" : st.src === "Parallel" ? "ข้อที่แต่งเทียบกับข้อสอบจริง" : "รวมทุกแหล่ง"}</span></div>
        <div class="sc">${seg("src", [["Mixed", `ทั้งหมด <small>${cnt.Mixed}</small>`], ["Past", `ข้อสอบเก่า <small>${cnt.Past}</small>`], ["Parallel", `เทียบเคียง <small>${cnt.Parallel}</small>`]])}</div></div>` : ""}
      <div class="srow"><div class="sl"><b>การเฉลย</b><span>${st.rv === "end" ? "ตอบให้ครบก่อน เฉลยทั้งหมดตอนส่ง" : "เห็นเฉลยและคำอธิบายหลังตอบแต่ละข้อ"}</span></div>
        <div class="sc">${seg("rv", [["each", "เฉลยทันที"], ["end", "เฉลยเมื่อทำครบ"]])}</div></div>`;
    dialog(`<div class="setup"><header><h3>${esc(cfg.title)}</h3>${cfg.sub ? `<p>${esc(cfg.sub)}</p>` : ""}</header>
      <div id="sxBody">${body()}</div>
      <footer><span class="ssum" id="sxSum">${summary()}</span><div class="acts"><button class="btn" data-d="cancel">ยกเลิก</button><button class="btn primary" data-d="go">เริ่มทำ</button></div></footer></div>`,
      d => {
        if (d !== "go") return;
        clampN(); clampM();
        if (cfg.remember !== false) S.setSettings({ roundPrefs: { n: st.n, tm: st.tm, mins: st.mins, reveal: st.rv, src: st.src } });
        S.setSettings({ revealMode: st.rv });
        const list = bySrc[st.src], built = cfg.build ? cfg.build(list, st.n) : B.buildFrom(list, st.n);
        if (!built.items.length) return say("ยังไม่มีข้อที่ทำได้", "ลองเปลี่ยนที่มาของข้อ");
        begin(B.newSession({ size: built.items.length, scope: cfg.scope || "All", source: cfg.source || st.src, label: cfg.label || cfg.title, built, reveal: st.rv, timeLimitMs: limit() * 6e4 }));
      });
    dlg.classList.add("wide");
    const box = document.getElementById("sxBody"), sum = document.getElementById("sxSum");
    const redraw = () => { const f = document.activeElement && document.activeElement.id; box.innerHTML = body(); sum.innerHTML = summary(); if (f && document.getElementById(f)) document.getElementById(f).focus(); };
    box.onclick = e => {
      const b = e.target.closest("[data-sx]"); if (!b) return;
      const [k, v] = b.dataset.sx.split(":");
      if (k === "n" || k === "mins") { const step = k === "n" ? (st.n >= 20 ? 5 : 1) : 5; st[k] = v === "-" ? +st[k] - step : v === "+" ? +st[k] + step : +v; k === "n" ? clampN() : clampM(); }
      else { st[k] = v; if (k === "src") clampN(); if (k === "tm" && v === "custom" && !(cfg.remember !== false && (S.settings().roundPrefs || {}).tm === "custom")) st.mins = realM(); }
      redraw();
    };
    box.oninput = e => { const id = e.target.id; if (id === "sx-n") st.n = e.target.value; if (id === "sx-mins") st.mins = e.target.value; if (+st.n >= 1 && +st.mins >= 1) sum.innerHTML = summary().replace(/NaN/g, "–"); };
    box.onchange = e => { if (e.target.id === "sx-n") clampN(); if (e.target.id === "sx-mins") clampM(); redraw(); };
  }
  function pickFullExam() {
    const p = S.settings().start;
    if (p.scope !== "All") return confirmFull(p.scope);
    dialog(`<h3>สอบจำลอง 150 ข้อ</h3><p class="mute" style="margin:0">เลือกชุดข้อสอบ</p><div class="opt"><button data-d="NL1">NL1</button><button data-d="NL2">NL2</button></div><div class="acts"><button class="btn" data-d="cancel">ยกเลิก</button></div>`,
      d => { if (d === "NL1" || d === "NL2") setTimeout(() => confirmFull(d), 0); });
  }
  function confirmFull(exam) {
    const p = S.settings().start, built = B.buildFull(exam, p.source), n = built.items.length;
    const rows = built.plan.map(r => `<tr><td>${esc(B.SEC[r.sec].name)}</td><td class="n">${r.want}</td><td class="n ${r.have < r.want ? "short" : ""}">${r.inBank}</td></tr>`).join("");
    dialog(`<h3>สอบจำลอง ${exam} · 150 ข้อ</h3><p class="mute" style="margin:0">4 ชั่วโมง 20 นาที · ดูเฉลยหลังส่งคำตอบ</p>
      <table class="plan"><tr><th>หมวด</th><th class="n">จำนวนข้อ</th><th class="n">ในคลัง</th></tr>${rows}</table>
      ${built.short.length ? `<p class="short" style="color:var(--bad);margin:12px 0 0">ข้อในคลังยังไม่พอ ${built.short.length} หมวด รอบนี้จะมี ${n} ข้อ</p>` : ""}
      <div class="acts"><button class="btn" data-d="back">ยกเลิก</button><button class="btn primary" data-d="go" ${n ? "" : "disabled"}>เริ่มสอบ</button></div>`,
      d => { if (d === "go") begin(B.newSession({ size: 150, scope: exam, source: p.source, label: "สอบจำลอง " + exam, built })); });
  }
  function begin(sess) { S.saveInflight(sess); location.hash = "play"; }

  /* ---------- question player (layout C: numbers · question · answer panel) ---------- */
  const P = { s: null, tick: 0, qStart: 0, showCh: false, timer: 0, last: null };
  const REASONS = [["know", "ไม่ทราบเนื้อหา"], ["read", "อ่านโจทย์ผิด"], ["mix", "สับสนระหว่างตัวเลือก"]];
  const ICON = {
    x: `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
    flag: `<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>`
  };
  const mmss = ms => { ms = Math.max(0, ms); const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); };
  function syncTime() { const t = Date.now(); if (P.s && P.tick) P.s.elapsedMs = (P.s.elapsedMs || 0) + (t - P.tick); P.tick = t; }
  function savePlay() { syncTime(); S.saveInflight(P.s); }
  function stopTimer() { clearInterval(P.timer); P.timer = 0; }
  function play() {
    const s = S.inflight(); if (!s) { location.hash = "home"; return; }
    P.s = s; P.tick = Date.now(); P.showCh = false; P.qStart = Date.now();
    s.answers = s.answers || {};
    stopTimer();
    if (s.timeLimitMs) P.timer = setInterval(() => {
      syncTime(); const left = P.s.timeLimitMs - P.s.elapsedMs, el = document.getElementById("ptime");
      if (el) { el.textContent = mmss(left); el.classList.toggle("low", left < 5 * 6e4); }
      if (left <= 0) { stopTimer(); finishRound(); }
    }, 1000);
    renderPlay();
  }
  const isEnd = () => P.s.reveal === "end";
  const ansOf = k => P.s.answers[k] || null;
  const revealed = k => { const a = ansOf(k); return !isEnd() && !!a && (a.pick !== undefined && a.pick !== null || a.shown); };
  function tally() {
    let ok = 0, bad = 0, done = 0;
    P.s.items.forEach((_, k) => { const a = ansOf(k); if (!a) return; if (a.pick !== null && a.pick !== undefined || a.shown) done++; if (a.ok === true) ok++; else if (a.ok === false) bad++; });
    return { ok, bad, done };
  }
  const TOOTH = `<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M5.2 2.6c2.3-1.6 4.6-1.2 6.8.4 2.2-1.6 4.5-2 6.8-.4 3 2.1 2.9 7.3.9 10.4l-1.2 12.3c-.3 2.6-3.2 2.8-3.7.3l-1.6-7.4c-.3-1.2-2.1-1.2-2.4 0l-1.6 7.4c-.5 2.5-3.4 2.3-3.7-.3L3.5 13C1.5 9.9 1.2 4.7 5.2 2.6z"/></svg>`;
  function cellState(k) {
    const a = ansOf(k);
    if (!a || !(a.pick !== null && a.pick !== undefined || a.shown)) return "";
    return isEnd() ? "done" : a.ok ? "ok" : "bad";
  }
  function teethRow(n) {
    return `<div class="teeth" role="group" aria-label="ความคืบหน้า">${P.s.items.map((it, j) => {
      const f = (S.item(it.id) || {}).flagged;
      return `<button data-p="go" data-k="${j}" class="tooth ${cellState(j)}${j === P.s.i ? " cur" : ""}${f ? " flag" : ""}" aria-label="ข้อ ${j + 1}" aria-current="${j === P.s.i}">${TOOTH}</button>`;
    }).join("")}</div>`;
  }
  function overviewDlg() {
    const n = P.s.items.length, t = tally();
    dialog(`<h3>ภาพรวมข้อสอบ</h3><p class="mute" style="margin:0 0 14px">ตอบแล้ว ${t.done} จาก ${n} ข้อ</p>
      <div class="ngrid">${P.s.items.map((it, j) => `<button data-d="${j}" class="${cellState(j)}${j === P.s.i ? " cur" : ""}${(S.item(it.id) || {}).flagged ? " flag" : ""}">${j + 1}</button>`).join("")}</div>
      <div class="acts"><button class="btn" data-d="close">ปิด</button></div>`,
      d => { if (d !== "close") goTo(+d); });
  }
  function renderPlay() {
    const s = P.s, k = s.i, it = s.items[k], q = B.Q[it.id], n = s.items.length;
    if (!q) { s.answers[k] = { pick: null, ok: null, gone: true, rec: true }; return k + 1 < n ? goTo(k + 1) : finishRound(); }
    const a = ansOf(k), rev = revealed(k), end = isEnd(), st = S.settings();
    const ord = it.ord || (q.choices ? q.choices.map((_, i) => i) : null);
    const flagged = !!(S.item(q.id) || {}).flagged, t = tally();

    let body;
    if (ord) {
      const hide = st.hideChoices && !rev && !(a && a.pick !== null && a.pick !== undefined) && !P.showCh;
      body = hide ? `<button class="btn reveal-ch" data-p="showch">แสดงตัวเลือก</button>`
        : `<div class="opts">${ord.map((oi, d) => {
            let cls = "", mark = "";
            if (rev) { cls = oi === q.answer ? "ok" : a.pick === oi ? "bad" : "dim"; mark = oi === q.answer ? `<i class="om">✓</i>` : a.pick === oi ? `<i class="om">✕</i>` : ""; }
            else if (a && a.pick === oi) cls = "sel";
            const why = rev && q.why && q.why[oi] ? `<small>${esc(q.why[oi])}</small>` : "";
            return `<button class="oc ${cls}" data-p="pick" data-o="${oi}" ${rev ? "disabled" : ""} aria-pressed="${!!(a && a.pick === oi)}"><b>${d + 1}</b><span>${esc(q.choices[oi])}${why}</span>${mark}</button>`;
          }).join("")}</div>`;
    } else {
      body = rev ? `<div class="open-key"><span>เฉลย</span><p>${esc(q.open)}</p></div>` : `<button class="btn reveal-ch" data-p="showopen">ดูเฉลย</button>`;
    }
    const notes = [];
    if ((q.years || []).length > 1) notes.push(`<span class="note">ออกสอบ ${q.years.length} ปี</span>`);
    if (/i/.test(q.flags)) notes.push(`<span class="note warn">โจทย์ไม่สมบูรณ์</span>`);
    if (q.img) notes.push(`<button class="note link" data-img="${esc(q.img)}">ดูภาพต้นฉบับ</button>`);

    let foot = "";
    if (end) {
      foot = `<footer class="pdock end"><button class="btn" data-p="prev" ${k ? "" : "disabled"}>ข้อก่อนหน้า</button>
        <span class="dock-count"><b>${t.done}</b> จาก ${n} ข้อตอบแล้ว</span>
        <button class="btn" data-p="next" ${k + 1 < n ? "" : "disabled"}>ข้อถัดไป</button>
        <button class="btn primary" data-p="submit">ส่งคำตอบ</button></footer>`;
    } else if (rev) {
      const last = k + 1 >= n, nextLabel = last ? "ดูผลรอบนี้" : "ข้อถัดไป";
      const okv = ord ? a.ok : null;
      const mark = q.by === "enamel" ? `<button class="mark" data-act="markinfo" aria-label="เฉลยโดย ENAMEL">◇</button>` : "";
      const verdict = ord ? `<div class="fb-head"><svg viewBox="0 0 24 24" aria-hidden="true">${okv ? `<path d="M5 12.5l4.5 4.5L19 7.5"/>` : `<path d="M7 7l10 10M17 7 7 17"/>`}</svg><b>${okv ? "ถูกต้อง" : "ตอบผิด"}</b>${okv ? "" : `<span class="fb-key">คำตอบที่ถูกคือข้อ ${ord.indexOf(q.answer) + 1}</span>`}${mark}${/u/.test(q.flags) ? `<span class="note warn">เฉลยรอตรวจสอบ</span>` : ""}</div>`
        : `<div class="fb-head"><b>ประเมินตัวเอง</b>${mark}</div>`;
      const expl = q.explanation ? `<p class="fb-expl">${esc(q.explanation)}</p>` : "";
      const mn = q.mnemonic ? `<p class="fb-mn"><b>หลักจำ</b> ${esc(q.mnemonic)}</p>` : "";
      let acts;
      if (a.rec) acts = `<button class="btn primary big" data-p="adv">${nextLabel}</button>`;
      else if (!ord) acts = `<button class="btn big" data-p="self" data-v="0">ตอบไม่ได้</button><button class="btn primary big" data-p="self" data-v="1">ตอบได้</button>`;
      else if (okv) acts = `<div class="conf"><span>ตอบด้วยความมั่นใจแค่ไหน</span><div><button class="btn big" data-p="conf" data-v="guess">ไม่แน่ใจ</button><button class="btn primary big" data-p="conf" data-v="know">มั่นใจ</button></div></div>`;
      else acts = `<button class="btn primary big" data-p="conf" data-v="know">${nextLabel}</button>`;
      const reasons = ord && !okv && !a.rec ? `<div class="rchips" role="group" aria-label="สาเหตุที่ตอบผิด"><span class="rlbl">ผิดเพราะ</span>${REASONS.map(([v, l]) => `<button data-p="reason" data-v="${v}" aria-pressed="${a.reason === v}">${l}</button>`).join("")}</div>` : "";
      foot = `<section class="pdock fb ${ord ? (okv ? "ok" : "bad") : "self"}" aria-live="polite">
        <div class="fb-main">${verdict}${expl}${mn}</div>
        <div class="fb-act">${reasons}${acts}</div></section>`;
    }
    const many = n > 40;
    app.innerHTML = `<div class="play${rev ? " revealed" : ""}${end ? " is-end" : ""}">
      <header class="pbar">
        <button class="icon-btn" data-p="exit" aria-label="ออกจากรอบนี้">${ICON.x}</button>
        <div class="ptitle"><b>${esc(s.label)}</b><span>ข้อ ${k + 1} จาก ${n}</span></div>
        ${many ? `<div class="ptrack"><i style="width:${(t.done / n) * 100}%"></i></div><button class="btn sm" data-p="overview">ภาพรวมข้อ</button>` : teethRow(n)}
        ${s.timeLimitMs ? `<span class="tchip" id="ptime">${mmss(s.timeLimitMs - (s.elapsedMs || 0))}</span>` : ""}
        <button class="flagbtn" data-p="flag" aria-pressed="${flagged}" aria-label="ทำเครื่องหมายข้อนี้">${ICON.flag}</button>
      </header>
      <article class="psheet">
        <div class="srcline"><span>${esc(srcLabel(q).replace(/ · /g, "  "))}</span>${notes.join("")}</div>
        ${q.group ? `<div class="case"><p>${esc(q.group)}</p></div>` : ""}
        <h2 class="pstem">${esc(q.stem)}</h2>
        ${body}
      </article>
      ${foot}</div>`;
    const dock = app.querySelector(".pdock");
    app.querySelector(".play").style.paddingBottom = dock ? dock.offsetHeight + 24 + "px" : "";
  }
  function commit(k, conf, reason) {
    const a = ansOf(k); if (!a || a.rec) return;
    const it = P.s.items[k], q = B.Q[it.id]; if (!q) return;
    S.recordAnswer({ id: q.id, conceptKey: q.concept, ok: !!a.ok, conf: conf || "know", ms: a.ms || 0, mode: isEnd() ? "mock" : "practice", missReason: a.ok ? "" : (reason || a.reason || "") });
    a.rec = true; a.conf = conf || "know";
  }
  function goTo(k) {
    const s = P.s;
    if (!isEnd() && revealed(s.i)) commit(s.i);
    s.i = Math.max(0, Math.min(s.items.length - 1, k)); P.showCh = false; P.qStart = Date.now();
    savePlay(); renderPlay(); window.scrollTo(0, 0);
  }
  function advance() {
    const s = P.s;
    if (s.i + 1 < s.items.length) return goTo(s.i + 1);
    const open = s.items.findIndex((_, j) => !revealed(j) && !(ansOf(j) || {}).gone);
    if (open >= 0) return goTo(open);
    finishRound();
  }
  function pick(oi) {
    const s = P.s, k = s.i, q = B.Q[s.items[k].id], prev = ansOf(k) || {};
    if (revealed(k)) return;
    s.answers[k] = Object.assign(prev, { pick: oi, ok: oi === q.answer, ms: (prev.ms || 0) + (Date.now() - P.qStart) });
    P.qStart = Date.now(); savePlay(); renderPlay();
  }
  function submitDlg() {
    const t = tally(), n = P.s.items.length;
    dialog(`<h3>ส่งคำตอบ?</h3><p class="mute" style="margin:0">ตอบแล้ว ${t.done} จาก ${n} ข้อ${n - t.done ? ` · ยังไม่ได้ตอบ ${n - t.done} ข้อ` : ""}</p><div class="acts"><button class="btn" data-d="no">ทำต่อ</button><button class="btn primary" data-d="yes">ส่งคำตอบ</button></div>`,
      d => { if (d === "yes") finishRound(); });
  }
  function finishRound() {
    const s = P.s; if (!s) return;
    stopTimer(); syncTime();
    if (isEnd()) s.items.forEach((_, k) => { const a = ansOf(k); if (a && a.pick !== null && a.pick !== undefined) commit(k, "know"); });
    else s.items.forEach((_, k) => { if (revealed(k)) commit(k); });
    const rows = s.items.map((it, k) => ({ id: it.id, ord: it.ord, a: ansOf(k) })).filter(r => B.Q[r.id] && !(r.a && r.a.gone));
    const right = rows.filter(r => r.a && r.a.ok === true).length;
    const bySec = {};
    rows.forEach(r => { const sec = B.bpSecOf(B.Q[r.id]); const b = bySec[sec] = bySec[sec] || { ok: 0, n: 0 }; b.n++; if (r.a && r.a.ok) b.ok++; });
    const rec = { id: s.id, label: s.label, size: s.size, scope: s.scope, source: s.source, right, total: rows.length, ms: s.elapsedMs || 0, endedAt: Date.now(), bySec };
    if (isEnd()) S.addMock(rec); else S.addSession(rec);
    P.last = Object.assign({ rows, end: isEnd() }, rec);
    S.clearInflight(); P.s = null;
    location.hash = "result";
  }
  function result() {
    const r = P.last; if (!r) { location.hash = "home"; return; }
    const pct = r.total ? Math.round((r.right / r.total) * 100) : 0;
    const wrong = r.rows.filter(x => !(x.a && x.a.ok));
    const teeth = r.rows.map(x => `<span class="tooth ${x.a && x.a.ok ? "ok" : x.a && (x.a.pick !== null && x.a.pick !== undefined || x.a.shown) ? "bad" : ""}">${TOOTH}</span>`).join("");
    const secs = Object.entries(r.bySec).sort((a, b) => b[1].n - a[1].n);
    const secRows = secs.map(([sec, b]) => `<div class="sbar"><span>${esc((B.SEC[sec] || {}).name || sec)}</span><span class="tr"><i style="width:${(b.ok / b.n) * 100}%"></i></span><span class="v">${b.ok}/${b.n}</span></div>`).join("");
    const card = x => {
      const q = B.Q[x.id], ord = x.ord || (q.choices ? q.choices.map((_, i) => i) : null), pk = x.a && x.a.pick !== undefined && x.a.pick !== null ? x.a.pick : null;
      const ch = ord ? `<ol class="ch">${ord.map(oi => `<li class="${oi === q.answer ? "ok" : oi === pk ? "bad" : ""}">${esc(q.choices[oi])}</li>`).join("")}</ol>` : `<p class="open-ans">${esc(q.open || "")}</p>`;
      const mark = q.by === "enamel" ? `<button class="mark" data-act="markinfo" aria-label="เฉลยโดย ENAMEL">◇</button>` : "";
      return `<article class="qc"><div class="chips"><span class="chip past">${esc(srcLabel(q))}</span>${pk === null ? `<span class="chip wait">ไม่ได้ตอบ</span>` : ""}</div>
        ${q.group ? `<p class="grp-stem">${esc(q.group)}</p>` : ""}<p class="stem">${esc(q.stem)}</p>${ch}
        ${q.answer !== null && ord ? `<div class="ans"><b>เฉลย ${ord.indexOf(q.answer) + 1}</b>${mark}${q.explanation ? `<span>${esc(q.explanation)}</span>` : ""}</div>` : ""}</article>`;
    };
    app.innerHTML = `<section class="card res-hero">
        <div><h1>${esc(r.label)}</h1><div class="sub">ตอบถูก ${r.right} จาก ${r.total} ข้อ ใช้เวลา ${mmss(r.ms)}</div>
          <div class="res-teeth" aria-hidden="true">${teeth}</div>
          <div class="acts" style="justify-content:flex-start">${wrong.length ? `<a class="btn primary big" href="#result-wrong">ทบทวนข้อที่ผิด ${wrong.length} ข้อ</a>` : ""}<button class="btn ${wrong.length ? "" : "primary "}big" data-act="quick">เริ่มรอบใหม่</button><a class="btn big" href="#home">กลับหน้าหลัก</a></div></div>
        <div class="res-score" style="--p:${pct}"><b>${pct}%</b><span>คะแนน</span></div>
      </section>
      ${secs.length > 1 ? `<section class="card res-secs"><h2>คะแนนรายหมวด</h2>${secRows}</section>` : ""}
      <div class="sec-head" id="wrongList"><h2>${wrong.length ? `ข้อที่ตอบผิด ${wrong.length} ข้อ` : "ตอบถูกทุกข้อ"}</h2></div>
      ${wrong.length ? `<div class="qcs">${wrong.map(card).join("")}</div>` : ""}`;
    const go = app.querySelector('a[href="#result-wrong"]');
    if (go) go.onclick = e => { e.preventDefault(); document.getElementById("wrongList").scrollIntoView({ behavior: "smooth" }); };
  }
  function exitPlay() {
    if (P.s) { if (!isEnd() && revealed(P.s.i)) commit(P.s.i); savePlay(); }
    stopTimer(); location.hash = "home";
  }
  app.addEventListener("click", e => {
    const b = e.target.closest("[data-p]"); if (!b || !P.s) return;
    const s = P.s, k = s.i, a = ansOf(k);
    switch (b.dataset.p) {
      case "pick": return pick(+b.dataset.o);
      case "showch": P.showCh = true; return renderPlay();
      case "showopen": s.answers[k] = Object.assign(a || {}, { shown: true, pick: null, ms: Date.now() - P.qStart }); savePlay(); return renderPlay();
      case "self": a.ok = b.dataset.v === "1"; commit(k, "know"); savePlay(); return advance();
      case "reason": a.reason = a.reason === b.dataset.v ? "" : b.dataset.v; savePlay(); return renderPlay();
      case "conf": commit(k, b.dataset.v, a.reason); savePlay(); return advance();
      case "adv": return advance();
      case "go": return goTo(+b.dataset.k);
      case "prev": return goTo(k - 1);
      case "next": return goTo(k + 1);
      case "flag": { const q = B.Q[s.items[k].id]; S.setItemFlag(q.id, { flagged: !(S.item(q.id) || {}).flagged }); return renderPlay(); }
      case "submit": return submitDlg();
      case "overview": return overviewDlg();
      case "exit": return exitPlay();
    }
  });
  document.addEventListener("keydown", e => {
    if (!P.s || (location.hash || "").slice(1) !== "play" || document.querySelector("dialog[open]") || e.target.closest("input,textarea")) return;
    const k = P.s.i, a = ansOf(k), it = P.s.items[k], rev = revealed(k);
    if (/^[1-5]$/.test(e.key) && it.ord && !rev) { const oi = it.ord[+e.key - 1]; if (oi !== undefined) pick(oi); return; }
    if (e.key === "Enter") { const btn = app.querySelector(".fb .btn.primary"); if (btn) { e.preventDefault(); btn.click(); } return; }
    if (e.key === "f" || e.key === "F") return app.querySelector("[data-p=flag]").click();
    if (e.key === "Escape") return exitPlay();
    if (isEnd() && e.key === "ArrowRight") return goTo(k + 1);
    if (isEnd() && e.key === "ArrowLeft") return goTo(k - 1);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && P.s) savePlay(); });
  function later(title, text) {
    app.innerHTML = `<div class="placeholder"><h1>${esc(title)}</h1><p class="mute" style="margin:0">${esc(text)}</p><button class="btn primary" data-act="quick">เริ่มทบทวน</button></div>`;
  }

  /* ---------- settings ---------- */
  const sheet = document.getElementById("sheet"), back = document.getElementById("sheetBack");
  function openSheet() {
    const s = S.settings(), goal = s.dailyGoal || 30, fs = s.fontScale || 100, nosplash = localStorage.getItem("enamel-nosplash") === "1";
    const seg = (key, opts, cur) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button data-set="${key}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join("")}</div>`;
    const sw = (key, on, label) => `<label class="sw"><span>${label}</span><input type="checkbox" data-toggle="${key}" ${on ? "checked" : ""}><i></i></label>`;
    sheet.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h2>ตั้งค่า</h2><button class="icon-btn" data-act="close" aria-label="ปิด"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="grp"><h3>ชื่อที่แสดง</h3><input class="field" id="nick" placeholder="ชื่อเล่น" value="${esc(s.nickname)}" maxlength="24"></div>
      <div class="grp"><h3>วันสอบ</h3><input class="field" type="date" id="examDate" value="${esc(s.examDate || "")}"></div>
      <div class="grp"><h3>เป้าหมายต่อวัน</h3>${seg("dailyGoal", [[10, "10 ข้อ"], [20, "20 ข้อ"], [30, "30 ข้อ"], [50, "50 ข้อ"]], goal)}</div>
      <div class="grp"><h3>ขนาดตัวอักษร</h3>${seg("fontScale", [[90, "เล็ก"], [100, "ปกติ"], [112, "ใหญ่"], [125, "ใหญ่มาก"]], fs)}</div>
      <div class="grp"><h3>การเฉลย</h3>${seg("revealMode", [["each", "เฉลยทันที"], ["end", "เฉลยเมื่อทำครบ"]], s.revealMode === "end" ? "end" : "each")}</div>
      <div class="grp"><h3>การทำข้อสอบ</h3>
        ${sw("hideChoices", !!s.hideChoices, "ซ่อนตัวเลือกจนกว่าจะแตะดู")}
        ${sw("shuffleChoices", s.shuffleChoices !== false, "สลับลำดับตัวเลือก")}
        ${sw("splash", !nosplash, "แสดงแอนิเมชันตอนเปิดแอป")}</div>
      <div class="grp"><h3>ข้อมูลของฉัน</h3>
        <div class="kv"><span class="mute">ความคืบหน้าเก็บไว้ในเครื่องนี้</span><span>${ago(s.lastBackupAt)}</span></div>
        <div class="acts" style="justify-content:flex-start"><button class="btn primary" data-act="backup">สำรองข้อมูล</button><button class="btn" data-act="restore">กู้คืนข้อมูล</button></div>
        <button class="linkish" data-act="wipe">ลบความคืบหน้าทั้งหมด</button></div>`;
    back.hidden = false; requestAnimationFrame(() => sheet.classList.add("open")); sheet.setAttribute("aria-hidden", "false");
  }
  function closeSheet() { sheet.classList.remove("open"); sheet.setAttribute("aria-hidden", "true"); back.hidden = true; route(); }
  document.getElementById("settingsBtn").onclick = openSheet;
  back.onclick = closeSheet;
  sheet.addEventListener("change", e => {
    const t = e.target;
    if (t.id === "nick") S.setSettings({ nickname: t.value.trim() });
    if (t.id === "examDate") S.setSettings({ examDate: t.value || "" });
    if (t.dataset.toggle === "splash") { if (t.checked) localStorage.removeItem("enamel-nosplash"); else localStorage.setItem("enamel-nosplash", "1"); }
    else if (t.dataset.toggle) S.setSettings({ [t.dataset.toggle]: t.checked });
  });
  sheet.addEventListener("click", e => {
    const b = e.target.closest("[data-set]"); if (!b) return;
    const v = b.dataset.v; S.setSettings({ [b.dataset.set]: isNaN(+v) ? v : +v }); applyFont(); openSheet();
  });

  async function backupNow() {
    const data = S.exportAll(), s = S.settings(), d = new Date();
    const name = `enamel-${(s.device || "").replace(/-/g, "").slice(-4).toLowerCase()}-${S.dayKey(d.getTime())}.json`;
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    try {
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "ENAMEL backup" }); S.markBackedUp(); return done("สำรองข้อมูลแล้ว"); }
    } catch (e) { if (e && e.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); S.markBackedUp(); done("ดาวน์โหลดไฟล์สำรองแล้ว");
  }
  function restoreDlg() {
    dialog(`<h3>กู้คืนข้อมูล</h3><p class="mute" style="margin:0 0 12px">เลือกไฟล์สำรอง หรือวางข้อความสำรอง</p>
      <input type="file" id="rf" accept=".json,application/json" class="field"><textarea id="rt" class="field" placeholder="วางข้อความสำรอง" style="margin-top:10px"></textarea>
      <p class="small mute">รวมข้อมูล: เก็บข้อมูลที่ใหม่กว่าของแต่ละข้อ · แทนที่: ลบข้อมูลในเครื่องนี้ก่อน</p>
      <div class="acts"><button class="btn" data-d="cancel">ยกเลิก</button><button class="btn" data-d="replace">แทนที่</button><button class="btn primary" data-d="merge">รวมข้อมูล</button></div>`,
      async (d, box) => {
        if (d === "cancel") return true;
        let text = box.querySelector("#rt").value.trim(); const f = box.querySelector("#rf").files[0];
        if (f) text = await f.text();
        if (!text) { say("ไม่มีข้อมูลให้กู้คืน", "เลือกไฟล์หรือวางข้อความสำรอง"); return false; }
        try { const n = await S.importData(JSON.parse(text), d, id => (B.Q[id] || {}).concept || id); done(`กู้คืน ${n} รายการแล้ว`); }
        catch (e) { say("กู้คืนไม่สำเร็จ", "ไฟล์นี้ไม่ใช่ไฟล์สำรองของ ENAMEL"); }
        return true;
      });
  }
  function sourceDlg() {
    const cur = S.settings().start.source;
    dialog(`<h3>แหล่งข้อสอบ</h3><div class="opt">${Object.entries(SRC).map(([v, l]) => `<button data-d="${v}" aria-pressed="${cur === v}">${l}</button>`).join("")}</div><div class="acts"><button class="btn" data-d="cancel">ปิด</button></div>`,
      d => { if (SRC[d]) { S.setSettings({ start: Object.assign({}, S.settings().start, { source: d }) }); home(); } });
  }
  function examDateDlg() {
    const cur = S.settings().examDate || "";
    dialog(`<h3>กำหนดวันสอบ</h3><input type="date" id="ed" class="field" value="${esc(cur)}"><div class="acts"><button class="btn" data-d="clear">ล้าง</button><button class="btn primary" data-d="save">บันทึก</button></div>`,
      (d, box) => { if (d === "save") S.setSettings({ examDate: box.querySelector("#ed").value || "" }); if (d === "clear") S.setSettings({ examDate: "" }); home(); });
  }

  /* ---------- dialogs ---------- */
  const dlg = document.getElementById("dlg");
  function dialog(html, onAct) {
    dlg.className = ""; dlg.innerHTML = html; dlg.showModal();
    dlg.onclick = async e => { const b = e.target.closest("[data-d]"); if (!b) { if (e.target === dlg) dlg.close(); return; } const keep = onAct ? await onAct(b.dataset.d, dlg) : true; if (keep !== false) dlg.close(); };
  }
  function say(title, text) { dialog(`<h3>${esc(title)}</h3>${text ? `<p class="mute" style="margin:0">${esc(text)}</p>` : ""}<div class="acts"><button class="btn primary" data-d="ok">ตกลง</button></div>`); }
  function done(text) { say(text, ""); if (sheet.classList.contains("open")) openSheet(); updateStatus(); }
  function applyFont() { const z = (S.settings().fontScale || 100) / 100; const m = document.querySelector(".main"); if (m) m.style.zoom = z; }

  /* ---------- events ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-scope],[data-act],[data-topic],[data-tsel],[data-paper],[data-go],[data-sec],[data-img]"); if (!b || b.closest("dialog")) return;
    if (b.dataset.scope) { S.setSettings({ start: Object.assign({}, S.settings().start, { scope: b.dataset.scope }) }); return home(); }
    if (b.dataset.go) { location.hash = b.dataset.go.slice(1); return; }
    if (b.dataset.topic) return startRound("topic", b.dataset.topic);
    if (b.dataset.tsel) return toggleTopic(b.dataset.tsel);
    if (b.dataset.paper) return startRound("paper", b.dataset.paper);
    if (b.dataset.sec) return startRound("sec", b.dataset.sec);
    if (b.tagName === "A") e.preventDefault();
    if (b.dataset.img) return dialog(`<img src="${esc(b.dataset.img)}" alt="หน้าต้นฉบับ" style="display:block;width:100%;height:auto;border-radius:10px"><div class="acts"><button class="btn" data-d="ok">ปิด</button></div>`);
    switch (b.dataset.act) {
      case "quick": case "set": case "full": return startRound(b.dataset.act);
      case "secround": return startRound("sec", BR.sec);
      case "selround": return startRound("sel");
      case "selclear": BR.sel.clear(); return browse();
      case "source": return sourceDlg();
      case "markinfo": return say("◇ เฉลยโดย ENAMEL", "ต้นฉบับไม่มีเฉลย ข้อนี้เฉลยโดย ENAMEL ถ้าพบว่าไม่ถูกต้อง ให้ทำเครื่องหมายไว้");
      case "examdate": return examDateDlg();
      case "continue": location.hash = "play"; return;
      case "newround": return dialog(`<h3>เริ่มรอบใหม่?</h3><p class="mute" style="margin:0">รอบที่ค้างอยู่จะถูกปิด คำตอบที่ตอบไปแล้วยังบันทึกอยู่</p><div class="acts"><button class="btn" data-d="no">เก็บไว้</button><button class="btn primary" data-d="yes">เริ่มรอบใหม่</button></div>`, d => { if (d === "yes") { S.clearInflight(); home(); } });
      case "discard": S.clearInflight(); location.hash = "home"; return;
      case "close": return closeSheet();
      case "backup": return backupNow();
      case "restore": return restoreDlg();
      case "wipe": return dialog(`<h3>ลบความคืบหน้าในเครื่องนี้?</h3><p class="mute" style="margin:0">ย้อนกลับไม่ได้ ควรสำรองข้อมูลก่อน</p><div class="acts"><button class="btn" data-d="no">ยกเลิก</button><button class="btn primary" data-d="yes" style="background:var(--bad);border-color:var(--bad)">ลบ</button></div>`, async d => { if (d === "yes") { await S.wipe(); closeSheet(); } });
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && sheet.classList.contains("open")) closeSheet();
    const t = e.target.closest && e.target.closest("[data-tsel]");
    if (t && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggleTopic(t.dataset.tsel); }
  });

  route();
})();

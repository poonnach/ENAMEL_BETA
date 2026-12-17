/* NL dental question bank — core (data format v2, backward compatible).
   Sections follow the CDA (ศ.ป.ท.) test blueprint (manual 2014): `bp` = questions per section in the real exam.

   NL.add(sec, rows, prefix?) — parallel / written questions
     row: [topic, stem, [5 choices — the FIRST is correct], explanation, mnemonic?, source?, meta?]
     meta (optional, 7th column): { c: concept key, of: id of the past item it parallels, why: [5 lines, same order as choices] }
   NL.recall(sec, name, items, bpSec) — recalled past items (Medical NL1 2005–2014, answers by Claude)
     item: { y, n, q, o:[choices]|null, a, e, m?, f?, img?, t?: topic, c?: concept, w?: [5 why lines] }
     bpSec = the dental NL1 blueprint section the recall items count toward in mixed / full sessions.

   IDs are section + position, so only ever APPEND to a section. A question with no concept is its own concept. */
window.NL = {
  sections: [
    { id: "hn", exam: "NL1", bp: 30, name: "Head & Neck", module: "I.1" },
    { id: "oral", exam: "NL1", bp: 35, name: "Teeth & Oral Tissues", module: "I.2" },
    { id: "biomed", exam: "NL1", bp: 60, name: "Biomedical Sciences", module: "II" },
    { id: "physio", exam: "NL1", bp: 35, name: "Physiologic Changes", module: "III.1" },
    { id: "infect", exam: "NL1", bp: 45, name: "Infection", module: "III.2" },
    { id: "tumor", exam: "NL1", bp: 40, name: "Tumors & Tumor-like Lesions", module: "III.3" },
    { id: "injury", exam: "NL1", bp: 25, name: "Injuries & Trauma", module: "III.4" },
    { id: "mast", exam: "NL1", bp: 30, name: "Masticatory Sciences & Materials", module: "IV" },
    { id: "omr", exam: "NL2", bp: 40, name: "Oral Diagnosis, Medicine & Radiology", module: "2.1" },
    { id: "tmd", exam: "NL2", bp: 15, name: "Occlusion, TMD & Orofacial Pain", module: "2.2" },
    { id: "surg", exam: "NL2", bp: 40, name: "Oral Surgery", module: "2.3" },
    { id: "perio", exam: "NL2", bp: 35, name: "Periodontics", module: "2.4" },
    { id: "op", exam: "NL2", bp: 30, name: "Operative Dentistry", module: "2.5" },
    { id: "endo", exam: "NL2", bp: 22, name: "Endodontics", module: "2.6" },
    { id: "pros", exam: "NL2", bp: 35, name: "Prosthodontics", module: "2.7" },
    { id: "ortho", exam: "NL2", bp: 15, name: "Orthodontics", module: "2.8" },
    { id: "pedo", exam: "NL2", bp: 33, name: "Pediatric Dentistry", module: "2.9" },
    { id: "comm", exam: "NL2", bp: 35, name: "Community Dentistry & Law", module: "2.10" },
    { id: "u1", exam: "NL1", bp: 0, name: "ยังไม่จัดหมวด", module: "" },
    { id: "u2", exam: "NL2", bp: 0, name: "ยังไม่จัดหมวด", module: "" }
  ],
  questions: [],
  add(sec, rows, prefix) {
    rows.forEach((r, i) => {
      const [topic, stem, choices, explanation, mnemonic, source, meta] = r;
      const m = meta || {}, id = sec + "-" + (prefix || "") + (i + 1);
      this.questions.push({ id, sec, topic, stem, choices, answer: 0, open: null, explanation, mnemonic: mnemonic || "", img: m.img || "", group: m.g || "", flags: m.f || "",
        source: source || "Parallel", concept: m.c || id, of: m.of || "", why: m.why || null });
    });
  },
  /* Past dental NL papers: [id, exam, sec, be, part, no, kind, group, stem, choices, key(-1 = none yet), flags, img, years, why, file, by?, topic?] */
  past(rows) {
    rows.forEach(r => {
      const [id, exam, sec, be, part, no, kind, group, stem, choices, key, flags, img, years, why, file, by, topic] = r;
      const label = kind === "mock" ? "ข้อสอบจำลอง สนทท. · ข้อ " + no
        : kind === "law" ? "ข้อสอบกฎหมาย" + (be ? " พ.ศ. " + be : "") + " · ข้อ " + no
        : "ข้อสอบย้อนหลัง พ.ศ. " + be + (part ? " · Part " + part : "") + " · ข้อ " + no;
      this.questions.push({
        id: "p-" + id, sec, topic: topic || (kind === "past" ? "ข้อสอบ พ.ศ. " + be : kind === "mock" ? "ข้อสอบจำลอง สนทท." : "กฎหมายวิชาชีพ"),
        year: kind === "past" ? be : null, years: years || [], num: no, part, kind, paper: exam,
        stem, group: group || "", choices: choices && choices.length >= 2 ? choices : null,
        answer: key >= 0 && choices && choices.length >= 2 ? key : null, open: null,
        explanation: why || "", mnemonic: "", img: img || "", flags: flags || "",
        source: label, by: by || (key >= 0 ? "src" : ""), concept: "p-" + id, of: "", why: null, file
      });
    });
  },
  recall(sec, name, items, bpSec) {
    if (!this.sections.some(s => s.id === sec)) this.sections.push({ id: sec, exam: "MED", bp: 0, name, module: "Medical NL1 recall", bpSec: bpSec || "biomed" });
    items.forEach((r, i) => {
      const id = sec + "-r" + (i + 1);
      this.questions.push({
        id, sec, topic: r.t || String(r.y), year: r.y, num: r.n, stem: r.q,
        choices: r.o, answer: r.o ? r.a : null, open: r.o ? null : r.a,
        explanation: r.e || "", mnemonic: r.m || "", img: r.img || "", group: r.g || "", flags: r.f || "",
        source: "Medical NL1 " + r.y + " · ข้อ " + r.n, concept: r.c || id, of: "", why: r.w || null
      });
    });
  }
};

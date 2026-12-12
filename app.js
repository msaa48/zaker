"use strict";
// ذاكر — واجهة المذاكرة. مفيش مفاتيح ذكاء هنا: التوليد كله بيتم جوه دالة chat على Supabase.
const SB = "https://vwscbifnzrntkmkzsnco.supabase.co";
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ3c2NiaWZuenJudGtta3pzbmNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3NzEwMzcsImV4cCI6MjExMjM0NzAzN30.TZcuRBVRHwNLWaCwzN0Pwk-39ZKYcOP5W7JUbVgIuWM"; // مفتاح عام (anon) بحماية RLS
const FN = SB + "/functions/v1/chat";
const FACULTIES = ["الطب البشري", "طب الأسنان", "الصيدلة", "العلاج الطبيعي", "التمريض", "الطب البيطري", "الهندسة", "الحاسبات والمعلومات", "العلوم", "الزراعة", "التجارة", "الحقوق", "الآداب", "التربية", "الخدمة الاجتماعية", "دار العلوم", "الإعلام", "السياحة والفنادق"];
const INSTITUTES = ["المعهد العالي للخدمة الاجتماعية بسوهاج (الكوثر)"];
const YEARS = ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة"];
const KINDS = { syllabus: "منهج", summary: "ملخص", exam: "امتحان قديم", other: "أخرى" };
const PROV = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter", mistral: "Mistral", cerebras: "Cerebras", cohere: "Cohere" };
const MAX_UP = 300000;
const ERR = {
  too_short: "النص قليل أوي أو مش مقروء. ارفع ملف فيه نص (مش صور مسكانة) أو الصق النص.",
  rate: "طلبات كتير ورا بعض. استنى دقيقة وجرّب تاني.",
  busy: "الموديلات مشغولة دلوقتي. جرّب تاني أو غيّر الموديل من ⚙.",
  bad_json: "الموديل رجّع رد مش مفهوم. جرّب تاني أو غيّر الموديل من ⚙.",
  origin: "الموقع ده مش مصرّح له يكلم السيرفر.",
  net: "مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني.",
};

// ---------- أدوات صغيرة (كل النصوص بتتحط بـ textContent عشان الأمان) ----------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const k in a || {}) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(2)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
};
const fill = (el, ...kids) => { el.replaceChildren(...kids.flat(2).filter((k) => k != null && k !== false)); return el; };
const nf = (n) => Number(n).toLocaleString("ar-EG");
const hash = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return (x >>> 0).toString(36); };
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function rest(path, opt = {}) {
  const r = await fetch(SB + "/rest/v1/" + path, { ...opt, headers: { apikey: ANON, Authorization: "Bearer " + ANON, "Content-Type": "application/json", ...(opt.headers || {}) } });
  if (!r.ok) { const e = new Error("rest " + r.status); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}

// ---------- نافذة سفلية ----------
function openSheet(title, body) {
  const root = $("#sheet-root");
  const close = () => { fill(root); document.removeEventListener("keydown", esc); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", esc);
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "sheet-h" }, h("h2", { style: "margin:0" }, title), h("button", { class: "icon-btn", "aria-label": "إغلاق", onclick: close }, "✕")), body);
  const back = h("div", { class: "back-d", onclick: (e) => { if (e.target === back) close(); } }, sheet);
  fill(root, back);
  return close;
}

// ---------- الإعدادات: اختيار الموديل بس ----------
let modelsCache = null;
async function fetchModels() {
  if (modelsCache) return modelsCache;
  const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task: "study", action: "models" }) });
  const j = await r.json();
  if (!j.ok) throw new Error("models");
  return (modelsCache = j.models);
}
$("#gear").addEventListener("click", () => {
  const box = h("div", {}, h("p", { class: "lead" }, "اختار الموديل اللي بيولّد المحتوى. لو اخترت واحد ووقف، السيرفر بيجرب غيره تلقائي."), h("div", { class: "spin" }, h("i"), "بحمّل الموديلات…"));
  const close = openSheet("الإعدادات", box);
  fetchModels().then((list) => {
    const cur = store.get("zk_model", "");
    const opts = [{ id: "", label: "تلقائي", sub: "الأسرع المتاح (Gemini أولا)" }, ...list.map((m) => ({ id: m.id, label: PROV[m.id] || m.id, sub: m.model }))];
    fill(box, h("p", { class: "lead" }, "اختار الموديل اللي بيولّد المحتوى. لو اخترت واحد ووقف، السيرفر بيجرب غيره تلقائي."),
      opts.map((o) => {
        const inp = h("input", { type: "radio", name: "m", value: o.id, checked: o.id === cur });
        const row = h("label", { class: "radio" + (o.id === cur ? " on" : ""), style: "margin:8px 0;font-weight:600" }, inp, h("span", {}, o.label, h("small", {}, o.sub)));
        inp.addEventListener("change", () => { store.set("zk_model", o.id); box.querySelectorAll(".radio").forEach((r) => r.classList.remove("on")); row.classList.add("on"); });
        return row;
      }), h("button", { class: "btn pri block", onclick: close, style: "margin-top:10px" }, "تمام"));
  }).catch(() => fill(box, h("div", { class: "err" }, ERR.net), h("button", { class: "btn block", onclick: close }, "إغلاق")));
});

// ---------- الرئيسية ----------
async function homeView() {
  const app = $("#app");
  const last = store.get("zk_sel", {});
  const fac = h("select", { id: "fac" }, h("option", { value: "" }, "اختار الكلية أو المعهد"), h("optgroup", { label: "الكليات" }, FACULTIES.map((f) => h("option", { value: f }, f))), h("optgroup", { label: "معاهد الكوثر" }, INSTITUTES.map((f) => h("option", { value: f }, f))), h("option", { value: "__other" }, "كلية أو معهد تاني…"));
  const facOther = h("input", { type: "text", placeholder: "اكتب اسم الكلية أو المعهد", maxlength: "60", style: "display:none;margin-top:8px" });
  const yr = h("select", { id: "yr" }, h("option", { value: "" }, "اختار الفرقة"), YEARS.map((y, i) => h("option", { value: String(i + 1) }, "الفرقة " + y)));
  const sub = h("select", { id: "sub", disabled: true }, h("option", { value: "" }, "اختار الكلية والفرقة الأول"));
  const newName = h("input", { type: "text", placeholder: "اسم المادة الجديدة", maxlength: "80", style: "display:none;margin-top:8px" });
  const go = h("button", { class: "btn pri block", disabled: true, style: "margin-top:16px" }, "ادخل على المادة");
  const msg = h("div");
  const faculty = () => (fac.value === "__other" ? facOther.value.trim() : fac.value);

  async function loadSubjects() {
    const f = faculty(), y = yr.value;
    newName.style.display = "none"; go.disabled = true; fill(msg);
    if (f.length < 2 || !y) { sub.disabled = true; fill(sub, h("option", { value: "" }, "اختار الكلية والفرقة الأول")); return; }
    sub.disabled = true; fill(sub, h("option", { value: "" }, "بحمّل المواد…"));
    try {
      const rows = await rest(`study_subjects?faculty=eq.${encodeURIComponent(f)}&year=eq.${y}&select=id,name&order=name`);
      if (faculty() !== f || yr.value !== y) return;
      fill(sub, h("option", { value: "" }, rows.length ? "اختار المادة" : "مفيش مواد لسه — ضيف أول مادة"), rows.map((r) => h("option", { value: r.id }, r.name)), h("option", { value: "__new" }, "＋ مادة جديدة…"));
      sub.disabled = false;
    } catch { fill(sub, h("option", { value: "" }, "تعذّر التحميل")); fill(msg, h("div", { class: "err" }, ERR.net)); }
  }
  const upd = () => { newName.style.display = sub.value === "__new" ? "block" : "none"; go.disabled = !(sub.value && (sub.value !== "__new" || newName.value.trim().length >= 2)); };
  fac.addEventListener("change", () => { facOther.style.display = fac.value === "__other" ? "block" : "none"; loadSubjects(); });
  facOther.addEventListener("change", loadSubjects);
  yr.addEventListener("change", loadSubjects);
  sub.addEventListener("change", upd);
  newName.addEventListener("input", upd);
  go.addEventListener("click", async () => {
    const f = faculty(), y = Number(yr.value);
    store.set("zk_sel", { fac: fac.value, other: facOther.value, yr: yr.value });
    if (sub.value !== "__new") { location.hash = "#/s/" + sub.value; return; }
    go.disabled = true; fill(msg);
    const name = newName.value.trim();
    try {
      const [row] = await rest("study_subjects", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ faculty: f, year: y, name }) });
      location.hash = "#/s/" + row.id;
    } catch (e) {
      if (e.status === 409) { // موجودة قبل كده
        const rows = await rest(`study_subjects?faculty=eq.${encodeURIComponent(f)}&year=eq.${y}&name=eq.${encodeURIComponent(name)}&select=id`).catch(() => []);
        if (rows[0]) { location.hash = "#/s/" + rows[0].id; return; }
      }
      fill(msg, h("div", { class: "err" }, "معرفتش أضيف المادة. جرّب تاني.")); go.disabled = false;
    }
  });

  fill(app, 
    h("h1", {}, "كل مذاكرتك في مكان واحد"),
    h("p", { class: "lead" }, "اختار كليتك وفرقتك ومادتك، وهتلاقي المنهج والملفات اللي اترفعت. ارفع المنهج واطلع منه ملخص وبطاقات وامتحان وخريطة ذهنية."),
    h("div", { class: "card" }, h("label", { for: "fac" }, "الكلية / المعهد"), fac, facOther, h("label", { for: "yr" }, "الفرقة"), yr, h("label", { for: "sub" }, "المادة"), sub, newName, go, msg));
  if (last.fac) { fac.value = last.fac; if (last.fac === "__other") { facOther.style.display = "block"; facOther.value = last.other || ""; } }
  if (last.yr) yr.value = last.yr;
  if (fac.value && yr.value) loadSubjects();
}

// ---------- استخراج النص من الملفات ----------
const loaded = {};
function loadScript(src) {
  return loaded[src] || (loaded[src] = new Promise((res, rej) => { const s = h("script", { src, crossorigin: "anonymous" }); s.onload = res; s.onerror = () => rej(new Error("script")); document.head.append(s); }));
}
async function extractText(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (["txt", "md", "csv"].includes(ext)) return file.text();
  if (ext === "pdf") {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const out = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pg = await (await pdf.getPage(i)).getTextContent();
      out.push(pg.items.map((x) => x.str).join(" "));
    }
    return out.join("\n\n");
  }
  if (ext === "docx") {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js");
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  throw new Error("type");
}

// ---------- تخمين رقم الجزء ونوعه من الاسم وأول النص (المستخدم يقدر يعدّل) ----------
const ORD = ["(?:ال)?(?:[أا]ول[ىي]?)", "(?:ال)?(?:ثاني|تاني|ثانية|تانية)", "(?:ال)?(?:ثالث|تالت)ة?", "(?:ال)?رابعة?", "(?:ال)?خامسة?", "(?:ال)?سادسة?", "(?:ال)?سابعة?", "(?:ال)?(?:ثامن|تامن)ة?", "(?:ال)?تاسعة?", "(?:ال)?عاشرة?"];
const UNIT = "(الفصل|الباب|الوحدة|المحاضرة|الجزء|فصل|باب|وحدة|محاضرة|جزء|chapter|lecture|unit|part|ch|lec)";
function guessPart(name, text) {
  for (const src of [name, text.slice(0, 600)]) {
    const t = src.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/[_\-–:()]+/g, " ");
    let m = t.match(new RegExp("(?<![\\p{L}])" + UNIT + "\\s*(?:رقم\\s*)?(\\d{1,3})(?!\\d)", "iu"));
    if (m) return { no: Number(m[2]), label: m[1] + " " + m[2] };
    for (let i = ORD.length - 1; i >= 0; i--) {
      m = t.match(new RegExp("(?<![\\p{L}])" + UNIT + "\\s+" + ORD[i] + "(?![\\p{L}])", "iu"));
      if (m) return { no: i + 1, label: m[0].trim() };
    }
  }
  return null;
}
function guessKind(name, text) {
  const t = name + " " + text.slice(0, 400);
  if (/امتحان|[أا]جب عن|الزمن\s*:|exam/i.test(t)) return "exam";
  if (/ملخص|تلخيص|summary/i.test(t)) return "summary";
  return "syllabus";
}
const byPart = (a, b) => (a.part_no ?? 1000) - (b.part_no ?? 1000) || String(a.created_at).localeCompare(String(b.created_at));

// ---------- صفحة المادة ----------
async function subjectView(id) {
  const app = $("#app");
  fill(app, h("div", { class: "spin" }, h("i"), "بفتح المادة…"));
  let subject, files;
  try {
    [subject] = await rest(`study_subjects?id=eq.${encodeURIComponent(id)}&select=id,faculty,year,name`);
    if (!subject) throw new Error("nf");
    files = (await rest(`study_files?subject_id=eq.${encodeURIComponent(id)}&select=id,name,kind,chars,created_at,part_no,part_label`)).sort(byPart);
  } catch {
    fill(app, h("a", { class: "back", href: "#/" }, "→ رجوع"), h("div", { class: "err" }, "المادة مش موجودة أو في مشكلة اتصال."));
    return;
  }
  const S = { files, sel: new Set(files.map((f) => f.id)), content: new Map(), busy: false, tab: "summary", res: {} };
  document.title = subject.name + " — ذاكر";

  const listBox = h("div", { class: "card" });
  const resBox = h("div");
  const bAll = h("button", { class: "btn pri block" }, "طلّع الملخص + البطاقات + الامتحان + الخريطة");
  const bPanic = h("button", { class: "btn fire" }, "🔥 زنقة ليلة الامتحان", h("small", {}, "أهم النقاط بس"));
  const bPlan = h("button", { class: "btn cal" }, "📅 قبل الامتحان بـ٣ أيام", h("small", {}, "خطة مراجعة"));

  function drawList() {
    fill(listBox, 
      h("div", { class: "sheet-h" }, h("h2", { style: "margin:0" }, "ملفات المادة (" + nf(S.files.length) + ")"), h("button", { class: "btn sm", onclick: openUpload }, "＋ ارفع")),
      S.files.length
        ? h("ul", { class: "files" }, S.files.map((f) => {
          const cb = h("input", { type: "checkbox", checked: S.sel.has(f.id), "aria-label": "استخدم " + f.name });
          cb.addEventListener("change", () => { cb.checked ? S.sel.add(f.id) : S.sel.delete(f.id); showCached(); });
          return h("li", { class: "file" }, cb, h("div", { class: "nm" }, (f.part_label ? f.part_label + " — " : f.part_no != null ? "جزء " + nf(f.part_no) + " — " : "") + f.name, h("div", { class: "meta" }, h("span", { class: "badge" + (f.kind === "exam" ? " exam" : "") }, KINDS[f.kind] || "أخرى"), " · " + nf(f.chars) + " حرف · " + new Date(f.created_at).toLocaleDateString("ar-EG", { day: "numeric", month: "short" }))));
        }))
        : h("div", { class: "empty" }, "لسه محدش رفع حاجة للمادة دي. كن أول واحد 👆"));
  }
  const selFiles = () => S.files.filter((f) => S.sel.has(f.id));
  const key = (task) => "zk_r_" + task + "_" + hash(selFiles().map((f) => f.id + ":" + f.chars).sort().join("|"));

  async function getContent() {
    const need = selFiles().filter((f) => !S.content.has(f.id));
    if (need.length) {
      const rows = await rest(`study_files?id=in.(${need.map((f) => f.id).join(",")})&select=id,content`);
      rows.forEach((r) => S.content.set(r.id, r.content));
    }
    return selFiles().map((f) => ({ name: (f.part_label ? f.part_label + " — " : "") + f.name, kind: f.kind, text: S.content.get(f.id) || "" }));
  }

  async function gen(task, fresh) {
    if (S.busy) return;
    const sel = selFiles();
    if (!sel.length) return show(task, { error: "اختار ملف واحد على الأقل." });
    if (task !== "panic" && sel.every((f) => f.kind === "exam")) return show(task, { error: "اختار ملف منهج أو ملخص (الامتحانات القديمة لوحدها مش كفاية)." });
    const k = key(task);
    if (!fresh) { const c = store.get(k); if (c) return show(task, c); }
    S.busy = true; [bAll, bPanic, bPlan].forEach((b) => (b.disabled = true));
    show(task, { loading: true });
    try {
      const files = await getContent();
      const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task: "study", action: task, files, model: store.get("zk_model", "") }) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) { show(task, { error: ERR[j.error] || ERR.net }); }
      else { store.set(k, j); show(task, j); }
    } catch { show(task, { error: ERR.net }); }
    S.busy = false; [bAll, bPanic, bPlan].forEach((b) => (b.disabled = false));
  }
  function showCached() { const c = store.get(key("all")); S.res.all = c || null; if (S.shown === "all" || !S.shown) { c ? show("all", c) : fill(resBox); } }

  function show(task, j) {
    if (task === "all") S.shown = "all";
    const body = j.loading ? h("div", { class: "spin" }, h("i"), "بقرا ملفاتك وبطلّع… ممكن ياخد لحد دقيقة")
      : j.error ? h("div", { class: "err" }, j.error, h("div", { style: "margin-top:8px" }, h("button", { class: "btn sm", onclick: () => gen(task, true) }, "إعادة المحاولة")))
      : null;
    if (task === "all") { S.res.all = j.data ? j : null; fill(resBox, body || renderAll(j)); return; }
    const close = openSheet(task === "panic" ? "🔥 زنقة ليلة الامتحان" : "📅 خطة ٣ أيام", body || (task === "panic" ? renderPanic(j) : renderPlan(j)));
    if (!j.loading && !j.error) return;
    S.sheetClose = close;
  }

  function metaNotes(j) {
    const n = [];
    if (j.truncated) n.push(h("div", { class: "note" }, "المنهج أطول من الحد المسموح (٦٠ ألف حرف) فالتوليد اشتغل على أول جزء من كل ملف."));
    if (j.dropped > 0) n.push(h("div", { class: "note" }, "اتشال " + nf(j.dropped) + " عنصر ملقيناش له سند في ملفاتك — عشان منألفش حاجة."));
    n.push(h("div", { class: "meta-line" }, "اتولّد بـ " + (PROV[j.via] || j.via || "—") + (j.model ? " · " + j.model : "")));
    return n;
  }
  const src = (q) => h("details", { class: "src" }, h("summary", {}, "📎 من الملف"), h("blockquote", {}, q));

  function renderAll(j) {
    const d = j.data;
    if (j.empty) return h("div", { class: "note" }, "الملفات دي مش كفاية أطلّع منها حاجة بسند. جرّب ملف فيه نص أكتر.", metaNotes(j));
    const tabs = [["summary", "ملخص", d.summary.length], ["cards", "بطاقات", d.cards.length], ["quiz", "امتحان قصير", d.quiz.length], ["map", "خريطة ذهنية", d.map ? d.map.b.length : 0]];
    const wrap = h("div"), view = h("div", { class: "card" });
    const bar = h("div", { class: "tabs", role: "tablist" });
    const draw = () => {
      fill(bar, tabs.map(([k, t, n]) => h("button", { class: "tab", role: "tab", "aria-selected": String(S.tab === k), onclick: () => { S.tab = k; draw(); } }, t + (n ? " (" + nf(n) + ")" : ""))));
      const r = { summary: () => renderSummary(d.summary), cards: () => cardsView(d.cards), quiz: () => quizView(d.quiz), map: () => renderMap(d.map) }[S.tab]();
      fill(view, r);
    };
    draw();
    fill(wrap, bar, view, metaNotes(j), h("button", { class: "btn sm", onclick: () => gen("all", true) }, "↻ إعادة التوليد"));
    return wrap;
  }
  const none = (t) => h("div", { class: "empty" }, t);
  function renderSummary(list) {
    if (!list.length) return none("مفيش مادة كفاية للملخص.");
    return list.map((x) => h("div", { class: "item" }, x.t ? h("div", { class: "t" }, x.t) : null, h("div", {}, x.p), src(x.q)));
  }
  function cardsView(cards) {
    if (!cards.length) return none("مفيش مادة كفاية للبطاقات.");
    const root = h("div");
    let deck = cards, i = 0, back = false, again = [], known = 0;
    const draw = () => {
      if (i >= deck.length) {
        fill(root, h("div", { class: "score" }, h("b", {}, nf(known) + " / " + nf(cards.length)), "اتقنت", again.length ? " — وفاضل " + nf(again.length) + " للمراجعة" : " 🎉"),
          again.length ? h("button", { class: "btn pri block", onclick: () => { deck = again; again = []; i = 0; back = false; draw(); } }, "راجع اللي فاضل (" + nf(again.length) + ")") : null,
          h("button", { class: "btn block", style: "margin-top:8px", onclick: () => { deck = cards; again = []; i = 0; known = 0; back = false; draw(); } }, "ابدأ من الأول"));
        return;
      }
      const c = deck[i];
      fill(root, h("div", { class: "prog" }, h("span", {}, nf(i + 1) + " / " + nf(deck.length)), h("span", {}, "اتقنت: " + nf(known))),
        h("button", { class: "flash" + (back ? " back" : ""), onclick: () => { back = !back; draw(); } }, h("small", {}, back ? "الإجابة" : "السؤال — اضغط عشان تقلب"), h("div", {}, back ? c.b : c.f)),
        back ? [src(c.q), h("div", { class: "row", style: "margin-top:12px" },
          h("button", { class: "btn", onclick: () => { again.push(c); i++; back = false; draw(); } }, "↻ راجعها تاني"),
          h("button", { class: "btn pri", onclick: () => { known++; i++; back = false; draw(); } }, "✓ عارفها"))] : null);
    };
    draw();
    return root;
  }
  function quizView(qs) {
    if (!qs.length) return none("مفيش مادة كفاية للامتحان.");
    const root = h("div");
    let i = 0, score = 0, order = [], done = false;
    const prep = () => { order = shuffle(qs[i].o.map((t, ix) => ({ t, ok: ix === qs[i].a }))); done = false; };
    prep();
    const draw = () => {
      if (i >= qs.length) {
        fill(root, h("div", { class: "score" }, h("b", {}, nf(score) + " / " + nf(qs.length)), score === qs.length ? "ممتاز! 🎉" : "كمّل مراجعة وجرّب تاني"),
          h("button", { class: "btn pri block", onclick: () => { i = 0; score = 0; prep(); draw(); } }, "أعيد الامتحان"));
        return;
      }
      const q = qs[i];
      const box = h("div");
      order.forEach((o) => {
        const b = h("button", { class: "opt" }, o.t);
        b.addEventListener("click", () => {
          if (done) return; done = true; if (o.ok) score++;
          [...box.querySelectorAll(".opt")].forEach((x, ix) => { x.disabled = true; if (order[ix].ok) x.classList.add("right"); });
          if (!o.ok) b.classList.add("wrong");
          box.after(h("div", { class: o.ok ? "ok-note" : "err" }, (o.ok ? "صح ✓ " : "غلط ✗ ") + (q.e || "")), src(q.q), h("button", { class: "btn pri block", style: "margin-top:12px", onclick: () => { i++; if (i < qs.length) prep(); draw(); } }, i + 1 < qs.length ? "السؤال اللي بعده" : "شوف النتيجة"));
        });
        box.append(b);
      });
      fill(root, h("div", { class: "prog" }, h("span", {}, "سؤال " + nf(i + 1) + " من " + nf(qs.length)), h("span", {}, "النتيجة: " + nf(score))), h("h3", { style: "margin-bottom:6px" }, q.s), box);
    };
    draw();
    return root;
  }
  const COLORS = ["#4f46e5", "#0d9488", "#d97706", "#db2777", "#2563eb", "#7c3aed", "#059669"];
  function renderMap(m) {
    if (!m) return none("مفيش مادة كفاية للخريطة الذهنية.");
    return h("div", {}, m.c ? h("div", { class: "mm-c" }, m.c) : null, m.b.map((b, i) =>
      h("details", { class: "br", style: "--c:" + COLORS[i % COLORS.length], open: i < 2 }, h("summary", {}, b.t),
        b.k.length ? h("ul", {}, b.k.map((k) => h("li", {}, k))) : null, h("div", { class: "src" }, src(b.q)))));
  }

  function copyBtn(text) {
    const b = h("button", { class: "btn sm", style: "margin-top:10px" }, "نسخ النص");
    b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(text); b.textContent = "اتنسخ ✓"; } catch { b.textContent = "مقدرتش أنسخ"; } });
    return b;
  }
  function renderPanic(j) {
    const d = j.data;
    if (j.empty) return h("div", { class: "note" }, "الملفات دي مش كفاية أطلّع منها نقاط بسند.", metaNotes(j));
    const txt = ["🔥 زنقة ليلة الامتحان — " + subject.name, ...d.points.map((p, i) => (i + 1) + ". " + p.t), ...(d.exam_q.length ? ["", "أسئلة جت في الامتحانات القديمة:", ...d.exam_q.map((q) => "• " + q.s + " (جه في " + q.times + " امتحان)")] : [])].join("\n");
    return h("div", {},
      h("h3", { style: "margin-bottom:6px" }, "أهم النقاط"),
      d.points.length ? d.points.map((p, i) => h("div", { class: "item" }, h("span", { class: "num" }, nf(i + 1)), p.t, p.w ? h("span", { class: "tag" }, p.w) : null, src(p.q))) : none("مفيش نقاط."),
      h("h3", { style: "margin:16px 0 6px" }, "أكتر الأسئلة اللي بتيجي"),
      !d.hasExam ? h("div", { class: "note" }, "مفيش امتحانات قديمة مرفوعة للمادة دي (أو مش متعلّم عليها). ارفع امتحانات سابقة بنوع «امتحان قديم» وأطلّع لك الأسئلة المتكررة.")
        : d.exam_q.length ? [h("div", { class: "meta-line", style: "margin:0 0 6px" }, "التكرار محسوب من الامتحانات المرفوعة بس (" + nf(d.examFiles) + " ملف) وبنفس الصياغة تقريبا."), d.exam_q.map((q) => h("div", { class: "item" }, q.s, h("span", { class: "tag" }, "جه في " + nf(q.times) + (q.times === 1 ? " امتحان" : " امتحانات")), src(q.q)))]
          : none("مفيش أسئلة واضحة في الامتحانات المرفوعة."),
      copyBtn(txt), metaNotes(j));
  }
  function renderPlan(j) {
    if (j.empty) return h("div", { class: "note" }, "الملفات دي مش كفاية أعمل منها خطة بسند.", metaNotes(j));
    return h("div", {}, j.data.days.map((d) => h("div", { class: "day" }, h("h3", {}, "اليوم " + nf(d.d) + (d.title ? " — " + d.title : "")),
      h("ul", {}, d.topics.map((t) => h("li", {}, t.t, src(t.q)))),
      h("div", { class: "todo" }, d.d < 3 ? "ذاكر المواضيع دي وراجع بطاقاتها." : "خلّص آخر الأجزاء، راجع اليومين اللي فاتوا وحل الامتحان القصير."))),
      copyBtn(j.data.days.map((d) => "اليوم " + d.d + (d.title ? " — " + d.title : "") + "\n" + d.topics.map((t) => "• " + t.t).join("\n")).join("\n\n")), metaNotes(j));
  }

  // ----- رفع -----
  function openUpload() {
    let mode = "file", file = null;
    const nameI = h("input", { type: "text", maxlength: "120", placeholder: "اسم الملف (مثلا: منهج الفصل الأول)" });
    const kindS = h("select", {}, Object.entries(KINDS).map(([k, v]) => h("option", { value: k }, v)));
    const fileI = h("input", { type: "file", multiple: true, accept: ".txt,.md,.pdf,.docx", style: "min-height:48px;width:100%" });
    const ta = h("textarea", { placeholder: "الصق نص المنهج هنا…" });
    const st = h("div");
    const save = h("button", { class: "btn pri block", style: "margin-top:14px" }, "حفظ وتوليد");
    const noI = h("input", { type: "number", min: "0", max: "999", inputmode: "numeric", placeholder: "بيتعرف تلقائي" });
    const labI = h("input", { type: "text", maxlength: "80", placeholder: "مثلا: الفصل الثالث" });
    let text0 = "", touched = false;
    kindS.addEventListener("change", () => { touched = true; });
    const detect = () => {
      const n = file && mode === "file" ? file.name : nameI.value, g = guessPart(n, text0);
      if (g) { if (!noI.value) noI.value = g.no; if (!labI.value) labI.value = g.label; }
      if (!touched) kindS.value = guessKind(n, text0);
    };
    const fileBox = h("div", {}, h("label", {}, "اختار ملف أو أكتر (PDF / Word / نص)"), fileI);
    const pasteBox = h("div", { style: "display:none" }, h("label", {}, "النص"), ta);
    const b1 = h("button", { "aria-pressed": "true" }, "ملف"), b2 = h("button", { "aria-pressed": "false" }, "لصق نص");
    const setMode = (m) => { mode = m; b1.setAttribute("aria-pressed", String(m === "file")); b2.setAttribute("aria-pressed", String(m === "paste")); fileBox.style.display = m === "file" ? "block" : "none"; pasteBox.style.display = m === "paste" ? "block" : "none"; };
    b1.onclick = () => setMode("file"); b2.onclick = () => setMode("paste");
    fileI.addEventListener("change", () => { file = fileI.files[0] || null; if (!file) return;
      if (fileI.files.length > 1) {
        nameI.value = ""; noI.value = ""; labI.value = "";
        fill(st, h("div", { class: "note" }, "اخترت " + nf(fileI.files.length) + " ملفات. الاسم ورقم الجزء وعنوانه هيتحددوا لكل ملف لوحده."));
        return;
      }
      fill(st);
      nameI.value = file.name.replace(/\.[^.]+$/, ""); noI.value = ""; labI.value = ""; text0 = "";
      const picked = file;
      extractText(picked).then((t) => { if (file === picked) { text0 = t; detect(); } }).catch(() => {});
    });
    ta.addEventListener("change", () => { text0 = ta.value; detect(); });
    const close = openSheet("رفع للمادة", h("div", {}, h("div", { class: "seg" }, b1, b2), fileBox, pasteBox, h("label", {}, "الاسم"), nameI, h("label", {}, "النوع"), kindS, h("label", {}, "رقم الجزء (للترتيب)"), noI, h("label", {}, "عنوان الجزء"), labI, st,
      h("div", { class: "meta-line" }, "الملف بيتشاف لكل طلبة المادة. بنحفظ النص المستخرج بس، مش الملف الأصلي."), save));
    save.addEventListener("click", async () => {
      fill(st); save.disabled = true;
      const many = mode === "file" ? [...fileI.files] : [];
      if (many.length > 1) {
        const failed = []; let ok = 0;
        for (let i = 0; i < many.length; i++) {
          const f = many[i];
          fill(st, h("div", { class: "spin" }, h("i"), "برفع " + nf(i + 1) + " من " + nf(many.length) + ": " + f.name));
          try {
            const text = (await extractText(f)).replace(/\u0000/g, "").trim().slice(0, MAX_UP);
            if (text.length < 100) throw new Error("مفيش نص مقروء");
            const name = f.name.replace(/\.[^.]+$/, "").slice(0, 120), g = guessPart(name, text);
            const [row] = await rest("study_files", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ subject_id: subject.id, name, kind: touched ? kindS.value : guessKind(name, text), content: text, part_no: g ? Math.min(999, g.no) : null, part_label: g ? g.label.slice(0, 80) : null }) });
            S.sel.add(row.id); S.content.set(row.id, text); ok++;
          } catch (e) { failed.push(f.name + (e.status === 409 ? " (مترفوع قبل كده)" : " (متقراش أو متحفظش)")); }
        }
        try { S.files = (await rest(`study_files?subject_id=eq.${encodeURIComponent(subject.id)}&select=id,name,kind,chars,created_at,part_no,part_label`)).sort(byPart); drawList(); } catch { /* الصفحة هتتحدث مع أول تحميل */ }
        fileI.value = ""; file = null; save.disabled = false;
        fill(st, h("div", { class: failed.length ? "err" : "ok-note" }, "اترفع " + nf(ok) + " من " + nf(many.length) + (failed.length ? " — فشل: " + failed.join("، ") : "")));
        return;
      }
      try {
        let text = mode === "paste" ? ta.value : file ? await extractText(file) : "";
        text = text.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").trim();
        if (text.length < 100) throw new Error(file && mode === "file" ? "scan" : "short");
        let cut = false; if (text.length > MAX_UP) { text = text.slice(0, MAX_UP); cut = true; }
        if (!text0) { text0 = text; detect(); }
        const part_no = noI.value === "" ? null : Math.min(999, Math.max(0, Math.round(Number(noI.value))));
        const part_label = labI.value.trim() || null;
        const name = nameI.value.trim() || (file ? file.name : "نص ملصوق");
        const [row] = await rest("study_files", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ subject_id: subject.id, name, kind: kindS.value, content: text, part_no, part_label }) });
        S.files = (await rest(`study_files?subject_id=eq.${encodeURIComponent(subject.id)}&select=id,name,kind,chars,created_at,part_no,part_label`)).sort(byPart);
        S.sel.add(row.id); S.content.set(row.id, text); drawList(); close();
        if (cut) fill(resBox, h("div", { class: "note" }, "الملف كان أطول من ٣٠٠ ألف حرف فاتحفظ أول جزء بس."));
        if (kindS.value !== "exam") gen("all");
      } catch (e) {
        const m = e.status === 409 ? "الملف ده (بنفس المحتوى) مترفوع قبل كده." : e.message === "scan" ? "مفيش نص اتقرى من الملف — غالبا صور مسكانة. الصق النص بدل الرفع." : e.message === "short" ? "النص قصير أوي (أقل من ١٠٠ حرف)." : e.message === "type" ? "النوع ده مش مدعوم. استخدم PDF أو Word أو نص." : e.message === "script" ? "مقدرتش أحمّل قارئ الملفات. جرّب لصق النص." : "حصلت مشكلة في الحفظ. جرّب تاني.";
        fill(st, h("div", { class: "err" }, m)); save.disabled = false;
      }
    });
  }

  bAll.addEventListener("click", () => gen("all"));
  bPanic.addEventListener("click", () => gen("panic"));
  bPlan.addEventListener("click", () => gen("plan3"));
  fill(app, h("a", { class: "back", href: "#/" }, "→ تغيير المادة"), h("h1", {}, subject.name), h("p", { class: "crumbs" }, subject.faculty + " · الفرقة " + (YEARS[subject.year - 1] || subject.year)),
    listBox, h("div", { class: "cta" }, bAll, h("div", { class: "two" }, bPanic, bPlan)), resBox);
  drawList(); showCached();
}

function route() {
  const m = location.hash.match(/^#\/s\/([0-9a-f-]{36})$/i);
  document.title = "ذاكر — مذاكرة الكلية في مكان واحد";
  $("#sheet-root").replaceChildren();
  window.scrollTo(0, 0);
  m ? subjectView(m[1]) : homeView();
}
window.addEventListener("hashchange", route);
route();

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
  auth: "سجّل دخول بحسابك الأول وبعدين جرّب تاني.",
  limit: "خلّصت حصتك النهارده من الخدمة دي. جرّب بكرة.",
  gate: "الخدمة مش متاحة لحظيًا. جرّب تاني بعد شوية.",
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
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ }
    const t = session(); if (t && k.startsWith("zk_") && k !== "zk_auth") rpc("zk_save", { p_token: t.token, p_k: k, p_v: v }).catch(() => {});
  },
};
const fill = (el, ...kids) => { el.replaceChildren(...kids.flat(2).filter((k) => k != null && k !== false)); return el; };
const nf = (n) => Number(n).toLocaleString("ar-EG");
const hash = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return (x >>> 0).toString(36); };
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// هيدر التوكن للدوال المحمية بالحساب (study-gen و classify و ocr)
const zkHead = () => { const a = store.get("zk_auth", null); return { "Content-Type": "application/json", ...(a && a.token ? { "x-zk-token": a.token } : {}) }; };

async function rest(path, opt = {}) {
  const r = await fetch(SB + "/rest/v1/" + path, { ...opt, headers: { apikey: ANON, Authorization: "Bearer " + ANON, "Content-Type": "application/json", ...(store.get("zk_auth", null) ? { "x-zk-token": store.get("zk_auth", null).token } : {}), ...(opt.headers || {}) } });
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
  ownerPanel().then((p) => p && box.after(p));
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
  fill(app, h("div", { class: "spin" }, h("i"), "بحمّل…"));
  let me;
  try { me = await rpc("zk_profile", { p_token: session().token }); if (!me) throw new Error("s"); }
  catch { fill(app, h("div", { class: "err" }, ERR.net)); return; }
  if (!me.faculty) return profileView();
  // تصفح باقي الفرق حاليا لحساب المالك بس. لو الفحص فشل ما يظهرش
  const owner = !!(await rpc("zk_need_key", { p_token: session().token }).catch(() => null))?.owner;
  let year = me.year;
  const list = h("div"), add = h("div"), chips = h("div", { class: "years", role: "tablist" });
  // آخر مادة كان فيها، للرجوع بضغطة
  const last = store.get("zk_last", null);
  const resume = last && h("a", { class: "btn pri block resume", href: "#/s/" + last.id }, "▶ متابعة المذاكرة: " + last.name);
  const drawChips = () => {
    fill(chips, YEARS.map((y, i) => h("button", { class: "chip" + (i + 1 === me.year ? " mine" : ""), role: "tab", "aria-selected": String(i + 1 === year), onclick: () => { year = i + 1; drawChips(); load(); } }, y + (i + 1 === me.year ? " ★" : ""))));
    // الشريط بيتحرك لوحده لحد الفرقة المختارة
    requestAnimationFrame(() => chips.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  };
  // آخر نتيجة في اختبار الجاهزية لو موجودة
  const score = (id) => { const t = store.get("zk_ready_" + id, []).slice(-1)[0]; return t ? " · آخر اختبار " + nf(t.pct) + "٪" : ""; };
  const count = (n) => n === 0 ? "لسه مفيش ملفات" : n === 1 ? "ملف واحد" : n === 2 ? "ملفين" : n <= 10 ? nf(n) + " ملفات" : nf(n) + " ملف";
  function addForm(y) {
    const name = h("input", { type: "text", placeholder: "اسم المادة", maxlength: "80" }), msg = h("div");
    const go = h("button", { class: "btn pri block", style: "margin-top:8px", onclick: async () => {
      if (name.value.trim().length < 2) return fill(msg, h("div", { class: "err" }, "اكتب اسم المادة."));
      go.disabled = true;
      try {
        const [row] = await rest("study_subjects", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ faculty: me.faculty, year: y, name: name.value.trim() }) });
        location.hash = "#/s/" + row.id;
      } catch (e) { fill(msg, h("div", { class: "err" }, e.status === 409 ? "المادة دي موجودة بالفعل." : "معرفتش أضيف المادة.")); go.disabled = false; }
    } }, "＋ أضف المادة");
    const box = h("div", { class: "card", style: "display:none" }, name, go, msg);
    const open = () => { box.style.display = ""; toggle.style.display = "none"; name.focus(); };
    const toggle = h("button", { class: "btn block", onclick: open }, "＋ مادة جديدة");
    return { nodes: [toggle, box], open };
  }
  async function load() {
    const y = year;
    fill(list, h("div", { class: "spin" }, h("i"), "بحمّل المواد…")); fill(add);
    let rows, files = [];
    try {
      rows = await rest(`study_subjects?year=eq.${y}&select=id,name&order=name`);
      // عدد الملفات معلومة إضافية، لو فشلت الكروت تظهر من غيرها
      if (rows.length) files = await rest(`study_files?subject_id=in.(${rows.map((r) => r.id).join(",")})&select=subject_id`).catch(() => null);
    } catch { if (year === y) fill(list, h("div", { class: "err" }, ERR.net)); return; }
    if (year !== y) return;
    const form = y === me.year ? addForm(y) : null;
    fill(list, rows.length ? rows.map((r) => h("a", { class: "subject", href: "#/s/" + r.id },
      h("span", { class: "ico" }, "📘"),
      h("span", { class: "txt" }, h("b", {}, r.name), h("small", {}, (files ? count(files.filter((f) => f.subject_id === r.id).length) : "") + score(r.id))),
      h("span", { class: "go" }, "‹")))
      : h("div", { class: "empty" }, form ? h("div", {}, "ضيف أول مادة وارفع ملفاتها.", h("button", { class: "btn pri block", style: "margin-top:12px", onclick: () => form.open() }, "＋ ضيف أول مادة")) : "مفيش مواد في الفرقة دي لسه."));
    if (form) { fill(add, form.nodes); if (!rows.length) form.nodes[0].style.display = "none"; }
  }
  // الطالب بيشوف فرقته بس عشان ما يتشتتش، والمالك عنده رابط صغير لباقي الفرق
  chips.style.display = "none";
  const other = owner && h("button", { class: "linklike", onclick: () => {
    const show = chips.style.display === "none";
    chips.style.display = show ? "" : "none";
    other.textContent = show ? "رجوع لفرقتي" : "تصفّح مواد فرق تانية";
    if (show) drawChips(); else if (year !== me.year) { year = me.year; load(); }
  } }, "تصفّح مواد فرق تانية");
  fill(app, h("h1", {}, "موادك"), h("p", { class: "lead" }, me.faculty + " · الفرقة " + (YEARS[me.year - 1] || me.year)), resume, list, add, other, chips);
  load();
}
function profileView() {
  const fac = h("select", {}, h("option", { value: "" }, "اختار الكلية أو المعهد"), h("optgroup", { label: "الكليات" }, FACULTIES.map((f) => h("option", { value: f }, f))), h("optgroup", { label: "معاهد الكوثر" }, INSTITUTES.map((f) => h("option", { value: f }, f))), h("option", { value: "__other" }, "كلية أو معهد تاني…"));
  const other = h("input", { type: "text", maxlength: "60", placeholder: "اكتب الاسم بالكامل", style: "display:none;margin-top:8px" });
  const yr = h("select", {}, h("option", { value: "" }, "اختار الفرقة"), YEARS.map((y, i) => h("option", { value: String(i + 1) }, "الفرقة " + y)));
  const msg = h("div"); let sure = false;
  fac.addEventListener("change", () => { other.style.display = fac.value === "__other" ? "block" : "none"; sure = false; });
  const go = h("button", { class: "btn pri block", style: "margin-top:16px", onclick: async () => {
    const f = fac.value === "__other" ? other.value.trim() : fac.value;
    if (f.length < 2 || !yr.value) return fill(msg, h("div", { class: "err" }, "اختار الكلية والفرقة."));
    if (!sure) { sure = true; return fill(msg, h("div", { class: "note" }, "متأكد؟ " + f + " — الفرقة " + YEARS[yr.value - 1] + ". مش هتقدر تغيّرها بعد كده. دوس تاني للتأكيد.")); }
    try { await rpc("zk_profile", { p_token: session().token, p_faculty: f, p_year: Number(yr.value) }); homeView(); }
    catch { fill(msg, h("div", { class: "err" }, ERR.net)); }
  } }, "تأكيد");
  yr.addEventListener("change", () => { sure = false; });
  fill($("#app"), h("h1", {}, "بياناتك الدراسية"), h("div", { class: "card" }, fac, other, yr, msg, go));
}

// ---------- استخراج النص من الملفات ----------
const loaded = {};
function loadScript(src) {
  return loaded[src] || (loaded[src] = new Promise((res, rej) => { const s = h("script", { src, crossorigin: "anonymous" }); s.onload = res; s.onerror = () => rej(new Error("script")); document.head.append(s); }));
}
// نوع الملف من أول بايتات فيه (ملفات المرفقات ساعات بتيجي من غير امتداد)
async function fileType(file) {
  const b = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  if (b[0] === 0x50 && b[1] === 0x4b) return "docx";
  if ((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50)) return "img";
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  return ["txt", "md", "csv"].includes(ext) || file.type.startsWith("text/") ? "txt" : ext;
}
const MAX_PAGES = 60;
let ocrOwner = false; // السيرفر بيقول لو ده حساب المالك (من غير حد صفحات)
async function ocr(images) {
  const r = await fetch(SB + "/functions/v1/ocr", { method: "POST", headers: zkHead(), body: JSON.stringify({ images }) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.error === "rate" ? "طلبات كتير، استنى ١٠ دقايق" : j.error === "auth" ? ERR.auth : j.error === "limit" ? ERR.limit : j.error === "nokey" ? "مفيش مفتاح Gemini لقراءة الصور" : "قراءة الصور فشلت، جرّب تاني");
  ocrOwner = !!j.owner;
  return j.text;
}
function toJpeg(src, w, h0) {
  const k = Math.min(1, 1400 / Math.max(w, h0)), c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h0 * k);
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7).split(",")[1];
}
async function extractText(file, note = () => {}) {
  const ext = await fileType(file);
  if (ext === "img") { note("بقرا الصورة…"); const img = await createImageBitmap(file); return ocr([toJpeg(img, img.width, img.height)]); }
  if (ext === "txt") return file.text();
  if (ext === "pdf") {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const out = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pg = await (await pdf.getPage(i)).getTextContent();
      out.push(pg.items.map((x) => x.str).join(" "));
    }
    const plain = out.join("\n\n");
    if (plain.replace(/\s/g, "").length >= Math.max(100, pdf.numPages * 30)) return plain;
    // PDF مصوّر: نحوّل الصفحات لصور ونقراها ٤ صفحات في المرة
    // كل دفعة بتتحفظ على الموبايل، فلو وقفت ترفع نفس الملف وتكمّل من مكانك
    const ck = "ocrc:" + hash(file.name + "|" + file.size + "|" + file.lastModified);
    const done = store.get(ck, {}), texts = [];
    let n = Math.min(pdf.numPages, MAX_PAGES);
    for (let i = 1; i <= n; i += 4) {
      if (done[i] && i + 3 <= pdf.numPages) { texts.push(done[i].t); if (done[i].o) n = pdf.numPages; continue; }
      note("صفحات مصوّرة: بقرا " + nf(i) + " من " + nf(n) + "…");
      const imgs = [];
      for (let p = i; p < i + 4 && p <= n; p++) {
        const pg = await pdf.getPage(p), base = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: 1400 / Math.max(base.width, base.height) });
        const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
        imgs.push(toJpeg(c, c.width, c.height));
      }
      const t = await ocr(imgs);
      texts.push(t);
      if (ocrOwner) n = pdf.numPages; // المالك: الملف كله
      done[i] = { t, o: ocrOwner };
      store.set(ck, done);
    }
    if (pdf.numPages > n) note("اتقرا أول " + nf(n) + " صفحة بس. قسّم الملف وارفع الباقي.");
    return texts.join("\n\n");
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
  store.set("zk_last", { id: subject.id, name: subject.name });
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
  const counts = () => ({ summary: 10, cards: 10, quiz: 5, ...store.get("zk_counts", {}) });
  const key = (task) => { const c = counts(), extra = task === "all" && (c.summary !== 10 || c.cards !== 10 || c.quiz !== 5) ? "_" + [c.summary, c.cards, c.quiz].join("-") : ""; return "zk_r_" + task + "_" + hash(selFiles().map((f) => f.id + ":" + f.chars).sort().join("|")) + extra; };
  const picker = (k, label, list) => {
    const sel = h("select", {}, list.map((n) => h("option", { value: String(n) }, nf(n))));
    sel.value = String(counts()[k]);
    sel.addEventListener("change", () => { store.set("zk_counts", { ...counts(), [k]: Number(sel.value) }); showCached(); });
    return h("div", {}, h("label", {}, label), sel);
  };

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
      const r = await fetch(task === "all" ? SB + "/functions/v1/study-gen" : FN, { method: "POST", headers: task === "all" ? zkHead() : { "Content-Type": "application/json" }, body: JSON.stringify({ task: "study", action: task, files, model: store.get("zk_model", ""), counts: counts() }) });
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
          h("button", { class: "btn", onclick: () => { back = false; draw(); } }, "↻ راجعها تاني"),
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

  // ----- اختبار الجاهزية: من غير تصحيح أثناء الحل -----
  function readiness() {
    const box = h("div"), k = "zk_ready_" + subject.id, scope = hash(selFiles().map((f) => f.id).sort().join("|"));
    const tries = () => store.get(k, []).filter((t) => t.scope === scope);
    const qs = shuffle(S.res.all?.data?.quiz || []).slice(0, 20);
    const status = () => {
      const t = tries(), last = t.slice(-2);
      const ready = last.length === 2 && last.every((x) => x.pct >= 80) && last[0].set !== last[1].set && selFiles().length === S.files.length;
      return h("div", { class: ready ? "ok-note" : "note" }, ready ? "✅ انت جاهز للامتحان في الملفات المرفوعة" : "لسه: محتاج ٨٠٪ أو أكتر في اختبارين ورا بعض بأسئلة مختلفة، وكل ملفات المادة متعلّمة.",
        t.length ? h("div", {}, "آخر نتايجك: " + t.slice(-5).map((x) => nf(x.pct) + "٪").join("، ")) : null);
    };
    openSheet("🎯 اختبار الجاهزية", box);
    if (qs.length < 10) return fill(box, status(), h("div", { class: "note" }, "محتاج ١٠ أسئلة على الأقل: اختار ٢٠ سؤال ودوس «طلّع الملخص…» وبعدين ارجع هنا."));
    let i = 0; const wrong = [];
    const draw = () => {
      if (i >= qs.length) {
        const pct = Math.round(((qs.length - wrong.length) / qs.length) * 100);
        store.set(k, [...store.get(k, []), { at: Date.now(), scope, set: hash(qs.map((q) => q.s).sort().join("|")), pct, wrong: wrong.map((q) => q.s) }].slice(-20));
        return fill(box, h("div", { class: "score" }, h("b", {}, nf(pct) + "٪")), status(),
          wrong.length ? [h("h3", {}, "راجع دول"), wrong.map((q) => h("div", { class: "item" }, h("div", { class: "t" }, q.s), h("div", {}, "الصح: " + q.o[q.a]), h("div", { class: "meta-line" }, q.q)))] : null,
          h("div", { class: "meta-line" }, "للاختبار الجاي دوس «إعادة التوليد» عشان تجيلك أسئلة جديدة."));
      }
      const q = qs[i];
      fill(box, h("div", { class: "prog" }, h("span", {}, "سؤال " + nf(i + 1) + " من " + nf(qs.length))), h("h3", {}, q.s),
        shuffle(q.o.map((t, ix) => ({ t, ok: ix === q.a }))).map((o) => h("button", { class: "opt", onclick: () => { if (!o.ok) wrong.push(q); i++; draw(); } }, o.t)));
    };
    fill(box, status(), h("button", { class: "btn pri block", onclick: draw }, "ابدأ (" + nf(qs.length) + " سؤال)"));
  }

  // ----- رفع -----
  async function classify(filename, text) {
    const g = guessPart(filename, text);
    const local = { name: filename, kind: guessKind(filename, text), part_no: g ? g.no : null, part_label: g ? g.label : "", ai: false };
    try {
      const r = await fetch(SB + "/functions/v1/classify", { method: "POST", headers: zkHead(), body: JSON.stringify({ filename, text: text.slice(0, 3500) }), signal: AbortSignal.timeout(40000) });
      const j = await r.json();
      if (j.ok) return { name: j.name || filename, kind: j.kind, part_no: j.part_no ?? local.part_no, part_label: j.part_label || local.part_label, ai: true };
    } catch { /* نكمل بالتخمين المحلي */ }
    return local;
  }

  function openUpload() {
    let mode = "file", rows = [], run = 0, reading = false;
    const fileI = h("input", { type: "file", multiple: true, accept: ".txt,.md,.pdf,.docx,image/*", style: "min-height:48px;width:100%" });
    const ta = h("textarea", { placeholder: "الصق نص المنهج هنا…" });
    const list = h("div"), st = h("div");
    const save = h("button", { class: "btn pri block", style: "margin-top:14px" }, "حفظ وتوليد");

    const makeRow = (text, filename) => {
      const nameI = h("input", { type: "text", maxlength: "120", value: filename });
      const kindS = h("select", {}, Object.entries(KINDS).map(([k, v]) => h("option", { value: k }, v)));
      const noI = h("input", { type: "text", inputmode: "numeric", maxlength: "3" });
      const labI = h("input", { type: "text", maxlength: "80" });
      const info = h("div", { class: "meta-line" }, "🤖 بيقرا الملف ويملا البيانات…");
      const el = h("div", { class: "card" }, info, h("label", {}, "الاسم"), nameI, h("label", {}, "النوع"), kindS, h("label", {}, "رقم الجزء (للترتيب)"), noI, h("label", {}, "عنوان الجزء"), labI);
      const row = { text, filename, el, nameI, kindS, noI, labI, saved: false };
      const edited = new Set();
      [nameI, kindS, noI, labI].forEach((x) => x.addEventListener("input", () => edited.add(x)));
      row.fillAI = async () => {
        const r = await classify(filename, text);
        const set = (x, v) => { if (!edited.has(x)) x.value = v ?? ""; };
        set(nameI, r.name.slice(0, 120)); set(kindS, r.kind); set(noI, r.part_no); set(labI, r.part_label || r.name.slice(0, 80));
        info.textContent = (r.ai ? "✓ اتملا تلقائي" : "⚠ الذكاء مشغول، اتخمّن من النص") + " — راجع وعدّل لو حابب (" + filename + ")";
      };
      return row;
    };

    async function prepare(items) {
      const mine = ++run;
      reading = true; rows = []; save.disabled = true; fill(list); fill(st, h("div", { class: "spin" }, h("i"), "بقرا الملفات…"));
      const failed = [], jobs = [];
      for (const it of items) {
        try {
          const note = (m) => fill(st, h("div", { class: "spin" }, h("i"), it.name + " — " + m));
          const text = (await it.get(note)).replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, MAX_UP);
          if (mine !== run) return;
          if (text.length < 100) throw new Error("النص طلع قصير أوي");
          const row = makeRow(text, it.name.slice(0, 120));
          rows.push(row); list.append(row.el);
          jobs.push(row.fillAI());
        } catch (e) { failed.push(it.name + " (" + (e.message === "type" ? "نوع مش مدعوم" : e.message === "script" ? "قارئ الملفات مااتحملش" : e.message || "الملف تالف") + ")"); }
      }
      await Promise.all(jobs);
      if (mine !== run) return;
      // اللي مالوش رقم مكتوب ياخد الرقم اللي عليه الدور بترتيب الاختيار
      const used = new Set([...S.files.map((f) => f.part_no), ...rows.map((r) => (r.noI.value === "" ? null : Number(r.noI.value)))].filter((n) => n != null));
      let next = 1;
      for (const r of rows) {
        if (r.noI.value !== "") continue;
        while (used.has(next)) next++;
        r.noI.value = next; used.add(next);
        r.el.firstChild.textContent += " · رقم الجزء " + nf(next) + " مقترح (مش مكتوب في الملف)";
      }
      reading = false; save.disabled = false;
      fill(st, failed.length ? h("div", { class: "err" }, "مقدرتش أقرا: " + failed.join("، ")) : null);
    }
    const reset = () => { run++; reading = false; rows = []; fill(list); fill(st); save.disabled = false; };

    fileI.addEventListener("change", () => prepare([...fileI.files].map((f) => ({ name: f.name.replace(/\.[^.]+$/, ""), get: (note) => extractText(f, note) }))));
    ta.addEventListener("change", () => prepare([{ name: "نص ملصوق", get: async () => ta.value }]));

    const fileBox = h("div", {}, h("label", {}, "اختار ملف أو أكتر (PDF / Word / نص / صور صفحات)"), fileI);
    const pasteBox = h("div", { style: "display:none" }, h("label", {}, "النص"), ta);
    const b1 = h("button", { "aria-pressed": "true" }, "ملف"), b2 = h("button", { "aria-pressed": "false" }, "لصق نص");
    const setMode = (m) => { if (m === mode) return; mode = m; reset(); fileI.value = ""; ta.value = ""; b1.setAttribute("aria-pressed", String(m === "file")); b2.setAttribute("aria-pressed", String(m === "paste")); fileBox.style.display = m === "file" ? "block" : "none"; pasteBox.style.display = m === "paste" ? "block" : "none"; };
    b1.onclick = () => setMode("file"); b2.onclick = () => setMode("paste");
    const close = openSheet("رفع للمادة", h("div", {}, h("div", { class: "seg" }, b1, b2), fileBox, pasteBox, list, st,
      save));

    save.addEventListener("click", async () => {
      if (reading) return;
      const todo = rows.filter((r) => !r.saved);
      if (!todo.length) { fill(st, h("div", { class: "err" }, "اختار ملف أو الصق نص الأول.")); return; }
      save.disabled = true;
      const failed = []; let study = false;
      for (const r of todo) {
        try {
          const num = parseInt(r.noI.value.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660), 10);
          const part_no = Number.isNaN(num) ? null : Math.min(999, Math.max(0, num));
          const [row] = await rest("study_files", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ subject_id: subject.id, name: r.nameI.value.trim() || r.filename, kind: r.kindS.value, content: r.text, part_no, part_label: r.labI.value.trim() || null }) });
          r.saved = true; r.el.remove(); S.sel.add(row.id); S.content.set(row.id, r.text); if (r.kindS.value !== "exam") study = true;
        } catch (e) { failed.push(r.filename + (e.status === 409 ? " (مترفوع قبل كده)" : " (متحفظش)")); }
      }
      try { S.files = (await rest(`study_files?subject_id=eq.${encodeURIComponent(subject.id)}&select=id,name,kind,chars,created_at,part_no,part_label`)).sort(byPart); drawList(); } catch { /* هتتحدث مع أول تحميل */ }
      save.disabled = false;
      if (failed.length) fill(st, h("div", { class: "err" }, "فشل: " + failed.join("، ")));
      else { close(); if (study) gen("all"); }
    });
  }

  bAll.addEventListener("click", () => gen("all"));
  bPanic.addEventListener("click", () => gen("panic"));
  bPlan.addEventListener("click", () => gen("plan3"));
  fill(app, h("a", { class: "back", href: "#/" }, "→ تغيير المادة"), h("h1", {}, subject.name), h("p", { class: "crumbs" }, subject.faculty + " · الفرقة " + (YEARS[subject.year - 1] || subject.year)),
    listBox, h("div", { class: "card" }, h("h3", { style: "margin:0" }, "عايز قد إيه؟"), picker("summary", "نقاط الملخص", [6, 10, 20]), picker("cards", "البطاقات", [5, 10, 20, 30]), picker("quiz", "أسئلة الامتحان", [5, 10, 20])), h("div", { class: "cta" }, h("button", { class: "btn block", onclick: readiness }, "🎯 اختبار الجاهزية"), bAll, h("div", { class: "two" }, bPanic, bPlan)), resBox);
  drawList(); showCached();
}

// ---------- لوحة المالك: حسابات تجربة على مفاتيحنا ----------
async function ownerPanel() {
  const t = session(); if (!t) return null;
  const call = (action, user, pin) => rpc("zk_testers", { p_token: t.token, p_action: action, p_user: user || null, p_pin: pin || null });
  const first = await call("list").catch(() => null);
  if (!first || first.error) return null; // مش المالك
  const user = h("input", { type: "text", maxlength: "30" });
  const pin = h("input", { type: "text", inputmode: "numeric", maxlength: "12" });
  const msg = h("div"), list = h("div");
  const fail = (e) => fill(msg, h("div", { class: "err" }, { format: "الاسم ٣ حروف على الأقل، والرقم من ٦ لـ ١٢ رقم.", taken: "الاسم مستخدم.", notfound: "مفيش حساب بالاسم ده." }[e] || ERR.net));
  const draw = (names) => fill(list, names.map((n) => h("div", { class: "meta-line" }, n + " ", h("button", { class: "btn sm", onclick: () => run("remove", n) }, "إلغاء الاستثناء"))));
  async function run(action, u, p) {
    fill(msg);
    const r = await call(action, u, p).catch(() => null);
    if (!r || r.error) return fail(r && r.error);
    draw(r.list);
    if (action === "create") fill(msg, h("div", { class: "meta-line" }, "اتعمل. ابعتله الاسم: " + u + " والرقم: " + p));
  }
  draw(first.list);
  return h("div", { class: "card" }, h("h2", {}, "حسابات التجربة"),
    h("p", { class: "meta-line" }, "بتشتغل على مفاتيحك من غير خطوات الإعداد."),
    h("label", {}, "اسم المستخدم"), user, h("label", {}, "رقم سري (للحساب الجديد)"), pin,
    h("button", { class: "btn pri block", style: "margin-top:8px", onclick: () => run("create", user.value.trim(), pin.value.trim()) }, "اعمل حساب تجربة"),
    h("button", { class: "btn block", style: "margin-top:8px", onclick: () => run("add", user.value.trim()) }, "استثني حساب موجود"),
    msg, list);
}

// ---------- مفتاح الطالب ----------
let keyOk = null; // توكن الجلسة اللي اتأكدنا إنها مش محتاجة مفتاح
const keyApi = (body) => fetch(SB + "/functions/v1/zk-key", { method: "POST", headers: zkHead(), body: JSON.stringify(body) }).then((r) => r.json());
async function route() {
  const t = session();
  if (t && keyOk !== t.token) {
    // لو الفحص فشل (نت مثلا) ما نقفلش الموقع
    const st = await rpc("zk_need_key", { p_token: t.token }).catch(() => null);
    if (st && st.need) return keyView(async (keys) => {
      const r = await keyApi({ action: "save", keys, adult: true });
      if (!r.ok) return r.error;
      keyOk = session().token; route();
    });
    if (st) keyOk = t.token;
  }
  showRoute();
}
// خطوات المفاتيح: Gemini إجباري، والباقي احتياطي اختياري
const KEY_STEPS = [
  { id: "gemini", name: "Gemini", must: true, url: "https://aistudio.google.com/apikey", how: "المفتاح مجاني، ومش محتاج تضيف فيزا.", guide: [
    ["١. افتح الصفحة من الزرار اللي تحت وادخل بحساب جوجل. لو طلبت موافقة على الشروط وافق."],
    ["٢. دوس Create API key (إنشاء مفتاح)، ولو طلب اسم أو مشروع سيب المقترح وأكّد.", "guide/gemini-1.png"],
    ["٣. دوس علامة النسخ جنب المفتاح.", "guide/gemini-2.png"],
    ["٤. ارجع هنا، الصق المفتاح، ودوس «جرّب وكمّل». متبعتوش لحد."],
  ] },
  { id: "groq", name: "Groq", url: "https://console.groq.com/keys", how: "المفتاح مجاني، ومش محتاج تضيف فيزا.", guide: [
    ["١. افتح الصفحة من الزرار اللي تحت واعمل حساب أو ادخل (ممكن بحساب جوجل)."],
    ["٢. دوس Create API Key.", "guide/groq-1.png"],
    ["٣. اكتب أي اسم في Display Name (مثلا zaker)، وسيب No expiration، واستنى التحقق يخلص وأكّد.", "guide/groq-2.png"],
    ["٤. انسخ المفتاح فورًا، لأنه مش بيظهر تاني."],
    ["٥. ارجع هنا، الصق المفتاح، ودوس «جرّب وكمّل». متبعتوش لحد."],
  ] },
  { id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/settings/keys", how: "اعمل حساب، دوس Create Key، وانسخ المفتاح." },
];
const KEY_ERR = { format: "الصق المفتاح كامل.", bad_key: "المفتاح ده مش شغال، اعمل واحد جديد.", auth: "اخرج وادخل تاني.", age: "لازم تأكد سنك." };
function keyView(submit) {
  $("#sheet-root").replaceChildren();
  const keys = {};
  const next = (i) => {
    window.scrollTo(0, 0);
    const k = KEY_STEPS[i], msg = h("div");
    const fail = (e) => fill(msg, h("div", { class: "err" }, KEY_ERR[e] || ERR.net));
    const age = h("input", { type: "checkbox" });
    const inp = h("input", { type: "password", autocomplete: "off", style: "width:100%;box-sizing:border-box" });
    const go = h("button", { class: "btn pri block", style: "margin-top:12px" }, "جرّب وكمّل");
    const forward = async () => {
      if (i + 1 < KEY_STEPS.length) return next(i + 1);
      go.disabled = true;
      const e = await submit(keys).catch(() => "net");
      if (e) { go.disabled = false; fail(e); }
    };
    go.addEventListener("click", async () => {
      go.disabled = true; fill(msg);
      const v = inp.value.trim();
      const r = await keyApi({ action: "check", provider: k.id, key: v }).catch(() => ({}));
      go.disabled = false;
      if (!r.ok) return fail(r.error);
      keys[k.id] = v; forward();
    });
    const card = h("div", { class: "card" },
      h("p", {}, k.how),
      (k.guide || []).map(([text, img]) => h("div", {}, h("p", {}, text), img && h("img", { src: img, alt: text, style: "width:100%;border:1px solid #ddd;border-radius:12px" }))),
      // زرار صفحة المفتاح في مربع لوحده عشان يبان عن الخطوات
      h("div", { class: "keylink" },
        h("a", { class: "btn block", href: k.url, target: "_blank", rel: "noopener" }, "🔑 افتح صفحة المفتاح ↗")),
      h("label", {}, "الصق المفتاح هنا"), inp, msg, go,
      !k.must && h("button", { class: "btn block", style: "margin-top:8px", onclick: () => { delete keys[k.id]; forward(); } }, "تخطّي"));
    if (i === 0) {
      // الموافقة قبل أول مفتاح
      card.style.display = "none";
      const ok = h("div", { class: "card" },
        h("p", { class: "meta-line" }, "المفتاح كود مجاني بيشغّل الذكاء الاصطناعي من حسابك. بيتحفظ مشفّر، ونصوص ملفاتك بتروح للمزوّد تحت سياسته، والمجاني ممكن يستخدمها في التحسين."),
        h("label", {}, age, " سني ١٨ سنة أو أكتر وموافق على شروط المزوّدين"));
      age.addEventListener("change", () => { card.style.display = age.checked ? "" : "none"; });
      fill($("#app"), h("h1", {}, "جهّز حسابك"), h("p", { class: "lead" }, "الموقع للي سنهم ١٨ أو أكتر. خطوة ١ من ٣: " + k.name), ok, card);
    } else fill($("#app"), h("h1", {}, "مفتاح احتياطي"), h("p", { class: "lead" }, "خطوة " + (i + 1) + " من ٣: " + k.name + " (اختياري)"), card);
  };
  next(0);
}
function showRoute() {
  const m = location.hash.match(/^#\/s\/([0-9a-f-]{36})$/i);
  document.title = "ذاكر — مذاكرة الكلية في مكان واحد";
  $("#sheet-root").replaceChildren();
  window.scrollTo(0, 0);
  m ? subjectView(m[1]) : homeView();
}
// ---------- الحساب ----------
const session = () => store.get("zk_auth", null);
const rpc = (fn, args) => rest("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });
function wipeLocal() { try { Object.keys(localStorage).filter((k) => k.startsWith("zk_")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } }
// بيانات الحساب من السيرفر هي المرجع على أي جهاز
async function pull(token) {
  const data = await rpc("zk_load", { p_token: token });
  if (data === null) return false;
  try { for (const k in data) localStorage.setItem(k, JSON.stringify(data[k])); } catch { /* ignore */ }
  return true;
}
function authView() {
  let isNew = false;
  const user = h("input", { type: "text", maxlength: "30", autocomplete: "username" });
  const pin = h("input", { type: "password", inputmode: "numeric", maxlength: "12", autocomplete: "current-password" });
  const msg = h("div"), go = h("button", { class: "btn pri block", style: "margin-top:16px" });
  const note = h("div", { class: "meta-line" }, "ملفات المنهج اللي بترفعها بتفيد زمايلك في نفس المادة. واحفظ الرقم السري لأنه مش بيترجع.");
  const b1 = h("button", {}, "دخول"), b2 = h("button", {}, "حساب جديد");
  const mode = (n) => { isNew = n; b1.setAttribute("aria-pressed", String(!n)); b2.setAttribute("aria-pressed", String(n)); go.textContent = n ? "اعمل الحساب" : "ادخل"; note.style.display = n ? "block" : "none"; fill(msg); };
  b1.onclick = () => mode(false); b2.onclick = () => mode(true);
  let studentKeys = null;
  go.addEventListener("click", async () => {
    go.disabled = true; fill(msg);
    if (isNew && !studentKeys) {
      const m = await keyApi({ action: "mode" }).catch(() => null);
      if (m && m.signup) return startKeys();
    }
    const p = pin.value.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660);
    try {
      const r = await rpc("zk_auth", { p_user: user.value, p_pin: p, p_new: isNew });
      if (r.error) fill(msg, h("div", { class: "err" }, { format: "الاسم من ٣ حروف على الأقل، والرقم السري من ٦ لـ ١٢ رقم.", taken: "الاسم ده مستخدم، اختار غيره.", wrong: "الاسم أو الرقم السري غلط.", locked: "محاولات غلط كتير. جرّب بعد ربع ساعة." }[r.error] || ERR.net));
      else { wipeLocal(); localStorage.setItem("zk_auth", JSON.stringify(r)); await pull(r.token); if (studentKeys) await keyApi({ action: "save", keys: studentKeys, adult: true }).catch(() => {}); showUser(); route(); return; }
    } catch { fill(msg, h("div", { class: "err" }, ERR.net)); }
    go.disabled = false;
  });
  const page = [h("h1", {}, "أهلا بيك في ذاكر"), h("p", { class: "lead" }, "اعمل حساب عشان مذاكرتك تفضل محفوظة."),
    h("div", { class: "card" }, h("div", { class: "seg" }, b1, b2), h("label", {}, "اسم المستخدم"), user, h("label", {}, "الرقم السري (أرقام بس)"), pin, note, msg, go)];
  // علامة إن الطالب في نص خطوات المفاتيح (من غير أي مفتاح)، عشان الريفريش ما يرجعوش للدخول
  function startKeys() {
    try { sessionStorage.setItem("zk_signup", "1"); } catch { /* ignore */ }
    keyView(async (keys) => {
      studentKeys = keys; go.disabled = false;
      try { sessionStorage.removeItem("zk_signup"); } catch { /* ignore */ }
      fill($("#app"), ...page);
    });
  }
  fill($("#app"), ...page);
  mode(false);
  let resume = false;
  try { resume = sessionStorage.getItem("zk_signup") === "1"; } catch { /* ignore */ }
  if (resume) { mode(true); startKeys(); }
}
// لينك الضيوف: #g/<كود>. الكود هو اسم حساب مشترك مش مكتوب في الريبو، وكلمة السر بتتأكد على السيرفر
const guestCode = () => (location.hash.match(/^#\/g\/(g-[0-9a-z]{8,28})$/i) || [])[1];
function guestView(code) {
  $("#sheet-root").replaceChildren();
  const pin = h("input", { type: "password", inputmode: "numeric", maxlength: "12", autocomplete: "off" });
  const msg = h("div"), go = h("button", { class: "btn pri block", style: "margin-top:16px" }, "ادخل");
  go.addEventListener("click", async () => {
    go.disabled = true; fill(msg);
    const p = pin.value.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660);
    try {
      const r = await rpc("zk_auth", { p_user: code, p_pin: p, p_new: false });
      if (r.error) fill(msg, h("div", { class: "err" }, { format: "كلمة السر غلط.", wrong: "كلمة السر غلط.", locked: "محاولات غلط كتير. جرّب بعد ربع ساعة." }[r.error] || ERR.net));
      else { wipeLocal(); localStorage.setItem("zk_auth", JSON.stringify(r)); await pull(r.token); showUser(); location.hash = "#/"; return; }
    } catch { fill(msg, h("div", { class: "err" }, ERR.net)); }
    go.disabled = false;
  });
  fill($("#app"), h("h1", {}, "أهلا بيك في ذاكر"), h("p", { class: "lead" }, "اكتب كلمة السر عشان تدخل."),
    h("div", { class: "card" }, h("label", {}, "كلمة السر"), pin, msg, go));
}
const entry = () => (session() ? route() : guestCode() ? guestView(guestCode()) : authView());
function showUser() {
  $("#logout")?.remove();
  const t = session(); if (!t) return;
  $("#gear").before(h("button", { id: "logout", class: "btn sm", style: "margin-inline-start:auto", onclick: async () => {
    await rpc("zk_logout", { p_token: t.token }).catch(() => {}); wipeLocal(); showUser(); location.hash = "#/"; route();
  } }, (t.username.startsWith("g-") ? "ضيف" : t.username) + " · خروج"));
}
window.addEventListener("hashchange", entry);
(async () => {
  const t = session();
  if (t && !(await pull(t.token).catch(() => true))) wipeLocal();
  showUser();
  entry();
})();

(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const FIELDS = ["company", "teacher", "student", "date", "time", "duration", "material", "notes"];
  const STORE = "eslFeedback.v1";
  const editor = $("editor");
  let lastGenerated = ""; // editor HTML exactly as the AI produced it

  /* ---------- tabs ---------- */
  function showTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
    if (name === "download") renderPreview();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
  $("toDownload").addEventListener("click", () => showTab("download"));

  /* ---------- day / night mode ---------- */
  const themeBtn = $("themeBtn");
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    themeBtn.textContent = t === "night" ? "Day mode" : "Night mode";
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "night" ? "#050816" : "#c2255c");
  }
  applyTheme(document.documentElement.getAttribute("data-theme") || "day");
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "night" ? "day" : "night";
    applyTheme(next);
    try { localStorage.setItem("eslTheme", next); } catch (e) {}
  });

  /* ---------- autosave ---------- */
  function save() {
    const data = { html: editor.innerHTML, last: lastGenerated };
    FIELDS.forEach((f) => (data[f] = $(f).value));
    try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) {}
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || "null");
      if (!d) return;
      FIELDS.forEach((f) => { if (d[f] != null) $(f).value = d[f]; });
      editor.innerHTML = d.html || "";
      lastGenerated = d.last || "";
    } catch (e) {}
  }
  FIELDS.forEach((f) => $(f).addEventListener("input", save));
  editor.addEventListener("input", save);
  load();

  /* ---------- helpers ---------- */
  function setStatus(id, msg, kind) {
    const el = $(id);
    el.textContent = msg || "";
    el.className = "status" + (kind ? " " + kind : "");
  }
  const hasFeedback = () => editor.innerText.trim().length > 0;
  const isDirty = () => hasFeedback() && editor.innerHTML !== lastGenerated;

  function fmtDate(v) {
    if (!v) return "";
    const [y, m, d] = v.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  }
  function fmtTime(v) {
    if (!v) return "";
    const [h, m] = v.split(":").map(Number);
    return (h % 12 || 12) + ":" + String(m).padStart(2, "0") + " " + (h >= 12 ? "PM" : "AM");
  }
  function details() {
    return [
      ["Student", $("student").value.trim()],
      ["Teacher", $("teacher").value.trim()],
      ["Class Date", fmtDate($("date").value)],
      ["Class Time", fmtTime($("time").value)],
      ["Duration", $("duration").value.trim()],
      ["Lesson Material", $("material").value.trim()],
    ].filter((r) => r[1]);
  }

  /* Keep only simple formatting tags from AI output */
  const KEEP = { P: "p", H3: "h3", H4: "h3", H1: "h3", H2: "h3", UL: "ul", OL: "ol", LI: "li", STRONG: "strong", B: "strong", EM: "em", I: "em", BR: "br" };
  function cleanInto(src, dest) {
    src.childNodes.forEach((n) => {
      if (n.nodeType === 3) { dest.appendChild(document.createTextNode(n.nodeValue)); return; }
      if (n.nodeType !== 1) return;
      const tag = KEEP[n.tagName];
      if (n.tagName === "SCRIPT" || n.tagName === "STYLE") return;
      if (!tag) { cleanInto(n, dest); return; } // unwrap unknown tags
      const el = document.createElement(tag);
      if (tag !== "br") cleanInto(n, el);
      dest.appendChild(el);
    });
  }
  function sanitize(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const box = document.createElement("div");
    cleanInto(doc.body, box);
    return box.innerHTML;
  }

  /* ---------- generate ---------- */
  async function generate() {
    const student = $("student").value.trim(), teacher = $("teacher").value.trim(), notes = $("notes").value.trim();
    if (!student || !teacher || !notes) {
      setStatus("genStatus", "Please fill in Student's Name, Teacher's Name, and the notes first.", "err");
      return false;
    }
    if (!window.WORKER_URL) {
      setStatus("genStatus", "The AI is not connected yet. Add your Worker address in config.js (see README).", "err");
      return false;
    }
    if (isDirty() && !confirm("You have edited the feedback. Generating a new one will replace your changes. Continue?")) return false;

    const btns = [$("generate"), $("regen")];
    btns.forEach((b) => (b.disabled = true));
    $("generate").textContent = "Generating...";
    setStatus("genStatus", "Writing your feedback. This takes a few seconds...");
    setStatus("fbStatus", "");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 90000);
    try {
      const res = await fetch(window.WORKER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctl.signal,
        body: JSON.stringify({
          company: $("company").value, teacher, student,
          date: fmtDate($("date").value), time: fmtTime($("time").value),
          duration: $("duration").value, material: $("material").value, notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.html) throw new Error(data.error || "Something went wrong (" + res.status + ")");
      editor.innerHTML = sanitize(data.html);
      lastGenerated = editor.innerHTML;
      save();
      setStatus("genStatus", "");
      showTab("feedback");
      setStatus("fbStatus", "Draft ready. Click anywhere in the page to edit it.", "ok");
      return true;
    } catch (e) {
      const msg = e.name === "AbortError" ? "It took too long. Please try again." : e.message;
      setStatus("genStatus", "Could not generate: " + msg, "err");
      setStatus("fbStatus", "Could not generate: " + msg, "err");
      return false;
    } finally {
      clearTimeout(timer);
      btns.forEach((b) => (b.disabled = false));
      $("generate").textContent = "Generate Feedback";
    }
  }
  $("generate").addEventListener("click", generate);
  $("regen").addEventListener("click", generate);

  /* ---------- toolbar / copy / clear ---------- */
  document.querySelectorAll(".toolbar button").forEach((b) => {
    b.addEventListener("mousedown", (e) => e.preventDefault()); // keep selection in editor
    b.addEventListener("click", () => { editor.focus(); document.execCommand(b.dataset.cmd); save(); });
  });

  $("copy").addEventListener("click", async () => {
    if (!hasFeedback()) return setStatus("fbStatus", "There is nothing to copy yet.", "err");
    const html = editor.innerHTML, text = editor.innerText;
    try {
      if (window.ClipboardItem && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        })]);
      } else { await navigator.clipboard.writeText(text); }
      setStatus("fbStatus", "Copied! You can paste it anywhere.", "ok");
    } catch (e) {
      const r = document.createRange(); r.selectNodeContents(editor);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      setStatus("fbStatus", "Text selected. Press Ctrl+C to copy.", "ok");
    }
  });

  $("clear").addEventListener("click", () => {
    if (!confirm("Clear everything and start a new report? This cannot be undone.")) return;
    FIELDS.forEach((f) => ($(f).value = ""));
    editor.innerHTML = "";
    lastGenerated = "";
    try { localStorage.removeItem(STORE); } catch (e) {}
    setStatus("genStatus", "Form cleared.", "ok");
    setStatus("fbStatus", "");
  });

  /* ---------- document (preview / print / pdf) ---------- */
  function buildDoc() {
    const wrap = document.createElement("div");
    wrap.style.cssText = "font-family:Georgia,'Times New Roman',serif;font-size:12pt;line-height:1.55;color:#111;padding:6px 4px;";
    const head = document.createElement("div");
    head.style.cssText = "font-family:Arial,sans-serif;font-size:10.5pt;border-bottom:2px solid #1f5fbf;padding-bottom:10px;margin-bottom:16px;";
    const co = $("company").value.trim();
    if (co) {
      const t = document.createElement("div");
      t.style.cssText = "font-size:17pt;font-weight:bold;color:#1f5fbf;margin-bottom:6px;";
      t.textContent = co; head.appendChild(t);
    }
    details().forEach(([k, v]) => {
      const row = document.createElement("div");
      const b = document.createElement("strong"); b.textContent = k + ": ";
      row.appendChild(b); row.appendChild(document.createTextNode(v)); head.appendChild(row);
    });
    wrap.appendChild(head);
    const body = document.createElement("div");
    body.innerHTML = editor.innerHTML;
    body.querySelectorAll("h3").forEach((h) => (h.style.cssText = "font-family:Arial,sans-serif;color:#1f5fbf;font-size:12.5pt;margin:16px 0 4px;"));
    body.querySelectorAll("p").forEach((p) => (p.style.margin = "6px 0"));
    wrap.appendChild(body);
    return wrap;
  }
  function renderPreview() {
    const pv = $("preview");
    pv.innerHTML = "";
    if (!hasFeedback()) { pv.textContent = "No feedback yet. Generate it first (Tab 1) or type it in Tab 2."; return; }
    pv.appendChild(buildDoc());
  }
  const safeName = () => {
    const s = ($("student").value.trim() || "Student").replace(/[^\w\-]+/g, "_");
    return "Feedback_" + s + ($("date").value ? "_" + $("date").value : "");
  };

  $("print").addEventListener("click", () => {
    if (!hasFeedback()) return setStatus("dlStatus", "Nothing to print yet.", "err");
    const pa = $("printArea"); pa.innerHTML = ""; pa.appendChild(buildDoc());
    window.print();
  });

  $("dlPdf").addEventListener("click", async () => {
    if (!hasFeedback()) return setStatus("dlStatus", "Nothing to download yet.", "err");
    if (!window.html2pdf) return setStatus("dlStatus", "PDF tool failed to load. Use Print and choose Save as PDF.", "err");
    setStatus("dlStatus", "Creating PDF...");
    const pa = $("printArea"); pa.innerHTML = ""; pa.appendChild(buildDoc());
    try {
      await html2pdf().set({
        margin: [14, 14, 14, 14],
        filename: safeName() + ".pdf",
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, scrollX: 0, scrollY: 0 },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: ["h3", "li"] },
      }).from(pa.firstChild).save();
      setStatus("dlStatus", "PDF downloaded.", "ok");
    } catch (e) {
      setStatus("dlStatus", "PDF failed. Use Print and choose Save as PDF instead.", "err");
    }
  });

  /* ---------- Word (.docx) ---------- */
  function toDocx() {
    const D = window.docx;
    const BLUE = "1F5FBF";
    const kids = [];
    let olCount = 0;

    const co = $("company").value.trim();
    if (co) kids.push(new D.Paragraph({ spacing: { after: 120 }, children: [new D.TextRun({ text: co, bold: true, size: 34, color: BLUE, font: "Calibri" })] }));
    const rows = details();
    rows.forEach(([k, v], i) => {
      const last = i === rows.length - 1;
      kids.push(new D.Paragraph({
        spacing: { after: last ? 200 : 40 },
        border: last ? { bottom: { style: D.BorderStyle.SINGLE, size: 12, color: BLUE, space: 8 } } : undefined,
        children: [new D.TextRun({ text: k + ": ", bold: true, font: "Calibri", size: 22 }), new D.TextRun({ text: v, font: "Calibri", size: 22 })],
      }));
    });

    function runs(node, st, out) {
      node.childNodes.forEach((n) => {
        if (n.nodeType === 3) {
          const t = n.nodeValue.replace(/\s+/g, " ");
          if (t) out.push(new D.TextRun({ text: t, bold: st.b, italics: st.i, font: "Calibri", size: 24 }));
        } else if (n.nodeType === 1) {
          if (n.tagName === "BR") { out.push(new D.TextRun({ break: 1 })); return; }
          const ns = { b: st.b || /^(STRONG|B)$/.test(n.tagName), i: st.i || /^(EM|I)$/.test(n.tagName) };
          runs(n, ns, out);
        }
      });
      return out;
    }
    function block(n) {
      if (n.nodeType === 3) {
        const t = n.nodeValue.trim();
        if (t) kids.push(new D.Paragraph({ spacing: { after: 120 }, children: [new D.TextRun({ text: t, font: "Calibri", size: 24 })] }));
        return;
      }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === "H3") {
        kids.push(new D.Paragraph({ spacing: { before: 240, after: 80 }, keepNext: true,
          children: [new D.TextRun({ text: n.textContent.trim(), bold: true, color: BLUE, font: "Calibri", size: 26 })] }));
      } else if (tag === "UL" || tag === "OL") {
        const inst = tag === "OL" ? ++olCount : 0;
        n.querySelectorAll(":scope > li").forEach((li) => {
          kids.push(new D.Paragraph({
            spacing: { after: 60 },
            ...(tag === "UL" ? { bullet: { level: 0 } } : { numbering: { reference: "num", level: 0, instance: inst } }),
            children: runs(li, {}, []),
          }));
        });
      } else if (tag === "P" || tag === "DIV") {
        if (n.querySelector("p,ul,ol,h3,div")) n.childNodes.forEach(block);
        else {
          const r = runs(n, {}, []);
          if (n.textContent.trim()) kids.push(new D.Paragraph({ spacing: { after: 120 }, children: r }));
        }
      } else {
        const r = runs(n, {}, []);
        if (n.textContent.trim()) kids.push(new D.Paragraph({ spacing: { after: 120 }, children: r }));
      }
    }
    editor.childNodes.forEach(block);

    return new D.Document({
      numbering: { config: [{ reference: "num", levels: [{ level: 0, format: D.LevelFormat.DECIMAL, text: "%1.", alignment: D.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
      sections: [{ properties: { page: { margin: { top: 1080, bottom: 1080, left: 1260, right: 1260 } } }, children: kids }],
    });
  }

  $("dlDocx").addEventListener("click", async () => {
    if (!hasFeedback()) return setStatus("dlStatus", "Nothing to download yet.", "err");
    if (!window.docx) return setStatus("dlStatus", "Word tool failed to load. Refresh the page and try again.", "err");
    try {
      const blob = await window.docx.Packer.toBlob(toDocx());
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = safeName() + ".docx";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setStatus("dlStatus", "Word document downloaded.", "ok");
    } catch (e) {
      setStatus("dlStatus", "Word export failed: " + e.message, "err");
    }
  });
})();

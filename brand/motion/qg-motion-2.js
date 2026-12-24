// QG · funzioni di supporto per la seconda serie di animazioni.
// Senza dipendenze: in React chiamale dagli handler o da useEffect.
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Riavvia un'animazione CSS togliendo e rimettendo una classe */
export function qgReplay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/** 13. Mostra una notifica che si chiude da sola. Restituisce una funzione per chiuderla prima */
export function qgToast(text, { duration = 3200, container } = {}) {
  let box = container || document.querySelector(".qg-toasts");
  if (!box) { box = document.createElement("div"); box.className = "qg-toasts"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); document.body.append(box); }
  const t = document.createElement("div");
  t.className = "qg-toast";
  t.innerHTML = '<span class="qg-toast-mark" aria-hidden="true"><i></i><i></i><i></i></span><span></span>';
  t.lastChild.textContent = text;
  box.append(t);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    if (reduced()) return t.remove();
    t.classList.add("is-leaving");
    t.addEventListener("animationend", () => t.remove(), { once: true });
  };
  setTimeout(close, duration);
  t.addEventListener("click", close);
  return close;
}

/** 14. Chiude con animazione una riga (to-do fatta, voce archiviata) e poi chiama onDone */
export function qgCollapse(wrapper, onDone, delay = 700) {
  setTimeout(() => {
    wrapper.classList.add("is-collapsed");
    const end = () => onDone && onDone();
    if (reduced()) return end();
    wrapper.addEventListener("transitionend", end, { once: true });
  }, delay);
}

/** 15. Rende "scorribile per archiviare" un elemento .qg-swipe. onArchive viene chiamato oltre la soglia */
export function qgSwipeToArchive(swipeEl, onArchive, threshold = 0.4) {
  const row = swipeEl.querySelector(".qg-swipe-row");
  let x0 = null, y0 = 0, dx = 0, locked = null;
  const set = (v) => row.style.setProperty("--dx", v + "px");
  swipeEl.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; dx = 0; locked = null; });
  swipeEl.addEventListener("pointermove", (e) => {
    if (x0 === null) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (locked === null && Math.abs(mx) + Math.abs(my) > 8) {
      locked = Math.abs(mx) > Math.abs(my) ? "x" : "y";
      if (locked === "x") { swipeEl.classList.add("is-dragging"); swipeEl.setPointerCapture(e.pointerId); }
    }
    if (locked !== "x") return;
    dx = Math.min(0, mx);
    set(dx);
    swipeEl.classList.toggle("is-armed", -dx > swipeEl.offsetWidth * threshold);
  });
  const end = () => {
    if (x0 === null) return; x0 = null;
    swipeEl.classList.remove("is-dragging");
    if (locked === "x" && -dx > swipeEl.offsetWidth * threshold) {
      set(-swipeEl.offsetWidth);
      setTimeout(() => onArchive && onArchive(), reduced() ? 0 : 280);
    } else set(0);
    swipeEl.classList.remove("is-armed");
  };
  swipeEl.addEventListener("pointerup", end);
  swipeEl.addEventListener("pointercancel", end);
}

/** 16. Aggiorna un prezzo con lampo e scorrimento. el = .qg-tick, contiene .qg-tick-value */
export function qgTick(el, newText, direction /* "up" | "down" */) {
  el.querySelector(".qg-tick-value").textContent = newText;
  el.classList.remove("is-up", "is-down");
  void el.offsetWidth;
  el.classList.add(direction === "down" ? "is-down" : "is-up");
}

/**
 * 19. Aggiorna un anello di abitudine. done = passi fatti oggi, goal = obiettivo.
 * Sotto l'obiettivo si riempie; all'obiettivo diventa verde e rimbalza;
 * oltre l'obiettivo resta in stato "superato" (scia dorata continua) e ogni passo in più fa uno scoppio con "+1".
 */
export function qgRingStep(ring, done, goal, { label } = {}) {
  const prev = Number(ring.dataset.done ?? 0);
  ring.dataset.done = done;
  ring.style.setProperty("--v", Math.min(done / goal, 1) * 100);
  ring.style.setProperty("--o", Math.min(Math.max(done - goal, 0) / goal, 1) * 100);
  const lab = label || ring.querySelector(".qg-ring-label");
  if (lab) lab.textContent = `${done}/${goal}`;
  ring.classList.toggle("is-over", done > goal);
  ring.classList.toggle("is-complete", done === goal);
  if (done === goal && prev < goal) qgReplay(ring, "is-complete");
  if (done > goal && done > prev && !reduced()) {
    qgReplay(ring, "is-bump");
    const b = document.createElement("span");
    b.className = "qg-burst";
    const colors = ["var(--qg-warning)", "var(--qg-layer-top)", "var(--qg-success)", "var(--qg-layer-mid)"];
    b.innerHTML = Array.from({ length: 12 }, (_, i) =>
      `<i style="--a:${i * 30 + Math.random() * 12}deg;--c:${colors[i % 4]};--d:${-48 - Math.random() * 18}px"></i>`).join("");
    const plus = document.createElement("span");
    plus.className = "qg-plus";
    plus.textContent = "+" + (done - goal);
    ring.append(b, plus);
    setTimeout(() => { b.remove(); plus.remove(); }, 950);
  }
}

/** 21. Cambia tema con l'effetto a cerchio dal punto del tocco. theme: "light" | "sand" | "dark" | null (automatico) */
export function qgSetTheme(theme, event) {
  const apply = () => {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  };
  if (!document.startViewTransition || reduced()) return apply();
  const x = event?.clientX ?? innerWidth / 2, y = event?.clientY ?? 0;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const s = document.documentElement.style;
  s.setProperty("--qg-vt-x", x + "px"); s.setProperty("--qg-vt-y", y + "px"); s.setProperty("--qg-vt-r", r + "px");
  document.startViewTransition(apply);
}

/** 23. Cambia il testo del saluto con l'animazione */
export function qgSwapText(el, text) {
  if (el.textContent === text) return;
  el.textContent = text;
  qgReplay(el, "is-swapping");
}

/** Saluto giusto per l'ora */
export function qgGreetingFor(date = new Date()) {
  const h = date.getHours();
  return h < 5 ? "Buonanotte" : h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera";
}

/** 24. Fa contare un numero fino a `to`. format: funzione per formattare (es. euro) */
export function qgCountUp(el, to, { from = 0, duration = 900, format = (n) => Math.round(n).toLocaleString("it-IT") } = {}) {
  if (reduced()) { el.textContent = format(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / duration);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = format(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(step);
    else qgReplay(el, "is-done");
  };
  requestAnimationFrame(step);
}

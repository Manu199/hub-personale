// QG · funzioni di supporto per la terza serie di animazioni.
import { qgReplay } from "./qg-motion-2.js";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 25. Esegue un salvataggio animando il pulsante: loading → done/error → di nuovo idle */
export async function qgSaveButton(btn, task, { resetAfter = 1600 } = {}) {
  if (btn.dataset.state === "loading") return;
  btn.dataset.state = "loading";
  btn.setAttribute("aria-busy", "true");
  try { await task(); btn.dataset.state = "done"; }
  catch (e) { btn.dataset.state = "error"; }
  btn.removeAttribute("aria-busy");
  setTimeout(() => { btn.dataset.state = "idle"; }, resetAfter);
}

/** 26. Segna un campo come non valido (rianima ogni volta) o lo ripulisce con message = null */
export function qgInvalid(field, message) {
  const msg = field.querySelector(".qg-field-msg span");
  if (message == null) { field.classList.remove("is-invalid"); field.querySelector("input")?.removeAttribute("aria-invalid"); return; }
  if (msg) msg.textContent = message;
  field.querySelector("input")?.setAttribute("aria-invalid", "true");
  qgReplay(field, "is-invalid");
}

/** 27. Aggiorna il numero di un badge facendolo saltare */
export function qgBadge(badge, count) {
  badge.dataset.count = count;
  badge.textContent = count > 99 ? "99+" : count;
  if (count > 0) qgReplay(badge, "is-bump");
}

/** 28. Copia un testo e mostra "Copiato" sopra al pulsante */
export async function qgCopy(wrap, text) {
  try { await navigator.clipboard.writeText(text); } catch { /* alcuni browser lo vietano: mostriamo comunque il feedback */ }
  qgReplay(wrap.querySelector(".qg-copied"), "is-shown");
}

/** 31. Coriandoli che partono da un punto (es. il centro di un elemento) */
export function qgConfetti(from, { count = 60 } = {}) {
  if (reduced()) return;
  const r = from.getBoundingClientRect ? from.getBoundingClientRect() : { left: from.x, top: from.y, width: 0, height: 0 };
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const colors = ["var(--qg-layer-top)", "var(--qg-layer-mid)", "var(--qg-layer-bot)", "var(--qg-warning)", "var(--qg-success)"];
  const box = document.createElement("div");
  box.className = "qg-confetti";
  box.innerHTML = Array.from({ length: count }, (_, i) => {
    const dx = (Math.random() - .5) * 360, up = 80 + Math.random() * 160, down = 260 + Math.random() * 280;
    const t = 1.3 + Math.random() * .9, rot = (Math.random() - .5) * 1080;
    return `<i style="--c:${colors[i % colors.length]};--x0:${x}px;--y0:${y}px;--dx:${dx}px;--up:${up}px;--down:${down}px;--r:${rot}deg;--t:${t}s"></i>`;
  }).join("");
  document.body.append(box);
  setTimeout(() => box.remove(), 2400);
}

/** 32. Mostra la barra "Annulla" per `seconds` secondi. Risolve true se l'utente ha annullato */
export function qgUndo(text, { seconds = 5, action = "Annulla" } = {}) {
  return new Promise((resolve) => {
    document.querySelector(".qg-undo")?.remove();
    const bar = document.createElement("div");
    bar.className = "qg-undo";
    bar.setAttribute("role", "status");
    bar.style.setProperty("--t", seconds + "s");
    bar.innerHTML = "<span></span><button></button>";
    bar.firstChild.textContent = text;
    bar.lastChild.textContent = action;
    document.body.append(bar);
    let done = false;
    const close = (undone) => {
      if (done) return; done = true;
      resolve(undone);
      if (reduced()) return bar.remove();
      bar.classList.add("is-leaving");
      bar.addEventListener("animationend", () => bar.remove(), { once: true });
    };
    bar.lastChild.addEventListener("click", () => close(true));
    setTimeout(() => close(false), seconds * 1000);
  });
}

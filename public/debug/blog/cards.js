/** A post at every distance: a name, a summary, the text. It takes the place of ../continuous-ui/js/cards.js. */
import { parts } from "./data.js";
import { isSpectra, supportsBasisSort } from "../continuous-ui/js/layouts.js";

const GLYPHS = {
  POST: '<svg class="kind-glyph" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.5 1.5h7v9h-7zM4.5 4.2h3M4.5 6.3h3"/></svg>',
  TERM: '<svg class="kind-glyph" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="6" cy="6" r="4.2"/><circle cx="6" cy="6" r="1.2" fill="currentColor"/></svg>',
};
const safe = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** A comma or full stop stays on the line of its link: a button would let it fall to the next one. */
const paragraph = (text) => {
  let html = "", mark = "";
  parts(text).forEach((part, i, all) => {
    if (typeof part === "string") { html += safe(part.slice(mark.length)); mark = ""; return; }
    mark = typeof all[i + 1] === "string" ? all[i + 1].match(/^[.,:;?!)]*/)[0] : "";
    html += `<span class="held"><button type="button" class="link" data-jump-id="${part.id}">${safe(part.text)}</button>${mark}</span>`;
  });
  return `<p>${html}</p>`;
};

export function mountScene(dom, graph, reveal, actions) {
  const { domains, nodes, edges, nodeMap } = graph;
  const domainEls = new Map(), nodeEls = new Map(), relPillEls = [];
  for (const layer of [dom.domainLayer, dom.nodesLayer, dom.edgeLabelsLayer]) layer.textContent = "";

  for (const d of domains) {
    const el = document.createElement("div");
    el.className = "domain-anchor"; el.textContent = d.label;
    dom.domainLayer.append(el); domainEls.set(d.id, el);
  }

  for (const n of nodes) {
    const out = edges.filter((edge) => edge[0] === n.id), into = edges.filter((edge) => edge[1] === n.id);
    const near = [...out.map((e) => ["→", nodeMap.get(e[1])]), ...into.map((e) => ["←", nodeMap.get(e[0])])].filter(([, peer], i, all) => all.findIndex((other) => other[1] === peer) === i);
    const facts = n.kind === "POST" ? `${n.when} · ${n.minutes} min` : `Term · mentioned ${into.length === 1 ? "once" : `${into.length} times`}`;
    const el = document.createElement("article");
    el.className = `sem-node kind-${n.kind.toLowerCase()}`; el.dataset.id = n.id; el.setAttribute("aria-label", n.title);
    el.innerHTML = `
      <span class="surge-ring"></span>
      <div class="layer-tag">${GLYPHS[n.kind]}<span class="tag-short">${safe(n.short)}</span><span class="tag-full-title">${safe(n.title)}</span><span class="tag-when">${n.when || "Term"}</span></div>
      <div class="layer-card">
        <div class="c-head"><span class="c-facts">${facts}</span><span class="c-nav"><button type="button" data-back hidden>Back</button><button type="button" data-exit-full>Close</button></span></div>
        <h3 class="c-title">${safe(n.title)}</h3>
        <p class="c-claim">${safe(n.claim)}</p>
        <div class="c-conduits-mid">${near.slice(0, 3).map(([arrow, peer]) => `<button type="button" class="cm-row" data-jump-id="${peer.id}"><span class="cm-left"><span class="arrow">${arrow}</span><span>${safe(peer.title)}</span></span></button>`).join("")}</div>
        <div class="c-foot"><button type="button" class="go" data-open="${n.id}">Read</button><span class="c-deg">${near.length} ${near.length === 1 ? "link" : "links"}</span></div>
        <div class="c-full" tabindex="-1">
          <div class="post">${n.body.map(paragraph).join("")}<p class="dummy">Dummy post, for a test of this interface.</p></div>
          <aside>${side("Links to", out, 1, nodeMap)}${side("Mentioned in", into, 0, nodeMap)}</aside>
        </div>
      </div>`;
    reveal.initCard(el, n);
    dom.nodesLayer.append(el); nodeEls.set(n.id, el);
  }
  for (let i = 0; i < edges.length; i++) { const pill = document.createElement("div"); pill.style.display = "none"; dom.edgeLabelsLayer.append(pill); relPillEls.push(pill); }

  /** The posts that led here, for the Back button. */
  const trail = [];
  const full = () => dom.nodesLayer.querySelector(".is-fullscreen-panel[data-text]");
  const arrive = (id) => {
    const el = nodeEls.get(id);
    el.querySelector(".c-full").scrollTop = 0; el.querySelector("[data-back]").hidden = !trail.length;
    actions.jumpToFullNode(id);
  };
  const open = (id) => {
    trail.length = 0; arrive(id);
    dom.zoomSlider.value = dom.zoomSlider.max; dom.zoomSlider.dispatchEvent(new Event("input", { bubbles: true }));
  };
  dom.nodesLayer.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    event.stopPropagation();
    if (button.hasAttribute("data-exit-full")) { trail.length = 0; actions.exitFullPanel(); }
    else if (button.hasAttribute("data-back")) { const id = trail.pop(); if (id) arrive(id); }
    else if (button.dataset.open) open(button.dataset.open);
    else if (button.dataset.jumpId) { const from = full()?.dataset.id; if (from) trail.push(from); arrive(button.dataset.jumpId); }
  });
  // The stage holds the pointer while a card is pressed, so it is the target of the double click.
  dom.viewport.addEventListener("dblclick", (event) => {
    if (event.target.closest("button") || full()) return;
    const card = document.elementsFromPoint(event.clientX, event.clientY).find((el) => el.closest(".sem-node"))?.closest(".sem-node");
    if (card) open(card.dataset.id);
  });
  return { domainEls, nodeEls, relPillEls };
}

function side(title, list, end, nodeMap) {
  if (!list.length) return "";
  return `<section><h4>${title}</h4><div class="conduit-list">${list.map((edge) => { const peer = nodeMap.get(edge[end]); return `<button type="button" class="conduit-jump" data-jump-id="${peer.id}"><span class="cj-title">${GLYPHS[peer.kind]}<span>${safe(peer.title)}</span></span><span class="cj-mech">${safe(end ? peer.claim : edge[4])}</span></button>`; }).join("")}</div></section>`;
}

export function syncBasisHighlights(dom, state) {
  const sorts = supportsBasisSort(state.layout), custom = (state.layout === "grid" && state.gridCustomOrder) || (isSpectra(state.layout) && state.spectraCustomOrder);
  dom.basisGroup.hidden = !sorts;
  for (const button of dom.basisBtns) { button.disabled = !sorts; button.setAttribute("aria-pressed", String(!custom && +button.dataset.basis === state.activeBasis)); }
}

/**
 * Shared effect runtime assets, derived from the effect registry (the SoT).
 *
 * Both the platform CSS (app/globals.css mirrors EFFECT_RUNTIME_CSS) and the
 * snippet (which injects EFFECT_RUNTIME_CSS into the host page and inlines
 * EFFECT_GROUP_MAP into its player) use these so there is exactly one set of
 * effect definitions. The snippet cannot import app CSS or the registry at run
 * time, so buildSnippetSource() interpolates these build-time values into the
 * generated snippet string.
 */

import { EFFECT_DEFINITIONS, type EffectGroupKey } from "./effect-defs";
import { PARALLAX_MAX_TRAVEL, PARALLAX_TRAVEL_PER_SPEED } from "./parallax-offset";
import { COUNT_VALUE_PATTERN, COUNT_UP_DURATION_MS } from "./count-up";

/** id → group, generated from the registry so the snippet player needs no copy. */
export const EFFECT_GROUP_MAP: Readonly<Record<string, EffectGroupKey>> =
  Object.fromEntries(EFFECT_DEFINITIONS.map((d) => [d.id, d.group]));

/**
 * The vanilla (ES5, no-framework) effect player, as a string, for the JS snippet.
 *
 * It is the snippet-side twin of components/platform/BlockEffectRuntime.tsx: same
 * versioning, same reduced-motion + feature-detect guards, same per-effect
 * branching. The id → group table is inlined from EFFECT_GROUP_MAP (the registry)
 * so there is no separate definition. It defines window.__mcFxPlay(root); the
 * snippet calls it after applying blocks. Auto-runs once on load too, so it works
 * on a static host page (used by the dev-check).
 */
export function effectRuntimeJs(): string {
  return `;(function(){
  if (window.__mcFxPlay) return;
  var GROUPS = ${JSON.stringify(EFFECT_GROUP_MAP)};
  var SUPPORTED = { "1": 1 };
  function addClass(el, c){ if ((" " + el.className + " ").indexOf(" " + c + " ") < 0) el.className += " " + c; }
  function play(root){
    var scope = root || document;
    var els = scope.querySelectorAll("[data-mc-fx]");
    if (!els.length) return;
    var reduced = false; try { reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}
    var canObs = "IntersectionObserver" in window;
    var canRaf = typeof requestAnimationFrame === "function";
    var canSticky = false; try { canSticky = !!(window.CSS && CSS.supports && CSS.supports("position","sticky")); } catch(e){}
    // Count-up (same logic as count-up.ts): numbers in [data-mc-count] start at
    // zero and count to their written value when the block is revealed.
    var COUNT_RE = new RegExp(${JSON.stringify(COUNT_VALUE_PATTERN)});
    function parseCount(t){
      var m = COUNT_RE.exec(t); if (!m) return null;
      var group = m[3] || "", mark = m[4] || "", frac = m[5] || "";
      if (group && mark === group) return null;
      var digits = group ? m[2].split(group).join("") : m[2];
      var target = Number(frac ? digits + "." + frac : digits);
      if (!isFinite(target)) return null;
      return { prefix: m[1], suffix: m[6], target: target, decimals: frac.length, group: group, mark: frac ? mark : "" };
    }
    function fmtCount(v, n){
      var parts = n.toFixed(v.decimals).split(".");
      var int = v.group ? parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, v.group) : parts[0];
      return v.prefix + int + (parts[1] ? (v.mark || ".") + parts[1] : "") + v.suffix;
    }
    function hasCount(el){ return (" " + (el.getAttribute("data-mc-fx-ids") || "") + " ").indexOf(" count-up ") >= 0; }
    function prepCount(el){
      var ns = el.querySelectorAll("[data-mc-count]");
      for (var c = 0; c < ns.length; c++) {
        var n = ns[c]; if (n.getAttribute("data-mc-count-final") !== null) continue;
        var v = parseCount(n.textContent || ""); if (!v) continue;
        n.setAttribute("data-mc-count-final", n.textContent); n.textContent = fmtCount(v, 0);
      }
    }
    function runCount(el){
      var dur = parseFloat(getComputedStyle(el).getPropertyValue("--mc-fx-count-duration")) || ${COUNT_UP_DURATION_MS};
      var ns = el.querySelectorAll("[data-mc-count]");
      for (var c = 0; c < ns.length; c++) (function(n){
        var fin = n.getAttribute("data-mc-count-final");
        if (fin === null || n.getAttribute("data-mc-count-run")) return;
        n.setAttribute("data-mc-count-run", "1");
        var v = parseCount(fin); if (!v || !canRaf) { n.textContent = fin; return; }
        var t0 = Date.now();
        var step = function(){
          var t = (Date.now() - t0) / dur;
          if (t >= 1) { n.textContent = fin; return; }
          n.textContent = fmtCount(v, v.target * (1 - Math.pow(1 - t, 3)));
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      })(ns[c]);
    }
    // Reveal an entrance block; a stagger wrapper reveals its prepared children.
    function revealFx(el){
      if (!reduced && hasCount(el)) runCount(el);
      if (el.getAttribute && el.getAttribute("data-mc-fx-stagger") === "1") {
        var kids = el.children;
        for (var s = 0; s < kids.length; s++) { if (kids[s].getAttribute("data-mc-fx-stagger-child")) addClass(kids[s], "mc-fx-in"); }
      }
      addClass(el, "mc-fx-in");
    }
    // Give each direct child the chosen base entrance class + an incremental delay.
    function setupStagger(el){
      el.setAttribute("data-mc-fx-stagger", "1");
      var cs = getComputedStyle(el);
      var step = parseFloat(cs.getPropertyValue("--mc-fx-stagger-step")) || 80;
      var max = parseInt(cs.getPropertyValue("--mc-fx-stagger-max"), 10) || 12;
      var rawBase = (cs.getPropertyValue("--mc-fx-stagger-base") || "").replace(/^\\s+|\\s+$/g, "");
      var base = (GROUPS[rawBase] === "entrance" && rawBase !== "stagger") ? rawBase : "reveal";
      var cap = max < 1 ? 1 : max;
      var kids = el.children;
      for (var s = 0; s < kids.length; s++) {
        if (s >= cap) break;
        kids[s].setAttribute("data-mc-fx-stagger-child", "1");
        addClass(kids[s], "mc-fx"); addClass(kids[s], "mc-fx-" + base);
        if (!reduced) kids[s].style.transitionDelay = (s * step) + "ms";
      }
    }
    var entrance = [], parallax = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.getAttribute("data-mc-fx-done")) continue; // idempotent: play() may run twice
      el.setAttribute("data-mc-fx-done", "1");
      var v = el.getAttribute("data-mc-fx-v") || "1";
      if (!SUPPORTED[v]) { addClass(el, "mc-fx-in"); continue; }
      var ids = (el.getAttribute("data-mc-fx-ids") || "").split(/\\s+/);
      var hasEntrance = false;
      for (var k = 0; k < ids.length; k++) {
        var id = ids[k]; if (!id) continue;
        if (id === "stagger") { hasEntrance = true; setupStagger(el); continue; }
        var g = GROUPS[id];
        if (g === "entrance") { hasEntrance = true; }
        else if (g === "continuous" && !reduced) {
          if (id === "sticky") { if (canSticky) addClass(el, "mc-fx-sticky-on"); }
          else if (id === "ken-burns") { addClass(el, "mc-fx-kb-play"); }
          else if (id === "parallax") { if (canRaf) parallax.push(el); }
        }
      }
      if (hasEntrance && !reduced && hasCount(el)) prepCount(el);
      if (hasEntrance) { if (canObs) entrance.push(el); else revealFx(el); }
    }
    if (entrance.length && canObs) {
      var io = new IntersectionObserver(function(ents){
        for (var e = 0; e < ents.length; e++) { if (ents[e].isIntersecting) { revealFx(ents[e].target); io.unobserve(ents[e].target); } }
      }, { rootMargin: "0px 0px -10% 0px", threshold: 0.05 });
      for (var m = 0; m < entrance.length; m++) io.observe(entrance[m]);
    }
    if (parallax.length) {
      // The same sum as parallaxOffset() in parallax-offset.ts: a bounded drift,
      // so a block never slides over its neighbour.
      var mcParallaxOffset = function(top, height, vh, speed, current) {
        var travel = Math.min(${PARALLAX_MAX_TRAVEL}, Math.abs(speed) * ${PARALLAX_TRAVEL_PER_SPEED});
        var center = top - current + height / 2;
        var reach = vh / 2 + height / 2;
        if (!(reach > 0)) return 0;
        var progress = (center - vh / 2) / reach;
        if (progress > 1) progress = 1;
        if (progress < -1) progress = -1;
        var offset = -progress * travel * (speed < 0 ? -1 : 1);
        return offset === 0 ? 0 : offset;
      };
      var raf = 0;
      var onScroll = function(){
        if (raf) return;
        raf = requestAnimationFrame(function(){
          raf = 0; var vh = window.innerHeight || document.documentElement.clientHeight;
          for (var p = 0; p < parallax.length; p++) {
            var pe = parallax[p]; var r = pe.getBoundingClientRect();
            var sp = parseFloat(getComputedStyle(pe).getPropertyValue("--mc-fx-parallax-speed")) || 0.2;
            var cur = parseFloat(pe.style.getPropertyValue("--mc-fx-parallax-y")) || 0;
            var d = mcParallaxOffset(r.top, r.height, vh, sp, cur);
            pe.style.setProperty("--mc-fx-parallax-y", d.toFixed(1) + "px");
          }
        });
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
      onScroll();
    }
  }
  window.__mcFxPlay = play;
  if (document.readyState !== "loading") play(); else document.addEventListener("DOMContentLoaded", function(){ play(); });
})();`;
}

/**
 * The canonical effect CSS. Kept byte-identical to the block in app/globals.css
 * (a test asserts both contain the same rules). Gated on html.mc-fx-ready so
 * content is visible without the runtime; prefers-reduced-motion shows everything
 * and fully disables the advanced effects.
 */
export const EFFECT_RUNTIME_CSS = `
html.mc-fx-ready .mc-fx-reveal,
html.mc-fx-ready .mc-fx-fade-in,
html.mc-fx-ready .mc-fx-slide-in-up,
html.mc-fx-ready .mc-fx-slide-in-left,
html.mc-fx-ready .mc-fx-slide-in-right,
html.mc-fx-ready .mc-fx-zoom-in {
  transition:
    opacity   var(--mc-fx-duration, 600ms) ease var(--mc-fx-delay, 0ms),
    transform var(--mc-fx-duration, 600ms) ease var(--mc-fx-delay, 0ms);
  will-change: opacity, transform;
}
html.mc-fx-ready .mc-fx-reveal:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-fade-in:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-slide-in-up:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-slide-in-left:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-slide-in-right:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-zoom-in:not(.mc-fx-in) {
  opacity: 0;
}
html.mc-fx-ready .mc-fx-reveal:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-slide-in-up:not(.mc-fx-in) {
  transform: translateY(var(--mc-fx-distance, 24px));
}
html.mc-fx-ready .mc-fx-slide-in-left:not(.mc-fx-in) {
  transform: translateX(calc(-1 * var(--mc-fx-distance, 24px)));
}
html.mc-fx-ready .mc-fx-slide-in-right:not(.mc-fx-in) {
  transform: translateX(var(--mc-fx-distance, 24px));
}
html.mc-fx-ready .mc-fx-zoom-in:not(.mc-fx-in) {
  transform: scale(0.96);
}
/* Additive entrance effects: transition opacity/transform/filter/clip-path. */
html.mc-fx-ready .mc-fx-slide-in-down,
html.mc-fx-ready .mc-fx-blur-in,
html.mc-fx-ready .mc-fx-pop,
html.mc-fx-ready .mc-fx-flip-in,
html.mc-fx-ready .mc-fx-wipe-reveal {
  transition:
    opacity   var(--mc-fx-duration, 600ms) var(--mc-fx-ease, ease) var(--mc-fx-delay, 0ms),
    transform var(--mc-fx-duration, 600ms) var(--mc-fx-ease, ease) var(--mc-fx-delay, 0ms),
    filter    var(--mc-fx-duration, 600ms) var(--mc-fx-ease, ease) var(--mc-fx-delay, 0ms),
    clip-path var(--mc-fx-duration, 600ms) var(--mc-fx-ease, ease) var(--mc-fx-delay, 0ms);
  will-change: opacity, transform;
}
html.mc-fx-ready .mc-fx-slide-in-down:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-blur-in:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-pop:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-flip-in:not(.mc-fx-in),
html.mc-fx-ready .mc-fx-wipe-reveal:not(.mc-fx-in) {
  opacity: 0;
}
html.mc-fx-ready .mc-fx-slide-in-down:not(.mc-fx-in) {
  transform: translateY(calc(-1 * var(--mc-fx-distance, 24px)));
}
html.mc-fx-ready .mc-fx-blur-in:not(.mc-fx-in) {
  filter: blur(var(--mc-fx-blur, 8px));
}
html.mc-fx-ready .mc-fx-pop:not(.mc-fx-in) {
  transform: scale(var(--mc-fx-scale-start, 0.8));
}
/* Pop overshoots on the way in. */
html.mc-fx-ready .mc-fx-pop {
  transition-timing-function: cubic-bezier(0.34, 1.56, 0.64, 1);
}
html.mc-fx-ready .mc-fx-flip-in {
  transform-style: preserve-3d;
}
html.mc-fx-ready .mc-fx-flip-in:not(.mc-fx-in) {
  transform: perspective(800px) rotateX(var(--mc-fx-angle, 12deg));
}
/* Flip degrades to a plain fade where 3D transforms are unsupported. */
@supports not (transform-style: preserve-3d) {
  html.mc-fx-ready .mc-fx-flip-in:not(.mc-fx-in) { transform: none; }
}
html.mc-fx-ready .mc-fx-wipe-reveal:not(.mc-fx-in) {
  clip-path: var(--mc-fx-wipe-inset, inset(0 0 100% 0));
}
html.mc-fx-ready .mc-fx-wipe-reveal.mc-fx-in {
  clip-path: inset(0 0 0 0);
}
.mc-fx-in {
  opacity: 1;
  transform: none;
  filter: none;
}
/* Count-up: equal-width digits so the number does not jitter while counting. */
.mc-fx-count-up [data-mc-count] {
  font-variant-numeric: tabular-nums;
}
.mc-fx-hover-lift {
  transition: transform 150ms ease, box-shadow 150ms ease;
}
.mc-fx-hover-lift:hover {
  transform: translateY(calc(-1 * var(--mc-fx-lift, 4px)));
}
/* Emphasis loops — continuous, fully disabled under reduced-motion (below). */
@keyframes mc-fx-pulse {
  0%, 100% { transform: scale(1); }
  50%      { transform: scale(var(--mc-fx-pulse-scale, 1.04)); }
}
.mc-fx-pulse {
  animation: mc-fx-pulse var(--mc-fx-pulse-interval, 1600ms) ease-in-out infinite;
  will-change: transform;
}
@keyframes mc-fx-glow-pulse {
  0%, 100% { box-shadow: 0 0 0 0 transparent; }
  50%      { box-shadow: 0 0 var(--mc-fx-glow-size, 14px) 0 var(--mc-fx-glow-color, var(--primary, #4f46e5)); }
}
.mc-fx-glow-pulse {
  animation: mc-fx-glow-pulse var(--mc-fx-glow-interval, 1800ms) ease-in-out infinite;
}
/* Stagger: the runtime gives each direct child the chosen base entrance class and
   a per-child transition-delay, then reveals them together. The wrapper is not
   hidden itself. Reduced-motion shows all children at once (reduce block below). */
.mc-fx-stagger > [data-mc-fx-stagger-child] {
  will-change: opacity, transform;
}
.mc-fx-parallax {
  transform: translate3d(0, var(--mc-fx-parallax-y, 0px), 0);
  will-change: transform;
}
.mc-fx-sticky.mc-fx-sticky-on {
  position: sticky;
  top: var(--mc-fx-sticky-top, 16px);
}
@keyframes mc-fx-kenburns {
  from { transform: scale(1); }
  to   { transform: scale(var(--mc-fx-kb-scale, 1.15)); }
}
.mc-fx-ken-burns {
  overflow: hidden;
}
.mc-fx-ken-burns.mc-fx-kb-play {
  animation: mc-fx-kenburns var(--mc-fx-kb-duration, 12000ms) ease-in-out infinite alternate;
  will-change: transform;
}
/* Scroll-linked (default-off, feature-detected). The runtime writes inline
   opacity (scroll-fade) or --mc-fx-scroll-scale (scroll-scale) from the scroll
   position. Off under reduced-motion (runtime skips + the reduce block below). */
.mc-fx-scroll-fade {
  will-change: opacity;
}
.mc-fx-scroll-scale {
  transform: scale(var(--mc-fx-scroll-scale, 1));
  transform-origin: center;
  will-change: transform;
}
@media (prefers-reduced-motion: reduce) {
  html.mc-fx-ready [class*="mc-fx-"] {
    opacity: 1 !important;
    transform: none !important;
    transition: none !important;
    filter: none !important;
    clip-path: none !important;
    animation: none !important;
  }
  .mc-fx-hover-lift:hover {
    transform: none;
  }
  .mc-fx-ken-burns,
  .mc-fx-ken-burns.mc-fx-kb-play {
    animation: none !important;
  }
  .mc-fx-sticky.mc-fx-sticky-on {
    position: static !important;
  }
}`.trim();

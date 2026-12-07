(() => {
'use strict';

// Scoria thinking emblem: a faceted basalt volcano with a pulsing molten magma core and rising hexagonal embers.
// Keeps the <ghost-thinking> custom element name and look()/blink() API so all chat, helper, and welcome callers work seamlessly.
const STYLE = `
:host{display:block}
svg{display:block;width:100%;height:100%;overflow:visible}
.peak{fill:rgb(var(--ghost-rgb,233,236,238));opacity:.28}
.ridge{fill:rgb(var(--ghost-rgb,233,236,238));opacity:.52}
.core{fill:var(--scoria-ember,#FF7A3D)}
.hot{fill:var(--scoria-hot,#FFB547)}
.spark{fill:var(--scoria-hot,#FFB547)}
`;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

class GhostThinking extends HTMLElement {
 constructor() {
  super();
  this.attachShadow({ mode: 'open' }).innerHTML = `<style>${STYLE}</style>
   <svg viewBox="0 0 64 64" aria-hidden="true">
    <g class="body">
     <polygon class="peak" points="8,54 20,27 28,33 28,54"/>
     <polygon class="peak" points="56,54 44,27 36,33 36,54"/>
     <polygon class="ridge" points="20,54 20,27 26,20 32,26 32,54"/>
     <polygon class="ridge" points="44,54 44,27 38,20 32,26 32,54"/>
     <g class="magma">
      <polygon class="core" points="32,33 25,22 32,9 39,22"/>
      <polygon class="hot" points="32,29 28,22 32,14 36,22"/>
     </g>
     <polygon class="spark s1" points="32,2 35,3.8 35,7.2 32,9 29,7.2 29,3.8"/>
     <polygon class="spark s2" points="22,10 24.2,11.3 24.2,13.9 22,15.2 19.8,13.9 19.8,11.3"/>
     <polygon class="spark s3" points="42,12 44,13.2 44,15.5 42,16.7 40,15.5 40,13.2"/>
    </g>
   </svg>`;
  this.body = this.shadowRoot.querySelector('.body');
  this.magma = this.shadowRoot.querySelector('.magma');
  this.sparks = [...this.shadowRoot.querySelectorAll('.spark')];
  this.gaze = { x: 0, y: 0, targetX: 0, targetY: 0, until: 0 };
  this.flare = 0;
  this.raf = 0;
  this.start = performance.now();
  this.tick = this.tick.bind(this);
 }

 connectedCallback() {
  if (!this.raf) this.raf = requestAnimationFrame(this.tick);
 }

 disconnectedCallback() {
  if (this.raf) cancelAnimationFrame(this.raf);
  this.raf = 0;
 }

 look(x = 0, y = 0, hold = 1800) {
  this.gaze.targetX = Math.max(-5, Math.min(5, Number(x) || 0));
  this.gaze.targetY = Math.max(-4, Math.min(4, Number(y) || 0));
  this.gaze.until = performance.now() + hold;
 }

 blink() {
  this.flare = 1;
 }

 tick(now) {
  if (!this.isConnected) { this.raf = 0; return; }
  const resting = this.classList.contains('is-resting') || reducedMotion();
  const t = (now - this.start) / 1000;

  if (now > this.gaze.until) {
   this.gaze.targetX = 0;
   this.gaze.targetY = 0;
  }
  this.gaze.x += (this.gaze.targetX - this.gaze.x) * 0.14;
  this.gaze.y += (this.gaze.targetY - this.gaze.y) * 0.14;
  this.flare *= 0.88;

  if (resting) {
   this.magma.setAttribute('transform', `translate(${this.gaze.x * 0.4} ${this.gaze.y * 0.3})`);
   this.sparks.forEach(s => s.setAttribute('opacity', '0.55'));
   this.raf = requestAnimationFrame(this.tick);
   return;
  }

  // Magma core breathes and leans slightly with gaze
  const breathe = 1 + Math.sin(t * 4.2) * 0.08 + this.flare * 0.22;
  const leanX = this.gaze.x * 0.55 + Math.sin(t * 2.7) * 0.7;
  const leanY = this.gaze.y * 0.35;
  this.magma.setAttribute(
   'transform',
   `translate(${leanX.toFixed(2)} ${leanY.toFixed(2)}) translate(32 30) scale(${(1 + this.flare * 0.1).toFixed(3)} ${breathe.toFixed(3)}) translate(-32 -30)`
  );

  // Three sparks rise from the caldera on staggered thermal cycles
  const phases = [0, 0.36, 0.71];
  this.sparks.forEach((spark, i) => {
   const p = (t * 0.85 + phases[i]) % 1;
   const rise = -p * 14;
   const sway = Math.sin(p * Math.PI * 2 + i * 2.1) * 2.2 + this.gaze.x * 0.6 * p;
   const alpha = Math.sin(p * Math.PI);
   const sc = 0.7 + 0.45 * (1 - p);
   spark.setAttribute('transform', `translate(${sway.toFixed(2)} ${rise.toFixed(2)}) scale(${sc.toFixed(2)})`);
   spark.setAttribute('opacity', (alpha * 0.95).toFixed(2));
  });

  this.raf = requestAnimationFrame(this.tick);
 }
}

if (!customElements.get('ghost-thinking')) customElements.define('ghost-thinking', GhostThinking);
window.GhostThinking = GhostThinking;
})();

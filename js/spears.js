// Foam spears: aiming, flight, sticking and wobbling. Slapstick only; the tips are pool-noodle soft.
import { s } from "./dom.js";

const INK = "#2a0d24", COLOURS = [["#ff2f92", "#ffa3d0"], ["#7dff4a", "#e0ffd0"], ["#2ee6ff", "#d6fbff"], ["#ffd400", "#fff5b0"], ["#ff7a1f", "#ffd0a6"]];
let nth = 0;

function make() {
  const [a, b] = COLOURS[nth++ % COLOURS.length];
  const line = (stroke, w, more = {}) => s("path", { fill: "none", stroke, "stroke-width": w, "stroke-linecap": "round", ...more });
  const parts = [line(INK, 21), line(a, 14), line(b, 4, { "stroke-dasharray": "13 9", "stroke-linecap": "butt" })];
  const fins = s("path", { d: "M-4 0C-16 6-20 22-18 32L-3 22 0 34 3 22 18 32C20 22 16 6 4 0Z", fill: b, stroke: INK, "stroke-width": 3.5, "stroke-linejoin": "round" });
  const cup = s("g", {}, s("ellipse", { rx: 15, ry: 11, fill: b, stroke: INK, "stroke-width": 3.5 }), s("ellipse", { rx: 7, ry: 4.5, fill: a }));
  const el = s("g", {}, fins, ...parts, cup);
  /** Tip at (0,0); the shaft runs `len` along `ang` and curves by `bend`. */
  const shape = (len, ang, bend) => {
    const tx = Math.cos(ang + bend) * len, ty = Math.sin(ang + bend) * len, mx = Math.cos(ang) * len * .55, my = Math.sin(ang) * len * .55;
    const d = `M0 0Q${mx.toFixed(1)} ${my.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    parts.forEach((p) => p.setAttribute("d", d));
    fins.setAttribute("transform", `translate(${tx.toFixed(1)} ${ty.toFixed(1)}) rotate(${((Math.atan2(ty - my, tx - mx) * 180) / Math.PI - 90).toFixed(1)}) scale(${(len / 105).toFixed(2)})`);
    cup.setAttribute("transform", `rotate(${((ang * 180) / Math.PI - 90).toFixed(1)})`);
  };
  return { el, shape };
}

export class Spears {
  /** air: group for flying spears. hitTest(x, y) returns {part, parent, x, y}. onHit(part, side). */
  constructor(air, hitTest, onHit) { Object.assign(this, { air, hitTest, onHit, flying: [], stuck: [], loose: [] }); }

  throwAt(x, y, instant) {
    const sp = make(), from = [320 + (x - 320) * .3 + (Math.random() - .5) * 180, 600];
    Object.assign(sp, { t: instant ? 1 : 0, x, y, from });
    this.air.append(sp.el);
    this.flying.push(sp);
    if (instant) this.update(0, true);
  }

  update(dt, still) {
    this.flying = this.flying.filter((sp) => {
      sp.t += dt / .36;
      if (sp.t >= 1) { this.land(sp, still); return false; }
      const t = sp.t, x = sp.from[0] + (sp.x - sp.from[0]) * t, y = sp.from[1] + (sp.y - sp.from[1]) * t - Math.sin(t * Math.PI) * 60, k = 2.5 - 1.5 * t;
      const a = Math.atan2(sp.from[1] - sp.y + (t - .5) * 260, sp.from[0] - sp.x);
      sp.shape(120, a, Math.sin(t * 26) * .22);
      sp.el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(2)})`);
      return true;
    });
    this.stuck = this.stuck.filter((sp) => {
      sp.age += dt;
      const w = still ? 0 : Math.exp(-sp.age * 2.6) * Math.sin(sp.age * 34);
      if (sp.age < 2.4 || !sp.set) sp.shape(92, sp.ang + w * .16, w * .85 + sp.droop * Math.min(1, sp.age / 2)), (sp.set = sp.age > 2.3);
      if (sp.age > sp.life) { this.drop(sp); return false; }
      return true;
    });
    this.loose = this.loose.filter((sp) => {
      sp.vy += 1100 * dt; sp.y += sp.vy * dt; sp.x += sp.vx * dt; sp.spin += dt * 200;
      sp.el.setAttribute("transform", `translate(${sp.x.toFixed(1)} ${sp.y.toFixed(1)}) rotate(${sp.spin.toFixed(1)})`);
      if (sp.y > 620) { sp.el.remove(); return false; }
      return true;
    });
  }

  land(sp, still) {
    const hit = this.hitTest(sp.x, sp.y), side = sp.from[0] > sp.x ? -1 : 1;
    Object.assign(sp, { age: 0, life: hit.part === "set" ? 2.5 : 14, ang: Math.PI / 2 - side * (-.75 - Math.random() * .4), droop: side * -.22 });
    sp.ang = Math.PI / 2 + (sp.x > 250 ? -1 : 1) * (.55 + Math.random() * .5);
    sp.droop = sp.x > 250 ? .25 : -.25;
    hit.parent.append(sp.el);
    sp.el.setAttribute("transform", `translate(${hit.x.toFixed(1)} ${hit.y.toFixed(1)})`);
    this.stuck.push(sp);
    if (this.stuck.length > 7) this.stuck[0].life = 0; // the oldest lets go on the next frame
    sp.shape(92, sp.ang, still ? sp.droop : 0);
    this.onHit(hit.part, side, sp);
  }

  drop(sp) { // falls off in stage space
    if (sp.el.closest('[display="none"]')) return sp.el.remove(); // it left with the hair
    const a = sp.el.getCTM?.(), b = this.air.getCTM?.();
    const m = a && b ? b.inverse().multiply(a) : { e: 320, f: 300 };
    this.air.append(sp.el);
    Object.assign(sp, { x: m.e, y: m.f, vy: -120, vx: (Math.random() - .5) * 90, spin: 0 });
    this.loose.push(sp);
  }
  clear() { [...this.flying, ...this.stuck, ...this.loose].forEach((sp) => sp.el.remove()); this.flying = []; this.stuck = []; this.loose = []; }
  /** something is flying, wobbling or falling */
  get busy() { return this.flying.length > 0 || this.loose.length > 0 || this.stuck.some((sp) => sp.age < 2.4); }
  /** seconds until the next stuck spear lets go */
  get next() { return this.stuck.length ? Math.max(.05, Math.min(...this.stuck.map((sp) => sp.life - sp.age))) : null; }
}

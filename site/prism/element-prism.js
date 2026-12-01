import {elements} from './elements.js';

const TAU = Math.PI * 2;

// These are visual treatments for the site. Atomic numbers and periods also
// vary the outline, bevel, tilt and facets within the same treatment.
function glassProfile({number, group, period}) {
  const hueShift = (number * 13) % 23 - 11;
  const coinageHue = {29: 22, 47: 207, 79: 43};
  const nobleHue = [0, 310, 22, 257, 216, 192, 236, 280];
  if (group === 18) return {hue: nobleHue[period], hollow: true, waist: 2.9 + period * .16, cut: 4 + period};
  if (group === 17) return {hue: 163 + hueShift, twin: true, waist: 4.2, cut: 5};
  if (group <= 2 && group !== null) return {hue: 202 + hueShift, collar: true, waist: 3.6, cut: 6};
  if (group === null) return {hue: 280 + hueShift, twin: true, waist: 3.4, cut: 7};
  if (group >= 3 && group <= 12) return {hue: coinageHue[number] ?? 195 + hueShift, waist: 2.9, cut: 4 + period % 3};
  return {hue: 248 + hueShift, waist: 3.1 + (group - 13) * .15, cut: 5};
}

function polygon(ctx, vertices, fill, edge) {
  ctx.beginPath();
  ctx.moveTo(...vertices[0]);
  for (const point of vertices.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = .35;
    ctx.stroke();
  }
}

function shadow(ctx, x, y, width, height, color) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(width,height);
  const light = ctx.createRadialGradient(0,0,0,0,0,1);
  light.addColorStop(0,color);
  light.addColorStop(1,'transparent');
  ctx.fillStyle = light;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

function crystal(ctx, element, profile) {
  const {number, period} = element;
  const {hue, hollow, waist, cut} = profile;
  const sections = 4 * cut;
  const radiusX = 78 + (number * 7 % 14);
  const radiusY = 84 + period;
  const bevel = .39 + (number * 7 % 17) / 100;
  const color = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
  function rim(scale, offsetX, offsetY) {
    return Array.from({length: sections}, (_, i) => {
      const a = TAU * i / sections;
      const x = Math.cos(a), y = Math.sin(a);
      const power = waist + period * .055;
      const r = (Math.abs(x) ** (2 / power) + Math.abs(y) ** (2 / power)) ** (-power / 2);
      return [offsetX + scale * radiusX * r * x, offsetY + scale * radiusY * r * y];
    });
  }
  const front = rim(1,0,0);
  const back = rim(.96,6 + period * .5,7);
  const inner = rim(bevel,-2,-3);
  const innerBack = rim(bevel - .06,1,1);
  function glassBand(outside, inside, surface) {
    for (let i = 0; i < sections; i++) {
      const j = (i + 1) % sections;
      const light = (Math.cos(TAU * (i + .5) / sections + 1.9) + 1) / 2;
      const shift = Math.sin(i * 1.3 + number) * 17;
      const g = ctx.createLinearGradient(
        (outside[i][0] + outside[j][0]) / 2, (outside[i][1] + outside[j][1]) / 2,
        (inside[i][0] + inside[j][0]) / 2, (inside[i][1] + inside[j][1]) / 2
      );
      g.addColorStop(0,color(hue + shift,67,31 + light * 47));
      g.addColorStop(surface === 'rim' ? .18 : .38,color(hue - 17,78,81 + 13 * light));
      g.addColorStop(.63,color(hue + shift,76,49 + light * 26));
      g.addColorStop(1,color(hue + 13,85,92));
      polygon(ctx,[outside[i],outside[j],inside[j],inside[i]],g,i % cut === 0 ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.16)');
    }
  }
  glassBand(back,front,'rim');
  glassBand(front,inner,'face');
  if (hollow) {
    glassBand(inner,innerBack,'rim');
    const beadRadius = 3.8 + period * 1.05;
    const bead = ctx.createRadialGradient(-2,-3,0,0,0,beadRadius);
    bead.addColorStop(0,'white');
    bead.addColorStop(.27,color(hue - 14,86,91));
    bead.addColorStop(.69,color(hue,69,57));
    bead.addColorStop(.91,color(hue + 12,81,84));
    bead.addColorStop(1,color(hue,48,43));
    ctx.beginPath(); ctx.arc(0,0,beadRadius,0,TAU);
    ctx.fillStyle = bead; ctx.fill();
  } else {
    const center = [-5 + number % 9, -6 - period];
    for (let i = 0; i < sections; i++) {
      const j = (i + 1) % sections;
      const g = ctx.createLinearGradient(...inner[i], ...center);
      g.addColorStop(0,color(hue + 9,75,95));
      g.addColorStop(1,color(hue - 12,72,46 + 30 * (.5 + .5 * Math.sin(i + number))));
      polygon(ctx,[inner[i],inner[j],center],g,'rgba(255,255,255,.45)');
    }
  }
}

export function paintElement(ctx, element, side) {
  const profile = glassProfile(element);
  ctx.scale(side / 216, side / 216);
  shadow(ctx,110,198,71,7,'rgba(60,73,117,.24)');
  shadow(ctx,127,195,36,4,`hsla(${profile.hue},80%,65%,.32)`);
  ctx.translate(106,100);
  ctx.rotate(((element.number * 5 % 15) - 7) * Math.PI / 180);
  if (profile.twin) {
    ctx.save();
    ctx.rotate(.18 + element.period * .02);
    ctx.scale(.81,.84);
    ctx.globalAlpha = .55;
    crystal(ctx,element,profile);
    ctx.restore();
  }
  crystal(ctx,element,profile);
  if (profile.collar) {
    const shine = ctx.createLinearGradient(-55,0,55,0);
    shine.addColorStop(0,'#586d9a'); shine.addColorStop(.28,'#d0efff');
    shine.addColorStop(.57,'#739de1'); shine.addColorStop(1,'#e2eafb');
    ctx.beginPath();
    ctx.ellipse(2,3,65,15,-.37,0,Math.PI);
    ctx.strokeStyle = shine;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

class GeminiElementPrism extends HTMLElement {
  connectedCallback() {
    if (this.childElementCount) return;
    const element = elements[Number(this.dataset.number) - 1];
    if (!element) return;
    const canvas = document.createElement('canvas');
    const side = this.dataset.size === 'thumbnail' ? 144 : 576;
    canvas.width = canvas.height = side;
    canvas.setAttribute('aria-hidden','true');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      paintElement(ctx,element,side);
      this.replaceChildren(canvas);
    } else {
      this.textContent = element.symbol;
    }
  }
}

customElements.define('gemini-element-prism', GeminiElementPrism);

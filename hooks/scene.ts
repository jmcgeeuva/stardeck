// The desktop backdrop: deep space in the deck's tones. A plum-indigo sky,
// soft nebula in rose and amber along the edges, and a field of stars, a few
// of which twinkle slowly (opacity only, cheap to draw). With reduced motion
// everything rests as drawn. The middle stays quiet for the conversation.

const rand = (() => {
  let s = 7331
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x7fffffff
  }
})()
const r = (a: number, b: number) => a + rand() * (b - a)
const n = (v: number) => Math.round(v)

function stars(): string {
  const out: string[] = []
  for (let i = 0; i < 190; i++) {
    const x = n(r(0, 1600))
    const y = n(r(0, 1000))
    const big = rand() > 0.93
    const size = big ? r(1.6, 2.4) : r(0.5, 1.3)
    const tint = rand()
    const cls = tint > 0.9 ? 'sa' : tint > 0.82 ? 'sr' : 'sw'
    const tw = i % 9 === 0 ? ` tw" style="animation-duration:${r(4, 8).toFixed(1)}s;animation-delay:-${r(0, 8).toFixed(1)}s` : ''
    out.push(`<circle cx="${x}" cy="${y}" r="${size.toFixed(1)}" class="${cls}${tw}" opacity="${r(0.35, 0.95).toFixed(2)}"/>`)
    if (big && i % 3 === 0) {
      // a soft cross glint on a few bright stars
      out.push(`<path d="M${x - 7} ${y}H${x + 7}M${x} ${y - 7}V${y + 7}" class="glint"/>`)
    }
  }
  return out.join('')
}

function nebula(): string {
  const blobs: [number, number, number, string, number][] = [
    [120, 120, 420, 'nr', 0.55],
    [-40, 520, 380, 'np', 0.6],
    [260, 940, 460, 'na', 0.35],
    [1480, 860, 480, 'nr', 0.4],
    [1600, 380, 360, 'np', 0.5],
    [820, -120, 520, 'np', 0.35],
    [1180, 1040, 380, 'na', 0.3],
  ]
  return blobs.map(([x, y, rad, id, op]) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="url(#${id})" opacity="${op}"/>`).join('')
}

export const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<style>
.k0{stop-color:#e9e1ee}.k1{stop-color:#d9cde2}.k2{stop-color:#cbbfd8}
.cr{stop-color:#e7a3b0}.cp{stop-color:#b9a3e0}.ca{stop-color:#f2c48a}
.sw{fill:#6f6290}.sr{fill:#c9727f}.sa{fill:#c58a3a}
.glint{stroke:#6f6290;stroke-width:0.8;opacity:0.35}
.tw{animation-name:tw;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}
@keyframes tw{from{opacity:0.95}to{opacity:0.25}}
@media (prefers-reduced-motion: reduce){.tw{animation:none}}
@media (prefers-color-scheme: dark){
.k0{stop-color:#0d0a14}.k1{stop-color:#160f22}.k2{stop-color:#1f1530}
.cr{stop-color:#c2506a}.cp{stop-color:#5b3f9a}.ca{stop-color:#d98a3a}
.sw{fill:#ece3f2}.sr{fill:#ef8a83}.sa{fill:#f4b866}
.glint{stroke:#ece3f2;opacity:0.45}
}
</style>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" class="k0"/><stop offset="0.55" class="k1"/><stop offset="1" class="k2"/></linearGradient>
<radialGradient id="nr"><stop offset="0" class="cr" stop-opacity="0.55"/><stop offset="0.5" class="cr" stop-opacity="0.18"/><stop offset="1" class="cr" stop-opacity="0"/></radialGradient>
<radialGradient id="np"><stop offset="0" class="cp" stop-opacity="0.6"/><stop offset="0.5" class="cp" stop-opacity="0.2"/><stop offset="1" class="cp" stop-opacity="0"/></radialGradient>
<radialGradient id="na"><stop offset="0" class="ca" stop-opacity="0.45"/><stop offset="0.5" class="ca" stop-opacity="0.12"/><stop offset="1" class="ca" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1600" height="1000" fill="url(#sky)"/>
<g>${nebula()}</g>
<g>${stars()}</g>
</svg>`

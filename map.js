import { branches } from './branches.js'

// Подложка из 7 × 6 фрагментов Web Mercator z12. Привязка маркеров не зависит от устройства.
const points = branches.map(({ lat, lon, ...branch }) => ({
  ...branch,
  x: (lon + 180) * 4096 / 360 - 2997,
  y: (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) * 2048 - 1324
}))
const clamp = (x, min, max) => Math.max(min, Math.min(x, max))
const px = x => Math.round(x) + 'px'

export function mountMap(element, selectedId, onSelect, onNearest) {
  const map = document.createElement('div')
  map.className = 'oh-map'
  map.tabIndex = 0
  map.role = 'group'
  map.setAttribute('aria-label', 'Карта залов. Стрелками можно сдвигать карту, плюсом и минусом менять масштаб.')
  map.innerHTML = `
    <img class="oh-map-base" alt="" draggable="false" loading="lazy" src="./assets/barnaul.webp">
    <div class="oh-cities" aria-hidden="true"><span>Барнаул</span><span>Власиха</span><span>Новоалтайск</span></div>
    <div class="oh-map-points"></div>
    <span class="oh-map-label" aria-hidden="true"></span>
    <button class="oh-map-home" type="button" aria-label="Показать все залы" title="Показать все залы">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/><circle cx="12" cy="12" r="2" />
      </svg>
    </button>
    <div class="oh-map-zoom">
      <button type="button" aria-label="Приблизить карту">+</button>
      <button type="button" aria-label="Отдалить карту">−</button>
    </div>
    <div class="oh-map-source">
      <a target="_blank" rel="noopener noreferrer" href="https://openfreemap.org/">OpenFreeMap</a>
      <a target="_blank" rel="noopener noreferrer" href="https://openmaptiles.org/">© OpenMapTiles</a>
      <a target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
    </div>`

  const img = map.querySelector('.oh-map-base')
  const cities = Array.from(map.querySelectorAll('.oh-cities span'))
  const label = map.querySelector('.oh-map-label')
  const [plus, minus] = map.querySelectorAll('.oh-map-zoom button')
  const home = map.querySelector('.oh-map-home')
  const holder = map.querySelector('.oh-map-points')
  const origin=document.createElement('span')
  origin.className='oh-origin'
  origin.hidden=true
  map.append(origin)
  let point
  let w, h, base, scale, dx, dy, drag
  let zoom = 1, cx = 3.82, cy = 3.33
  let active = points.find(b => b.id === selectedId) || points[0]
  const markers = points.map((b, i) => {
    const marker = document.createElement('button')
    marker.className = 'oh-map-pin'
    marker.type = 'button'
    marker.setAttribute('aria-label', `${b.city}, ${b.address}`)
    marker.title = `${b.city}, ${b.address}`
    marker.innerHTML = `<i></i><span>${i+1}</span>`
    marker.onclick = () => { select(b.id); onSelect?.(b.id) }
    marker.onfocus = () => {
      if (marker.matches(':focus-visible') && !inView(b, 28)) select(b.id, false)
    }
    holder.append(marker)
    return marker
  })

  function inView(p, margin) {
    const x = p.x * scale + dx, y = p.y * scale + dy
    return x >= margin && x <= w - margin && y >= margin + 16 && y <= h - margin - 22
  }
  function select(id, activate = true) {
    const next = points.find(b => b.id === id)
    if (!next) return
    if (activate) active = next
    if (zoom === 1) {
      cx = 3.82
      cy = 3.33
    } else {
      cx = next.x
      cy = next.y
    }
    draw()
  }
  function draw() {
    if (!w || !h) return
    scale = base * zoom
    cx = clamp(cx, w / (2 * scale), 7 - w / (2 * scale))
    cy = clamp(cy, h / (2 * scale), 6 - h / (2 * scale))
    dx = w / 2 - cx * scale
    dy = h / 2 - cy * scale
    Object.assign(img.style, { width: px(7 * scale), height: px(6 * scale), transform: `translate(${px(dx)}, ${px(dy)})` })
    plus.disabled = zoom >= 5
    minus.disabled = zoom <= 1
    map.classList.toggle('oh-map-magnified', zoom > 1)
    const project = (x, y) => [dx + x * scale, dy + y * scale]
    origin.hidden=!point
    if(point){const [x,y]=project(point.x,point.y); origin.style.left=px(x);origin.style.top=px(y)}
    // У трёх близких залов на общем плане увеличиваем расстояние между кнопками.
    // Ножка каждой метки по-прежнему указывает на координаты её здания.
    const crowd = clamp(1 - (scale - 45) / 110, 0, 1)
    const offsets = [[0, 18], [-26, -20], [34, -12], [0, 0], [0, 0]]
    const positions = points.map((b,i) => {
      const [x,y] = project(b.x,b.y)
      let mx = offsets[i][0] * crowd, my = offsets[i][1] * crowd - 17
      if (zoom === 1 && x >= 0 && x <= w) mx = clamp(x+mx, 24, w-24) - x
      const marker = markers[i]
      marker.setAttribute('aria-pressed', String(b === active))
      marker.style.left = px(x + mx)
      marker.style.top = px(y + my)
      const stick = marker.firstChild
      stick.style.width = px(Math.hypot(mx,my))
      stick.style.transform = `rotate(${Math.atan2(-my,-mx)}rad)`
      return [x+mx,y+my]
    })
    const [sx,sy] = positions[points.indexOf(active)]
    label.textContent = active.address
    label.hidden = false
    const lw = label.offsetWidth
    const obstacles = [
      [0,0,58,58], [w-58,h-125,w,h], ...positions.map(([x,y])=>[x-24,y-24,x+24,y+24])
    ]
    function place(el, options, width, height) {
      el.hidden = true
      for (const [x,y] of options) {
        const l = x-width/2, r = l+width, t = y-height/2, b = t+height
        if (l < 4 || r > w-4 || t < 4 || b > h-21) continue
        if (obstacles.some(([a,c,d,e]) => l < d && a < r && t < e && c < b)) continue
        obstacles.push([l,t,r,b])
        el.style.left = px(x)
        el.style.top = px(y)
        el.hidden = false
        break
      }
    }
    const lx = clamp(sx, lw/2+6, w-lw/2-6)
    place(label, [[lx,sy-41],[lx,sy+41],[sx+lw/2+30,sy],[sx-lw/2-30,sy],[lx+lw/3,sy+48],[lx,sy+64],[lx,sy-64]],lw,29)
    const locales = [[4.13,3.54], [1.95,4.68], [5.96,2.45]]
    cities.forEach((city,i) => {
      const [x,y] = project(...locales[i])
      const width = [72,58,98][i]
      const fitX = clamp(x,width/2 + 7,w - width/2 - 7)
      place(city, Math.abs(fitX-x) < 70 ? [[fitX,y],[fitX,y+29],[fitX,y-55]] : [],width,20)
    })
  }
  function resize() {
    w = map.clientWidth
    h = map.clientHeight
    if (zoom === 1) { cx = 3.82; cy = 3.33 }
    base = Math.max(w/7,h/6,Math.min((w-88)/4.15,(h-115)/2.14))
    draw()
  }
  function changeZoom(factor) {
    if (zoom === 1 && factor > 1) { cx = active.x; cy = active.y }
    zoom = clamp(zoom*factor,1,5)
    if (zoom === 1) { cx = 3.82; cy = 3.33 }
    draw()
  }
  home.onclick = () => changeZoom(0)
  plus.onclick = () => changeZoom(1.6)
  minus.onclick = () => changeZoom(1/1.6)
  map.onkeydown = event => {
    const moves = { ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0] }
    if (Object.hasOwn(moves,event.key)) {
      const [x,y] = moves[event.key]
      cx += x * 64 / scale
      cy += y * 64 / scale
      draw()
    } else if (['+', '=', '-'].includes(event.key)) changeZoom(event.key === '-' ? 1/1.6 : 1.6)
    else return
    event.preventDefault()
  }
  map.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary || event.target.closest('button,a')) return
    map.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY, cx, cy }
    map.classList.add('oh-dragging')
  }
  map.onpointermove = event => {
    if (!drag || !map.hasPointerCapture(event.pointerId)) return
    cx = drag.cx - (event.clientX - drag.x) / scale
    cy = drag.cy - (event.clientY - drag.y) / scale
    draw()
  }
  map.onpointerup = event => {
    if (!drag || !map.hasPointerCapture(event.pointerId) ||
        Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>5) return
    const bounds=map.getBoundingClientRect()
    point={x:(event.clientX-bounds.left-dx)/scale,y:(event.clientY-bounds.top-dy)/scale}
    // Local planar approximation in Web Mercator close to 53.35° N.
    const dist=b=>Math.hypot(b.x-point.x,b.y-point.y)*40075/4096*Math.cos(53.35*Math.PI/180)
    const nearest=points.slice().sort((a,b)=>dist(a)-dist(b))[0]
    const pos=[cx,cy]
    onSelect?.(nearest.id)
    ;[cx,cy]=pos
    draw()
    onNearest?.(nearest.id,dist(nearest))
  }
  map.onlostpointercapture = () => { drag = null; map.classList.remove('oh-dragging') }
  element.replaceChildren(map)
  const observer = new ResizeObserver(resize)
  observer.observe(map)
  resize()
  return { select, clear(){point=null;draw()}, destroy() { observer.disconnect(); map.remove() } }
}

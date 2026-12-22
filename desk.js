import {demoFetch, Updates} from './browser.js'
import {qrcode} from './qrcode.js'
function qrImage(href) {
 const qr=qrcode(0,'M')
 qr.addData(href)
 qr.make()
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(qr.createSvgTag(6,24))
}

// OVERHAND • клиент судейского стола. На табло приходит только публичная проекция.
let ctx, eventId, mat=1, category='', scale=1, drag={x:0,y:0}, restoreKey='', timer,
  find='', admission='', resultMat='', pauseReason='По команде судьи', busy=false, lastPress=0
let e, mouse, myTab, lastOp
const esc = s => String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))
const two=n=>String(n).padStart(2,'0')
const txt = (el,s) => { if(el&&el.textContent!==s)el.textContent=s }
const now = () => ctx.now()
const icon=(name,size=16)=>ctx.icon(name,size)
const time=(x,sec=true)=>x?new Date(x+7*3600000).toISOString().slice(11,sec?19:16):'—'
const date=x=>new Date(x+7*3600000).toLocaleDateString('ru-RU',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
const inputDate=x=>new Date(x+7*3600000).toISOString().slice(0,16)
function duration(ms){
  const n=Math.max(0,Math.ceil(ms/1000))
  return (n>=3600?Math.floor(n/3600)+':':'')+two(Math.floor(n/60)%60)+':'+two(n%60)
}
function delta(ms){
  const n=Math.round(ms/1000)
  return Math.abs(n)<1?'По плану':(n>0?'+':'−')+duration(Math.abs(n)*1000)
}
const selected=(a,b)=>a==b?' selected':''
const button=(op,label,ico='',style='',args='',disabled=false)=>`<button type="button" class="btn ${style}" data-task="${op}" ${args} ${disabled?'disabled':''}>${ico?icon(ico):''}${label}</button>`
const link=(op,label,ico='',style='')=>button('go',label,ico,style,`data-to="${op}"`)
const opt=(k,v,s='')=>`<option value="${esc(k)}"${selected(k,s)}>${esc(v)}</option>`
const pick=(map,s)=>Object.entries(map).map(([k,v])=>opt(k,v,s)).join('')
const input=(k,name,v='',props='',cls='')=>`<label class="field ${cls}">${name}<input name="${k}" value="${esc(v)}" ${props} required></label>`
const num=(k,name,v,min,max,step=1)=>input(k,name,v,`type="number" step="${step}" min="${min}" max="${max}"`)
const submit=(label,css='primary')=>`<button class="btn ${css}" type="submit">${label}</button>`
const statusLabels={registration:'Регистрация',draft:'Черновик',ready:'Сетки утверждены',live:'Идёт турнир',finished:'Завершён'}
const phase={queue:'Готов к старту',round:'Идёт раунд',paused:'Пауза',roundEnd:'Раунд завершён',break:'Перерыв',decision:'Решение судьи',done:'Завершён'}
const formats={auto:'Авто · для трёх по кругу, иначе на выбывание',olympic:'Олимпийская',round:'Круговая'}
const methods={decision:'По решению судей',early:'Досрочно',absence:'Неявка',extra:'Дополнительный раунд'}
const logTypes={pause:'Пауза',move:'Перенос',correct:'Исправление',break:'Перерыв',hold:'Задержка'}
const byName=a=>a?[a.last,a.first,a.middle].filter(Boolean).join(' '):'—'
const short=a=>a?[a.last,a.first].join(' '):'—'
const entry=n=>e.entries.find(x=>x.number===n)
const athlete=n=>ctx.state.athletes.find(a=>a.id===entry(n)?.athleteId)
const person=(n,full=false)=>esc((full?byName:short)(athlete(n)))
const fight=n=>e.fights.find(f=>f.number===n)
const ready=()=>!['registration','draft'].includes(e.status)
const list=m=>e.fights.filter(f=>f.mat===m)
const queue=m=>list(m).filter(f=>f.status!=='done')
const mainBout=m=>queue(m)[0]
const done=m=>e.fights.filter(x=>x.status==='done'&&(!m||x.mat===+m)).sort((a,b)=>b.ended-a.ended)
const stage=f=>f.format==='round'?`Тур ${f.stage}`:['Финал','Полуфинал'][f.stages-f.stage]||`1/${2**(f.stages-f.stage)} финала`
const targets=()=>Array.from({length:e.mats},(_,i)=>i+1)
const pathname=()=>new URL(`./board.html?id=${encodeURIComponent(e.id)}&mat=${mat}`,location.href).href
const pending=n=>n?'Из боя №'+n:'Уточняется'
function changeEvent(id) {
  if(id===eventId)return
  eventId=id;mat=1;category='';find='';admission='';resultMat=''
}
function modal(title,body,call){
  return ctx.modal(`<form class="td-form"><h2>${title}</h2>${body}</form>`,call)
}
function confirmDo(title,detail,label,action,after,extra=''){
  const id=e.id
  return modal(title,`<p class="muted">${detail}</p>${extra}<div class="row">${submit(label)}</div>`,
    async d=>{ await ctx.act(id,{...action,...Object.fromEntries(d)});after?.() })
}
function newCategory(c={}){
  return `<div class="td-config-cat">${input('nameCat','Название',c.name,'maxlength="55" placeholder="Группа A"')}
    ${num('minAge','От, лет',c.minAge??'',0,120)}${num('maxAge','До, лет',c.maxAge??'',0,120)}
    ${num('maxWeight','До, кг',c.maxWeight??'',0.1,500,0.1)}
    <label class="field">Пол<select name="sex">${pick({any:'Все',M:'М',F:'Ж'},c.sex)}</select></label>
    <button class="btn" type="button" data-cut title="Убрать категорию" aria-label="Убрать категорию">${icon('x')}</button></div>`
}
function create(c={}){
  const d=modal('Новое соревнование',`
    <p class="td-warn">Учебный режим. Введите параметры по положению своего турнира. Значения для примера можно изменить.</p>
    ${input('name','Название турнира',c.name?'Копия · '+c.name:'','maxlength="100" placeholder="Учебный турнир"')}
    <div class="td-fields">
    ${input('start','Начало · Барнаул (UTC+7)',inputDate(now()+600000),'type="datetime-local"')}
    ${input('venue','Место проведения',c.venue,'maxlength="100"')}
    ${input('discipline','Дисциплина',c.discipline,'maxlength="60"')}
    ${num('mats','Площадки',c.mats??1,1,8)}</div>
    <div class="td-fields three">
    ${num('rounds','Раундов',c.rounds??2,1,10)}
    ${num('roundSec','Раунд, с',c.roundSec??120,1,3600)}
    ${num('breakSec','Перерыв, с',c.breakSec??60,0,3600)}
    ${num('restSec','Мин. отдых, с',c.restSec??600,0,86400)}
    ${num('changeSec','Смена пары, с',c.changeSec??60,0,3600)}
    <label class="field">Возраст<select name="ageMode">${pick({year:'По году',date:'На дату'},c.ageMode)}</select></label></div>
    <label class="field">Формат<select name="format">${pick(formats,c.format)}</select></label>
    <label class="td-check"><input name="separate" type="checkbox" ${c.separate?'checked':''}> Разводить одноклубников при выбывании, если это разрешено</label>
    <div><h3>Категории</h3><p class="muted">Укажите границы включительно. Участнику предлагается наименьший подходящий предел веса.</p></div>
    <div class="td-categories">${(c.categories||[{}]).map(newCategory).join('')}</div>
    <div class="row between"><button type="button" class="btn" data-add>${icon('plus')} Категория</button>${submit('Создать турнир')}</div>`,
    async data=>{
      const c=Object.fromEntries(data)
      c.start=Date.parse(c.start+':00+07:00');c.separate=data.has('separate')
      for(const k of ['mats','rounds','roundSec','breakSec','restSec','changeSec'])c[k]=Number(c[k])
      c.categories=data.getAll('nameCat').map((name,i)=>({name:name.trim(),minAge:+data.getAll('minAge')[i],maxAge:+data.getAll('maxAge')[i],maxWeight:+data.getAll('maxWeight')[i],sex:data.getAll('sex')[i]}))
      for(const k of ['nameCat','minAge','maxAge','maxWeight','sex'])delete c[k]
      const created=await ctx.act(null,{type:'create',config:c})
      changeEvent(created.id);ctx.go('events')
    })
  const box=d.querySelector('.td-categories')
  d.querySelector('[data-add]').onclick=()=>{
    if(box.childElementCount>=32)return ctx.toast('Допустимо до 32 категорий')
    box.insertAdjacentHTML('beforeend',newCategory());box.lastElementChild.querySelector('input').focus()
  }
  box.onclick=ev=>{const b=ev.target.closest('[data-cut]');if(b&&box.childElementCount>1)b.parentElement.remove()}
}
function register(){
  const id=e.id
  const can=ctx.state.athletes.filter(a=>!a.archived&&!e.entries.some(t=>t.athleteId===a.id))
  const d=modal('Заявка на турнир',`
    <p class="muted">${esc(e.name)} · ${date(e.start)}</p>
    <input type="search" aria-label="Найти спортсмена" placeholder="Фамилия или год рождения" autofocus>
    <div class="td-search-list">${can.map(a=>`<label><input type="radio" name="athleteId" value="${esc(a.id)}" required><span>${esc(byName(a))}</span><small>${esc(a.birth.slice(0,4))} г. · ${esc(a.weight)} кг</small></label>`).join('')}
    <p class="muted" ${can.length?'hidden':''}>Нет подходящих спортсменов.</p></div>
    <div class="row between"><button type="button" class="btn" data-card>${icon('user-plus')} Новая карточка</button>
    ${can.length?submit('Зарегистрировать'):''}</div>`,
    async data=>{
      const athleteId=data.get('athleteId');if(!athleteId)return false
      await ctx.act(id,{type:'register',athleteId});ctx.toast('Заявка добавлена. Подтвердите участие.')
    })
  d.querySelector('[type=search]').oninput=ev=>{
    const term=ev.target.value.toLowerCase().trim()
    let count=0
    d.querySelectorAll('label').forEach(l=>{
      l.hidden=!l.textContent.toLowerCase().includes(term)
      if(l.hidden)l.querySelector('input').checked=false;else count++
    })
    d.querySelector('.td-search-list p').hidden=!!count
  }
  d.querySelector('[data-card]').onclick=()=>{
    d.close()
    ctx.athlete(null,async a=>{try{await ctx.act(id,{type:'register',athleteId:a.id});ctx.toast('Карточка создана, заявка добавлена')}catch(err){ctx.toast(err.message)}})
  }
}
function weigh(x){
  const id=e.id
  modal('Взвешивание',`<p>№${x.number} · ${person(x.number,true)}</p>
    ${input('weight','Вес на турнире, кг',x.weight,'type="number" autofocus min="0.1" max="500" step="0.1"')}
    <p class="muted">После сохранения мы проверим категорию. Для участия потребуется отдельный допуск.</p>
    <div>${submit('Сохранить вес')}</div>`,
    d=>ctx.act(id,{type:'weigh',athleteId:x.athleteId,weight:+d.get('weight')}))
}
function admissionModal(x){
  const c=e.categories.find(c=>c.name===x.category)
  const id=e.id
  modal('Допуск к соревнованию',`
    <div><h3>№${x.number} · ${person(x.number,true)}</h3><p class="muted">${x.age} лет · ${x.weight} кг · ${esc(e.discipline)}</p></div>
    ${input('category','Предлагаемая категория',x.category,'readonly')}
    <p class="muted">Возраст от ${c.minAge} до ${c.maxAge} лет · до ${c.maxWeight} кг</p>
    <label class="td-check"><input required type="checkbox"> Я проверил документы и подтверждаю допуск по положению турнира.</label>
    <div>${submit('Допустить')}</div>`,d=>ctx.act(id,{type:'admit',athleteId:x.athleteId,category:d.get('category')}))
}
function head(){
  return `<div class="td-head"><div class="td-choose">
    <select aria-label="Выбрать соревнование" data-t="event">${ctx.state.events.map(t=>opt(t.id,t.name,eventId)).join('')}</select>
    <span class="badge ${e.status==='live'?'ok':''}">${statusLabels[e.status]}</span></div>
    <div class="row">${myTab==='events'?button('copy','По образцу','clipboard-list','small')+button('create','Новый турнир','plus','dark small'):''}
    ${ready()?button('qr','Табло и QR','qr-code','small'):''}</div></div>`
}
function statusEntry(x){return x.admitted?'Допущен':x.weighed?'Взвешен':x.confirmed?'Подтверждён':'Заявка'}
function lineup(){
  const open=e.status==='registration'
  const admitted=e.entries.filter(x=>x.admitted).length
  const sel={all:'Все заявки',waiting:'Без допуска',ok:'Допущены'}
  return `<div class="panel td-overview">
    <div><h2>${esc(e.discipline)}</h2>
      <div class="row muted">${icon('calendar')} ${date(e.start)} · ${time(e.start,false)} ${icon('map-pin')} ${esc(e.venue)}</div></div>
    <div class="td-totals">${[['Заявки',e.entries.length],['Допущены',admitted],['Категории',e.categories.length],['Площадки',e.mats]].map(([k,n])=>`<div><strong>${n}</strong>${k}</div>`).join('')}</div>
    <div class="row">${open?button('draw','Жеребьёвка','network','dark','',!admitted):link('brackets','Открыть сетки','network','dark')}${ready()?link('control','К пульту','play','primary'):''}</div>
    <details class="td-rule"><summary>Регламент и категории</summary>
      <p>${esc(formats[e.format])} · ${e.rounds} × ${e.roundSec} с · перерыв ${e.breakSec} с · отдых ${e.restSec} с · смена ${e.changeSec} с</p>
      <p>Возраст ${e.ageMode==='date'?'на дату начала':'по году рождения'} · разведение одноклубников ${e.separate?'включено':'выключено'}</p>
      ${e.categories.map(c=>`<p><b>${esc(c.name)}</b> · ${c.minAge}–${c.maxAge} лет · до ${c.maxWeight} кг · ${{M:'М',F:'Ж',any:'все'}[c.sex]}</p>`).join('')}</details></div>
    <section class="panel td-sheet">
    <div class="td-filter"><input data-t="find" aria-label="Поиск заявок" type="search" value="${esc(find)}" placeholder="Номер или фамилия">
      <select aria-label="Статус заявки" data-t="admission">${pick(sel,admission)}</select>
      ${open?button('register','Добавить спортсмена','user-plus','primary'):''}</div>
    <div class="td-scroll"><table><thead><tr><th>№</th><th>Спортсмен</th><th>Возраст</th><th>Вес, кг</th><th>Категория</th><th>Статус</th><th>${open?'Действия':'Допуск'}</th></tr></thead>
      <tbody>${[...e.entries].reverse().map(x=>{
        const task=x.admitted?'':!x.confirmed?'Подтвердить':!x.weighed?'Взвесить':x.category?'Допустить':'Взвесить'
        const props=`data-n="${x.number}"`
        const c=ctx.state.coaches.find(t=>t.id===x.coachId)
        return `<tr data-ok="${+x.admitted}"><td>${x.number}</td><td><strong>${person(x.number,true)}</strong></td><td>${x.age}</td><td>${x.weight}</td><td>${esc(x.category)||'<span class="td-red">Вне категорий</span>'}</td>
          <td><span class="badge ${x.admitted?'ok':''}">${statusEntry(x)}</span></td><td>${open?`<div class="td-inline">
          ${task?button(task==='Подтвердить'?'confirm':task==='Взвесить'?'weigh':'admit',task,'','small',props):''}
          ${task==='Допустить'?button('weigh','','scale','small',props+' title="Повторить взвешивание" aria-label="Повторить взвешивание"'):''}
          ${button('remove','','x','small',props+' title="Снять заявку" aria-label="Снять заявку"')}</div>`:esc(c?.name||'—')}</td></tr>`
      }).join('')}</tbody></table></div><p class="td-empty" data-none>${e.entries.length?'По вашему запросу ничего не найдено':'Здесь появятся заявки из общей базы спортсменов'}</p></section>`
}
function filterEntries(){
  let count=0
  ctx.root.querySelectorAll('tr[data-ok]').forEach(tr=>{
    tr.hidden=(admission==='waiting'&&tr.dataset.ok==='1')||(admission==='ok'&&tr.dataset.ok==='0')||
      !`${tr.cells[0].textContent} ${tr.cells[1].textContent}`.toLowerCase().includes(find.trim().toLowerCase())
    if(!tr.hidden)count++
  })
  ctx.root.querySelector('[data-none]').hidden=!!count
}


// Дерево строится по зависимостям. Свободный проход не создаёт фиктивную победу.
function arrangement(name,mini=false,focused=null){
  const bouts=e.fights.filter(f=>f.category===name)
  if(!bouts.length)return {w:0,h:0,html:''}
  const tree=bouts[0].format!=='round'
  const columns=Math.max(...bouts.map(f=>f.stage))
  const step=mini?152:276, unit=mini?48:108, top=mini?18:32, width=step-(mini?18:52)
  const coords=new Map()
  let rows=1
  if(tree){
    const place=(f,low,len)=>{
      if(!f)return
      coords.set(f.number,{x:(f.stage-1)*step, y:top+(low+len/2)*unit})
      place(fight(f.fromRed),low,len/2)
      place(fight(f.fromBlue),low+len/2,len/2)
    }
    rows=2**(columns-1)
    place(bouts.find(f=>f.stage===columns),0,rows)
  }else{
    for(let i=1;i<=columns;i++){
      const group=bouts.filter(f=>f.stage===i)
      rows=Math.max(rows,group.length)
      group.forEach((f,j)=>coords.set(f.number,{x:(i-1)*step,y:top+(j+.5)*unit}))
    }
  }
  const w=step*(columns-1)+width+4, h=rows*unit+top+4
  let path='', cards=''
  for(let i=0;i<columns;i++){
    const first=bouts.find(f=>f.stage===i+1)
    if(first)cards+=`<b class="td-stage" style="left:${i*step}px">${stage(first)}</b>`
  }
  for(const f of bouts){
    if(!coords.has(f.number))continue
    const {x,y}=coords.get(f.number)
    for(const n of [f.fromRed,f.fromBlue]){
      const p=coords.get(n)
      if(!p)continue
      path+=`M${p.x+width} ${p.y} H${x-(step-width)/2} V${y} H${x} `
    }
    cards+=`<div class="td-pair ${f.number===focused?'focus':''} ${!['queue','done'].includes(f.status)?'running':''}" style="left:${x}px;top:${y}px;width:${width}px">
      ${mini?'':`<div class="td-pair-top"><b>№${f.number}</b><span>Пл. ${f.mat}</span><span>${f.status==='done'?'Завершён':time(f.estimate,false)}</span></div>`}
      ${['red','blue'].map((side,i)=>{
        const n=f[side],prev=i?f.fromBlue:f.fromRed
        return `<div class="td-side ${side} ${n&&f.winner===n?'won':''}"><span title="${n?person(n,true):pending(prev)}">${n?`<b>${n}</b> ${mini?esc(athlete(n)?.last):person(n)}`:pending(prev)}</span>${n&&f.winner===n?icon('check',mini?10:14):''}</div>`
      }).join('')}</div>`
  }
  return {w,h,html:`<div class="td-tree ${mini?'mini':''}" style="width:${w}px;height:${h}px"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${path}" fill="none" stroke="#a8afbb" stroke-width="1.5"/></svg>${cards}</div>`}
}
function swap(){
  const draw=e.draws.find(d=>d.category===category), id=e.id
  const select=(name,label,k)=>`<label class="field">${label}<select name="${name}">${draw.numbers.map(n=>`<option value="${n}"${selected(n,k)}>№${n} · ${person(n)} · ${esc(entry(n)?.club)}</option>`).join('')}</select></label>`
  modal('Поменять места в сетке',`<p class="muted">${esc(category)} · ${formats[draw.format]}</p>
    ${select('a','Первый спортсмен',draw.numbers[0])}${select('b','Второй спортсмен',draw.numbers[1])}
    <p class="muted">Перед утверждением ещё раз проверьте пары и разведение одноклубников.</p>
    <div>${submit('Поменять местами')}</div>`,d=>{
      if(d.get('a')===d.get('b'))throw Error('Выберите разных спортсменов')
      return ctx.act(id,{type:'swap',a:+d.get('a'),b:+d.get('b')})
    })
}
function drawBoard(){
  const draft=e.status==='draft'
  return `${draft?`<div class="panel row between td-draft"><div><h3>Проверьте пары</h3><p class="muted">После утверждения состав и план будут зафиксированы.</p></div>
    <div class="row">${button('reopen','К заявкам','arrow-left','small')}${button('draw','Повторить жеребьёвку','refresh-cw','small')}
    ${button('approve','Утвердить все сетки','check','primary')}</div></div>`:''}
    <section class="td-sheet panel">
    <div class="td-filter">
      <select aria-label="Категория" data-t="category">${e.draws.map(d=>opt(d.category,`${d.category} · ${d.numbers.length} чел.`,category)).join('')}</select>
      <span class="muted">${formats[e.draws.find(d=>d.category===category)?.format]||''}</span>
      ${draft?button('swap','Переставить','arrow-down-up','small'):link('control','К пульту','play','dark small')}
      ${button('print','Печать / PDF','printer','small')}</div>
    <div class="td-graph"><div class="td-tools">
      ${button('minus','','zoom-out','small','aria-label="Уменьшить"')}
      <span data-scale></span>${button('plus','','zoom-in','small','aria-label="Увеличить"')}
      ${button('fit','Уместить','maximize','small')}</div>
      <div class="td-canvas" tabindex="0" aria-label="Турнирная сетка. Перетаскивайте мышью или используйте стрелки.">${arrangement(category).html}</div></div>
    <div class="td-hint muted">Перетащите сетку, чтобы переместить её. Масштаб меняется кнопками или колёсиком мыши с Ctrl.</div>
    </section>`
}
function zoom(mode,clientX,clientY){
  const box=ctx.root.querySelector('.td-canvas')
  const tree=box?.firstElementChild
  if(!tree)return
  const {width:w,height:h,left,top}=box.getBoundingClientRect()
  if(mode==='fit'){
    scale=Math.min(1,(w-32)/tree.offsetWidth,(h-70)/tree.offsetHeight)
    scale=Math.max(.12,scale)
    drag.x=Math.max(16,(w-scale*tree.offsetWidth)/2)
    drag.y=Math.max(55,(h-scale*tree.offsetHeight+40)/2)
  }else if(mode){
    const next=Math.min(2.5,Math.max(.12,scale*(mode==='plus'?1.2:1/1.2)))
    const x=clientX==null?w/2:clientX-left,y=clientY==null?h/2:clientY-top
    drag.x=x-(x-drag.x)*next/scale;drag.y=y-(y-drag.y)*next/scale;scale=next
  }
  tree.style.transform=`translate(${drag.x}px,${drag.y}px) scale(${scale})`
  txt(ctx.root.querySelector('[data-scale]'),`${Math.round(scale*100)}%`)
}
function bindCanvas(){
  const box=ctx.root.querySelector('.td-canvas')
  if(!box)return
  const key=eventId+'/'+category
  zoom(key===restoreKey?'':'fit')
  restoreKey=key
  box.onpointerdown=ev=>{
    if(ev.button!==0)return
    mouse={id:ev.pointerId,x:ev.clientX-drag.x,y:ev.clientY-drag.y}
    box.setPointerCapture(ev.pointerId)
  }
  box.onpointermove=ev=>{
    if(mouse?.id!==ev.pointerId)return
    drag={x:ev.clientX-mouse.x,y:ev.clientY-mouse.y};zoom()
  }
  box.onpointerup=box.onpointercancel=box.onlostpointercapture=()=>{mouse=null}
  box.onwheel=ev=>{
    if(!ev.ctrlKey)return
    ev.preventDefault();zoom(ev.deltaY<0?'plus':'minus',ev.clientX,ev.clientY)
  }
  box.onkeydown=ev=>{
    if(!ev.key.startsWith('Arrow'))return
    ev.preventDefault()
    if(ev.key==='ArrowRight')drag.x-=30
    if(ev.key==='ArrowLeft')drag.x+=30
    if(ev.key==='ArrowDown')drag.y-=30
    if(ev.key==='ArrowUp')drag.y+=30
    zoom()
  }
}
function printDraw(){
  document.getElementById('td-paper')?.remove()
  const section=document.createElement('section')
  section.id='td-paper'
  const {w,h,html}=arrangement(category)
  const factor=Math.min(1,930/w,530/h)
  const pairs=e.fights.filter(f=>f.category===category)
  const title=`<h1>${esc(e.name)} · ${esc(category)}</h1><p>${date(e.start)} · ${esc(e.venue)} · ${statusLabels[e.status]} · Для судейской бригады</p>`
  section.innerHTML=title+(factor>=.5?`<div class="td-paper-tree" style="height:${Math.ceil(h*factor)}px">${html}</div>`:'')+
   `<div class="${factor>=.5?'td-page':''}">${factor>=.5?title:''}
     <table><thead><tr><th>Бой</th><th>Пл.</th><th>План</th><th>Стадия</th><th>Красный угол</th><th>Синий угол</th><th>Победитель</th></tr></thead>
     <tbody>${pairs.map(f=>`<tr><td>№${f.number}</td><td>${f.mat}</td><td>${time(f.plan)}</td><td>${stage(f)}</td>
     <td>${f.red?`№${f.red} ${person(f.red,true)}`:pending(f.fromRed)}</td><td>${f.blue?`№${f.blue} ${person(f.blue,true)}`:pending(f.fromBlue)}</td><td>${f.winner?'№'+f.winner:''}</td></tr>`).join('')}</tbody></table></div>`
  const tree=section.querySelector('.td-tree')
  if(tree)tree.style.transform=`scale(${factor})`
  document.body.append(section);document.body.classList.add('td-printing')
  const finish=()=>{section.remove();document.body.classList.remove('td-printing')}
  window.addEventListener('afterprint',finish,{once:true})
  try{window.print()}catch(err){finish();throw err}
}


// Общий для телевизора и пульта расчёт. Таймер восстанавливается от серверной отметки.
function remaining(f,at){
  if(!f)return 0
  return Math.max(0,(f.remaining??e.roundSec*1000)-(['round','break'].includes(f.status)?Math.max(0,at-f.phaseAt):0))
}
function offset(){
  const q=queue(mat), latest=done(mat)[0]
  const ref=q[1]||q[0]||latest
  if(!ref)return 0
  return (ref.estimate||ref.plan)-ref.plan
}
function activeLabel(f,at){
  if(e.holds?.[mat])return 'Площадка задержана'
  if(f.status==='queue'&&(!f.red||!f.blue))return 'Ожидаем пару'
  if(f.status==='queue'&&conflict(f))return 'Участник на площадке '+conflict(f).mat
  if(f.status==='queue'&&f.readyAt>at)return 'Ожидание · '+duration(f.readyAt-at)
  if(['round','break'].includes(f.status)&&remaining(f,at)===0)return f.status==='break'?'Перерыв окончен':'Время вышло'
  return phase[f.status]
}
function conflict(f){
  return e.fights.find(a=>a.mat!==f.mat&&!['queue','done'].includes(a.status)&&
    (a.red===f.red||a.red===f.blue||a.blue===f.red||a.blue===f.blue))
}
function miniTime(m,at){
  const b=mainBout(m)
  if(!b)return 'Финиш'
  if(e.holds?.[m])return 'Задержка'
  if(b.status==='queue')return '№'+b.number
  if(b.status==='decision')return 'Решение'
  if(b.status==='roundEnd')return 'Конец'
  return (b.status==='paused'?'Ⅱ ':b.status==='break'?'П. ':'')+duration(remaining(b,at))
}
function ticker(root,f,at){
  root?.querySelectorAll('[data-mini-time]').forEach(node=>txt(node,miniTime(+node.dataset.miniTime,at)))
  if(!f||!root)return
  const rest=remaining(f,at)
  txt(root.querySelector('[data-clock]'),duration(rest))
  txt(root.querySelector('[data-phase]'),activeLabel(f,at))
  const bar=root.querySelector('[data-progress]')
  if(bar)bar.style.transform=`scaleX(${Math.min(1,rest/Math.max(1,(f.status==='break'?e.breakSec:e.roundSec)*1000))})`
  const b=root.querySelector('[data-task="start"]')
  if(b)b.disabled=f.status==='break'?rest>0:(f.status==='queue'&&(!f.red||!f.blue||f.readyAt>at||!!conflict(f)))
  const hold=e.holds?.[mat]
  if(hold)txt(root.querySelector('[data-hold]'),duration(at-hold.start))
}
function corners(f,tv=false){
  const one=side=>{
    const n=f[side],prev=side==='red'?f.fromRed:f.fromBlue
    return `<div class="td-corner ${side}">
      <div class="td-caption">${side==='red'?'Красный':'Синий'} угол</div>
      ${tv?`<strong class="${n?'':'td-await'}">${n?'№'+n:pending(prev)}</strong>`:`
       <strong>${n?person(n):pending(prev)}</strong>
       <small>${n?'№'+n+' · '+esc(entry(n)?.club||'Без клуба'):'Ожидаем результат'}</small>`}
      </div>`
  }
  return `<div class="td-corners">
    ${one('red')}
    <div class="td-clock">
      <div class="td-caption">Раунд ${f.round||1} / ${e.rounds}</div>
      <strong data-clock>${duration(remaining(f,now()))}</strong>
      <div data-phase>${activeLabel(f,now())}</div>
    </div>
    ${one('blue')}
    <div class="td-progress"><span data-progress></span></div></div>`
}
function boardButton(){
  return `<a class="btn small" href="${esc((ctx.state.boardOrigin||'')+pathname())}" target="_blank" rel="noopener">${icon('monitor')} Открыть табло</a>`
}
function qr(){
  const href=pathname()
  const d=modal('Табло · площадка '+mat,`
    <div class="td-qr">
      <img width="220" height="220" src="${qrImage(href)}" alt="QR-код табло для зрителей">
      <div><h3>${esc(e.name)}</h3><p class="muted">Вход не нужен. На экране отображаются только стартовые номера участников.</p>
      <p class="td-warn">Ссылка открывает учебное табло. Для синхронизации с пультом откройте вторую вкладку в этом же браузере.</p>
      <input aria-label="Ссылка на табло" readonly value="${esc(href)}">
      <div class="row">${boardButton()}<button type="button" class="btn small" data-copy>Копировать</button></div></div>
    </div>`,()=>false)
  d.querySelector('[data-copy]').onclick=async ev=>{
    const b=ev.currentTarget
    try{await navigator.clipboard.writeText(href);b.textContent='Скопировано'}catch{d.querySelector('input').select();b.textContent='Нажмите Ctrl+C'}
  }
}
function nextAction(f){
  if(!f||e.holds?.[mat])return ''
  return ({queue:'start',round:'pause',paused:'resume',break:'start',roundEnd:e.breakSec?'break':'start',decision:'result'})[f.status]
}
function operations(f,lock){
  if(!lock?.mine)return `<div class="td-actions">${icon('lock')} Режим наблюдения. ${lock?'Оператор может передать управление после завершения действия.':'Возьмите площадку, чтобы управлять боем.'}</div>`
  if(e.holds?.[mat])return `<div class="td-actions">${button('unhold','Продолжить работу','play','primary')}
    <b data-hold>${duration(now()-e.holds[mat].start)}</b> ${esc(e.holds[mat].reason)}</div>`
  const next=nextAction(f),s=f.status
  const op={start:[s==='queue'?'Начать бой':'Начать раунд','play'],pause:['Пауза','pause'],resume:['Продолжить','play'],break:['Начать перерыв','coffee'],result:['Выбрать победителя','trophy']}[next]
  return `<div class="td-actions">
    ${button(next,op[0],op[1],next==='pause'?'dark':'primary')}
    ${['round','paused'].includes(s)?button('endRound','Завершить раунд','flag','small'):''}
    ${!['queue','decision'].includes(s)?button('finish','Завершить бой','square','small'):''}
    ${s==='queue'?button('move','Перенести бой','arrow-down-up','small'):''}
    ${['queue','paused','roundEnd','decision'].includes(s)?button('hold','Задержать площадку','clock','small'):''}
    ${s==='round'?`<label class="td-reason">Пауза<select aria-label="Причина паузы" data-t="pauseReason">${['По команде судьи','Медицинская пауза','Поправка экипировки','Техническая пауза'].map(t=>opt(t,t,pauseReason)).join('')}</select></label>`:''}
    <span class="td-hotkey"><kbd>Пробел</kbd> ${op[0].toLowerCase()}</span></div>`
}
function schedule(f){
  const q=queue(mat).slice(1,6)
  return `<div class="panel td-sheet">
    <div class="row between td-sub"><h3>Следующие бои</h3><span class="muted">Ещё ${queue(mat).length-1}</span></div>
    <div class="td-scroll"><table class="td-queue"><thead><tr><th>Бой</th><th>Пара</th><th>План</th><th>Прогноз</th></tr></thead>
      <tbody>${q.map(b=>`<tr><td><strong>№${b.number}</strong></td>
        <td><div class="td-versus"><span>${b.red?person(b.red):pending(b.fromRed)}</span><span>${b.blue?person(b.blue):pending(b.fromBlue)}</span></div></td>
        <td>${time(b.plan)}</td><td><strong>${time(b.estimate)}</strong></td></tr>`).join('')}</tbody></table>
      ${!q.length?'<p class="td-empty">На этой площадке идёт последний бой.</p>':''}</div></div>`
}
function control(){
  const lock=e.locks?.[mat], f=mainBout(mat), last=done(mat)[0]
  const owner=ctx.state.coaches.find(c=>c.id===lock?.coachId)
  const monitor=lock?.mine?`<span class="td-owner">${icon('lock-open')} Вы оператор</span>${button('release','Освободить','','small')}`:lock?`<span class="td-owner muted">${icon('lock')} ${esc(owner?.name||'Занято')} · Просмотр</span>`:button('claim','Взять управление','lock-open','dark small')
  const matBar=`<div class="td-matbar">
    <div class="td-pills">${targets().map(i=>`<button data-task="mat" data-mat="${i}" class="${mat===i?'on':''}" aria-pressed="${mat===i}">Площадка ${i} <span data-mini-time="${i}" class="${e.holds?.[i]?'held':mainBout(i)?.status||''}">${miniTime(i,now())}</span></button>`).join('')}</div>
    <div class="row">${monitor}</div></div>`
  const lockLogs=last?`<div class="panel row between td-last">
    <div><b>Бой №${last.number}</b> · ${time(last.ended)} · Победил ${person(last.winner)} · ${methods[last.method]||'Победа'}</div>
    ${lock?.mine?button('correct','Исправить результат','pencil','small',`data-n="${last.number}"`):''}
    ${link('results','Все результаты','arrow-up-right','small')}</div>`:''
  if(!f)return matBar+`<div class="panel td-empty"><h2>${last?'Бои на площадке завершены':'Здесь пока нет боёв'}</h2><p class="muted">Площадка ${mat} · Завершено ${done(mat).length}</p></div>`+lockLogs
  const c=e.categories.find(c=>c.name===f.category)
  const delay=offset()
  return matBar+`<section class="td-console">
    <div class="td-strip"><span>Бой <b>№${f.number}</b> · ${stage(f)}</span>
      <span>${esc(f.category)}${c&&!f.category.includes('кг')?` · ${c.minAge}–${c.maxAge} лет · до ${c.maxWeight} кг`:''}</span>
      <span class="td-delta ${delay>500?'late':delay< -500?'early':''}">${icon('clock',14)} ${delta(delay)}</span></div>
    ${corners(f)}
    <div class="td-facts">
      <span>План <b>${time(f.plan)}</b></span><span>Прогноз <b>${time(f.estimate)}</b></span><span>Старт <b>${time(f.started)}</b></span>
      ${queue(mat)[1]?`<span>Далее <b>№${queue(mat)[1].number} · ${time(queue(mat)[1].estimate)}</b></span>`:''}
    </div>${operations(f,lock)}</section>
    <div class="td-split">${schedule(f)}
      <div class="panel td-sheet"><div class="row between td-sub"><h3>Сетка категории</h3>${link('brackets','Открыть','maximize','small')}</div>
        <div class="td-mini">${arrangement(f.category,true,f.number).html}</div></div>
    </div>
    ${lockLogs}
    <p class="muted td-legend"><kbd>Пробел</kbd> основное действие · <kbd>R</kbd> конец раунда · <kbd>F</kbd> конец боя · <kbd>W</kbd> выбор победителя. Время Барнаула. Отклонение считается по следующему бою.</p>`
}
function resultDialog(f,correct=false){
  const id=e.id
  modal(`${correct?'Исправление результата':'Победитель'} · бой №${f.number}`,`
    <p class="muted">Площадка ${f.mat} · ${esc(f.category)} · ${stage(f)}</p>
    <div class="td-fields">${['red','blue'].map(side=>{
      const n=f[side]
      return `<label class="td-victor ${side}"><input type="radio" name="winner" value="${n}" required>
        <span>${side==='red'?'Красный':'Синий'} угол · №${n}</span><strong>${person(n,true)}</strong></label>`
    }).join('')}</div>
    <label class="field">Результат<select name="method">${pick(methods,f.method)}</select></label>
    ${correct?`<div class="td-warn">Ранее победил №${f.winner} · ${person(f.winner)}. Исправление попадёт в журнал. Если зависимый бой уже начат, изменение может быть отклонено.</div>
      ${input('reason','Причина исправления','','maxlength="180" minlength="3"')}
      <label class="td-check"><input type="checkbox" required> Я проверил решение судьи и подтверждаю исправление.</label>`:''}
    <div>${submit(correct?'Подтвердить исправление':'Зафиксировать победителя')}</div>`,async d=>{
      const winner=+d.get('winner')
      await ctx.act(id,{type:correct?'correct':'result',mat:f.mat,number:f.number,winner,method:d.get('method'),...(correct?{reason:d.get('reason'),confirm:true}:{})})
      ctx.toast(`Бой №${f.number} · победитель №${winner}`)
    })
}
function results(){
  const all=done(resultMat)
  return `<div class="td-places">${e.draws.map(d=>{
    const places=e.places.filter(p=>p.category===d.category&&(p.place===null||p.place<=3)).sort((a,b)=>(a.place||99)-(b.place||99))
    const b=e.fights.filter(f=>f.category===d.category)
    return `<article class="panel"><div class="row between"><h3>${esc(d.category)}</h3><span class="badge">${b.filter(f=>f.status==='done').length} / ${b.length}</span></div>
      ${places.length?places.map(p=>`<div class="td-place"><b class="pl${p.place}">${p.place??'?'}</b><span>${person(p.number)}</span><small>№${p.number}</small></div>`).join(''):'<p class="muted">Итоговые места появятся после последнего боя.</p>'}
      ${places.some(p=>p.place===null)?'<p class="td-warn">Равенство результатов. Нужен протокол судей.</p>':''}</article>`
  }).join('')}</div>
  <div class="panel td-sheet">
    <div class="td-filter"><h3>Результаты · ${all.length}</h3>
      <select aria-label="Площадка" data-t="resultMat">${opt('','Все площадки')+targets().map(i=>opt(i,'Площадка '+i,resultMat)).join('')}</select>
      ${link('control','К пульту','play','small')}</div>
    <div class="td-scroll"><table><thead><tr><th>Бой</th><th>Пл.</th><th>Участники</th><th>План</th><th>Факт</th><th>Победитель</th><th>Решение</th><th></th></tr></thead>
      <tbody>${all.map(f=>`<tr><td>№${f.number}</td><td>${f.mat}</td>
        <td><div class="td-versus"><span>${person(f.red)}</span><span>${person(f.blue)}</span></div></td>
        <td>${time(f.plan)}</td><td>${time(f.started)}<br>${time(f.ended)}</td>
        <td><strong>№${f.winner} ${person(f.winner)}</strong></td><td>${methods[f.method]||'—'}</td>
        <td>${button('correct','Исправить','pencil','small',`data-n="${f.number}"`)}</td></tr>`).join('')}</tbody></table>
      ${all.length?'':'<p class="td-empty">Пока нет завершённых боёв.</p>'}</div></div>
    <div class="panel td-sheet"><div class="td-sub"><h3>Журнал площадок</h3></div>
      <div class="td-scroll"><table><thead><tr><th>Событие</th><th>Бой</th><th>Пл.</th><th>Начало</th><th>Конец</th><th>Длительность</th><th>Причина</th><th>Тренер</th></tr></thead>
      <tbody>${[...e.logs].reverse().filter(l=>!resultMat||l.mat===+resultMat).map(l=>`<tr><td>${logTypes[l.type]||esc(l.type)}</td><td>${l.number||'—'}</td><td>${l.mat}</td><td>${time(l.start)}</td><td>${time(l.end)}</td><td>${duration(l.duration)}</td><td>${esc(l.reason||'—')}</td><td>${esc(ctx.state.coaches.find(c=>c.id===l.coachId)?.name||'—')}</td></tr>`).join('')}</tbody>
      </table>${e.logs.length?'':'<p class="td-empty">Остановок и исправлений пока нет.</p>'}</div></div>`
}


async function perform(op,data={}){
  if(!op||busy)return
  const x=data.n?entry(+data.n):null
  const f=mainBout(mat), id=e?.id
  const guarded=['start','pause','resume','finish','endRound','break','result','hold','unhold','move','claim','release']
  if(guarded.includes(op)){
    const key=['start','pause','resume'].includes(op)?'timer':['claim','release'].includes(op)?'lease':op
    const token=[id,mat,key].join('/')
    if(Date.now()-lastPress<420&&lastOp===token)return
    lastPress=Date.now();lastOp=token
  }
  busy=true
  try{
    switch(op){
      case 'go':
        if(data.to==='brackets'&&myTab==='control'&&f)category=f.category
        return ctx.go(data.to)
      case 'mat':mat=+data.mat;return renderDesk(ctx)
      case 'create':return create()
      case 'copy':return create(e)
      case 'qr':return qr()
      case 'register':return register()
      case 'confirm':return await ctx.act(id,{type:'confirm',athleteId:x.athleteId})
      case 'weigh':return weigh(x)
      case 'admit':return admissionModal(x)
      case 'remove':return confirmDo('Снять заявку?',`№${x.number} · ${person(x.number,true)}. Карточка спортсмена останется в общей базе.`,'Снять заявку',{type:'remove',athleteId:x.athleteId})
      case 'draw':{
        const n=e.entries.filter(x=>x.admitted).length
        return confirmDo('Провести жеребьёвку?',`В сетки войдут ${n} из ${e.entries.length} заявок. ${e.status==='draft'?'Прежний черновик и ручные перестановки будут заменены.':'Регистрация закроется. До утверждения её можно открыть заново.'}`,'Создать сетки',{type:'draw'},()=>ctx.go('brackets'))
      }
      case 'reopen':return confirmDo('Вернуться к регистрации?','Черновик и ручные перестановки будут сброшены. Заявки и допуски сохранятся.','Открыть регистрацию',{type:'reopen'},()=>ctx.go('events'))
      case 'approve':return confirmDo('Утвердить все сетки?',`Категорий ${e.draws.length}, боёв ${e.fights.length}. Состав и исходный план будут зафиксированы. На табло станут доступны стартовые номера и очередь.`,'Утвердить и открыть пульт',{type:'approve'},()=>ctx.go('control'))
      case 'swap':return swap()
      case 'print':return printDraw()
      case 'plus':case 'minus':case 'fit':return zoom(op)
      case 'claim':case 'release':return await ctx.act(id,{type:op,mat})
      case 'correct':{
        const prior=fight(+data.n)
        if(!e.locks?.[prior.mat]?.mine){
          if(e.locks?.[prior.mat])return ctx.toast('Площадка занята. Попросите оператора освободить её.')
          return confirmDo(`Взять площадку ${prior.mat}?`,'Исправлять решение может только оператор этой площадки. После получения доступа нажмите «Исправить» ещё раз.','Взять управление',{type:'claim',mat:prior.mat})
        }
        return resultDialog(prior,true)
      }
    }
    if(!f||!e.locks?.[mat]?.mine)return
    const action={type:op,mat,number:f.number}
    if(op==='pause')action.reason=pauseReason
    if(op==='result')return resultDialog(f)
    if(op==='move'||op==='hold'){
      const hold=op==='hold'
      return confirmDo(hold?`Задержать площадку ${mat}?`:`Перенести бой №${f.number}?`,hold?'Пульт останется на этом бое. Задержка попадёт в журнал.':
        'Вперёд будет поставлен следующий независимый бой на этой площадке. Первоначальный план сохранится.',
        hold?'Задержать':'Перенести',action,null,input('reason','Причина','','maxlength="180" minlength="3" autofocus'))
    }
    if(op==='finish')return confirmDo(`Завершить бой №${f.number}?`,'Таймер остановится. Затем выберите победителя по решению судьи.','Завершить бой',action)
    if(op==='endRound'&&remaining(f,now())>0)return confirmDo(`Завершить раунд ${f.round} досрочно?`,'Оставшееся время раунда будет сброшено.','Завершить раунд',action)
    await ctx.act(id,action)
  }catch(err){ctx.toast(err.message)}finally{busy=false}
}
function keys(ev){
  if(myTab!=='control'||!ctx?.root.querySelector('[data-td-control]')||!e?.locks?.[mat]?.mine||
     document.querySelector('dialog[open]')||ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey||
     ev.target.closest?.('input,select,textarea,[contenteditable=true],a'))return
  const op={Space:nextAction(mainBout(mat)),KeyR:'endRound',KeyF:'finish',KeyW:'result'}[ev.code]
  if(!op)return
  const btn=ctx.root.querySelector(`[data-task="${op}"]`)
  ev.preventDefault()
  if(!btn||btn.disabled||ev.repeat)return
  perform(op)
}
function renderDesk(context){
  clearInterval(timer);window.removeEventListener('keydown',keys)
  ctx=context;myTab=ctx.tab
  if(eventId==null){
    try {
      const saved=JSON.parse(sessionStorage.getItem('overhand-desk'))
      if(saved&&ctx.state.events.some(t=>t.id===saved.id)){
        eventId=saved.id
        mat=Number.isInteger(saved.mat)&&saved.mat>0?saved.mat:1
      }
    }catch{}
  }
  e=ctx.state.events.find(t=>t.id===eventId)||ctx.state.events.find(t=>t.status==='live')||ctx.state.events.find(t=>t.status!=='finished')||ctx.state.events[0]
  changeEvent(e?.id)
  const {root}=ctx
  const old=Array.from(root.querySelectorAll('.td-scroll,.td-mini'),n=>[n.scrollTop,n.scrollLeft])
  const openRules=root.querySelector('.td-rule')?.open
  const current=document.activeElement, sel=current?.dataset?.t, caret=current?.selectionStart
  if(e){
    if(mat>e.mats)mat=1
    try{sessionStorage.setItem('overhand-desk',JSON.stringify({id:e.id,mat}))}catch{}
    if(!e.draws.some(d=>d.category===category))category=e.draws[0]?.category||''
  }
  let html
  if(!e)html=`<div class="panel td-empty"><h2>Пока нет соревнований</h2>${button('create','Новый турнир','plus','primary')}</div>`
  else if(myTab==='events')html=lineup()
  else if(e.status==='registration')html=`<div class="panel td-empty"><h2>Идёт регистрация</h2><p class="muted">Сначала подтвердите участие, взвесьте спортсменов и оформите допуск.</p>${link('events','Перейти к заявкам','arrow-left','primary')}</div>`
  else if(myTab==='brackets')html=drawBoard()
  else if(!ready())html=`<div class="panel td-empty"><h2>Сетки ещё не утверждены</h2>${link('brackets','Проверить пары','network','primary')}</div>`
  else html=myTab==='control'?control():results()
  root.innerHTML=`<div class="td-shell" ${myTab==='control'?'data-td-control':''}>${e?head():''}${html}</div>`
  const wrap=root.firstElementChild
  wrap.onclick=ev=>{
    const b=ev.target.closest('[data-task]')
    if(b&&!b.disabled)perform(b.dataset.task,b.dataset)
  }
  wrap.onchange=ev=>{
    const v=ev.target.value
    switch(ev.target.dataset.t){
      case 'event':changeEvent(v);break
      case 'category':category=v;break
      case 'admission':admission=v;return filterEntries()
      case 'resultMat':resultMat=v;break
      case 'pauseReason':pauseReason=v;return
      default:return
    }
    renderDesk(ctx)
  }
  wrap.oninput=ev=>{if(ev.target.dataset.t==='find'){find=ev.target.value;filterEntries()}}
  if(openRules&&wrap.querySelector('.td-rule'))wrap.querySelector('.td-rule').open=true
  if(sel){
    const next=wrap.querySelector(`[data-t="${sel}"]`)
    next?.focus({preventScroll:true})
    if(caret!=null)next?.setSelectionRange(caret,caret)
  }
  if(e&&myTab==='events')filterEntries()
  if(myTab==='brackets')bindCanvas()
  if(e&&myTab==='control'&&ready()){
    const tick=()=>{if(!wrap.isConnected){clearInterval(timer);window.removeEventListener('keydown',keys);return}ticker(wrap,mainBout(mat),now())}
    window.addEventListener('keydown',keys)
    tick();timer=setInterval(tick,160)
  }
  wrap.querySelectorAll('.td-scroll,.td-mini').forEach((el,i)=>{
    if(old[i]){el.scrollTop=old[i][0];el.scrollLeft=old[i][1]}
    if(el.classList.contains('td-mini')){
      const active=el.querySelector('.focus')
      if(active){el.scrollTop=active.offsetTop-el.clientHeight/2;el.scrollLeft=active.offsetLeft+active.offsetWidth/2-el.clientWidth/2}
    }
  })
}

export {renderDesk,changeEvent as selectEvent}
import {icon as boardIcon} from './icons.js'

// Изолированная страница без вызовов защищённого API и без передачи cookie.
if(document.getElementById('tv')&&location.pathname.endsWith('/board.html'))runBoard()
function runBoard(){
  const url=new URL(location.href), id=url.searchParams.get('id')
  let boardOrigin=''
  mat=Number(url.searchParams.get('mat'))||1
  const root=document.getElementById('tv')
  const share=document.getElementById('tv-share')
  share.querySelector('button').onclick=()=>share.close()
  function showQR(){
    share.querySelector('h2').textContent='Табло · площадка '+mat
    share.querySelector('img').src=qrImage(url.href)
    share.querySelector('p').textContent='На другом устройстве откроется отдельная учебная версия. Управление синхронизируется во вкладках этого браузера.'
    share.showModal()
  }
  let shift=0,stale=true,updating=false,again=false,activeStream=false,signature='',lastSuccess=0
  ctx={now:()=>Date.now()+shift}
  const signal=()=>{
    const badge=root.querySelector('[data-signal]')
    if(!badge)return
    badge.classList.toggle('lost',stale)
    txt(badge,stale?'Связь потеряна':activeStream?'Демо':'Обновление 5 с')
  }
  const screen=()=>{
    const b=root.querySelector('[data-full]')
    if(!b)return
    b.innerHTML=boardIcon(document.fullscreenElement?'minimize':'maximize',20)
    b.title=document.fullscreenElement?'Выйти из полноэкранного режима':'На весь экран'
    b.setAttribute('aria-label',b.title)
  }
  const paint=()=>{
    const f=mainBout(mat),complete=done(mat),delay=offset(),upcoming=queue(mat).slice(1,6)
    document.title=`${e.name} · Площадка ${mat}`
    root.innerHTML=`
      <header class="tv-top">
        <div class="tv-brand"><img src="./mark.svg?v=2" alt="">OVERHAND</div>
        <h1>${esc(e.name)}</h1>
        <div class="tv-actions">
          <span data-signal></span>
          <select aria-label="Выбрать площадку">${targets().map(n=>opt(n,'Площадка '+n,mat)).join('')}</select>
          <button type="button" data-tv-qr aria-label="Показать QR-код" title="Показать QR-код">${boardIcon('qr-code',20)}</button>
          <button type="button" data-full></button>
        </div>
      </header>
      <section class="tv-stats">
        <div class="tv-title">Площадка ${mat}${f?` <span> / </span> Бой №${f.number}`:''}</div>
        <div class="tv-meta"><span>${statusLabels[e.status]}</span><span>${f?`План ${time(f.plan)}`:date(e.start)}</span><span class="${delay>500?'late':delay< -500?'early':''}">${delta(delay)}</span></div>
      </section>
      ${f?corners(f,true):`<div class="tv-idle">${!ready()?'Ожидаем утверждения сеток':e.status==='finished'?'Турнир завершён':complete.length?'Бои на площадке завершены':'Здесь пока нет боёв'}</div>`}
      <section class="tv-lower">
        <div>
          <h2>Следующие бои <span>Ориентировочное время · Барнаул</span></h2>
          ${upcoming.map(b=>`<div class="tv-row">
              <small>Бой №${b.number}</small>
              <b class="red">${b.red?'№'+b.red:pending(b.fromRed)}</b>
              <b class="blue">${b.blue?'№'+b.blue:pending(b.fromBlue)}</b>
              <time>${time(b.estimate)}</time>
            </div>`).join('')||'<p class="tv-soft">Очередь пуста</p>'}
        </div>
        <div><h2>Результаты <span>Победители</span></h2>
          <div class="tv-done">${complete.map(b=>`<div class="tv-row"><small>Бой №${b.number}</small><b class="${b.winner===b.red?'red':'blue'}">№${b.winner}</b><time>${time(b.ended)}</time></div>`).join('')||'<p class="tv-soft">Завершённых боёв пока нет</p>'}</div>
        </div>
      </section>`
    signal();screen()
    root.querySelector('[data-tv-qr]').onclick=showQR
    root.querySelector('select').onchange=ev=>{
      mat=+ev.target.value;url.searchParams.set('mat',mat)
      history.replaceState(null,'',url);paint()
    }
    root.querySelector('[data-full]').onclick=async ev=>{
      const btn=ev.currentTarget
      try{
        if(!document.fullscreenElement)await document.documentElement.requestFullscreen()
        else await document.exitFullscreen()
      }catch{btn.textContent='Используйте F11'}
    }
  }
  async function load(){
    if(updating){again=true;return}
    updating=true
    const before=Date.now()
    try{
      const response=await demoFetch('/api/board?id='+encodeURIComponent(id),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(7000)})
      if(!response.ok)throw Error('Табло недоступно')
      const data=await response.json()
      boardOrigin=data.boardOrigin||''
      shift=data.now-(Date.now()+before)/2
      lastSuccess=Date.now();stale=false
      const hash=JSON.stringify(data.event)
      e=data.event
      if(!Number.isInteger(mat)||mat<1||mat>e.mats)mat=1
      if(signature!==hash){
        const top=root.querySelector('.tv-done')?.scrollTop||0
        paint();signature=hash
        root.querySelector('.tv-done').scrollTop=top
      }else signal()
    }catch{
      stale=true;signal()
      if(!e)root.innerHTML='<div class="tv-load">Табло недоступно. Проверьте ссылку и подключение. Повторяем попытку…</div>'
    }finally{
      updating=false
      if(again){again=false;load()}
    }
  }
  document.addEventListener('fullscreenchange',screen)
  window.addEventListener('online',load)
  window.addEventListener('offline',()=>{stale=true;signal()})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})
  load()
  setInterval(load,5000)
  setInterval(()=>{
    if(!e)return
    if(Date.now()-lastSuccess>11000&&!stale){stale=true;signal()}
    ticker(root,mainBout(mat),now())
  },160)
  if(typeof Updates!=='undefined'){
    const stream=new Updates('/api/live?id='+encodeURIComponent(id))
    stream.onmessage=()=>{activeStream=true;load()}
    stream.onerror=()=>{activeStream=false;signal()}
  }
}

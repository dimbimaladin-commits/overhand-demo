import {demoFetch, Updates} from './browser.js'
import {icon} from './icons.js'
import {renderDesk, selectEvent} from './desk.js'
import {branches} from './branches.js'

const $=q=>document.querySelector(q), app=$('#app')
const esc=v=>String(v??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k])
const logo='<a class="logo" href="./"><img src="./mark.svg?v=2" alt="">OVERHAND</a>'
const tabs={
 home:['Главная','layout-dashboard'],athletes:['Спортсмены','users'],coaches:['Тренеры','contact'],branches:['Филиалы','map-pin'],schedule:['Расписание','calendar-days'],leads:['Заявки','inbox'],
 events:['Соревнования','trophy'],brackets:['Турнирные сетки','network'],control:['Пульт турнира','timer'],results:['Результаты','medal'],archive:['Архив','archive'],settings:['Настройки','settings']
}
let state,stream,offset=0,connected=false,lastRequest=0,toastId,coachPin='',search='',branch='',trainer='',tab='home',activeSession='',loadingSession=false
const now=()=>Date.now()+offset
const local=(ms=now())=>new Date(Number(ms)+25200000).toISOString()
const day=ms=>local(ms).slice(0,10).split('-').reverse().join('.')
const stamp=ms=>day(ms)+' · '+local(ms).slice(11,16)
const age=b=>Number(local().slice(0,4))-Number(b.slice(0,4))-(local().slice(5,10)<b.slice(5,10)?1:0)
const initials=s=>s.split(' ').map(n=>n[0]).slice(0,2).join('')
let win=sessionStorage.getItem('overhand-window')||crypto.randomUUID()
sessionStorage.setItem('overhand-window',win)
if(navigator.locks)navigator.locks.request('overhand-'+win,{ifAvailable:true},lock=>{
 if(!lock){win=crypto.randomUUID();sessionStorage.setItem('overhand-window',win);return navigator.locks.request('overhand-'+win,()=>new Promise(()=>{}))}
 return new Promise(()=>{})
})
function toast(msg){
 clearTimeout(toastId);$('#toast').textContent=msg;toastId=setTimeout(()=>$('#toast').textContent='',4500)
}
async function api(path,body){
 const headers={'X-Window':win}
 if(body)headers['Content-Type']='application/json'
 const res=await demoFetch('/api/'+path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers,cache:'no-store',signal:AbortSignal.timeout(9000)})
 const r=await res.json()
 if(!res.ok){
   if(res.status===401&&path!=='login')boot()
   throw Error(r.error||'Ошибка сервера')
 }
 return r
}
function modal(html,onSubmit){
 const d=$('#modal')
 d.innerHTML=`<button class="modalX" type="button" aria-label="Закрыть">${icon('x')}</button>${html}<div role="alert" class="formError"></div>`
 d.querySelector('.modalX').onclick=()=>d.close()
 const f=d.querySelector('form')
 if(f&&onSubmit)f.onsubmit=async ev=>{
   ev.preventDefault()
   if(f.dataset.saving)return
   f.dataset.saving='1'
   try{if(await onSubmit(new FormData(f),f)!==false&&f.isConnected)d.close()}
   catch(err){d.querySelector('.formError').textContent=err.message;d.scrollTop=d.scrollHeight}
   finally{delete f.dataset.saving}
 }
 if(!d.open)d.showModal()
 return d
}
function signIn(choices){
 app.innerHTML=`<div class="auth"><section class="authPhoto">${logo}<h1>Кабинет <br><b>тренера</b></h1></section>
 <div class="authSide"><div class="authBox">
 <div><h2>${choices?'Кто работает?':'Вход в кабинет'}</h2><p class="muted">${choices?'Выберите свой профиль и подтвердите вход.':'OVERHAND · Учебный кабинет в этом браузере'}</p></div>
 <form id="auth">${choices?`<label class="field">Тренер<select name="coachId">${choices.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><label class="field">Личный PIN<input name="pin" inputmode="numeric" type="password" autocomplete="off" placeholder="4–8 цифр" pattern="[0-9]{4,8}" required></label>`:`<label class="field">Логин<input name="login" autocomplete="off" value="coach" required autofocus></label><label class="field">Пароль<input type="password" name="password" autocomplete="off" value="Overhand!32" required></label>`}
 <div role="alert" class="formError"></div><button class="btn primary">${choices?'Открыть кабинет':'Войти'}</button></form>
 <details open><summary>Данные для демонстрации</summary>
 ${choices?'<p>Начальные PIN по порядку от <b>1101</b> до <b>1110</b>. У Антона Крылова — <b>1101</b>.</p>':'<p>Логин <b>coach</b><br>Пароль <b>Overhand!32</b></p>'}
 <p>Используйте только вымышленные данные. Изменения видны на этом устройстве.</p></details>
 <div class="row between"><a href="./" class="muted">На сайт клуба</a>${choices?'<button id="restart">Сменить логин</button>':''}</div>
 </div></div></div>`
 if(choices){
   $('#restart').onclick=logout
   const picker=$('#auth select')
   picker.onchange=()=>{$('#auth [name=pin]').value=String(1101+picker.selectedIndex)}
   picker.onchange()
 }
 $('#auth').onsubmit=async ev=>{
   ev.preventDefault();const f=ev.currentTarget
   f.querySelector('button').disabled=true
   try{await api(choices?'identify':'login',Object.fromEntries(new FormData(f)));await boot()}
   catch(err){f.querySelector('.formError').textContent=err.message;f.querySelector('button').disabled=false}
 }
}
async function logout(){
 stream?.close()
 try{await api('logout',{});location.replace('./admin.html')}catch(err){toast(err.message)}
}
async function boot(){
 if(loadingSession)return
 loadingSession=true
 stream?.close();stream=null;activeSession='';state=null;lastRequest++
 $('#modal').close()
 try{
  const {coachId,choices}=await api('session')
  if(!coachId){signIn(choices);return}
  activeSession=coachId
  app.innerHTML=`<aside id="side">${logo}<nav>${Object.entries(tabs).map(([id,[label,ico]])=>`${['events','archive'].includes(id)?'<hr>':''}<a href="#${id}" data-tab="${id}">${icon(ico,17)}${label}</a>`).join('')}</nav><div class="end"><a class="exit" href="./">${icon('external-link')} Сайт клуба</a><button class="exit" id="logout">${icon('log-out')} Выйти</button></div></aside>
  <div id="top"><div class="row"><button id="hamb" aria-label="Разделы">${icon('menu')}</button><h1></h1></div><div class="row"><span id="sync" class="badge">Загрузка</span><button class="row topCoach" id="profile"></button></div></div><main id="content"></main>`
  $('#profile').onclick=()=>go('settings')
  $('#hamb').onclick=()=>$('#side').classList.toggle('open')
  $('#logout').onclick=logout
  await refresh()
  if(!activeSession)return
  stream=new Updates('/api/updates')
  stream.onmessage=()=>refresh()
  stream.onerror=()=>connection(false)
 }catch(err){
   app.innerHTML='<div class="panel">Для демо нужно разрешить хранение данных в браузере.</div>'
   setTimeout(boot,3000)
 }finally{loadingSession=false}
}
function connection(ok){
 connected=ok
 if($('#sync')){$('#sync').className='badge '+(ok?'ok':'attention');$('#sync').textContent=ok?'Демо':'Нет связи'}
}
async function refresh(force=false){
 if(!activeSession)return
 const seq=++lastRequest
 try{
  const t=Date.now(), r=await api('state')
  if(!activeSession||seq!==lastRequest&&!force)return
  if(r.coachId!==activeSession){boot();return}
  state=r;offset=r.now-(Date.now()+t)/2;connection(true);render()
 }catch(err){
  if(!activeSession)return
  connection(false)
  if(force)throw err
  if(err instanceof TypeError===false)console.warn(err)
 }
}
async function write(path,body){
 if(!connected)throw Error('Нет соединения. Дождитесь восстановления связи.')
 try{return await api(path,body)}finally{await refresh(true)}
}
async function act(id,action){
 const {id:key}=await write('event',{id,revision:state.events.find(e=>e.id===id)?.revision,action})
 return state.events.find(e=>e.id===key)
}
function go(next){if(location.hash==='#'+next)render();else location.hash=next}
function render(){
 if(!state)return
 tab=Object.hasOwn(tabs,location.hash.slice(1))?location.hash.slice(1):'home'
 const title=tabs[tab][0],name=coach(state.coachId)
 $('#top h1').textContent=title
 document.title=title+' · OVERHAND'
 $('#profile').innerHTML=`<span class="avatar">${esc(initials(name))}</span><span>${esc(name)}</span>`
 document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab))
 const root=$('#content')
 if(['events','brackets','control','results'].includes(tab)){
   renderDesk({root,tab,state,modal,now,go,toast,act,athlete,icon,esc});return
 }
 const focus=root.contains(document.activeElement)?document.activeElement:null
 const before=focus?.id,pos=focus?.selectionStart
 root.innerHTML=`<div class="stack">${({home,athletes:people,archive:archivePage,coaches:team,branches:gyms,schedule:timetable,leads:requests,settings})[tab]()}</div>`
 if(before&&document.getElementById(before)){const el=document.getElementById(before);el.focus({preventScroll:true});if(pos!=null)el.setSelectionRange(pos,pos)}
 if($('#search'))$('#search').oninput=ev=>{search=ev.target.value;$('#peopleTable').innerHTML=roster()}
 for(const [id,set] of [['br',v=>branch=v],['tr',v=>trainer=v]])if($('#'+id))$('#'+id).onchange=ev=>{set(ev.target.value);render()}
}
window.addEventListener('hashchange',()=>{ $('#side')?.classList.remove('open');window.scrollTo(0,0);render() })
window.addEventListener('online',()=>refresh())
window.addEventListener('offline',()=>connection(false))
setInterval(()=>{if(activeSession&&(!connected||tab==='control'))refresh()},5000)
setInterval(async()=>{if(!activeSession)return;try{await api('pulse',{})}catch{connection(false)}},12000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
const coach=id=>state.coaches.find(c=>c.id===id)?.name||'—'
const gym=id=>branches.find(b=>b.id===id)?.address||'—'
const label=a=>[a.last,a.first,a.middle].filter(Boolean).join(' ')
const option=(v,text,chosen)=>`<option value="${esc(v)}" ${chosen===v?'selected':''}>${esc(text)}</option>`
const halls=b=>branches.map(x=>option(x.id,x.address,b)).join('')
const trainers=c=>state.coaches.map(x=>option(x.id,x.name,c)).join('')
const btn=(op,name,ico='',id='',cls='small')=>`<button type="button" class="btn ${cls}" data-op="${op}" data-id="${esc(id)}">${ico?icon(ico,16):''}${esc(name)}</button>`
function table(cols,rows,empty='Записей пока нет'){
 return rows.length?`<div class="scroller"><table class="datatable"><thead><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:`<p class="noData">${empty}</p>`
}
function home(){
 const events=state.events, e=events.find(t=>['ready','live'].includes(t.status))||events[0]
 const stats=[['athletes','Спортсмены',state.athletes.filter(a=>!a.archived).length],['leads','Новые заявки',state.requests.filter(a=>a.status==='Новая').length],['coaches','Тренеры',state.coaches.length],['branches','Филиалы',branches.length]]
 return `<div class="row between"><h2>${esc(coach(state.coachId))}</h2><span class="badge">Демо · только вымышленные данные</span></div>
 <div class="statrow">${stats.map(([id,n,k])=>`<button data-op="go" data-id="${id}" class="panel stats"><span class="row between muted">${n}${icon(tabs[id][1])}</span><strong>${k}</strong></button>`).join('')}</div>
 <div class="homeFeature"><p>${day(e.start)} · ${esc(e.discipline)}</p><h2>${esc(e.name)}</h2><p>Участники · ${e.entries.length} &nbsp; / &nbsp; Площадки · ${e.mats} &nbsp; / &nbsp; Бои · ${e.fights.filter(f=>f.winner).length} из ${e.fights.length}</p>
 <div class="row">${btn('control','Открыть пульт','timer',e.id,'primary')}${btn('brackets','Сетки','network',e.id,'')}<a class="btn" target="_blank" rel="noopener" href="./board.html?id=${e.id}&mat=1">${icon('monitor')} Табло</a></div></div>
 <div class="panel stack"><div class="row between"><h2>Последние заявки</h2>${btn('go','Все заявки','','leads')}</div>${leadTable(state.requests.slice(0,4))}</div>`
}
function filters(){
 return `<div class="row"><label class="findBox">${icon('search')}<input type="search" id="search" placeholder="Фамилия, имя или год рождения" aria-label="Поиск спортсменов" value="${esc(search)}"></label><select aria-label="Филиал" id="br"><option value="">Все филиалы</option>${halls(branch)}</select><select id="tr" aria-label="Тренер"><option value="">Все тренеры</option>${trainers(trainer)}</select>${btn('clear','Сбросить')}</div>`
}
function roster(){
 const data=state.athletes.filter(a=>a.archived===(tab==='archive')&&(!branch||a.branchId===branch)&&(!trainer||a.coachId===trainer)&&(label(a)+' '+a.birth.slice(0,4)).toLowerCase().replaceAll('ё','е').includes(search.toLowerCase().trim().replaceAll('ё','е'))).sort((a,b)=>a.last.localeCompare(b.last,'ru'))
 return table(['Спортсмен','Дата рождения','Возраст','Вес','Филиал','Тренер',''],data.map(a=>[`<button class="link" data-op="card" data-id="${a.id}">${esc(label(a))}</button>`,a.birth.split('-').reverse().join('.'),age(a.birth),a.weight+' кг',esc(gym(a.branchId)),esc(coach(a.coachId)),btn('card','Карточка','',a.id)]),'По заданным условиям спортсменов нет')
}
function people(){return `<div class="row between"><h2>Общая база · ${state.athletes.filter(a=>!a.archived).length}</h2>${btn('edit','Добавить спортсмена','plus','','primary')}</div><div class="panel stack">${filters()}<div id="peopleTable">${roster()}</div></div>`}
function archivePage(){return `<div class="panel stack"><h2>Завершённые турниры</h2>${table(['Название','Дата','Участники',''],state.events.filter(e=>e.status==='finished').map(e=>[esc(e.name),day(e.start),e.entries.length,btn('results','Результаты','medal',e.id)]))}</div><div class="panel stack"><h2>Архивные спортсмены</h2>${filters()}<div id="peopleTable">${roster()}</div></div>`}
function athlete(id,callback){
 const c=state.coaches.find(c=>c.id===state.coachId)
 const a=state.athletes.find(a=>a.id===id)||{branchId:c.branchId,coachId:c.id,club:'OVERHAND',sex:'M'}
 const field=(k,name,props='required')=>`<label class="field">${name}<input name="${k}" maxlength="70" value="${esc(a[k])}" ${props}></label>`
 const d=modal(`<form class="stack"><h2>${id?'Изменить карточку':'Новый спортсмен'}</h2><p class="muted">Демо. Укажите вымышленные сведения.</p><div class="pair">
 ${field('last','Фамилия')}${field('first','Имя')}${field('middle','Отчество','placeholder="Если есть"')}
 ${field('birth','Дата рождения','type="date" required min="1900-01-01" max="'+local().slice(0,10)+'"')}
 <label class="field">Пол<select name="sex">${option('M','Мужской',a.sex)}${option('F','Женский',a.sex)}</select></label>
 ${field('weight','Вес, кг','type="number" step="0.1" min="1" max="500" required')}
 <label class="field">Филиал<select name="branchId">${halls(a.branchId)}</select></label><label class="field">Тренер<select name="coachId">${trainers(a.coachId)}</select></label>${field('club','Команда для жеребьёвки')}
 <div id="autoage" class="muted"></div></div>
 ${id?'<label><input type="checkbox" name="recordWeight"> Зафиксировать взвешивание даже при том же весе</label>':''}
 <div><button class="btn primary">Сохранить</button></div></form>`,async data=>{
  const res=await write('athlete',{...Object.fromEntries(data),id,revision:a.revision,recordWeight:data.has('recordWeight')})
  search='';branch='';trainer='';render()
  if(callback)await callback(state.athletes.find(x=>x.id===res.id));else toast('Карточка сохранена')
 })
 const form=d.querySelector('form')
 form.oninput=()=>{
   const f=Object.fromEntries(new FormData(form)),v=f.birth
   const near=state.athletes.some(x=>x.id!==id&&x.last.toLowerCase()===f.last.trim().toLowerCase()&&x.first.toLowerCase()===f.first.trim().toLowerCase())
   $('#autoage').textContent=(v?'Год рождения '+v.slice(0,4)+' · Возраст '+age(v)+'. ':'')+(near?'Похожее имя уже есть в базе. Сверьте дату рождения.':'')
 };form.oninput()
}
function card(id){
 const a=state.athletes.find(x=>x.id===id)
 const events=state.events.filter(e=>e.entries.some(t=>t.athleteId===id))
 const w=state.weights.filter(v=>v.athleteId===id)
 modal(`<div class="stack"><h2>${esc(label(a))}</h2><div class="row"><span class="badge">${a.birth.split('-').reverse().join('.')} · Возраст ${age(a.birth)}</span><span class="badge">${a.weight} кг</span><span class="badge">${esc(a.club)}</span></div>
 <p>${esc(gym(a.branchId))} · ${esc(coach(a.coachId))}</p>
 <div class="row">${a.archived?'':btn('edit','Изменить','pencil',id)+btn('enroll','Заявить на турнир','trophy',id,'small primary')}${btn('archive',a.archived?'Восстановить':'В архив','archive',id)}</div>
 <h3>История турниров</h3>${table(['Турнир','Возраст','Вес','Победы','Место'],events.map(e=>{
 const t=e.entries.find(t=>t.athleteId===id)
 return [esc(e.name),t.age,t.weight+' кг',e.fights.filter(f=>f.winner===t.number).length,e.places.find(x=>x.athleteId===id)?.place||'—']
 }))}<h3>Взвешивания</h3>${table(['Когда','Вес','Источник'],w.map(v=>[stamp(v.at),v.kg+' кг',esc(state.events.find(e=>e.id===v.eventId)?.name||coach(v.coachId))]))}</div>`)
}
function team(){return `<p class="muted">10 демонстрационных профилей. Для входа нужен личный PIN.</p><div class="profiles">${state.coaches.map(c=>`<div class="panel stack"><div class="row"><span class="avatar">${initials(c.name)}</span><div><h3>${esc(c.name)}</h3><span class="muted">${gym(c.branchId)}</span></div></div><div>${btn('trainer','Спортсмены · '+state.athletes.filter(a=>a.coachId===c.id&&!a.archived).length,'users',c.id)}</div></div>`).join('')}</div>`}
function gyms(){return `<div class="profiles">${branches.map(b=>`<div class="panel stack"><div><p class="muted">${b.city}</p><h2>${b.address}</h2></div><p>${b.hours}</p><p class="muted">${b.entry}</p><div class="row">${btn('gym','Занятия','calendar',b.id)}<a class="btn small" href="${b.gis}" target="_blank" rel="noopener">2ГИС</a></div></div>`).join('')}</div>`}
function timetable(){return `<div class="row between"><select id="br" aria-label="Зал"><option value="">Все филиалы</option>${halls(branch)}</select><span class="badge">Учебные занятия</span></div>
 <div class="panel">${table(['Зал','Группа','Дни','Начало','Минуты','Тренер',''],state.lessons.filter(l=>!branch||l.branchId===branch).map(l=>[gym(l.branchId),l.minAge===18?'18+':l.minAge+'–'+l.maxAge,esc(l.days),l.time,l.duration,esc(coach(l.coachId)),btn('lesson','Изменить','pencil',l.id)]))}</div>`}
const leadTable=data=>table(['Дата','Заявитель','Год','Филиал','Занятие','Статус'],data.map(a=>{
 const l=state.lessons.find(t=>t.id===a.lessonId)
 return [stamp(a.at),esc(a.alias),a.year,gym(l.branchId),esc(l.days)+' · '+l.time,`<select aria-label="Статус заявки" data-status="${a.id}">${['Новая','Связались','Записан','Закрыта'].map(s=>option(s,s,a.status)).join('')}</select>`]
}))
function requests(){return `<div class="panel stack"><h2>Заявки с сайта · ${state.requests.length}</h2><p class="muted">В учебном режиме контакт заменён номером гостя. Изменения видны во вкладках этого браузера.</p>${leadTable(state.requests)}</div>`}
function settings(){return `<div class="pair"><div class="panel stack"><h2>${esc(coach(state.coachId))}</h2><p class="muted">Личный PIN защищает профиль после общего входа.</p><div class="row">${btn('pin','Изменить PIN','lock')}${btn('logout','Выйти','log-out')}</div></div>
 <div class="panel stack"><h2>Резервная копия</h2><p class="muted">Последняя копия учебных данных хранится в этом браузере.</p><p class="muted" style="overflow-wrap:anywhere">${esc(state.lastBackup)}</p><div>${btn('backup','Создать копию','database')}</div></div></div>
 <div class="panel stack"><h2>Журнал действий</h2>${table(['Время · Барнаул','Тренер','Действие','Подробности'],state.audit.map(l=>[stamp(l.at),esc(coach(l.coachId)),esc(l.action),esc(l.detail||state.events.find(e=>e.id===l.subject)?.name||label(state.athletes.find(a=>a.id===l.subject)||{}))]))}</div>`}
document.addEventListener('change',async ev=>{
 if(ev.target.dataset.status)try{await write('request',{id:ev.target.dataset.status,status:ev.target.value});toast('Статус сохранён')}catch(e){toast(e.message)}
})
document.addEventListener('click',async ev=>{
 if(!ev.target.closest('#side,#hamb'))$('#side')?.classList.remove('open')
 const el=ev.target.closest('[data-op]')
 if(!el||!state)return
 const {op,id}=el.dataset
 try{
  if(op==='go')go(id)
  if(['control','brackets','results'].includes(op)){selectEvent(id);go(op)}
  if(op==='clear'){search='';branch='';trainer='';render()}
  if(op==='trainer'){trainer=id;branch='';search='';go('athletes')}
  if(op==='gym'){branch=id;go('schedule')}
  if(op==='card')card(id)
  if(op==='edit')athlete(id||null)
  if(op==='archive'){
   const a=state.athletes.find(a=>a.id===id)
   modal(`<form class="stack"><h2>${a.archived?'Восстановить карточку?':'Отправить в архив?'}</h2><p>${esc(label(a))}. История соревнований сохранится.</p><button class="btn primary">Подтвердить</button></form>`,()=>write('archive',{id,archived:!a.archived,revision:a.revision}))
  }
  if(op==='enroll'){
   const available=state.events.filter(e=>e.status==='registration'&&!e.entries.some(t=>t.athleteId===id))
   modal(`<form class="stack"><h2>Регистрация спортсмена</h2>${available.length?`<label class="field">Выберите турнир<select name="event">${available.map(e=>option(e.id,e.name)).join('')}</select></label><button class="btn primary">Зарегистрировать</button>`:'<p>Сейчас нет открытых турниров, куда можно добавить этого спортсмена.</p><button class="btn dark">К соревнованиям</button>'}</form>`,async f=>{
    const key=f.get('event');if(key){await act(key,{type:'register',athleteId:id});selectEvent(key)}go('events')
   })
  }
  if(op==='lesson'){
   const l=state.lessons.find(l=>l.id===id)
   modal(`<form class="stack"><h2>${gym(l.branchId)} · ${l.minAge}+</h2>
   <div class="row">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=>`<label><input type="checkbox" name="days" value="${d}" ${l.days.includes(d)?'checked':''}> ${d}</label>`).join('')}</div>
   <div class="pair"><label class="field">Начало<input type="time" required name="time" value="${l.time}"></label>
   <label class="field">Длительность, мин<input type="number" name="duration" value="${l.duration}" required min="10" max="240"></label></div>
   <label class="field">Тренер<select name="coachId">${trainers(l.coachId)}</select></label><button class="btn primary">Сохранить расписание</button></form>`,f=>write('lesson',{id,...Object.fromEntries(f),days:f.getAll('days').join(', ')}))
  }
  if(op==='pin')modal(`<form class="stack"><h2>Смена PIN</h2><label class="field">Текущий PIN<input name="old" type="password" required></label><label class="field">Новый PIN · 4–8 цифр<input type="password" name="pin" inputmode="numeric" pattern="[0-9]{4,8}" required></label><button class="btn primary">Изменить PIN</button></form>`,async f=>{await write('pin',Object.fromEntries(f));toast('PIN изменён')})
  if(op==='logout')await logout()
  if(op==='backup'){await write('backup',{});toast('Резервная копия создана')}
 }catch(err){toast(err.message)}
})
boot()

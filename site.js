import {demoFetch, Updates} from './browser.js'
import {branches} from './branches.js'
import {icon} from './icons.js'
import {mountMap} from './map.js'
const $=q=>document.querySelector(q)
const esc=x=>String(x??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k])
const getBranch=id=>branches.find(b=>b.id===id)
const range=l=>l.minAge===18?'18+':l.minAge+'–'+l.maxAge+' лет'
const opts=branches.map(b=>`<option value="${b.id}">${b.city==='Барнаул'?b.address:b.city+' · '+b.address}</option>`).join('')
const link=(url,txt)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${txt}</a>`
const routes=b=>`<div class="routes">${link(b.yandex,icon('navigation',15)+' Яндекс Карты')}${link(b.gis,icon('map-pin',15)+' 2ГИС')}</div>`
let catalog,slide=0,selected='b1',map
const coach=id=>esc(catalog.coaches.find(c=>c.id===id)?.name)
const yearOptions=(min,max)=>Array.from({length:max-min+1},(_,i)=>`<option>${catalog.year-min-i}</option>`).join('')
document.querySelectorAll('i[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))
const menu=open=>{$('#menu').classList.toggle('open',open);$('#burger').setAttribute('aria-expanded',open);$('#burger').innerHTML=icon(open?'x':'menu')}
$('#burger').onclick=()=>menu(!$('#menu').classList.contains('open'))
$('#menu').onclick=()=>menu(false)
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)})
const pop=$('#pop')
function show(html,media=false){
 pop.classList.toggle('media',media);$('#popup').innerHTML=html;pop.showModal()
}
$('#close').onclick=()=>pop.close()
pop.onclose=()=>{$('#popup').innerHTML=''}
pop.onclick=e=>{if(e.target===pop)pop.close()}
document.addEventListener('click',ev=>{
 const el=ev.target.closest('button,a')
 if(!el)return
 const d=el.dataset
 if(d.step){
  slide=(slide+Number(d.step)+3)%3
  document.querySelectorAll('.frames img').forEach((img,i)=>img.classList.toggle('current',i===slide))
  $('#slideNo').textContent='0'+(slide+1);$('#track').style.setProperty('--pos',(slide+1)/3*100+'%')
 }
 if('video'in d)show('<video aria-label="Как выбрать группу" controls playsinline autoplay muted src="./assets/guide.webm?v=4"></video>',true)
 if(d.photo)show(`<img alt="${d.photo==='team'?'Команда юных спортсменов':'Юный спортсмен в красных перчатках'}" src="./assets/${d.photo}.png">`,true)
 if(d.gym){map?.clear();choose(d.gym)}
 if(d.map)choose(d.map)
 if(d.book)signup(d.book)
 if(d.pick){
   $('#branch').value=d.pick;$('#choices').innerHTML=''
   if($('#year').value)findLessons()
   else $('#year').focus({preventScroll:true})
 }
})
function lesson(l,withBranch=false){
 const b=getBranch(l.branchId)
 return `<div class="lesson"><div><strong>${withBranch?b.address:range(l)}</strong><small>${withBranch?b.city:esc(l.discipline)}</small></div>
 <div><strong>${l.days} · ${l.time}</strong><small>${l.duration} мин</small></div>
 <div><strong>${coach(l.coachId)}</strong>${withBranch?`<div class="row"><a href="#gyms" data-map="${b.id}">На карте</a>${link(b.gis,'Маршрут')}</div>`:'<small>Тренер</small>'}</div>
 <button data-book="${l.id}">Записаться</button></div>`
}
function choose(id){
 selected=id
 $('#hint').textContent='Нажмите на свободное место на карте, чтобы найти ближайший зал по прямой.'
 const b=getBranch(id)
 map?.select(id)
 $('#gymSelect').value=id
 document.querySelectorAll('[data-gym]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.gym===id)))
 $('#gym').innerHTML=`<div><p>${b.city}</p><h3>${b.address}</h3></div><p>${b.entry}</p><p><strong>Режим работы зала</strong><br>${b.hours}${id==='b3'?' · предварительно':''}</p>
 <div class="row">${link(b.photos,'Фото зала')+link(b.reviews,'Отзывы')}<a href="#schedule">Занятия и тренеры</a></div>
 <p><strong>Построить маршрут</strong></p>${routes(b)}
 <a href="#signup" data-pick="${id}" class="cta">Записаться в этот зал</a>`
 if(!catalog)return
 const groups=catalog.lessons.filter(l=>l.branchId===id)
 $('#coachesHall').textContent='Тренеры зала · '+b.address
 $('#lessons').innerHTML=groups.map(l=>lesson(l)).join('')
 $('#teachers').innerHTML=catalog.coaches.filter(c=>groups.some(l=>l.coachId===c.id)).map(c=>{
  const ages=groups.filter(l=>l.coachId===c.id).map(l=>range(l)).join(' · ')
  return `<div class="teacher"><span class="face">${esc(c.name.split(' ').map(s=>s[0]).join(''))}</span><div><h3>${esc(c.name)}</h3><span class="note">${ages}</span></div></div>`
 }).join('')
}
function findLessons(){
 if(!catalog)return
 const age=catalog.year-Number($('#year').value),id=$('#branch').value
 const matches=catalog.lessons.filter(l=>l.minAge<=age&&l.maxAge>=age&&(!id||l.branchId===id))
 if(id)choose(id)
 $('#choices').innerHTML=matches.length?`<h3>${range(matches[0])} · ${esc(matches[0].discipline)}</h3><p>Учебное расписание, время Барнаула. Возраст рассчитан по году рождения. Группу нужно подтвердить у тренера.</p>${matches.map(l=>lesson(l,true)).join('')}`:'<p>Для этого возраста подходящих групп пока нет. Общий набор с четырёх лет.</p>'
}
function signup(id){
 const l=catalog.lessons.find(t=>t.id===id),b=getBranch(l.branchId)
 const year=Number($('#year').value)
 show(`<form class="signup"><h2>Запись на тренировку</h2>
 <div><strong>${b.city}, ${b.address}</strong>${routes(b)}</div>
 <div><strong>${esc(l.discipline)} · ${range(l)}</strong><p>${l.days} в ${l.time} · ${l.duration} мин<br>Тренер · ${coach(l.coachId)}</p></div>
 <label class="sel">${icon('calendar-days')}<select name="year" required aria-label="Год рождения для заявки"><option value="">Год рождения</option>${yearOptions(l.minAge,l.maxAge)}</select>${icon('chevron-down')}</label>
 <p>Демонстрационная запись. Система присвоит вам номер гостя. Настоящие контакты не нужны.</p>
 <label><input type="checkbox" required name="demo"> Использую вымышленные данные. Заявка останется в этом браузере.</label>
 <button class="cta">Отправить тестовую заявку</button><p role="alert"></p></form>`)
 const f=pop.querySelector('form')
 if(year)f.elements.year.value=year
 f.onsubmit=async ev=>{
  ev.preventDefault();const button=f.querySelector('button');button.disabled=true
  try{
    const r=await demoFetch('/api/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({year:+f.elements.year.value,lessonId:l.id,demo:f.elements.demo.checked})})
    const data=await r.json();if(!r.ok)throw Error(data.error)
    $('#popup').innerHTML=`<div class="signup"><h2>Заявка сохранена</h2><strong>${esc(data.alias)} · ${b.address}</strong><p>Демо-заявка появилась в разделе «Заявки» кабинета тренера. Реальной записи в клуб не произошло.</p><button id="finish" class="cta">Готово</button></div>`
    $('#finish').onclick=()=>pop.close()
  }catch(err){button.disabled=false;f.querySelector('[role=alert]').textContent=err.message}
 }
}
$('#branch').insertAdjacentHTML('beforeend',opts);$('#gymSelect').innerHTML=opts
$('#gymSelect').onchange=ev=>choose(ev.target.value)
$('#gymTabs').innerHTML=branches.map(b=>`<button data-gym="${b.id}">${b.address}</button>`).join('')
map=mountMap($('#map'),selected,choose,(id,km)=>{
 $('#hint').textContent='Ближайший зал от выбранной точки — '+getBranch(id).address+', около '+km.toFixed(1).replace('.',',')+' км по прямой. Для поездки проверьте маршрут.'
});choose(selected)
$('#pick').onsubmit=ev=>{ev.preventDefault();findLessons();$('#signup').scrollIntoView({block:'start'})}
$('#pick').onchange=()=>{if($('#choices').innerHTML)findLessons()}
async function init(){
 try{
  const res=await demoFetch('/api/catalog')
  if(!res.ok)throw Error()
  catalog=await res.json()
  $('#year').insertAdjacentHTML('beforeend',yearOptions(4,17))
  choose(selected)
  $('#cups').innerHTML=catalog.events.map(e=>`<div class="cup"><div><strong>${esc(e.name)}</strong><small>${new Date(e.start+25200000).toLocaleDateString('ru-RU',{timeZone:'UTC'})}</small></div><span>${({live:'Идёт турнир',ready:'Сетки готовы',finished:'Завершён'})[e.status]}</span><a href="./board.html?id=${e.id}&mat=1" target="_blank" rel="noopener">${e.status==='finished'?'Результаты':'Онлайн-табло'}</a></div>`).join('')
 }catch{ $('#choices').innerHTML='<p>Разрешите хранение данных в браузере и обновите страницу.</p>' }
}
init()

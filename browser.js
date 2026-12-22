import {club} from './club.js'
import {ring} from './ring.js'
import {view,demoEvent,pastEvent} from './engine.js'
import {branches} from './branches.js'

const key='overhand:pages:3'
const session=key+':profile'
const uid=()=>crypto.randomUUID()
function firstRun(now){
 const year=Number(new Date(now+25200000).toISOString().slice(0,4))
 const coaches=['Антон Крылов','Вера Невская','Никита Усов','Дмитрий Камышев','Яна Сомова','Тимур Орехов','Софья Ларина','Влад Туманов','Сергей Волков','Артур Белов'].map((name,i)=>({name,id:'c'+(i+1),branchId:'b'+(i%5+1)}))
 const pins=Object.fromEntries(coaches.map(({id},i)=>[id,String(1101+i)]))
 const lessons=branches.flatMap(({id},i)=>[[4,6],[7,10],[11,13],[14,17],[18,100]].map(([minAge,maxAge],j)=>({
   id:id+'-g'+j,branchId:id,coachId:'c'+(1+i+5*(j%2)),minAge,maxAge,
   days:i===2?'Вт, Чт, Сб':(i+j)%2?'Вт, Чт':'Пн, Ср, Пт',time:['15:00','16:00','17:00','18:15','19:30'][j],
   duration:j<2?45:60,discipline:j?'Смешанные единоборства':'Основы движения'
 }))).sort((a,b)=>a.time.localeCompare(b.time))
 const requests=['Новая','Связались','Записан'].map((status,i)=>({id:uid(),at:now-i*4000000,year:year-8-i,lessonId:'b'+(i+1)+'-g1',status,alias:'Гость 00'+(i+1)}))
 const names='Марк Лев Денис Кирилл Артём Иван Даниил Андрей Егор Никита Максим Олег Степан Илья Виктор Роман Артур Елисей Богдан Антон Назар Владислав Матвей Юрий Семён Игорь Мирон Ян Василий Михаил Владимир Тимур'.split(' ')
 const athletes='Алмазов Бегунов Валиков Громов Дымов Ершов Жуков Зимин Игнатов Каменев Лоскутов Мельников Небесов Озеров Полозов Рябов Свиридов Титов Углов Филин Холодов Чайкин Шилов Яровой Андреев Быстров Ветров Голубев Денисов Елисеев Жаров Зайцев'.split(' ').map((last,i)=>({
   id:'a'+(i+1),last,first:names[i],middle:'',sex:'M',birth:(year-14)+'-'+String(1+i%12).padStart(2,'0')+'-'+String(1+i%27).padStart(2,'0'),
   weight:[39,43,47,51][Math.floor(i/8)]-i%7/10,branchId:'b'+(1+i%5),coachId:'c'+(1+i%10),club:'Команда '+(i%5+1),archived:false,revision:1
 }))
 const events=[demoEvent(athletes,now),pastEvent(athletes,now)].map((data,i)=>{
   const id=i?'archive':'demo'
   data.id=id
   return {id,data,revision:1,locks:{}}
 })
 const weights=[...events,null].flatMap((e,j)=>athletes.map((a,i)=>({id:96-32*j-i,athleteId:a.id,kg:e?a.weight:a.weight-0.5,at:e?e.data.start:now-30*86400000,coachId:e?'c1':a.coachId,eventId:e?.id||null})))
 const audit=[{id:1,at:now,coachId:null,action:'Демо создано',subject:'demo',detail:'32 участника, 2 площадки'}]
 return {athletes,coaches,branches,lessons,requests,weights,audit,events,pins,lastBackup:'Копий пока нет'}
}

function processRequest(url,options){
 const {pathname,searchParams:query}=new URL(url,location.href)
 const path=pathname.replace(/^\/api\//,'')
 const b=options?.body?JSON.parse(options.body):null
 const now=Date.now(),owner=options?.headers?.['X-Window']||''
 const saved=localStorage.getItem(key)
 const s=saved?JSON.parse(saved):firstRun(now)
 const profile=sessionStorage.getItem(session)
 const ctx={uid,now,query,owner,loggedIn:profile!==null,coachId:profile||null,
   login(id){sessionStorage.setItem(session,id||'');ctx.coachId=id;ctx.loggedIn=true},
   logout(){
     for(const row of s.events)for(const [mat,l] of Object.entries(row.locks))if(l.owner===owner)delete row.locks[mat]
     sessionStorage.removeItem(session);ctx.coachId=null;ctx.loggedIn=false
   },
   log(action,subject='',detail=''){
     s.audit.unshift({id:(s.audit[0]?.id||0)+1,at:now,coachId:ctx.coachId,action,subject,detail})
     s.audit.length=Math.min(200,s.audit.length)
   },
   snapshot(){
     const events=s.events.map(row=>({...view(row.data,now),revision:row.revision,
       locks:Object.fromEntries(Object.entries(row.locks).filter(([,l])=>l.expires>now).map(([m,l])=>[m,{coachId:l.coachId,expires:l.expires,mine:l.owner===owner&&l.coachId===ctx.coachId}]))}))
     const {athletes,coaches,branches,lessons,requests,weights,audit,lastBackup}=s
     return {coachId:ctx.coachId,now,athletes,coaches,branches,lessons,requests,weights,audit,events,lastBackup,boardOrigin:''}
   }
 }
 const handler=['event','board','pulse'].includes(path)?ring:club
 const value=handler(s,path,b,ctx)
 if(!saved||b) {
   const encoded=JSON.stringify(s)
   if(encoded!==saved)localStorage.setItem(key,encoded)
 }
 return value??{ok:true}
}
export async function demoFetch(url,options){
 try{
   const action=()=>processRequest(url,options)
   const result=navigator.locks?await navigator.locks.request(key,action):action()
   return Response.json(result)
 }catch(e){
   return Response.json({error:e.message},{status:e.code>=400&&e.code<600?e.code:400})
 }
}

export class Updates {
 constructor(){
   this.changed=e=>{if(e.key===key)this.onmessage?.()}
   window.addEventListener('storage',this.changed)
   queueMicrotask(()=>this.onmessage?.())
 }
 close(){window.removeEventListener('storage',this.changed)}
}

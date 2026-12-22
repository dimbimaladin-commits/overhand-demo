// The static demo uses the club's tournament engine and the state kept in this
// browser. Each tab owns its own leases. Only the public projection goes to TV.
import {createEvent, view, mutate, matActions} from './engine.js'

const verbs = {
  register:'Заявка на турнир', confirm:'Подтверждение', weigh:'Взвешивание',
  admit:'Допуск', remove:'Снятие заявки', draw:'Жеребьёвка', reopen:'Возврат к регистрации',
  swap:'Перестановка', approve:'Утверждение', claim:'Взятие площадки',
  release:'Освобождение площадки', start:'Старт', pause:'Пауза', resume:'Продолжение',
  finish:'Завершение боя', endRound:'Конец раунда', break:'Перерыв', hold:'Задержка',
  unhold:'Снятие задержки', result:'Результат', correct:'Исправление', move:'Перенос'
}
const check = (ok, message, code = 400) => {
  if (!ok) throw Object.assign(new Error(message), {code})
}
const leaseMs = 45000
const mine = (lease, ctx) => lease && lease.expires > ctx.now &&
  lease.owner === ctx.owner && lease.coachId === ctx.coachId

export function ring(s, path, b, ctx) {
  const {now, coachId, owner} = ctx
  if (path === 'board' && b == null) {
    const id = ctx.query.get('id')
    const event = s.events.find(row => row.id === id)?.data
    check(event && ['ready','live','finished'].includes(event.status), 'Табло недоступно', 404)
    return {event:view(event, now, true), now, boardOrigin:ctx.boardOrigin || ''}
  }
  check(b && typeof b === 'object' && !Array.isArray(b), 'Неверный запрос', 405)
  check(ctx.loggedIn && coachId && s.coaches.some(c => c.id === coachId), 'Войдите в кабинет', 401)
  check(owner, 'Не удалось определить окно')
  if (path === 'pulse') {
    for (const row of s.events) {
      for (const lease of Object.values(row.locks || {})) {
        if (mine(lease, ctx)) lease.expires = now + leaseMs
      }
    }
    return {now}
  }
  check(path === 'event', 'Адрес не найден', 404)
  const a = b.action
  check(a && typeof a.type === 'string', 'Укажите действие')
  if (a.type === 'create') {
    const data = createEvent(a.config, now)
    data.id = ctx.uid()
    s.events.unshift({id:data.id, data, revision:1, locks:{}})
    ctx.log('Новый турнир', data.name)
    return {id:data.id}
  }

  const row = s.events.find(r => r.id === b.id)
  check(row, 'Нет такого турнира', 404)
  const control = a.type === 'claim' || a.type === 'release'
  if (control || matActions.has(a.type)) {
    check(Number.isInteger(a.mat) && a.mat >= 1 && a.mat <= row.data.mats, 'Проверьте площадку')
    const lease = row.locks?.[a.mat]
    if (a.type === 'claim') {
      check(!lease || lease.expires <= now || mine(lease, ctx), 'Площадкой управляет другой оператор', 409)
      row.locks ??= {}
      row.locks[a.mat] = {owner, coachId, expires:now + leaseMs}
    } else {
      check(mine(lease, ctx), 'Сначала возьмите площадку под управление', 403)
      if (a.type === 'release') delete row.locks[a.mat]
    }
  }
  if (!control) {
    check(row.revision === b.revision, 'Состояние турнира изменилось. Повторите действие по свежим данным.', 409)
    // Work on a copy so a failed draw or correction cannot partially alter the event.
    const data = JSON.parse(JSON.stringify(row.data))
    mutate(data, a, {athletes:s.athletes, coachId}, now)
    if (a.type === 'weigh') {
      const card = s.athletes.find(p => p.id === a.athleteId)
      check(card, 'Спортсмен не найден', 404)
      const kg = Number(a.weight)
      s.weights.unshift({id:ctx.uid(), athleteId:card.id, kg, at:now, coachId, eventId:row.id})
      card.weight = kg
      card.revision++
    }
    row.data = data
    row.revision++
  }
  ctx.log(verbs[a.type], [row.data.name, a.mat && 'Площадка ' + a.mat,
    a.number && 'Бой №' + a.number, a.athleteId].filter(Boolean).join(' · '))
  return {id:row.id}
}

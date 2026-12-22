// Browser-only demonstration. The sample login and PINs simulate selecting a
// profile. No authentication, personal information or submissions go online.
const check = (ok, message, code = 400) => {
  if (!ok) throw Object.assign(new Error(message), {code})
}
function field(value, optional = false) {
  check(typeof value === 'string' && (optional || value.trim()) &&
    value.length <= 70 && !/[<>\x00-\x1f]/.test(value), 'Проверьте текстовые поля.')
  return value.trim().replace(/\s+/g, ' ')
}
const normalized = name => name.trim().toLowerCase().replaceAll('ё', 'е')
const byId = (rows, id) => rows.find(row => row.id === id)
const localDate = now => new Date(now + 7 * 3600000).toISOString().slice(0, 10)
const choices = s => s.coaches.map(({id, name, branchId}) => ({id, name, branchId}))
const ok = () => ({ok:true})

function saveAthlete(s, b, ctx) {
  const prev = b.id ? byId(s.athletes, field(b.id)) : null
  if (b.id) check(prev && prev.revision === b.revision, 'Карточка изменилась. Откройте её заново.', 409)
  const last = field(b.last), first = field(b.first), middle = field(b.middle || '', true)
  const birth = field(b.birth), weight = Number(b.weight), club = field(b.club || 'OVERHAND')
  check(['M','F'].includes(b.sex) && Number.isFinite(weight) && weight >= 1 && weight <= 500, 'Проверьте пол и вес')
  check(/^\d{4}-\d{2}-\d{2}$/.test(birth) && birth >= '1900-01-01' && birth <= localDate(ctx.now) &&
    Number.isFinite(Date.parse(birth)) && new Date(birth).toISOString().slice(0,10) === birth, 'Проверьте дату рождения')
  check(byId(s.branches, b.branchId) && byId(s.coaches, b.coachId), 'Проверьте филиал и тренера')
  const duplicate = s.athletes.some(a => a !== prev && a.birth === birth &&
    normalized(a.first) === normalized(first) && normalized(a.last) === normalized(last))
  check(!duplicate, 'Спортсмен с такими ФИО и датой рождения уже есть. Проверьте также архив.', 409)
  const id = prev?.id || ctx.uid()
  if (weight !== prev?.weight || b.recordWeight === true) {
    s.weights.unshift({id:ctx.uid(), athleteId:id, kg:weight, at:ctx.now, coachId:ctx.coachId, eventId:null})
  }
  const card = {id, last, first, middle, birth, sex:b.sex, weight, branchId:b.branchId,
    coachId:b.coachId, club, archived:!!prev?.archived, revision:(prev?.revision || 0) + 1}
  if (prev) Object.assign(prev, card)
  else s.athletes.push(card)
  ctx.log(prev ? 'Изменение спортсмена' : 'Новый спортсмен', [last,first].join(' '))
  return {id}
}

function backup(s, ctx) {
  if (ctx.backup) return ctx.backup()
  // Keep only the last snapshot. Omit PINs, previous backups and transient leases.
  const {athletes, coaches, branches, lessons, requests, weights, audit} = s
  const events = s.events.map(({id, data, revision}) => ({id, data, revision, locks:{}}))
  s.backup = JSON.parse(JSON.stringify({athletes, coaches, branches, lessons, requests, weights, audit, events}))
  return 'Копия от ' + new Date(ctx.now).toLocaleString('ru-RU', {timeZone:'Asia/Barnaul'}) + ' · Барнаул'
}

export function club(s, path, b, ctx) {
  const {now, coachId, loggedIn} = ctx
  const year = Number(localDate(now).slice(0,4))
  if (b == null) {
    switch (path) {
      case 'health': return {app:'overhand-demo', ok:true}
      case 'catalog': {
        const events = s.events.map(row => row.data)
          .filter(e => ['ready','live','finished'].includes(e.status))
          .map(({id, name, status, start}) => ({id, name, status, start}))
        return {year, lessons:s.lessons.slice().sort((a,b) => a.time.localeCompare(b.time)), coaches:choices(s), events}
      }
      case 'session': return loggedIn ? {coachId, choices:choices(s)} : {}
      case 'state':
        check(loggedIn && coachId, 'Войдите в кабинет', 401)
        return ctx.snapshot()
      default: check(false, 'Адрес не найден', 404)
    }
  }
  check(typeof b === 'object' && !Array.isArray(b), 'Некорректные данные')
  if (path === 'apply') {
    const lesson = byId(s.lessons, field(b.lessonId))
    const age = year - b.year
    check(lesson && Number.isInteger(b.year) && age >= lesson.minAge && age <= lesson.maxAge &&
      b.demo === true, 'Проверьте год рождения и группу')
    const alias = 'Гость ' + String(s.requests.length + 1).padStart(3, '0')
    s.requests.unshift({id:ctx.uid(), at:now, year:b.year, lessonId:lesson.id, status:'Новая', alias})
    return {alias}
  }
  if (path === 'login') {
    check(field(b.login) === 'coach' && b.password === 'Overhand!32', 'Проверьте логин и пароль.', 401)
    ctx.login(null)
    return ok()
  }
  if (path === 'logout') {
    ctx.logout()
    return ok()
  }
  check(loggedIn, 'Сеанс завершён. Войдите снова.', 401)
  if (path === 'identify') {
    const coach = byId(s.coaches, field(b.coachId))
    check(coach && typeof b.pin === 'string' && b.pin === String(s.pins[coach.id]), 'Неверный PIN тренера', 403)
    ctx.login(coach.id)
    ctx.log('Вход', coach.name)
    return ok()
  }
  check(coachId && byId(s.coaches, coachId), 'Выберите тренера и введите PIN', 401)
  switch (path) {
    case 'pulse':
      for (const row of s.events) {
        for (const lease of Object.values(row.locks || {})) {
          if (lease.owner === ctx.owner && lease.coachId === coachId && lease.expires > now) lease.expires = now + 45000
        }
      }
      return {now}
    case 'backup':
      s.lastBackup = backup(s, ctx)
      ctx.log('Резервная копия', s.lastBackup)
      return {lastBackup:s.lastBackup}
    case 'pin':
      check(b.old === String(s.pins[coachId]) && typeof b.pin === 'string' && /^\d{4,8}$/.test(b.pin),
        'Проверьте текущий PIN. Новый должен содержать 4–8 цифр.')
      s.pins[coachId] = b.pin
      ctx.log('Смена PIN', '')
      return ok()
    case 'athlete': return saveAthlete(s, b, ctx)
    case 'archive': {
      const card = byId(s.athletes, field(b.id))
      check(typeof b.archived === 'boolean' && card && card.revision === b.revision, 'Карточка изменилась', 409)
      card.archived = b.archived
      card.revision++
      ctx.log(b.archived ? 'В архив' : 'Восстановление', card.last + ' ' + card.first)
      return ok()
    }
    case 'request': {
      const request = byId(s.requests, field(b.id))
      check(request && ['Новая','Связались','Записан','Закрыта'].includes(b.status), 'Проверьте заявку')
      request.status = b.status
      ctx.log('Статус заявки', request.alias + ' · ' + b.status)
      return ok()
    }
    case 'lesson': {
      const days = field(b.days), time = field(b.time), duration = Number(b.duration)
      check(days.split(', ').every(d => ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].includes(d)) &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && Number.isInteger(duration) && duration >= 10 && duration <= 240,
      'Проверьте дни и время')
      const lesson = byId(s.lessons, field(b.id))
      check(lesson && byId(s.coaches, b.coachId), 'Проверьте занятие')
      Object.assign(lesson, {days, time, duration, coachId:b.coachId})
      s.lessons.sort((a,b) => a.time.localeCompare(b.time))
      ctx.log('Изменение расписания', lesson.discipline + ' · ' + days + ' · ' + time)
      return ok()
    }
    default: check(false, 'Адрес не найден', 404)
  }
}

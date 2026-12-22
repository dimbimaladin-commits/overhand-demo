// In-memory domain logic. The caller serializes mutations, checks coach / mat
// permissions and persists the resulting event atomically with the audit entry.
function randomInt(n) {
  const values = new Uint32Array(1);
  const ceiling = Math.floor(4294967296/n)*n;
  do crypto.getRandomValues(values); while (values[0] >= ceiling);
  return values[0] % n;
}

export const matActions = new Set([
  'start', 'pause', 'resume', 'endRound', 'break', 'finish', 'result',
  'correct', 'move', 'hold', 'unhold',
]);
const requireThat = (ok, message) => { if (!ok) throw new Error(message); };
const text = (value, label, max = 120) => {
  requireThat(typeof value === 'string' && value.trim() && value.trim().length <= max &&
    !/[<>\u0000-\u001f]/.test(value),
    'Заполните поле «' + label + '» (до ' + max + ' знаков).');
  return value.trim();
};
const numeric = (value, min, max, label, integer = true) => {
  const num = typeof value === 'string' && value.trim() ? Number(value) : value;
  requireThat(Number.isFinite(num) && (!integer || Number.isInteger(num)) && num >= min && num <= max,
    'Проверьте поле «' + label + '». Диапазон от ' + min + ' до ' + max + '.');
  return num;
};
const kg = value => numeric(value, 0.01, 500, 'Вес в кг', false);
const choice = (value, options, label) => {
  requireThat(options.includes(value), 'Проверьте поле «' + label + '».');
  return value;
};
const localDay = ms => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
const uniqueNames = categories => new Set(categories.map(c => c.name.toLowerCase())).size === categories.length;

export function createEvent(config, now = Date.now()) {
  requireThat(Array.isArray(config?.categories) && config.categories.length > 0 &&
    config.categories.length <= 32, 'Нужно указать от 1 до 32 категорий.');
  const categories = config.categories.map(c => {
    const minAge = numeric(c?.minAge, 0, 120, 'Возраст от');
    return {
      name: text(c.name, 'Категория', 80), minAge,
      maxAge: numeric(c.maxAge, minAge, 120, 'Возраст до'),
      maxWeight: kg(c.maxWeight), sex: choice(c.sex ?? 'any', ['M', 'F', 'any'], 'Пол'),
    };
  });
  requireThat(uniqueNames(categories), 'Названия категорий должны отличаться.');
  return {
    id: null, created: now, status: 'registration', nextNumber: 1,
    name: text(config.name, 'Название'), start: numeric(config.start, 0, 7258118400000, 'Дата и время'),
    discipline: text(config.discipline, 'Дисциплина'), venue: text(config.venue, 'Место проведения', 240),
    mats: numeric(config.mats, 1, 8, 'Площадки'), rounds: numeric(config.rounds, 1, 10, 'Раунды'),
    roundSec: numeric(config.roundSec, 1, 3600, 'Раунд'),
    breakSec: numeric(config.breakSec, 0, 3600, 'Перерыв'),
    restSec: numeric(config.restSec, 0, 86400, 'Отдых'),
    changeSec: numeric(config.changeSec, 0, 3600, 'Смена участников'),
    format: choice(config.format || 'auto', ['auto','olympic','round'], 'Формат'),
    separate: config.separate === true, ageMode: choice(config.ageMode || 'date', ['year','date'], 'Возраст'),
    categories, entries: [], fights: [], draws: [], holds: {}, delays: {}, logs: [],
  };
}

function suggest(e, entry) {
  return e.categories.filter(c => c.minAge <= entry.age && entry.age <= c.maxAge &&
    (c.sex === 'any' || c.sex === entry.sex) && entry.weight <= c.maxWeight)
    .sort((a,b) => a.maxWeight-b.maxWeight)[0]?.name || '';
}

function registration(e, a, ctx, now) {
  requireThat(e.status === 'registration', 'Регистрация закрыта. Черновик можно вернуть на этап регистрации.');
  const item = e.entries.find(x => x.athleteId === a.athleteId);
  if (a.type === 'register') {
    requireThat(!item, 'Спортсмен уже зарегистрирован.');
    const person = ctx.athletes.find(p => p.id === a.athleteId && !p.archived);
    requireThat(person, 'Спортсмен не найден в активной базе.');
    const date = localDay(e.start);
    const birth = person.birth;
    requireThat(/^\d{4}-\d{2}-\d{2}$/.test(birth) && birth <= date, 'Проверьте дату рождения.');
    const yearAge = Number(date.slice(0,4)) - Number(birth.slice(0,4));
    const actualAge = yearAge - Number(date.slice(5) < birth.slice(5));
    const entry = {
      athleteId: person.id, number: e.nextNumber, birth, actualAge,
      age: e.ageMode === 'year' ? yearAge : actualAge, weight: kg(person.weight),
      sex: person.sex, club: person.club || '', confirmed: false, weighed: false,
      admitted: false, coachId: null, registeredAt: now,
    };
    entry.category = suggest(e, entry);
    e.entries.push(entry);
    e.nextNumber++;
    return;
  }
  requireThat(item, 'Участник не зарегистрирован.');
  if (a.type === 'remove') {
    e.entries.splice(e.entries.indexOf(item), 1);
    return;
  }
  requireThat(!item.admitted, 'Участник уже допущен.');
  if (a.type === 'confirm') {
    requireThat(!item.confirmed, 'Участие уже подтверждено.');
    item.confirmed = true;
    item.confirmedAt = now;
    return;
  }
  requireThat(item.confirmed, 'Сначала подтвердите участие.');
  if (a.type === 'weigh') {
    item.weight = kg(a.weight);
    item.weighed = true;
    item.weighedAt = now;
    item.weighedBy = ctx.coachId;
    item.category = suggest(e, item);
    return;
  }
  requireThat(a.type === 'admit', 'Неизвестная команда регистрации.');
  requireThat(item.weighed, 'Сначала взвесьте спортсмена.');
  requireThat(item.category && item.category === (a.category ?? item.category),
    'Проверьте параметры участника и предложенную категорию.');
  requireThat(ctx.athletes.some(x => x.id === item.athleteId && !x.archived), 'Проверьте архив спортсменов.');
  item.admitted = true;
  item.admittedAt = now;
  item.coachId = ctx.coachId;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; --i) {
    const j = randomInt(i+1);
    [items[i],items[j]] = [items[j],items[i]];
  }
  return items;
}

// Distribute consecutive teammates into different halves, then quarters, etc.
// The leaves here exclude byes. An empty team label never groups strangers.
function seedNumbers(entries, separate) {
  const shuffled = shuffle(entries.map(x => x.number));
  if (!separate) return shuffled;
  const clubs = new Map(), byNumber = new Map(entries.map(x => [x.number, x]));
  for (const n of shuffled) {
    const key = byNumber.get(n).club.trim().toLowerCase() || n;
    if (!clubs.has(key)) clubs.set(key, []);
    clubs.get(key).push(n);
  }
  const numbers = [...clubs.values()].sort((a,b) => b.length-a.length).flat();
  const leaf = [], seeds = Array(entries.length);
  for (let i=0; i<entries.length; i++) leaf.push(i);
  const scatter = slots => {
    if (slots.length <= 1) return slots;
    const half = Math.ceil(slots.length/2);
    const one = scatter(slots.slice(0, half));
    const two = scatter(slots.slice(half));
    return one.flatMap((n, i) => i < two.length ? [n,two[i]] : [n]);
  };
  scatter(leaf).forEach((slot,i) => { seeds[slot] = numbers[i]; });
  return seeds;
}

// Build a DAG with direct references to previous fights. Byes pass through
// without creating a result, a slot in the schedule or a mandatory rest period.
function makeMatches(draw) {
  const {category, format, numbers} = draw;
  const all = [];
  if (format === 'round') {
    const ring = numbers.slice();
    if (ring.length % 2) ring.push(null);
    const stages = ring.length-1;
    for (let stage=1; stage<=stages; stage++) {
      for (let j=0; j<ring.length/2; j++) {
        const red = ring[j], blue = ring[ring.length-1-j];
        if (red && blue) all.push({category, format, stage, stages, j, red, blue});
      }
      ring.splice(1,0,ring.pop());
    }
    return all;
  }
  const stages = Math.ceil(Math.log2(numbers.length));
  const size = 2 ** stages;
  let slots = [], n = 0;
  // Spread free passes evenly across both sides of the bracket.
  const unpaired = size - numbers.length;
  for (let i=0; i<size/2; i++) {
    slots.push(numbers[n++]);
    const bye = Math.floor((i+1)*unpaired*2/size) > Math.floor(i*unpaired*2/size);
    slots.push(bye ? null : numbers[n++]);
  }
  for (let stage=1; stage<=stages; stage++) {
    const next = [];
    for (let i=0; i<slots.length; i+=2) {
      const red = slots[i], blue = slots[i+1];
      if (!blue) next.push(red);
      else {
        const f = {category,format,stage,stages,j:i/2,red,blue};
        all.push(f);
        next.push(f);
      }
    }
    slots = next;
  }
  return all;
}

function schedule(e, draws) {
  const nodes = draws.flatMap(makeMatches).sort((a,b) => a.stage-b.stage || a.j-b.j);
  nodes.forEach((f,i) => { f.number = i + 1; });
  e.fights = nodes.map(({number, category, format, stage, stages, red, blue}, i) => ({
    number, mat: i % e.mats + 1, order: number, category, format, stage, stages,
    fromRed: red?.number ?? null, fromBlue: blue?.number ?? null,
    red: typeof red === 'number' ? red : null, blue: typeof blue === 'number' ? blue : null,
    winner: null, method: null, plan: null, started: null, ended: null, round: 1,
    status: 'queue', remaining: e.roundSec*1000, phaseAt: null,
  }));
  const projections = forecast(e, e.start);
  e.fights.forEach((f,i) => { f.plan = projections[i].estimate; });
  e.draws = draws;
  e.status = 'draft';
}

function drawAction(e, a, ctx, now) {
  if (a.type === 'draw') {
    requireThat(['registration','draft'].includes(e.status), 'Утверждённую сетку нельзя заменить.');
    const draws = [];
    for (const c of e.categories) {
      const pool = e.entries.filter(x => x.admitted && x.category === c.name);
      if (!pool.length) continue;
      requireThat(pool.length > 1, 'В категории «' + c.name + '» один участник. Добавьте соперника или снимите заявку.');
      const format = e.format !== 'auto' ? e.format : pool.length === 3 ? 'round' : 'olympic';
      requireThat(pool.length <= (format === 'round' ? 32 : 256),
        'Лимит категории в демо составляет 32 участника для круга и 256 для сетки на выбывание.');
      draws.push({category:c.name, format, numbers:seedNumbers(pool, e.separate && format === 'olympic')});
    }
    requireThat(draws.length, 'Сначала допустите минимум двух спортсменов одной категории.');
    schedule(e,draws);
    return;
  }
  requireThat(e.status === 'draft', 'Для этой команды нужен черновик сетки.');
  if (a.type === 'reopen') {
    e.fights = [];
    e.draws = [];
    e.status = 'registration';
    return;
  }
  if (a.type === 'swap') {
    const draws = structuredClone(e.draws);
    const draw = draws.find(d => d.numbers.includes(a.a) && d.numbers.includes(a.b));
    requireThat(draw && a.a !== a.b, 'Выберите двух разных участников одной категории.');
    const nums = draw.numbers, i = nums.indexOf(a.a), j = nums.indexOf(a.b);
    [nums[i], nums[j]] = [nums[j], nums[i]];
    schedule(e,draws);
    return;
  }
  requireThat(a.type === 'approve', 'Неизвестная команда для сетки.');
  e.status = 'ready';
  e.approvedBy = ctx.coachId;
  e.approvedAt = now;
}

const left = (f,now) => Math.max(0, f.remaining -
  (['round','break'].includes(f.status) ? Math.max(0,now-f.phaseAt) : 0));
const isActive = f => !['queue','done'].includes(f.status);

function projectedEnd(e,f,start,now) {
  if (f.ended !== null) return f.ended;
  const round = e.roundSec*1000, rest = e.breakSec*1000;
  if (f.status === 'queue') return start + e.rounds*round + (e.rounds-1)*rest;
  const future = e.rounds-f.round;
  if (f.status === 'break') return now + left(f,now) + future*round + (future-1)*rest;
  return now + (f.status === 'roundEnd' ? 0 : left(f,now)) + future*(round+rest);
}

// One topological pass, independent clocks. Time on a different mat only
// affects a fight through a shared athlete or an explicit predecessor.
function forecast(e,now) {
  const next = new Map(), available = new Map(), finish = new Map();
  const delayed = new Set();
  return e.fights.map(f => {
    const mat = f.mat;
    const eligible = Math.max(0, ...[f.fromRed,f.fromBlue]
      .filter(Boolean).map(n => finish.get(n) + e.restSec*1000),
      available.get(f.red) || 0, available.get(f.blue) || 0);
    const readyAt = Math.max(eligible,next.get(mat) || 0);
    let estimate = f.started;
    if (estimate === null) {
      estimate = Math.max(eligible,next.get(mat) ?? e.actualStart ?? e.start);
      if (!delayed.has(mat)) {
        const hold = e.holds[mat];
        estimate += (e.delays[mat] || 0) + (hold?.addTime ? Math.max(0,now-hold.start) : 0);
        delayed.add(mat);
      }
    }
    const end = projectedEnd(e,f,estimate,now);
    finish.set(f.number,end);
    next.set(mat,end + e.changeSec*1000);
    for (const n of [f.red,f.blue]) if (n) available.set(n,end + e.restSec*1000);
    return {...f,estimate,readyAt};
  });
}

function closeLog(e,mat,type,now) {
  const row = e.logs.findLast(x => x.mat === mat && x.type === type && x.end === null);
  if (row) row.end = now;
}

function controls(e, a, ctx, now) {
  const mat = numeric(a.mat,1,e.mats,'Площадка');
  requireThat(['ready','live','finished'].includes(e.status), 'Сначала утвердите сетку.');
  requireThat(e.status !== 'finished' || a.type === 'correct', 'Турнир завершён.');
  const current = e.fights.find(x => x.mat === mat && x.status !== 'done');
  const log = (type,reason,number,closed=false,details={}) => {
    e.logs.push({type,reason,start:now,end:closed?now:null,coachId:ctx.coachId,mat,number,...details});
  };
  if (a.type === 'unhold') {
    const hold = e.holds[mat];
    requireThat(hold,'Площадка работает.');
    if (hold.addTime) e.delays[mat] = (e.delays[mat] || 0) + Math.max(0,now-hold.start);
    closeLog(e,mat,'hold',now);
    delete e.holds[mat];
    return;
  }
  requireThat(!e.holds[mat], 'Сначала снимите задержку площадки.');
  if (a.type === 'hold') {
    requireThat(current, 'На площадке нет запланированных боёв.');
    requireThat(!['round','break'].includes(current.status), 'Сначала остановите раунд или дождитесь конца перерыва.');
    const reason = text(a.reason,'Причина',300);
    e.holds[mat] = {start:now, reason, addTime: ['queue','decision'].includes(current.status)};
    log('hold',reason,current.number);
    return;
  }
  const f = e.fights.find(x => x.number === a.number);
  requireThat(f && f.mat === mat,'Бой не найден на выбранной площадке.');
  const state = (...allowed) => requireThat(allowed.includes(f.status), 'Состояние боя изменилось. Проверьте пульт.');
  if (a.type === 'move') {
    state('queue');
    const reason = text(a.reason,'Причина',300);
    // Bring a later independent fight forward. Its own dependencies and all
    // earlier matches of the same competitors must be respected at start.
    const before = new Set(e.fights.slice(0,f.order-1).map(x => x.number));
    const i = e.fights.findIndex(x => x.mat === mat && x.status === 'queue' &&
      x.order > f.order && (!x.fromRed || before.has(x.fromRed)) && (!x.fromBlue || before.has(x.fromBlue)));
    requireThat(i >= 0,'Дальше нет независимого боя для перестановки на этой площадке.');
    const [next] = e.fights.splice(i,1);
    e.fights.splice(f.order-1,0,next);
    e.fights.forEach((x,index) => { x.order = index+1; });
    log('move',reason,f.number,true,{beforeNumber:next.number});
    return;
  }
  if (a.type !== 'correct') requireThat(current === f, 'Этот бой сейчас не первый в очереди.');
  if (a.type === 'start') {
    state('queue','break','roundEnd');
    if (f.status === 'queue') {
      requireThat(f.red && f.blue, 'Сначала зафиксируйте победителей предыдущих боёв.');
      const related = e.fights.filter(x => x !== f &&
        ([x.red,x.blue].includes(f.red) || [x.red,x.blue].includes(f.blue)));
      const busy = related.find(isActive);
      requireThat(!busy, 'Один из участников занят на другой площадке.');
      const prior = related.find(x => x.order < f.order && x.status !== 'done');
      requireThat(!prior, 'Сначала проведите предыдущий бой участника №' + prior?.number + '.');
      const projected = forecast(e,now)[f.order-1];
      const earliest = Math.max(projected.readyAt,...related.filter(x => x.ended !== null)
        .map(x => x.ended + e.restSec*1000));
      requireThat(earliest <= now,'До конца смены участников или отдыха ещё ' +
        Math.ceil((earliest-now)/1000) + ' с.');
      // Rebase an old fixture at the very first actual start. Subsequent
      // changes to a mat's clock never rebase unrelated mats.
      if (e.status === 'ready' && !e.logs.some(x => x.type === 'hold')) {
        e.actualStart = Math.max(e.start, now);
      }
      f.started = now;
      e.status = 'live';
      delete e.delays[mat];
    } else {
      requireThat(f.status === 'break' ? left(f,now) === 0 : e.breakSec === 0,
        'Сначала проведите перерыв между раундами.');
      if (f.status === 'break') closeLog(e,mat,'break',now);
      f.round++;
    }
    f.status = 'round';
    f.remaining = e.roundSec*1000;
    f.phaseAt = now;
    return;
  }
  if (a.type === 'pause') {
    state('round');
    requireThat(left(f,now)>0,'Время вышло. Завершите раунд.');
    log('pause',text(a.reason,'Причина',300),f.number);
    f.remaining = left(f,now);
    f.phaseAt = now;
    f.status = 'paused';
    return;
  }
  if (a.type === 'resume') {
    state('paused');
    closeLog(e,mat,'pause',now);
    f.phaseAt = now;
    f.status = 'round';
    return;
  }
  if (a.type === 'break') {
    state('roundEnd');
    requireThat(e.breakSec > 0,'В этом турнире можно сразу начать следующий раунд.');
    f.status = 'break';
    f.remaining = e.breakSec*1000;
    f.phaseAt = now;
    log('break','Перерыв между раундами',f.number);
    return;
  }
  if (a.type === 'endRound' || a.type === 'finish') {
    if (a.type === 'endRound') state('round','paused');
    else state('round','paused','break','roundEnd');
    if (f.status === 'paused') closeLog(e,mat,'pause',now);
    if (f.status === 'break') closeLog(e,mat,'break',now);
    if (a.type === 'finish' || f.round === e.rounds) {
      f.status = 'decision';
      f.ended = now;
    } else f.status = 'roundEnd';
    f.remaining = 0;
    f.phaseAt = now;
    return;
  }
  requireThat(a.type === 'result' || a.type === 'correct','Неизвестная команда пульта.');
  const correcting = a.type === 'correct';
  state(correcting ? 'done' : 'decision');
  requireThat([f.red,f.blue].includes(a.winner),'Выберите победителя из участников боя.');
  const method = choice(a.method,['decision','early','absence','extra'],'Способ победы');
  const next = e.fights.find(x => x.fromRed === f.number || x.fromBlue === f.number);
  if (correcting) {
    requireThat(a.confirm === true,'Подтвердите исправление результата.');
    requireThat(!next || next.status === 'queue','Следующий зависимый бой уже начат. Обратитесь к главному судье.');
    requireThat(f.winner !== a.winner || f.method !== method,'Результат не изменился.');
    log('correct',text(a.reason,'Причина',300),f.number,true,
      {oldWinner:f.winner,oldMethod:f.method,winner:a.winner,method});
  }
  f.winner = a.winner;
  f.method = method;
  f.status = 'done';
  f.recordedAt = now;
  f.recordedBy = ctx.coachId;
  if (next) next[next.fromRed === f.number ? 'red' : 'blue'] = f.winner;
  if (e.fights.every(x => x.status === 'done')) e.status = 'finished';
}

export function mutate(e,a,ctx,now = Date.now()) {
  requireThat(a && ctx?.coachId,'Выберите тренера.');
  if (matActions.has(a.type)) return controls(e,a,ctx,now);
  if (['draw','reopen','approve','swap'].includes(a.type)) return drawAction(e,a,ctx,now);
  requireThat(['register','remove','confirm','weigh','admit'].includes(a.type),'Неизвестная команда.');
  registration(e,a,ctx,now);
}

const loser = f => f.winner === f.red ? f.blue : f.red;
const scoring = {early:3,decision:2,absence:2,extra:1};

function roundPlaces(draw, fights, entries) {
  const totals = new Map(draw.numbers.map(number => [number, {
    number, points:0, wins:[], early:0, losses:0, weight: entries.get(number).weight,
  }]));
  for (const f of fights) {
    const w = totals.get(f.winner);
    w.points += scoring[f.method];
    w.wins.push(loser(f));
    if (f.method === 'early') {
      w.early++;
      totals.get(loser(f)).losses++;
    }
  }
  for (const t of totals.values()) {
    t.direct = t.wins.filter(n => totals.get(n).points === t.points).length;
  }
  const compare = (a,b) => b.points-a.points || b.direct-a.direct ||
    b.early-a.early || a.losses-b.losses || a.weight-b.weight;
  const rank = [...totals.values()].sort(compare);
  return rank.map((t,i) => {
    const tie = (i && !compare(t,rank[i-1])) || (rank[i+1] && !compare(t,rank[i+1]));
    return {number:t.number,points:t.points,place:tie ? null : i+1};
  });
}

function podium(e) {
  const out = [], entries = new Map(e.entries.map(x => [x.number,x]));
  for (const draw of e.draws) {
    const row = e.fights.filter(f => f.category === draw.category);
    if (!row.length || row.some(f => f.status !== 'done')) continue;
    let places;
    if (draw.format === 'round') places = roundPlaces(draw,row,entries);
    else {
      const final = row.find(x => x.stage === x.stages);
      places = [{number:final.winner,place:1,points:null}];
      for (const f of row) {
        const d = f.stages-f.stage;
        let place = 2 ** d + 1;
        if (d === 2) place = f.winner === final.winner ? 5 : f.winner === loser(final) ? 6 : 7;
        places.push({number:loser(f),place,points:null});
      }
      places.sort((a,b) => a.place-b.place);
    }
    for (const p of places) out.push({...p,category:draw.category,athleteId:entries.get(p.number).athleteId});
  }
  return out;
}

export function view(e,now = Date.now(),publicMode = false) {
  const fights = forecast(e,now);
  const places = podium(e);
  if (!publicMode) return {...e,fights,places,logs:e.logs.map(x => ({
    ...x,duration:Math.max(0,(x.end ?? now)-x.start)
  }))};

  // Intentionally construct a new allowlisted object. Never redact by deletion.
  const visible = ['ready','live','finished'].includes(e.status);
  const {id,name,start,status,mats,rounds,roundSec,breakSec,changeSec} = e;
  return {id,name,start,status,mats,rounds,roundSec,breakSec,changeSec,
    holds:Object.fromEntries(Object.entries(e.holds).map(([m,h]) => [m,{start:h.start}])),
    places:visible ? places.map(({number,place}) => ({number,place})) : [],
    fights:visible ? fights.map(f => ({
      number:f.number,mat:f.mat,order:f.order,stage:f.stage,stages:f.stages,
      red:f.red,blue:f.blue,fromRed:f.fromRed,fromBlue:f.fromBlue,
      winner:f.winner,method:f.method,plan:f.plan,estimate:f.estimate,
      started:f.started,ended:f.ended,round:f.round,status:f.status,
      remaining:f.remaining,phaseAt:f.phaseAt,readyAt:f.readyAt,
    })) : [],
  };
}

export function demoEvent(athletes,now = Date.now(),age=14) {
  const e = createEvent({
    name:'Кубок OVERHAND · Демо',start:now,discipline:'ММА · учебный регламент',
    venue:'Учебный зал · Барнаул',mats:2,rounds:2,roundSec:120,
    breakSec:60,restSec:60,changeSec:10,format:'auto',separate:true,ageMode:'year',
    categories:[40,44,48,52].map(maxWeight => ({
      name:age+'–15 лет · до ' + maxWeight + ' кг', minAge:age,maxAge:15,maxWeight,sex:'M',
    })),
  },now);
  const ctx = {athletes,coachId:athletes[0]?.coachId || 'demo'};
  for (const p of athletes) {
    for (const type of ['register','confirm','weigh','admit']) {
      mutate(e,{type,athleteId:p.id,weight:p.weight},ctx,now);
    }
  }
  mutate(e,{type:'draw'},ctx,now);
  mutate(e,{type:'approve'},ctx,now);
  return e;
}

// Generate an archive using exactly the same commands as the operator. All
// actions use a deterministic virtual clock. Nothing waits or runs in a worker.
export function pastEvent(athletes,now = Date.now()) {
  const start = now - 86400000;
  const earlierYear = localDay(start).slice(0,4) !== localDay(now).slice(0,4);
  const e = demoEvent(athletes,start,earlierYear ? 13 : 14);
  e.name = 'Открытый ковёр · Демо';
  const ctx = {athletes, coachId:athletes[0]?.coachId || 'demo'};
  while (e.status !== 'finished') {
    const queued = forecast(e,start).filter(x => x.status === 'queue');
    const wave = [1,2].map(mat => queued.find(x => x.mat === mat)).filter(Boolean);
    const at = Math.max(...wave.map(f => f.estimate));
    const all = (type,time) => wave.forEach(f => mutate(e,{
      type,mat:f.mat,number:f.number,winner:f.number % 3 ? f.red : f.blue,method:'decision'
    },ctx,time));
    all('start',at);
    all('endRound',at+120000);
    all('break',at+120000);
    all('start',at+180000);
    all('endRound',at+300000);
    all('result',at+300000);
  }
  return e;
}

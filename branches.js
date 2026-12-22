// Координаты зданий, без привязки ко входной двери. Источники и оговорки в отчёте о клубе.
const locations = [
  {
    id: 'b1', city: 'Барнаул', address: 'Балтийская, 103',
    hours: 'Ежедневно 10:00–21:00', entry: '«Балтийская крепость», цокольный этаж. По расписанию занятий.',
    lat: 53.336796, lon: 83.652979, firm: '70000001102619052'
  },
  {
    id: 'b2', city: 'Барнаул', address: 'Павловский тракт, 188',
    hours: 'Ежедневно 10:00–21:00', entry: 'ТРЦ «Арена», 3 этаж. По предварительному звонку.',
    lat: 53.349626, lon: 83.63773, firm: '70000001103762793'
  },
  {
    id: 'b3', city: 'Барнаул', address: 'Власихинская, 89',
    hours: 'Вт, чт, сб 09:00–22:00', entry: 'Микрорайон Лазурный. Дни работы и вход уточните перед поездкой.',
    lat: 53.327572, lon: 83.677369, firm: '70000001118313010'
  },
  {
    id: 'b4', city: 'Власиха', address: 'Рождественская, 27',
    hours: 'Ежедневно 10:00–21:00', entry: 'Микрорайон Октябрьский. По расписанию занятий.',
    lat: 53.307542, lon: 83.56239, firm: '70000001077372512'
  },
  {
    id: 'b5', city: 'Новоалтайск', address: 'Прудская, 2',
    hours: 'Пн–сб 09:00–22:00, перерыв 11:00–14:00', entry: '2 этаж.',
    lat: 53.419708, lon: 83.926922, firm: '70000001090121592'
  }
]

export const branches = locations.map(({ firm, ...location }) => {
  const { lat, lon } = location
  const region = location.id === 'b5' ? 'novoaltajsk' : 'barnaul'
  const card = `https://2gis.ru/${region}/firm/${firm}`
  return {
    ...location, card, reviews: `${card}/tab/reviews`,
    photos: `https://2gis.ru/${region}/gallery/firm/${firm}`,
    yandex: `https://yandex.ru/maps/?mode=routes&rtext=~${lat},${lon}&rtt=auto`,
    gis: `https://2gis.ru/directions/points/|${lon},${lat};${firm}`
  }
})

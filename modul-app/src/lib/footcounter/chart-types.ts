export type FootcounterTodayHourBar = {
  hour: number
  inCount: number
  outCount: number
  /** OPG nyugta db (tegnapi konverzió chart). */
  purchaseCount?: number
  pending?: boolean
  running?: boolean
}

export type FootcounterMonthDayBar = {
  day: number
  inCount: number
  closed: boolean
  /** Tranzakció = OPG + számla; undefined = mai / nincs NAV. */
  purchaseCount?: number
  purchaseGross?: number
  receiptCount?: number
  invoiceCount?: number
  /** Mai nap: OPG még nem lezárt. */
  salesPending?: boolean
  /** Csúcs / kiemelt nap. */
  highlight?: boolean
  /** Open-Meteo napi snapshot (opcionális). */
  tempMinC?: number | null
  tempMaxC?: number | null
  precipOpenMm?: number | null
  rainSignificant?: boolean
  windSignificant?: boolean
  windMaxKmh?: number | null
}

export type FootcounterWeekdayBar = {
  weekday: number
  label: string
  avgIn: number
  closed: boolean
}

export type FootcounterSeasonBar = {
  key: string
  label: string
  totalIn: number
  selected?: boolean
}

export type FootcounterHeatmapCell = {
  hour: number
  value: number
  closed: boolean
}

export type FootcounterHeatmapRow = {
  weekday: number
  label: string
  cells: FootcounterHeatmapCell[]
  total: number
  closed: boolean
}

export type FootcounterTodayWeatherStrip = {
  line: string
  rainSignificant: boolean
  windSignificant: boolean
}

export type FootcounterTodayPanelData = {
  label: string
  todayIn: number
  todayOut: number
  occupancy: number
  peakHour: number | null
  peakHourIn: number
  weekdayAvg: number | null
  weekdayAvgLabel: string
  hourly: FootcounterTodayHourBar[]
  live: boolean
  weather?: FootcounterTodayWeatherStrip | null
}

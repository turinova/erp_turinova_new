'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

import { DayStrip, DayView } from '@/components/gyartas/day-view'
import { GyartasHeader } from '@/components/gyartas/gyartas-header'
import { LatePool } from '@/components/gyartas/late-pool'
import {
  dayTitle,
  weekTitle,
  type DayPlan,
  type LatePoolItem
} from '@/components/gyartas/gyartas-view'
import { WeekView } from '@/components/gyartas/week-view'
import { addDaysYmd } from '@/lib/home/date'

type Props = {
  view: 'day' | 'week'
  week: DayPlan[]
  selectedDate: string
  todayYmd: string
  mondayYmd: string
  fridayYmd: string
  latePool: LatePoolItem[]
}

export function GyartasBoard({
  view,
  week,
  selectedDate,
  todayYmd,
  mondayYmd,
  fridayYmd,
  latePool
}: Props) {
  const router = useRouter()
  const day = week.find((d) => d.date === selectedDate) ?? week[0]!

  useEffect(() => {
    const id = window.setInterval(() => router.refresh(), 60_000)
    return () => window.clearInterval(id)
  }, [router])

  const prevDate =
    view === 'day'
      ? addDaysYmd(selectedDate, -1)
      : addDaysYmd(mondayYmd, -7)
  const nextDate =
    view === 'day'
      ? addDaysYmd(selectedDate, 1)
      : addDaysYmd(mondayYmd, 7)

  const title =
    view === 'week'
      ? weekTitle(mondayYmd, fridayYmd)
      : dayTitle(day.date)

  return (
    <div className="flex flex-col gap-4 tabular-nums text-ink sm:gap-5">
      <GyartasHeader
        view={view}
        date={selectedDate}
        todayYmd={todayYmd}
        prevDate={prevDate}
        nextDate={nextDate}
        title={title}
      />
      <LatePool items={latePool} />
      {view === 'week' ? (
        <WeekView week={week} today={todayYmd} />
      ) : (
        <>
          <DayStrip week={week} selected={day.date} today={todayYmd} />
          <DayView key={day.date} day={day} />
        </>
      )}
    </div>
  )
}

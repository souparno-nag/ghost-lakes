import type { RainCategory, RainDay } from '../../lib/rain.ts'

export const RAIN_COPY = {
  heading: 'Next 3 days',
  loading: 'Forecast is loading.',
  error: "The weather spirits aren't answering right now.",
  sourceLabel: 'Forecast: Open-Meteo',
  sourceUrl: 'https://open-meteo.com',
  demoSourceLabel: 'Simulated forecast for this demo',
  officialLabel: 'Official IMD forecast',
  officialUrl: 'https://mausam.imd.gov.in',
  demoLabel: 'Demo: simulated forecast, not real data',
  heavyNote:
    'Heavy rain is forecast. Low-lying former lake beds can collect water in heavy rain. Check the official forecast.',
} as const

export const RAIN_CATEGORY_LABEL: Readonly<Record<RainCategory, string>> = {
  none: 'None',
  light: 'Light',
  moderate: 'Moderate',
  heavy: 'Heavy',
}

export interface RainDayDisplay {
  date: string
  day: string
  millimetres: string
  category: string
}

export function formatRainDay(item: RainDay): RainDayDisplay {
  const date = new Date(`${item.date}T12:00:00Z`)
  return {
    date: item.date,
    day: new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(date),
    millimetres: `${Math.round(item.precipitationMm)} mm`,
    category: RAIN_CATEGORY_LABEL[item.category],
  }
}

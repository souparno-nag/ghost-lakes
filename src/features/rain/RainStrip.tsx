import { hasHeavyRain } from '../../lib/rain.ts'
import { formatRainDay, RAIN_COPY } from './format.ts'
import type { RainForecastState } from './rainForecast.ts'

export interface RainStripProps {
  forecast: RainForecastState
}

const externalLinkProps = { target: '_blank', rel: 'noopener noreferrer' } as const

export function RainStrip({ forecast }: RainStripProps) {
  if (forecast.kind === 'idle') return null
  const heavy = forecast.kind === 'ready' && hasHeavyRain(forecast.days)

  return (
    <section className="rain-strip" aria-labelledby="rain-strip-heading">
      <h3 id="rain-strip-heading" className="rain-strip__heading">
        {RAIN_COPY.heading}
      </h3>
      {forecast.kind === 'loading' && <p className="rain-strip__status">{RAIN_COPY.loading}</p>}
      {forecast.kind === 'error' && (
        <p className="rain-strip__status">
          {RAIN_COPY.error}{' '}
          <a href={RAIN_COPY.officialUrl} {...externalLinkProps}>
            {RAIN_COPY.officialLabel}
          </a>
        </p>
      )}
      {forecast.kind === 'ready' && (
        <>
          {forecast.simulated && <p className="rain-strip__demo">{RAIN_COPY.demoLabel}</p>}
          <ul className="rain-strip__days">
            {forecast.days.map((item) => {
              const display = formatRainDay(item)
              return (
                <li key={display.date} data-category={item.category}>
                  <time dateTime={display.date}>{display.day}</time>
                  <strong>{display.millimetres}</strong>
                  <span>{display.category}</span>
                </li>
              )
            })}
          </ul>
          {heavy && <p className="rain-strip__note">{RAIN_COPY.heavyNote}</p>}
          <p className="rain-strip__sources">
            {forecast.simulated ? (
              <span>{RAIN_COPY.demoSourceLabel}</span>
            ) : (
              <a href={RAIN_COPY.sourceUrl} {...externalLinkProps}>
                {RAIN_COPY.sourceLabel}
              </a>
            )}
            <a href={RAIN_COPY.officialUrl} {...externalLinkProps}>
              {RAIN_COPY.officialLabel}
            </a>
          </p>
        </>
      )}
    </section>
  )
}

// App wiring (ghost-map Requirements 2.7, 5.1, 5.8, 12.4, 13.1, 14.2). Thin: it holds state and
// hands slices to components. Which panel shows comes from `selectPanel`, the verdict from
// `evaluatePlace`, the card text from `formatResultCard`; no verdict, distance or copy rule
// lives here. The Active_City comes from `src/cities/active.ts`, never from a literal.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, useReducedMotion } from 'motion/react'
import { ACTIVE_CITY } from './cities/active.ts'
import { systemState } from './content/states.ts'
import { AboutDrawer } from './features/about/AboutDrawer.tsx'
import { BottomSheetHandle } from './features/bottom-sheet/BottomSheetHandle.tsx'
import { ResultCard } from './features/result-card/ResultCard.tsx'
import { AboutTrigger, AppHeader } from './features/header/AppHeader.tsx'
import { formatResultCard, mapDistanceLabel } from './features/result-card/format.ts'
import { proofModel } from './features/proof/proof.ts'
import { useRainForecast } from './features/rain/useRainForecast.ts'
import { PresetChips, type Preset } from './features/search/PresetChips.tsx'
import { SearchBox } from './features/search/SearchBox.tsx'
import { sourceCredits } from './features/sources/sources.ts'
import { NeerStatePanel } from './features/states/NeerStatePanel.tsx'
import { TimeSlider } from './features/time-slider/TimeSlider.tsx'
import { SummoningIntro } from './features/intro/SummoningIntro.tsx'
import {
  browserIntroForced,
  browserIntroStorage,
  introWasSeen,
  rememberIntro,
} from './features/intro/introState.ts'
import { earliestAvailableOverlayYear, sliderSteps } from './features/time-slider/steps.ts'
import { evaluatePlace } from './lib/evaluate.ts'
import type { LngLat } from './lib/geo.ts'
import { hasHeavyRain } from './lib/rain.ts'
import { selectPanel } from './lib/panel.ts'
import { MapView, type ShownOldMap } from './map/MapView.tsx'
import { emphasisLakeIdFor, haloBands } from './map/layers.ts'
import { OLD_MAP_OPACITY, type PlaceOrigin, type SelectedPlace } from './map/mapController.ts'
import { useCityData } from './map/useCityData.ts'
import { useNominatimSearch } from './map/useNominatimSearch.ts'
import { useOnlineStatus } from './map/useOnlineStatus.ts'
import { selectionEffectFor } from './map/selectionEffect.ts'
import './App.css'

const config = ACTIVE_CITY

function App() {
  const reducedMotion = Boolean(useReducedMotion())
  const cityData = useCityData(config)
  const online = useOnlineStatus()
  const [selected, setSelected] = useState<SelectedPlace | null>(null)
  const rainForecast = useRainForecast(selected?.lngLat ?? null)
  const [sliderPosition, setSliderPosition] = useState(0)
  const [bottomSheetHeight, setBottomSheetHeight] = useState(0)
  const [desktopRailPadding, setDesktopRailPadding] = useState(0)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [sheetExpanded, setSheetExpanded] = useState(false)
  const [introDismissed, setIntroDismissed] = useState(
    () => !browserIntroForced() && introWasSeen(browserIntroStorage()),
  )
  const dismissIntro = useCallback(() => {
    rememberIntro(browserIntroStorage())
    setIntroDismissed(true)
  }, [])
  const aboutButtonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const update = () => {
      const mobile = window.matchMedia('(max-width: 599px)').matches
      const panelWidth = Math.ceil(panel.getBoundingClientRect().width)
      setBottomSheetHeight(mobile ? Math.ceil(panel.getBoundingClientRect().height) : 0)
      setDesktopRailPadding(mobile ? 0 : panelWidth + 24)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  const onSearchResult = useCallback((lngLat: LngLat) => {
    setSheetExpanded(false)
    setSelected({ lngLat, origin: 'search' })
  }, [])
  const search = useNominatimSearch({ bbox: config.bbox, online, onResult: onSearchResult })
  const { clearFailure } = search

  const selectPlace = useCallback(
    (lngLat: LngLat, origin: PlaceOrigin) => {
      clearFailure()
      setSheetExpanded(false)
      setSelected({ lngLat, origin })
    },
    [clearFailure],
  )
  const onPreset = useCallback((preset: Preset) => selectPlace(preset.lngLat, 'preset'), [selectPlace])
  const onMapClick = useCallback((lngLat: LngLat) => selectPlace(lngLat, 'map'), [selectPlace])

  const city = cityData.kind === 'ready' ? cityData.city : null
  const steps = useMemo(() => (city ? sliderSteps(city.overlays, city.config.oldMaps) : []), [city])
  const oldMap = useMemo((): ShownOldMap | null => {
    // The MVP has one old-map endpoint. Any position above Today shows that raster at a directly
    // proportional opacity while the slider label independently follows the nearest endpoint.
    const step = steps[1]
    const source = city?.config.oldMaps.find((map) => map.id === step?.overlay?.id)
    if (sliderPosition <= 0 || !step?.overlay || !source) return null
    return {
      overlay: step.overlay,
      label: step.label,
      source: source.source,
      license: source.license,
      opacity: OLD_MAP_OPACITY * Math.min(1, sliderPosition),
    }
  }, [steps, sliderPosition, city])

  const evaluation = useMemo(
    () => (city && selected ? evaluatePlace(selected.lngLat, city) : null),
    [city, selected],
  )

  const halos = useMemo(() => (city ? haloBands(city.lakes, city.overlays) : null), [city])
  const emphasisLakeId = emphasisLakeIdFor(evaluation)
  const surgeLakeId =
    evaluation?.verdict.kind === 'on' ? (evaluation.nearest?.lake.id ?? null) : null
  const shimmerAtHistoricalEnd = steps.length >= 2 && sliderPosition >= steps.length - 1
  const rainHaunting = rainForecast.kind === 'ready' && hasHeavyRain(rainForecast.days)
  const proof = useMemo(
    () => (city ? proofModel(city.stats, city.overlays, city.config.oldMaps) : null),
    [city],
  )
  const credits = useMemo(() => (city ? sourceCredits(city.stats) : null), [city])

  const panel = selectPanel({
    online,
    data: cityData.kind === 'ready' ? 'ready' : cityData.kind === 'error' ? 'failed' : 'loading',
    search: search.failure,
    hasSelection: selected !== null,
    evaluation,
  })
  const introOpen = Boolean(
    city &&
      !reducedMotion &&
      !introDismissed &&
      panel.kind === 'state' &&
      panel.state === 'welcome',
  )

  const card =
    panel.kind === 'card' && evaluation && city
      ? formatResultCard(evaluation, city.config.oldMaps, city.overlays)
      : null
  const selectionLabel = mapDistanceLabel(card, evaluation?.verdict.distanceText ?? null)
  const selectionEffect = useMemo(
    () =>
      selected && evaluation?.nearest
        ? selectionEffectFor(selected.lngLat, evaluation.nearest.lake, selectionLabel)
        : null,
    [selected, evaluation, selectionLabel],
  )
  // Until overlays.json has loaded the Earliest_Available_Overlay is unknown, so the loading copy
  // gets null and reads "Summoning the old map…" rather than a year the data may not back.
  const stateView =
    panel.kind === 'state'
      ? systemState(panel.state, {
          cityName: config.name,
          oldestOverlayYear: city ? earliestAvailableOverlayYear(city.overlays, city.config.oldMaps) : null,
        })
      : null
  const sheetMode = card ? 'card' : 'search'

  // The card slot is a persistent live region, so state changes are announced. A Next_Action
  // button unmounts once it is used, so focus moves to the slot instead of falling to <body>.
  const slotRef = useRef<HTMLDivElement>(null)
  const keepFocusInSlot = () => slotRef.current?.focus()
  const retryTarget = panel.kind === 'state' ? panel.retryTarget : null
  const onRetry = () => {
    keepFocusInSlot()
    if (retryTarget === 'data') cityData.retry()
    else if (retryTarget === 'search') search.retry()
  }
  const onStatePreset = (preset: Preset) => {
    keepFocusInSlot()
    onPreset(preset)
  }

  // The panel comes before the map in the DOM, so the search box is the first tab stop and the
  // map canvas, its controls and the old-map caption follow the panel (Requirement 12.1). CSS
  // z-index keeps the panel drawn above the map.
  return (
    <div
      className="app"
      style={{ '--bottom-sheet-height': `${bottomSheetHeight}px` } as CSSProperties}
    >
      <aside
        ref={panelRef}
        className="app__panel"
        aria-label={`Ghost Lakes, ${config.name}`}
        data-sheet-expanded={sheetExpanded}
        data-sheet-mode={sheetMode}
      >
        <BottomSheetHandle expanded={sheetExpanded} onExpandedChange={setSheetExpanded} />
        <div id="app-sheet-body" className="app__panel-body">
          <AppHeader />
        <SearchBox
          text={search.text}
          onTextChange={search.setText}
          onSubmit={() => {
            search.submit()
          }}
          canSubmit={search.canSubmit}
          pending={search.pending}
          cityName={config.name}
        />
        <AboutTrigger
          buttonRef={aboutButtonRef}
          onOpen={() => setAboutOpen(true)}
        />
        <div ref={slotRef} className="app__slot" tabIndex={-1} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {card ? (
              <ResultCard
                key={selected ? `${selected.lngLat[0]}:${selected.lngLat[1]}` : 'result'}
                model={card}
                verdictKind={evaluation?.verdict.kind}
                rainForecast={rainForecast}
                onOpenAbout={() => setAboutOpen(true)}
                reducedMotion={reducedMotion}
              />
            ) : stateView ? (
              <NeerStatePanel
                key={stateView.id}
                view={stateView}
                presets={config.presets}
                onRetry={onRetry}
                onPreset={onStatePreset}
                swooshing={search.pending}
                reducedMotion={reducedMotion}
              />
            ) : null}
          </AnimatePresence>
        </div>
        {card && (
          <section className="app__presets" aria-labelledby="try-another-place">
            <h2 id="try-another-place">Try another place</h2>
            <PresetChips presets={config.presets} onSelect={onPreset} label="Try another place" />
          </section>
        )}
        </div>
      </aside>
      <TimeSlider
        steps={steps}
        position={sliderPosition}
        onPositionChange={setSliderPosition}
        reducedMotion={reducedMotion}
      />
      <AboutDrawer
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        proof={proof}
        credits={credits}
        returnFocusRef={aboutButtonRef}
      />
      <MapView
        config={config}
        coverage={city?.coverage ?? null}
        bottomPadding={bottomSheetHeight}
        desktopLeftPadding={desktopRailPadding}
        selected={selected}
        oldMap={oldMap}
        halos={halos}
        emphasisLakeId={emphasisLakeId}
        surgeLakeId={surgeLakeId}
        shimmerAtHistoricalEnd={shimmerAtHistoricalEnd}
        rainHaunting={rainHaunting}
        selectionEffect={selectionEffect}
        onMapClick={onMapClick}
        className="app__map"
      />
      {introOpen && city && (
        <SummoningIntro
          cityName={city.config.name}
          lakeCount={city.lakes.length}
          onComplete={dismissIntro}
          reducedMotion={reducedMotion}
        />
      )}
    </div>
  )
}

export default App

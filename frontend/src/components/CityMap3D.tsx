Warning: truncated output (original token count: 31099)
Total output lines: 1922

import { solarPosition } from './architecturalSolar'
import BuildingSearch from './BuildingSearch'
import RooftopSolarScenario from './RooftopSolarScenario'
import type { SearchBuilding } from './BuildingSearch'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

maplibregl.setWorkerUrl('/workers/maplibre-gl-worker.mjs')

type Landmark = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: { name: string; category: string; osm_id: number; osm_type?: 'node' | 'way' | 'relation' } }

type Building = {
  name: string
  building: string
  height: number
  height_source: string
  osm_id: number
  osm_type?: string
  building_id?: string
}

// Decorative pilot: block lettering built from geographic polygons, not building data.
function cityTitleGeometry(): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  const glyphs: Record<string, string[]> = {
    N: ['10001','11001','10101','10011','10001','10001','10001'],
    A: ['01110','10001','10001','11111','10001','10001','10001'],
    G: ['01111','10000','10000','10111','10001','10001','01111'],
    P: ['11110','10001','10001','11110','10000','10000','10000'],
    U: ['10001','10001','10001','10001','10001','10001','01110'],
    R: ['11110','10001','10001','11110','10100','10010','10001']
  }
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = []
  const word = 'NAGPUR'
  const cell = 14
  const point = (x: number, y: number): [number, number] => [
    79.0882 + x * cell / (111320 * Math.cos(21.1458 * Math.PI / 180)),
    21.1458 + y * cell / 111320
  ]
  for (let i = 0; i < word.length; i++) {
    glyphs[word[i]].forEach((row, r) => {
      for (let j = 0; j < row.length; j++) {
        if (row[j] !== '1') continue
        const x = i * 6 + j - 17.5
        const y = 3.5 - r
        features.push({type: 'Feature', properties: {decorative: true}, geometry: {
          type: 'Polygon', coordinates: [[point(x,y), point(x,y-1), point(x+1,y-1), point(x+1,y), point(x,y)]]
        }})
      }
    })
  }
  return {type: 'FeatureCollection', features}
}

export default function CityMap3D() {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [landmarks, setLandmarks] = useState<Landmark[]>([])
  const [landmarkError, setLandmarkError] = useState('')
  const [showLandmarks, setShowLandmarks] = useState(false)
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [activeLandmark, setActiveLandmark] = useState<Landmark | null>(null)
  const filtered = useMemo(() => landmarks.filter(l => (!category || l.properties.category === category) && `${l.properties.name} ${l.properties.osm_id}`.toLowerCase().includes(search.trim().toLowerCase())), [landmarks, category, search])
  const categories = useMemo(() => [...new Set(landmarks.map(l => l.properties.category))].sort(), [landmarks])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/data/landmarks.geojson', {signal: controller.signal}).then(r => {
      if (!r.ok) throw new Error('Landmarks unavailable')
      return r.json()
    }).then(d => { if (!controller.signal.aborted) setLandmarks(d.features) })
      .catch(() => { if (!controller.signal.aborted) setLandmarkError('Landmark data unavailable') })
    return () => controller.abort()
  }, [])
  const [showCityTitle, setShowCityTitle] = useState(false)
  const [titleHeight, setTitleHeight] = useState(100)
  const [titleColor, setTitleColor] = useState('#c58d59')
  const [ready, setReady] = useState(false)
  const [tourStep, setTourStep] = useState(-1)
  const tourTimer = useRef<number | undefined>(undefined)
  const tourGeneration = useRef({ value: 0 })
  const [tourLabel, setTourLabel] = useState('')
  const landmarkTourStops = useMemo(() => {
    const seen = new Set<string>()
    return filtered.filter(l => {
      const name = l.properties.name.trim().toLowerCase()
      if (!name || seen.has(name) || !l.geometry.coordinates.every(Number.isFinite)) return false
      seen.add(name)
      return true
    }).slice(0, 6).map(l => ({name: l.properties.name, center: l.geometry.coordinates, zoom: 17, pitch: 45, bearing: -25, landmark: l}))
  }, [filtered])
  const tourStops = [
    {name: 'City overview', center: [79.0882, 21.1458] as [number, number], zoom: 12, pitch: 0, bearing: 0},
    {name: 'Central Nagpur', center: [79.0882, 21.1458] as [number, number], zoom: 15.5, pitch: 45, bearing: -25},
    {name: 'Southern pilot area', center: [79.085, 21.138] as [number, number], zoom: 16.5, pitch: 60, bearing: 35},
    {name: 'Eastern pilot area', center: [79.096, 21.148] as [number, number], zoom: 16, pitch: 50, bearing: -45}
  ]
  const [material, setMaterial] = useState<'height' | 'stone' | 'clay' | 'architectural' | 'solar'>('architectural')
  const [lighting, setLighting] = useState<'day' | 'warm' | 'soft' | 'solar'>('day')
  const [solarHour, setSolarHour] = useState(12)
  const [solarDate, setSolarDate] = useState('2026-12-06')
  const solar = useMemo(() => solarPosition(solarDate, solarHour), [solarDate, solarHour])
  const sunPath = useMemo(() => Array.from({length: 97}, (_, i) => solarPosition(solarDate, i / 4)), [solarDate])
  const [showShadows, setShowShadows] = useState(false)
  const [geographyMode, setGeographyMode] = useState(false)
  const [geographyStatus, setGeographyStatus] = useState('')
  const [showLandmarkVolumes, setShowLandmarkVolumes] = useState(false)
  const [measuring, setMeasuring] = useState(false)
  const [measurement, setMeasurement] = useState<[number, number][]>([])
  const distance = measurement.slice(1).reduce((total, point, i) => total + new maplibregl.LngLat(...measurement[i]).distanceTo(new maplibregl.LngLat(...point)), 0)
  const [terrainEnabled, setTerrainEnabled] = useState(false)
  const [terrainScale, setTerrainScale] = useState(1)
  const [terrainError, setTerrainError] = useState(false)
  const [terrainSample, setTerrainSample] = useState<number | null>(null)
  const [showWeather, setShowWeather] = useState(false)
  const [weather, setWeather] = useState<{source:string; time:string; interval_seconds:number; values:Record<string,number|null>; units:Record<string,string>}|null>(null)
  const [weatherStatus, setWeatherStatus] = useState('')
  useEffect(() => {
    if (!showWeather) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      try {
        const response = await fetch('/api/v1/environment/weather', {signal:controller.signal})
        if (!response.ok) throw new Error('Unavailable')
        const data = await response.json()
        if (data.status !== 'available' || typeof data.source !== 'string' || !Number.isFinite(Date.parse(data.time)) || !data.values || !data.units || !Number.isFinite(data.interval_seconds) || data.interval_seconds <= 0) throw new Error('Invalid weather')
        if (!controller.signal.aborted) {setWeather(data);setWeatherStatus('Regional weather model available · refreshes every 15 minutes')}
      } catch {
        if (!controller.signal.aborted) {setWeather(null);setWeatherStatus('Weather data unavailable · automatic retry in 15 minutes')}
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 900000)
      }
    }
    void refresh()
    return () => {controller.abort();clearTimeout(timer)}
  },[showWeather])
  const [showEnvironment, setShowEnvironment] = useState(false)
  const [environment, setEnvironment] = useState<{unit:string; frames:{time:string; values:Record<string,number|null>}[]}|null>(null)
  const [environmentIndex,setEnvironmentIndex] = useState(0)
  const [environmentField,setEnvironmentField] = useState('pm2_5')
  const [environmentStatus, setEnvironmentStatus] = useState('')
  const environmentFrame = environment?.frames[environmentIndex]
  const environmentSeries = environment?.frames.map(frame=>({time:Date.parse(frame.time),value:frame.values[environmentField]})) ?? []
  const environmentValues = environmentSeries.flatMap(point=>point.value == null ? [] : [point.value])
  const environmentMax = environmentValues.reduce((max,value)=>Math.max(max,value),0)
  const environmentMin = environmentValues.reduce((min,value)=>Math.min(min,value),Infinity)
  const environmentX = (time:number) => 12 + 216 * (time-(environmentSeries[0]?.time ?? time))/Math.max(1,(environmentSeries[environmentSeries.length-1]?.time ?? time)-(environmentSeries[0]?.time ?? time))
  const environmentY = (value:number) => 92 - 76 * value/(environmentMax || 1)
  const environmentPath = environmentSeries.map((point,index)=>point.value == null ? '' : (index>0 && environmentSeries[index-1].value != null ? 'L' : 'M')+environmentX(point.time)+','+environmentY(point.value)).join(' ')

  useEffect(() => {
    if (!showEnvironment) return
    const controller = new AbortController()
    fetch('/api/v1/environment/air-quality',{signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error('Unavailable')
      const p = await response.json() as {status:string; stale?:boolean; times:string[]; unit:string; pollutants:Record<string,(number|null)[]>}
      if (p.status !== 'available' || !Array.isArray(p.times) || !p.times.length || !p.pollutants || typeof p.unit !== 'string') throw new Error('Invalid data')
      const frames = p.times.map((time,index)=>{
        const values:Record<string,number|null> = {}
        for (const key of ['pm2_5','pm10','carbon_monoxide','nitrogen_dioxide','sulphur_dioxide','ozone']) {
          const value = p.pollutants[key]?.[index]
          values[key] = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
        }
        return {time,values}
      }).filter(frame=>Number.isFinite(Date.parse(frame.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))
      if (!frames.length) throw new Error('Invalid times')
      const now = Date.now()
      const nearest = frames.reduce((best,frame,index)=>Math.abs(Date.parse(frame.time)-now)<Math.abs(Date.parse(frames[best].time)-now)?index:best,0)
      if (!controller.signal.aborted) {setEnvironmentIndex(nearest);setEnvironment({unit:p.unit,frames});setEnvironmentStatus(p.stale ? 'Regional model available · stale cached data' : 'Regional model available')}
    }).catch(()=>{if(!controller.signal.aborted){setEnvironment(null);setEnvironmentStatus('Environmental data unavailable')}})
    return ()=>controller.abort()
  },[showEnvironment])
  const [showFloodRisk, setShowFloodRisk] = useState(false)
  const [showTraffic, setShowTraffic] = useState(false)
  const [trafficStatus, setTrafficStatus] = useState('')
  const [trafficMinute, setTrafficMinute] = useState(0)
  const [trafficPlaying, setTrafficPlaying] = useState(false)
  const [showVehicles, setShowVehicles] = useState(false)
  const vehicleClock = useRef(0)
  const [trafficPlaybackSpeed, setTrafficPlaybackSpeed] = useState(1)
  const [trafficData, setTrafficData] = useState<{network: GeoJSON.FeatureCollection<GeoJSON.LineString>; frames: {begin:number;end:number;roads:Record<string,{congestion:string}>}[]} | null>(null)
  useEffect(() => {
    if (!ready || !showTraffic || showFloodRisk || trafficData) return
    const controller = new AbortController()
    const load = async (url:string) => {
      const response = await fetch(url,{signal:controller.signal})
      if (!response.ok) throw new Error('Simulation unavailable')
      return response.json()
    }
    void Promise.all([load('/data/traffic_roads.geojson'),load('/data/traffic_timeline.json')]).then(([network,timeline]) => {
      if (controller.signal.aborted) return
      if (!Array.isArray(network.features) || !Array.isArray(timeline.frames) || !timeline.frames.length) throw new Error('Invalid simulation')
      setTrafficData({network,frames:timeline.frames})
    }).catch(() => {if (!controller.signal.aborted) setTrafficStatus('Simulation unavailable. Toggle off and on to retry.')})
    return () => controller.abort()
  }, [ready,showTraffic,showFloodRisk,trafficData])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showTraffic || showFloodRisk || !trafficData) return
    const id = 'simulated-traffic-3d'
    map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}})
    map.addLayer({id,type:'line',source:id,paint:{'line-color':['match',['get','congestion'],'smooth','#26965b','moderate','#d5a21b','severe','#c83c36','#888888'],'line-width':3,'line-opacity':0.85}})
    return () => {
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }, [ready,showTraffic,showFloodRisk,trafficData])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showTraffic || showFloodRisk || !trafficData) return
    const source = map.getSource('simulated-traffic-3d') as import('maplibre-gl').GeoJSONSource | undefined
    const frame = trafficData.frames[trafficMinute]
    if (!source || !frame?.roads) return
    const features = trafficData.network.features.flatMap(f => {
      const metric = frame.roads[String(f.properties?.edge_id)]
      if (f.geometry?.type !== 'LineString' || !['smooth','moderate','severe'].includes(metric?.congestion)) return []
      return [{...f,properties:{...f.properties,congestion:metric.congestion}}]
    })
    source.setData({type:'FeatureCollection',features})
    setTrafficStatus(features.length + ' matched simulated road segments · interval ' + frame.begin + '–' + frame.end + ' s')
  }, [ready,showTraffic,showFloodRisk,trafficData,trafficMinute])

  useEffect(() => {
    if (!ready || !showTraffic || showFloodRisk || !trafficPlaying || !trafficData) return
    if (trafficMinute >= trafficData.frames.length - 1) return
    const timer = window.setTimeout(() => {
      setTrafficMinute(trafficMinute + 1)
      if (trafficMinute + 1 >= trafficData.frames.length - 1) setTrafficPlaying(false)
    }, 1000 / trafficPlaybackSpeed)
    return () => window.clearTimeout(timer)
  }, [ready, showTraffic, showFloodRisk, trafficPlaying, trafficData, trafficMinute, trafficPlaybackSpeed])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showTraffic || showFloodRisk || !showVehicles || !trafficData) return
    const id = 'illustrative-vehicles-3d'
    const frame = trafficData.frames[trafficMinute]
    if (!frame?.roads) return
    const routes = trafficData.network.features.filter(f => {
      const metric = frame.roads[String(f.properties?.edge_id)]
      return f.geometry?.type === 'LineString' && f.geometry.coordinates.length >= 2 &&
        f.geometry.coordinates.every(p => p.length >= 2 && p.slice(0,2).every(Number.isFinite)) &&
        ['smooth','moderate','severe'].includes(metric?.congestion)
    })
    const stride = Math.max(1, Math.ceil(routes.length / 120))
    const selected = routes.filter((_, i) => i % stride === 0).slice(0,120)
    map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}})
    const imageId = 'schematic-car-icon'
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 40
    const ctx = canvas.getContext('2d')
    if (ctx && !map.hasImage(imageId)) {
      ctx.fillStyle = '#334155'
      ctx.fillRect(2,2,20,36)
      ctx.fillStyle = '#f8fafc'
      ctx.fillRect(4,4,16,32)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(6,10,12,7)
      ctx.fillRect(6,25,12,5)
      map.addImage(imageId,ctx.getImageData(0,0,24,40),{pixelRatio:2})
    }
    if (map.hasImage(imageId)) {
      map.addLayer({id,type:'symbol',source:id,minzoom:14,layout:{'icon-image':imageId,'icon-size':0.75,'icon-rotate':['get','bearing'],'icon-rotation-alignment':'map','icon-pitch-alignment':'map','icon-allow-overlap':true,'icon-ignore-placement':true}})
    } else {
      map.addLayer({id,type:'circle',source:id,minzoom:14,paint:{'circle-radius':3,'circle-color':'#f8fafc'}})
    }
    const source = map.getSource(id) as maplibregl.GeoJSONSource
    const prepared = selected.map(f => {
      const coords = f.geometry.coordinates
      const metric = frame.roads[String(f.properties?.edge_id)]
      const speed = metric.congestion === 'severe' ? 0.08 : metric.congestion === 'moderate' ? 0.15 : 0.25
      const bearings = coords.slice(0,-1).map((p,j) => Math.atan2(
        (coords[j+1][0]-p[0])*Math.cos(p[1]*Math.PI/180),
        coords[j+1][1]-p[1]
      )*180/Math.PI)
      return {coords,speed,bearings}
    })
    let previous = performance.now()
    const render = () => {
      const now = performance.now()
      if (trafficPlaying) vehicleClock.current += Math.min(0.25,(now-previous)/1000)*trafficPlaybackSpeed
      previous = now
      const elapsed = vehicleClock.current
      if (document.hidden || map.getZoom() < 14 || !map.getLayer(id)) return
      const features: GeoJSON.Feature<GeoJSON.Point>[] = prepared.map(({coords,speed,bearings},i) => {
        const position = ((elapsed * speed + i * 0.618) % 1) * (coords.length - 1)
        const j = Math.min(coords.length - 2, Math.floor(position))
        const t = position - j
        const bearing = bearings[j]
        return {type:'Feature',properties:{illustrative:true,bearing},geometry:{type:'Point',coordinates:[coords[j][0]+(coords[j+1][0]-coords[j][0])*t,coords[j][1]+(coords[j+1][1]-coords[j][1])*t]}}
      })
      source.setData({type:'FeatureCollection',features})
    }
    render()
    const timer = trafficPlaying ? window.setInterval(render, 125) : undefined
    const refresh = () => { if (!trafficPlaying) render() }
    map.on('zoomend',refresh)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      map.off('zoomend',refresh)
      document.removeEventListener('visibilitychange',refresh)
      if (timer !== undefined) window.clearInterval(timer)
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }, [ready,showTraffic,showFloodRisk,showVehicles,trafficData,trafficMinute,trafficPlaying,trafficPlaybackSpeed])

  const [floodStatus, setFloodStatus] = useState('')

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showFloodRisk) return
    const controller = new AbortController()
    const id = 'flood-road-susceptibility'
    setFloodStatus('Loading hypothetical scenario…')
    const load = async (url: string) => {
      const response = await fetch(url, {signal:controller.signal})
      if (!response.ok) throw new Error('Dataset unavailable')
      return response.json()
    }
    void Promise.all([load('/data/traffic_roads.geojson'),load('/api/v1/flood/scenario?intensity_mm_h=50&duration_minutes=120&drainage_mm_h=10&runoff_coefficient=0.8')]).then(([network, scenario]) => {
      if (controller.signal.aborted) return
      const scores = new Map<string,number>(scenario.roads.filter((r: {score: unknown}) => typeof r.score === 'number' && Number.isFinite(r.score)).map((r: {road_id:string;score:number}) => [r.road_id,r.score]))
      const features = (network.features as GeoJSON.Feature<GeoJSON.LineString>[]).filter(f => f.geometry?.type === 'LineString' && scores.has(String(f.properties?.edge_id))).map(f => ({...f,properties:{...f.properties,score:scores.get(String(f.properties?.edge_id))}}))
      map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features}})
      map.addLayer({id,type:'line',source:id,paint:{'line-color':['step',['get','score'],'#16a34a',20,'#eab308',40,'#ea580c',60,'#dc2626'],'line-width':4,'line-opacity':0.85}})
      setFloodStatus(features.length + ' modeled road segments matched; central Nagpur only')
    }).catch(() => {if (!controller.signal.aborted) setFloodStatus('Flood scenario unavailable. Toggle off and on to retry.')})
    return () => {
      controller.abort()
      if (map.getLayer(id)) map.re…21099 tokens truncated…receding '+weather.interval_seconds/60+' minutes.' : 'Precipitation unavailable.'} Independent of hypothetical flood inputs.</small></>}</section>}
          <label><input type="checkbox" checked={showEnvironment} onChange={e=>{setEnvironment(null);setEnvironmentStatus(e.target.checked?'Loading regional model…':'');setShowEnvironment(e.target.checked)}}/> Regional air quality</label>
          {showEnvironment && <section aria-label="Regional air quality"><p role="status">{environmentStatus}</p><p>Open-Meteo / CAMS global · Approx. 45 km model resolution. Not street-level pollution, station observations or Indian AQI.</p>{environment && environmentFrame && <><label>Model time (IST)<input aria-label="Environmental model time" type="range" min={0} max={environment.frames.length-1} value={environmentIndex} disabled={environment.frames.length<2} onChange={e=>setEnvironmentIndex(Number(e.target.value))}/></label><p>{new Date(environmentFrame.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {environmentIndex+1}/{environment.frames.length}</p><label>Pollutant <select value={environmentField} onChange={e=>setEnvironmentField(e.target.value)}>{[['pm2_5','PM2.5'],['pm10','PM10'],['carbon_monoxide','CO'],['nitrogen_dioxide','NO₂'],['sulphur_dioxide','SO₂'],['ozone','O₃']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><p><strong>{environmentFrame.values[environmentField]?.toFixed(1) ?? 'Unavailable'}</strong> {environmentFrame.values[environmentField] != null ? environment.unit : ''}</p>{environmentValues.length>0 ? <figure style={{margin:'12px 0'}}><figcaption>Modeled concentration over time · {environment.unit}</figcaption><svg viewBox="0 0 240 108" width="100%" role="img" aria-label="Selected pollutant concentration trend; missing values are gaps"><line x1="12" y1="92" x2="228" y2="92" stroke="currentColor" opacity=".35"/><line x1="12" y1="16" x2="228" y2="16" stroke="currentColor" opacity=".2"/><path d={environmentPath} fill="none" stroke="#a78bfa" strokeWidth="2"/>{environmentSeries.map((point,index)=>point.value != null && (index===0 || environmentSeries[index-1].value==null) && (index===environmentSeries.length-1 || environmentSeries[index+1].value==null) ? <circle key={index} cx={environmentX(point.time)} cy={environmentY(point.value)} r="2" fill="#a78bfa"/> : null)}<line x1={environmentX(Date.parse(environmentFrame.time))} x2={environmentX(Date.parse(environmentFrame.time))} y1="12" y2="92" stroke="currentColor" strokeDasharray="3 3"/>{environmentFrame.values[environmentField]!=null && <circle cx={environmentX(Date.parse(environmentFrame.time))} cy={environmentY(environmentFrame.values[environmentField] as number)} r="4" fill="#a78bfa" stroke="currentColor"/>}</svg><p>Range: {environmentMin.toFixed(1)} to {environmentMax.toFixed(1)} {environment.unit} · {environmentValues.length}/{environmentSeries.length} valid samples</p><small>Relative concentration trend, not an AQI or health-risk classification.</small></figure> : <p>No valid samples for this pollutant.</p>}<dl>{[['pm2_5','PM2.5'],['pm10','PM10'],['carbon_monoxide','CO'],['nitrogen_dioxide','NO₂'],['sulphur_dioxide','SO₂'],['ozone','O₃']].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{environmentFrame.values[key]?.toFixed(1) ?? 'Unavailable'} {environmentFrame.values[key] != null ? environment.unit : ''}</dd></div>)}</dl></>}</section>}
          <label><input type="checkbox" checked={showTraffic} disabled={!ready || showFloodRisk} onChange={e=>{setShowTraffic(e.target.checked); setTrafficPlaying(false); if(e.target.checked && !trafficData) setTrafficStatus('Loading simulation…')}}/> Show simulated traffic congestion</label>
          {showTraffic && <>{trafficData && !showFloodRisk && <><label>Simulation interval {trafficMinute + 1} / {trafficData.frames.length}<input aria-label="Simulation interval" type="range" min={0} max={trafficData.frames.length-1} value={trafficMinute} onChange={e=>{setTrafficPlaying(false); setTrafficMinute(Number(e.target.value))}}/></label><div><button type="button" disabled={trafficData.frames.length < 2} onClick={()=>{if(trafficPlaying){setTrafficPlaying(false)}else{if(trafficMinute >= trafficData.frames.length-1) setTrafficMinute(0); setTrafficPlaying(true)}}}>{trafficPlaying ? 'Pause' : 'Play'}</button> <button type="button" onClick={()=>{setTrafficPlaying(false); setTrafficMinute(0)}}>Restart</button></div><label>Playback speed <select value={trafficPlaybackSpeed} onChange={e=>setTrafficPlaybackSpeed(Number(e.target.value))}>{[0.5,1,2].map(speed=><option key={speed} value={speed}>{speed}×</option>)}</select></label><p>1× advances one simulation interval per second.</p><label><input type="checkbox" checked={showVehicles} onChange={e=>setShowVehicles(e.target.checked)}/> Illustrative moving vehicle markers</label>{showVehicles && <p>Up to 120 sampled road markers at zoom 14 or above. Motion is schematic, not individual SUMO trajectories or measured speeds.</p>}</>}<p role="status">{showFloodRisk ? 'Traffic hidden while flood overlay is active.' : trafficStatus}</p><p>SUMO replay; not live traffic. Green: smooth; amber: moderate; red: severe. Unmatched roads omitted.</p></>}
          <label><input type="checkbox" checked={showFloodRisk} disabled={!ready} onChange={e=>{setShowFloodRisk(e.target.checked); setTrafficPlaying(false)}}/> Show modeled flood susceptibility</label>
          {showFloodRisk && <><p role="status">{floodStatus}</p><p>Hypothetical scenario: 50 mm/h for 120 min; drainage 10 mm/h; runoff coefficient 0.8. Index only, not inundation depth or safe travel advice.</p><p>Index: <span style={{color:'#16a34a'}}>0–19</span> · <span style={{color:'#eab308'}}>20–39</span> · <span style={{color:'#ea580c'}}>40–59</span> · <span style={{color:'#dc2626'}}>60–100</span>. Unmatched roads omitted.</p></>}
          {terrainEnabled && <p>Map centre elevation estimate: {terrainSample === null ? 'Waiting for elevation tiles' : Math.round(terrainSample) + ' m'} (DEM preview)</p>}
          {terrainError && <p role="status">Elevation unavailable. Flat map restored; retry when connected.</p>}
          <p>Mapzen / AWS Open Data elevation. Visual preview only; not surveyed elevation or flood analysis.</p>
        </div>
        <div>
          <h4>Geographic features</h4>
          <label><input type="checkbox" disabled={!ready} checked={geographyMode} onChange={e => {setGeographyStatus(e.target.checked ? 'Loading geographic features…' : ''); setGeographyMode(e.target.checked)}}/> Roads, water, parks and vegetation</label>

          <p>Optional OSM overlay for central Nagpur, capped at 2,500 ways; not complete city coverage. Road widths and dashed center markings are illustrative, not surveyed lane layouts.</p>
        </div>
        <div>
          <h4>Distance measurement</h4>
          <button disabled={!ready} aria-pressed={measuring} onClick={() => setMeasuring(!measuring)}>{measuring ? 'Finish measurement' : 'Measure distance'}</button>
          <button disabled={!measurement.length} onClick={() => setMeasurement([])}>Clear measurement</button>
          <button disabled={!measurement.length} onClick={() => setMeasurement(points => points.slice(0, -1))}>Undo point</button>
          <p>{measurement.length} points · {distance >= 1000 ? (distance / 1000).toFixed(2) + ' km' : distance.toFixed(1) + ' m'}</p>
          <p>Click map locations to measure a path (up to 100 points). Horizontal geodesic distance, not terrain-following or surveyed distance.</p>
        </div>
        <label>Building opacity · {buildingOpacity}%<input type="range" min={25} max={100} step={5} value={buildingOpacity} onChange={e => setBuildingOpacity(Number(e.target.value))}/></label>
        <button onClick={() => {setMaterial('architectural'); setThreePreview(true); setLighting('day'); setBuildingOpacity(85); setShowShadows(false); setTerrainEnabled(false); setTerrainScale(1); setTerrainError(false)}}>Reset appearance</button>
        <p>Illustrative materials and lighting; not surveyed facade colours or validated shadow analysis.</p>
        <div data-tour-controls>
          <h4>Cinematic city tour</h4>
          <button disabled={!ready || tourStep >= 0} onClick={() => startTour()}>Start city tour</button>
          <button disabled={!ready || tourStep >= 0 || !landmarkTourStops.length} onClick={() => startTour('landmarks')}>Tour matching landmarks ({landmarkTourStops.length})</button>
          <button disabled={tourStep < 0} onClick={stopTour}>Stop tour</button>
          <p role="status">{tourLabel || 'Explore four viewpoints or up to six matching OSM landmarks.'}</p>
        </div>
        <button disabled={!ready} aria-pressed={showCityTitle} onClick={() => {
          if (!showCityTitle) mapRef.current?.flyTo({center: [79.0882, 21.1458], zoom: 15.5, pitch: 45, bearing: 0, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200})
          setShowCityTitle(!showCityTitle)
        }}>{showCityTitle ? 'Hide' : 'Show'} 3D NAGPUR title</button>
        {showCityTitle && <div><label>Title elevation · {titleHeight} m<input aria-label="Title elevation" type="range" min={100} max={250} step={10} value={titleHeight} onChange={e => setTitleHeight(Number(e.target.value))}/></label><label>Title finish<select value={titleColor} onChange={e => setTitleColor(e.target.value)}><option value="#c58d59">Bronze</option><option value="#e6e4dc">Ivory</option><option value="#365b48">Forest green</option></select></label><button onClick={() => {setTitleHeight(100); setTitleColor('#c58d59')}}>Reset title</button><p>Decorative trial lettering · not a real structure · visible at zoom 13–17.</p></div>}

        <div className="map-controls">
          <button
            disabled={!ready}
            onClick={() => {
              mapRef.current?.fitBounds(
                [[79.075, 21.135], [79.100, 21.155]],
                {
                  padding: 40,
                  pitch: 0,
                  bearing: 0,
                  duration: 1200
                }
              )
            }}
          >
            Study Area
          </button>
          <button disabled={!ready} onClick={() => mapRef.current?.flyTo({center:[79.0882,21.1458],zoom:11.5,pitch:0,bearing:0})}>City overview</button>
          <p>Expanded OSM building coverage loads as you navigate. The outlined area remains the original research pilot.</p>

          <button disabled={!ready}
            onClick={() => changeCamera(0, 14.5)}>
            Top-down
          </button>

          <button disabled={!ready}
            onClick={() => changeCamera(50, 16)}>
            Aerial View
          </button>

          <button disabled={!ready}
            onClick={() => changeCamera(65, 17.5)}>
            Low-angle View
          </button>

          <button disabled={!ready}
            onClick={toggleBuildings}>
            {showBuildings ? 'Hide Buildings' : 'Show Buildings'}
          </button>
        </div>

        <label>
          Minimum building height: {minHeight} m
          <input
            type="range"
            min="0"
            max="50"
            step="1"
            disabled={!ready}
            value={minHeight}
            onChange={e => filterHeight(Number(e.target.value))}
          />
        </label>
      </div>
      </aside>
      <div className="spatial-canvas">
      <p role="status">{status}</p>

      <div style={{position:"relative"}}>
      <div
        ref={container}
        style={{
          width: '100%',
          height: 'clamp(420px, 68vh, 850px)',
          borderRadius: '3px',
          overflow: 'hidden'
        }}
      />
      {showWeather && <div aria-label="Regional wind compass" style={{position:'absolute',top:12,left:12,zIndex:2,pointerEvents:'none',background:'#20372e',color:'#f5f4ef',border:'1px solid #718579',borderRadius:4,padding:8,textAlign:'center',maxWidth:150,fontSize:12}}>
        <strong>Regional wind</strong>
        {(() => {
          const direction = weather?.values.wind_direction_10m
          const speed = weather?.values.wind_speed_10m
          const valid = typeof direction === 'number' && Number.isFinite(direction) && direction >= 0 && direction <= 360
          const calm = speed === 0
          const compass = valid ? ['N','NE','E','SE','S','SW','W','NW'][Math.round(direction / 45) % 8] : 'Unavailable'
          return <><svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={calm?'Calm wind':valid?'Wind from '+compass:'Wind direction unavailable'} style={{display:'block',margin:'4px auto'}}><circle cx="42" cy="42" r="29" fill="none" stroke="currentColor" opacity=".6"/><g fill="currentColor" fontSize="10" textAnchor="middle"><text x="42" y="10">N</text><text x="78" y="45">E</text><text x="42" y="82">S</text><text x="6" y="45">W</text></g>{valid && !calm && <g transform={'rotate('+direction+' 42 42)'}><path d="M42 18 L34 33 L42 28 L50 33 Z" fill="#c4a5ff"/><path d="M42 28 V60" stroke="#c4a5ff" strokeWidth="3"/></g>}</svg><div>{calm?'Calm':valid?'From '+compass:weatherStatus || 'Unavailable'}</div><div>{typeof speed==='number' && Number.isFinite(speed)?speed.toFixed(1)+' km/h':'Speed unavailable'}</div><small>North-up · modeled{weather ? ' · '+weather.source : ''}</small></>
        })()}
      </div>}
      </div>

      {material === 'solar' && <section aria-label="Loaded building solar capacity statistics">
        <h3>Loaded building solar capacity</h3>
        <dl>
          <dt>Illustrative total capacity</dt>
          <dd>{solarSummary.valid ? solarSummary.total.toLocaleString('en-IN', {maximumFractionDigits:1}) + ' kWp' : 'Unavailable'}</dd>
          <dt>Valid capacity estimates</dt>
          <dd>{solarSummary.valid.toLocaleString()} / {visibleBuildings.length.toLocaleString()} loaded buildings</dd>
          <dt>High-capacity candidates (100+ kWp)</dt>
          <dd>{solarSummary.counts[3].toLocaleString()}</dd>
        </dl>
        {['Below 10', '10 to below 50', '50 to below 100', '100+'].map((label, i) => <div key={label}>
          <span>{label} kWp: {solarSummary.counts[i].toLocaleString()} buildings </span>
          <meter min={0} max={Math.max(1, solarSummary.valid)} value={solarSummary.counts[i]} aria-label={label + ' kWp building count'} />
        </div>)}
        <h4>Top loaded solar capacity areas</h4>
        <button type="button" disabled={!solarHotspots.length} onClick={exportSolarZones}>Export ranked solar zones (CSV)</button>
        <p>Export includes the current top ten loaded grid cells, not citywide totals. Click an exposed zone on the map for details; building selection takes priority.</p>
        <label><input type="checkbox" checked={showSolarZones} onChange={e=>setShowSolarZones(e.target.checked)}/> Show ranked solar zones on map</label>
        {showSolarZones && <p>Zone colours indicate rank: dark amber 1–3, amber 4–6, pale gold 7–10. Select a ranked area below to navigate. Rankings update as loaded coverage changes.</p>}
        <p>Approximate 500 m grid cells ranked by summed hypothetical capacity. Buildings are assigned by representative footprint vertex average, not roof suitability.</p>
        {solarHotspots.length ? <ol>{solarHotspots.map(cell=><li key={cell.lng+'/'+cell.lat}>
          <button type="button" onClick={()=>mapRef.current?.flyTo({center:[cell.lng,cell.lat],zoom:16})}>
            {cell.total.toFixed(1)} kWp · {cell.count} buildings · {cell.high} at 100+ kWp
          </button>
          <small> {cell.lat.toFixed(4)}, {cell.lng.toFixed(4)}</small>
        </li>)}</ol> : <p>No eligible loaded footprints.</p>}
        <p>Statistics cover loaded footprints, including buffered map tiles, not the whole city or strictly the visible viewport. Assumes 50% usable footprint and 200 Wp/m²; high capacity does not establish roof suitability.</p>
      </section>}
      <div className="height-legend">
        {material === 'solar' ? <><strong>Illustrative rooftop capacity (kWp)</strong>{[['#d9d4a4','Below 10'],['#b4a04b','10–49.9'],['#827027','50–99.9'],['#514619','100+'],['#999999','Unavailable']].map(([color,label])=><span key={label}><i style={{background:color}}/> {label}</span>)}<small>50% usable footprint · 200 Wp/m² · no shading assessment</small></> : material === 'height' ? <><strong>Building height</strong>
        <span><i style={{background: '#b5b9a8'}}/> 0 m</span>
        <span><i style={{background: '#8daa91'}}/> 10 m</span>
        <span><i style={{background: '#587568'}}/> 25 m</span>
        <span><i style={{background: '#25483e'}}/> 60+ m</span></> : <><strong>Illustrative material</strong><span><i style={{background: material === 'architectural' ? '#e8e4db' : material === 'stone' ? '#c5c0b2' : '#b98b70'}}/> {material === 'architectural' ? 'Procedural facade preview' : material === 'stone' ? 'Architectural stone' : 'Clay model'}</span></>}
        {selected && <span><i style={{background: '#c58d59'}}/> Selected building</span>}
      </div>
      <p>
        OpenStreetMap building footprints.
        Heights may be estimated. {material === 'height' ? 'Colours interpolate between legend values.' : material === 'solar' ? 'Capacity estimates cover loaded footprints only; not validated roof suitability.' : 'Material colours are illustrative.'} Extrusion gradually reaches modelled height at zoom 14.5.
      </p>

      {selected && (
        <article className="building-inspector">
          <div className="inspector-heading">
            <small>BUILDING INSPECTOR</small>
            <button
              aria-label="Close building inspector"
              onClick={() => setSelected(null)}
            >
              ×
            </button>
          </div>

          <h3>{selected.name || `Unnamed building · OSM ${selected.osm_id}`}</h3>

          <dl>
            <dt>Building type</dt>
            <dd>{selected.building === 'yes'
              ? 'Unspecified'
              : selected.building}</dd>

            <dt>Modelled height</dt>
            <dd>{selected.height} m</dd>

            <dt>Approximate footprint area</dt>
            <dd>{selectedFootprint ? selectedFootprint.area.toFixed(0) + ' m²' : 'Footprint not loaded'}</dd>
            <dt>Approximate boundary length</dt>
            <dd>{selectedFootprint ? selectedFootprint.perimeter.toFixed(1) + ' m' : 'Footprint not loaded'}</dd>
            <dt>Height source</dt>
            <dd>{selected.height_source || 'Not recorded'}</dd>

            <dt>OSM feature type</dt>
            <dd>{selected.osm_type ?? 'way (default)'}</dd>

            <dt>OSM ID</dt>
            <dd>{selected.osm_id}</dd>
          </dl>

          {selectedFootprint && Number.isFinite(selectedFootprint.area) && selectedFootprint.area > 0 && (
            <RooftopSolarScenario footprintArea={selectedFootprint.area} />
          )}

          <p className="inspector-note">
            Building heights may be estimated.
          </p>

          <div className="inspector-actions">
            <a
              href={`https://www.openstreetmap.org/${selected.osm_type === 'relation' ? 'relation' : 'way'}/${selected.osm_id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on OpenStreetMap
            </a>

            <button onClick={() => {
              const blob = new Blob(
                [JSON.stringify(selected, null, 2)],
                { type: 'application/json' }
              )
              const url = URL.createObjectURL(blob)
              const link = document.createElement('a')
              link.href = url
              link.download = `building-${selected.osm_id}.json`
              link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}>
              Export building data
            </button>
          </div>
        </article>
      )}
      </div>
    </div>
  )
}

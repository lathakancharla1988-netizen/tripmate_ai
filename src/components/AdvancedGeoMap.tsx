import { useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, Layers, Maximize2, Minimize2, Ruler, Trash2 } from 'lucide-react';
import type { NearbyCategory } from '../types';

export type GeoMarkerKind =
  | NearbyCategory
  | 'center'
  | 'origin'
  | 'waypoint'
  | 'destination'
  | 'user';

export interface GeoMapMarker {
  id: string;
  label: string;
  categoryLabel?: string;
  address?: string;
  lat: number;
  lng: number;
  distanceKm?: number | null;
  rating?: number | null;
  imageUrl?: string | null;
  kind: GeoMarkerKind;
  onSelect?: () => void;
  detailsPath?: string;
}

export interface GeoRouteLine {
  coordinates: Array<[number, number]>;
  color?: string;
  dashed?: boolean;
  label?: string;
}

const PIN_CONFIG: Record<string, { bg: string; glyph: string }> = {
  center: { bg: '#0284c7', glyph: '★' },
  origin: { bg: '#0f172a', glyph: 'A' },
  waypoint: { bg: '#475569', glyph: '•' },
  destination: { bg: '#0284c7', glyph: 'B' },
  user: { bg: '#2563eb', glyph: 'U' },
  attractions: { bg: '#0284c7', glyph: 'T' },
  natural: { bg: '#059669', glyph: 'N' },
  parks: { bg: '#16a34a', glyph: 'P' },
  historical: { bg: '#92400e', glyph: 'H' },
  museums: { bg: '#7c3aed', glyph: 'M' },
  hotels: { bg: '#4f46e5', glyph: 'B' },
  veg_restaurants: { bg: '#15803d', glyph: 'V' },
  non_veg_restaurants: { bg: '#b91c1c', glyph: 'N' },
  family_restaurants: { bg: '#0369a1', glyph: 'F' },
  cafes: { bg: '#b45309', glyph: 'C' },
  shopping: { bg: '#db2777', glyph: 'S' },
  airports: { bg: '#1e293b', glyph: '✈' },
  railway_stations: { bg: '#334155', glyph: 'R' },
  bus_stations: { bg: '#475569', glyph: 'B' },
  hospitals: { bg: '#dc2626', glyph: '+' },
  all: { bg: '#0369a1', glyph: '•' },
};

export const MAP_LEGEND_ITEMS: Array<{ kind: GeoMarkerKind; label: string }> = [
  { kind: 'attractions', label: 'Attractions' },
  { kind: 'natural', label: 'Natural' },
  { kind: 'historical', label: 'Historical' },
  { kind: 'hotels', label: 'Hotels' },
  { kind: 'veg_restaurants', label: 'Veg Food' },
  { kind: 'non_veg_restaurants', label: 'Non-Veg' },
  { kind: 'family_restaurants', label: 'Family' },
  { kind: 'shopping', label: 'Shopping' },
  { kind: 'airports', label: 'Airport' },
  { kind: 'railway_stations', label: 'Railway' },
  { kind: 'hospitals', label: 'Hospital' },
];

function createCategoryIcon(kind: GeoMarkerKind, isCenter = false) {
  const cfg = PIN_CONFIG[kind] || PIN_CONFIG.attractions;
  const size = isCenter ? 32 : 24;
  return L.divIcon({
    className: 'custom-tripmate-geo-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${cfg.bg};color:#fff;font-size:${isCenter ? 13 : 10}px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;box-shadow:0 3px 8px rgba(15,23,42,.38);">${cfg.glyph}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createClusterIcon(count: number) {
  const size = count >= 25 ? 42 : count >= 10 ? 36 : 30;
  return L.divIcon({
    className: 'custom-tripmate-cluster',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:#0f172a;color:#fff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;border:3px solid #38bdf8;box-shadow:0 4px 10px rgba(15,23,42,.4);">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

type LayerMode = 'street' | 'terrain' | 'satellite';

const TILE_LAYERS: Record<LayerMode, { label: string; url: string; attribution: string }> = {
  street: {
    label: 'Street',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  terrain: {
    label: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: 'Map data: &copy; OpenStreetMap, SRTM | Style: OpenTopoMap',
  },
  satellite: {
    label: 'Satellite',
    url:
      (import.meta.env.VITE_SATELLITE_TILE_URL as string | undefined)?.trim() ||
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
  },
};

function MapController({
  markers,
  routes,
  center,
  zoom,
  onZoomChange,
  measureMode,
  onMeasureClick,
  userLoc,
}: {
  markers: GeoMapMarker[];
  routes?: GeoRouteLine[];
  center?: [number, number];
  zoom?: number;
  onZoomChange: (z: number) => void;
  measureMode: boolean;
  onMeasureClick: (pt: [number, number]) => void;
  userLoc: [number, number] | null;
}) {
  const map = useMap();

  useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
    click: (e) => {
      if (measureMode) {
        onMeasureClick([e.latlng.lat, e.latlng.lng]);
      }
    },
  });

  useEffect(() => {
    const firstRouteCoords = routes?.[0]?.coordinates;
    if (firstRouteCoords && firstRouteCoords.length > 1) {
      const bounds = L.latLngBounds(firstRouteCoords);
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
      return;
    }
    if (markers.length === 0 && center) {
      map.setView(center, zoom ?? 3);
      return;
    }
    if (markers.length === 1) {
      map.setView([markers[0].lat, markers[0].lng], zoom ?? 13);
      return;
    }
    if (markers.length > 1) {
      const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [38, 38], maxZoom: 14 });
    }
  }, [map, markers.length, routes?.[0]?.coordinates?.length, center?.[0], center?.[1]]);

  useEffect(() => {
    if (userLoc) {
      map.flyTo(userLoc, Math.max(map.getZoom(), 12), { duration: 0.7 });
    }
  }, [map, userLoc]);

  return null;
}

function ClusteredMarkers({
  markers,
  currentZoom,
  clusterEnabled,
}: {
  markers: GeoMapMarker[];
  currentZoom: number;
  clusterEnabled: boolean;
}) {
  const map = useMap();

  const items = useMemo(() => {
    const shouldCluster = clusterEnabled && markers.length > 18 && currentZoom < 14;
    if (!shouldCluster) {
      return markers.map((m) => ({ type: 'single' as const, marker: m }));
    }

    const cellDeg = currentZoom <= 4 ? 12 : currentZoom <= 7 ? 3 : currentZoom <= 10 ? 0.5 : currentZoom <= 12 ? 0.08 : 0.025;
    const buckets = new Map<string, GeoMapMarker[]>();

    for (const m of markers) {
      // Keep origin, center, destination unclustered for clarity
      if (['center', 'origin', 'destination', 'user'].includes(m.kind)) {
        buckets.set(`solo-${m.id}`, [m]);
        continue;
      }
      const key = `${Math.floor(m.lat / cellDeg)}:${Math.floor(m.lng / cellDeg)}`;
      const arr = buckets.get(key) || [];
      arr.push(m);
      buckets.set(key, arr);
    }

    const out: Array<
      | { type: 'single'; marker: GeoMapMarker }
      | { type: 'cluster'; key: string; lat: number; lng: number; count: number; items: GeoMapMarker[] }
    > = [];

    for (const [key, list] of buckets.entries()) {
      if (list.length === 1) {
        out.push({ type: 'single', marker: list[0] });
      } else {
        const lat = list.reduce((s, x) => s + x.lat, 0) / list.length;
        const lng = list.reduce((s, x) => s + x.lng, 0) / list.length;
        out.push({ type: 'cluster', key, lat, lng, count: list.length, items: list });
      }
    }
    return out;
  }, [markers, currentZoom, clusterEnabled]);

  return (
    <>
      {items.map((item) => {
        if (item.type === 'cluster') {
          return (
            <Marker
              key={`cluster-${item.key}`}
              position={[item.lat, item.lng]}
              icon={createClusterIcon(item.count)}
              eventHandlers={{
                click: () => {
                  const bounds = L.latLngBounds(item.items.map((x) => [x.lat, x.lng] as [number, number]));
                  map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
                },
              }}
            >
              <Popup>
                <div className="min-w-[160px] text-xs">
                  <p className="font-semibold text-slate-900">{item.count} places in this area</p>
                  <p className="mt-1 text-slate-500">Click cluster bubble to zoom in.</p>
                  <ul className="mt-2 space-y-0.5 text-[11px] text-slate-700">
                    {item.items.slice(0, 4).map((m) => (
                      <li key={m.id} className="truncate">• {m.label}</li>
                    ))}
                  </ul>
                </div>
              </Popup>
            </Marker>
          );
        }

        const m = item.marker;
        return (
          <Marker
            key={m.id}
            position={[m.lat, m.lng]}
            icon={createCategoryIcon(m.kind, m.kind === 'center')}
          >
            <Popup>
              <div className="w-[210px] space-y-1.5 text-xs">
                {m.imageUrl && (
                  <img
                    src={m.imageUrl}
                    alt={m.label}
                    referrerPolicy="no-referrer"
                    className="h-24 w-full rounded-md object-cover"
                  />
                )}
                <p className="font-semibold text-slate-900">{m.label}</p>
                {m.categoryLabel && (
                  <p className="text-[11px] font-medium text-sky-700">{m.categoryLabel}</p>
                )}
                {m.address && <p className="text-[11px] text-slate-600">{m.address}</p>}
                <div className="flex flex-wrap gap-x-3 text-[11px] text-slate-500">
                  {typeof m.distanceKm === 'number' && <span>{m.distanceKm.toFixed(2)} km away</span>}
                  {typeof m.rating === 'number' && <span>★ {m.rating.toFixed(1)}</span>}
                </div>
                <div className="flex items-center gap-3 pt-1">
                  {m.onSelect ? (
                    <button
                      type="button"
                      onClick={m.onSelect}
                      className="font-semibold text-slate-800 hover:underline"
                    >
                      View Details
                    </button>
                  ) : m.detailsPath ? (
                    <a href={m.detailsPath} className="font-semibold text-slate-800 hover:underline">
                      View Details
                    </a>
                  ) : null}
                  <a
                    href={`https://www.openstreetmap.org/directions?to=${m.lat},${m.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-sky-700 hover:underline"
                  >
                    Get Directions →
                  </a>
                </div>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

interface AdvancedGeoMapProps {
  markers: GeoMapMarker[];
  routes?: GeoRouteLine[];
  center?: [number, number];
  defaultZoom?: number;
  heightClass?: string;
  cluster?: boolean;
  showLegend?: boolean;
}

export function AdvancedGeoMap({
  markers,
  routes,
  center = [20, 12],
  defaultZoom = 2,
  heightClass = 'h-[460px]',
  cluster = true,
  showLegend = false,
}: AdvancedGeoMapProps) {
  const [layer, setLayer] = useState<LayerMode>('street');
  const [fullscreen, setFullscreen] = useState(false);
  const [currentZoom, setCurrentZoom] = useState(defaultZoom);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePts, setMeasurePts] = useState<Array<[number, number]>>([]);
  const [userLoc, setUserLoc] = useState<[number, number] | null>(null);
  const [geoErr, setGeoErr] = useState<string | null>(null);

  const measuredKm = useMemo(() => {
    let total = 0;
    for (let i = 0; i < measurePts.length - 1; i++) {
      total += haversineKm(measurePts[i], measurePts[i + 1]);
    }
    return total;
  }, [measurePts]);

  const handleLocateMe = () => {
    setGeoErr(null);
    if (!navigator.geolocation) {
      setGeoErr('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserLoc([pos.coords.latitude, pos.coords.longitude]),
      () => setGeoErr('Location permission denied or unavailable.'),
      { timeout: 8000 }
    );
  };

  const allMarkers = useMemo(() => {
    if (!userLoc) return markers;
    return [
      ...markers,
      {
        id: 'user-current-loc',
        label: 'Your Current Location',
        categoryLabel: 'Browser Geolocation',
        lat: userLoc[0],
        lng: userLoc[1],
        kind: 'user' as GeoMarkerKind,
      },
    ];
  }, [markers, userLoc]);

  const activeLayer = TILE_LAYERS[layer];

  return (
    <div
      className={`${
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-slate-950 p-3'
          : 'relative overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1">
          <Layers className="mr-1 h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          {(['street', 'terrain', 'satellite'] as LayerMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setLayer(mode)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                layer === mode
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {TILE_LAYERS[mode].label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMeasureMode((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
              measureMode
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
            title="Click points on map to measure straight-line distance"
          >
            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{measureMode ? `Measuring (${measuredKm.toFixed(2)} km)` : 'Measure'}</span>
          </button>
          {measurePts.length > 0 && (
            <button
              type="button"
              onClick={() => setMeasurePts([])}
              aria-label="Clear measurement points"
              className="rounded-md p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleLocateMe}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            <span>My Location</span>
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            aria-label={fullscreen ? 'Exit full screen map' : 'Full screen map'}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span>{fullscreen ? 'Exit' : 'Full Screen'}</span>
          </button>
        </div>
      </div>

      {geoErr && (
        <div className="bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {geoErr}
        </div>
      )}

      <div className={fullscreen ? 'flex-1 overflow-hidden rounded-xl' : heightClass}>
        <MapContainer
          center={center}
          zoom={defaultZoom}
          className="h-full w-full"
          scrollWheelZoom={true}
        >
          <TileLayer key={layer} url={activeLayer.url} attribution={activeLayer.attribution} />
          <MapController
            markers={allMarkers}
            routes={routes}
            center={center}
            zoom={defaultZoom}
            onZoomChange={setCurrentZoom}
            measureMode={measureMode}
            onMeasureClick={(pt) => setMeasurePts((prev) => [...prev, pt])}
            userLoc={userLoc}
          />
          {routes?.map((r, i) =>
            r.coordinates.length > 1 ? (
              <Polyline
                key={`route-${i}`}
                positions={r.coordinates}
                pathOptions={{
                  color: r.color || (r.dashed ? '#64748b' : '#0284c7'),
                  weight: r.dashed ? 3 : 5,
                  opacity: r.dashed ? 0.65 : 0.9,
                  dashArray: r.dashed ? '8 8' : undefined,
                }}
              />
            ) : null
          )}
          {measurePts.length > 1 && (
            <Polyline
              positions={measurePts}
              pathOptions={{ color: '#d97706', weight: 3, dashArray: '6 6' }}
            />
          )}
          <ClusteredMarkers markers={allMarkers} currentZoom={currentZoom} clusterEnabled={cluster} />
        </MapContainer>
      </div>

      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {MAP_LEGEND_ITEMS.map((item) => {
            const cfg = PIN_CONFIG[item.kind];
            return (
              <span key={item.kind} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: cfg.bg }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

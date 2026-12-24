import { useEffect } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';

export interface MapMarkerItem {
  id: string;
  label: string;
  subtitle?: string;
  address?: string;
  extra?: string;
  lat: number;
  lng: number;
  kind?:
    | 'origin'
    | 'destination'
    | 'place'
    | 'restaurant'
    | 'veg'
    | 'non_veg'
    | 'family'
    | 'cafe'
    | 'street_food';
}

function createPinIcon(kind: MapMarkerItem['kind'] = 'place') {
  const palette: Record<NonNullable<MapMarkerItem['kind']>, { bg: string; glyph: string }> = {
    origin: { bg: '#0f172a', glyph: 'S' },
    destination: { bg: '#0284c7', glyph: 'D' },
    place: { bg: '#0369a1', glyph: '' },
    restaurant: { bg: '#0d9488', glyph: '' },
    veg: { bg: '#15803d', glyph: 'V' },
    non_veg: { bg: '#b91c1c', glyph: 'N' },
    family: { bg: '#0369a1', glyph: 'F' },
    cafe: { bg: '#b45309', glyph: 'C' },
    street_food: { bg: '#7c3aed', glyph: 'S' },
  };
  const cfg = palette[kind];
  const hasGlyph = cfg.glyph.length > 0;
  return L.divIcon({
    className: 'custom-tripmate-pin',
    html: hasGlyph
      ? `<div style="width:24px;height:24px;border-radius:9999px;background:${cfg.bg};color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,.35);">${cfg.glyph}</div>`
      : `<div style="width:16px;height:16px;border-radius:9999px;background:${cfg.bg};border:3px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,.35);"></div>`,
    iconSize: hasGlyph ? [24, 24] : [16, 16],
    iconAnchor: hasGlyph ? [12, 12] : [8, 8],
  });
}

function FitBounds({ markers }: { markers: MapMarkerItem[] }) {
  const map = useMap();
  useEffect(() => {
    if (!markers.length) return;
    if (markers.length === 1) {
      map.setView([markers[0].lat, markers[0].lng], 14);
      return;
    }
    const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
  }, [map, markers]);
  return null;
}

interface TravelMapProps {
  markers: MapMarkerItem[];
  routeCoords?: Array<[number, number]>;
  heightClass?: string;
}

export function TravelMap({ markers, routeCoords, heightClass = 'h-80' }: TravelMapProps) {
  const center: [number, number] = markers.length
    ? [markers[0].lat, markers[0].lng]
    : [13.6288, 79.4192];

  return (
    <div className={`overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 ${heightClass}`}>
      <MapContainer center={center} zoom={12} className="h-full w-full" scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds markers={markers} />
        {routeCoords && routeCoords.length > 1 && (
          <Polyline positions={routeCoords} pathOptions={{ color: '#0284c7', weight: 4, opacity: 0.85 }} />
        )}
        {markers.map((m) => (
          <Marker key={m.id} position={[m.lat, m.lng]} icon={createPinIcon(m.kind)}>
            <Popup>
              <div className="min-w-[170px] space-y-1 text-xs">
                <p className="font-semibold text-slate-900">{m.label}</p>
                {m.subtitle && <p className="text-slate-600">{m.subtitle}</p>}
                {m.address && <p className="text-[11px] text-slate-500">{m.address}</p>}
                {m.extra && <p className="text-[11px] text-slate-600">{m.extra}</p>}
                <a
                  href={`https://www.openstreetmap.org/directions?to=${m.lat},${m.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block pt-1 font-semibold text-sky-700 hover:underline"
                >
                  Get Directions →
                </a>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

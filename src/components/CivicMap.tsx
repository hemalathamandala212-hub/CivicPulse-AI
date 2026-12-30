import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapIncidentPoint {
  id: number;
  tracking_code: string;
  title: string;
  category: string;
  severity: string;
  status: string;
  location_name: string;
  ward: string;
  latitude: number;
  longitude: number;
  risk_score: number;
  risk_tier: string;
  is_recurrence: number;
  created_at: string;
}

export interface MapZonePoint {
  id: number;
  name: string;
  ward: string;
  latitude: number;
  longitude: number;
  incident_count: number;
  recurring_count: number;
  max_risk_score: number;
}

interface CivicMapProps {
  incidents?: MapIncidentPoint[];
  zones?: MapZonePoint[];
  showZones?: boolean;
  showHeatmap?: boolean;
  showClusters?: boolean;
  tileStyle?: 'dark' | 'street';
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  onSelectIncident?: (id: number) => void;
  onSelectLocation?: (locationId: number) => void;
}

function tierColor(tier: string): string {
  switch (tier) {
    case 'Critical':
      return '#fb7185';
    case 'High':
      return '#fbbf24';
    case 'Moderate':
      return '#22d3ee';
    default:
      return '#34d399';
  }
}

export const CivicMap: React.FC<CivicMapProps> = ({
  incidents = [],
  zones = [],
  showZones = true,
  showHeatmap = false,
  showClusters = false,
  tileStyle = 'dark',
  center = [17.436, 78.445],
  zoom = 12,
  heightClass = 'h-[520px]',
  pickerMode = false,
  pickedCoords = null,
  onPickCoords,
  onSelectIncident,
  onSelectLocation,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.CircleMarker | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const tileUrl =
      tileStyle === 'street'
        ? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

    tileLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution:
        tileStyle === 'street'
          ? '&copy; OpenStreetMap contributors'
          : '&copy; OpenStreetMap &copy; CARTO',
    }).addTo(map);

    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (pickerMode && onPickCoords) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickCoords(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    }

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      pickerMarkerRef.current = null;
    };
  }, []);

  // Swap tile layer style when toggled
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const tileUrl =
      tileStyle === 'street'
        ? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
    tileLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution:
        tileStyle === 'street'
          ? '&copy; OpenStreetMap contributors'
          : '&copy; OpenStreetMap &copy; CARTO',
    }).addTo(map);
  }, [tileStyle]);

  // Center changes (e.g. search)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView(center, zoom, { animate: true });
  }, [center[0], center[1], zoom]);

  // Picker marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickerMode) return;
    if (pickerMarkerRef.current) {
      map.removeLayer(pickerMarkerRef.current);
      pickerMarkerRef.current = null;
    }
    if (pickedCoords) {
      pickerMarkerRef.current = L.circleMarker([pickedCoords.lat, pickedCoords.lng], {
        radius: 9,
        fillColor: '#22d3ee',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 0.9,
      }).addTo(map);
    }
  }, [pickedCoords?.lat, pickedCoords?.lng, pickerMode]);

  // Render overlays (zones, heat circles, clusters, incident pins)
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (showHeatmap) {
      incidents.forEach((inc) => {
        const intensity = Math.max(0.18, inc.risk_score / 100);
        L.circle([inc.latitude, inc.longitude], {
          radius: 480 + inc.risk_score * 8,
          fillColor: tierColor(inc.risk_tier),
          fillOpacity: intensity * 0.28,
          stroke: false,
          interactive: false,
        }).addTo(group);
      });
    }

    if (showZones) {
      zones.forEach((z) => {
        if (!z.incident_count) return;
        const tier =
          z.max_risk_score >= 75
            ? 'Critical'
            : z.max_risk_score >= 55
              ? 'High'
              : z.max_risk_score >= 30
                ? 'Moderate'
                : 'Low';
        const circle = L.circle([z.latitude, z.longitude], {
          radius: 280 + z.incident_count * 75,
          color: tierColor(tier),
          weight: 1.5,
          dashArray: z.recurring_count > 0 ? '4 4' : undefined,
          fillColor: tierColor(tier),
          fillOpacity: 0.08,
        }).addTo(group);

        const popupEl = document.createElement('div');
        popupEl.style.minWidth = '200px';
        const title = document.createElement('div');
        title.style.fontWeight = '600';
        title.style.fontSize = '13px';
        title.style.color = '#f8fafc';
        title.textContent = z.name;
        const meta = document.createElement('div');
        meta.style.fontSize = '11px';
        meta.style.color = '#94a3b8';
        meta.style.marginTop = '4px';
        meta.textContent = `${z.ward} · ${z.incident_count} incident(s) · ${z.recurring_count} recurring · Max Risk ${z.max_risk_score}/100`;
        popupEl.append(title, meta);

        if (onSelectLocation) {
          const btn = document.createElement('button');
          btn.textContent = 'View Memory Timeline';
          btn.style.marginTop = '8px';
          btn.style.padding = '5px 10px';
          btn.style.fontSize = '11px';
          btn.style.background = '#2563eb';
          btn.style.color = '#fff';
          btn.style.borderRadius = '6px';
          btn.style.cursor = 'pointer';
          btn.onclick = () => onSelectLocation(z.id);
          popupEl.append(btn);
        }
        circle.bindPopup(popupEl);
      });
    }

    if (showClusters) {
      // Group incidents by rounded ~1km grid cell for visual cluster markers
      const clusters = new Map<string, MapIncidentPoint[]>();
      for (const inc of incidents) {
        const key = `${(Math.round(inc.latitude * 120) / 120).toFixed(3)},${(Math.round(inc.longitude * 120) / 120).toFixed(3)}`;
        const arr = clusters.get(key) ?? [];
        arr.push(inc);
        clusters.set(key, arr);
      }
      clusters.forEach((items) => {
        const avgLat = items.reduce((s, x) => s + x.latitude, 0) / items.length;
        const avgLng = items.reduce((s, x) => s + x.longitude, 0) / items.length;
        const maxRisk = Math.max(...items.map((x) => x.risk_score));
        const color = maxRisk >= 75 ? '#fb7185' : maxRisk >= 55 ? '#fbbf24' : '#22d3ee';
        const marker = L.marker([avgLat, avgLng], {
          icon: L.divIcon({
            className: 'custom-cluster-icon',
            html: `<div style="width:36px;height:36px;border-radius:9999px;background:#0c1527;border:2px solid ${color};color:#f8fafc;display:flex;align-items:center;justify-content:center;font-family:JetBrains Mono,monospace;font-size:12px;font-weight:600;box-shadow:0 8px 20px rgba(0,0,0,0.45);">${items.length}</div>`,
            iconSize: [36, 36],
            iconAnchor: [18, 18],
          }),
        }).addTo(group);

        const el = document.createElement('div');
        el.style.minWidth = '200px';
        const h = document.createElement('div');
        h.style.fontWeight = '600';
        h.style.fontSize = '12.5px';
        h.textContent = `${items.length} Clustered Incidents`;
        el.appendChild(h);
        const sub = document.createElement('div');
        sub.style.fontSize = '11px';
        sub.style.color = '#94a3b8';
        sub.style.marginTop = '4px';
        sub.textContent = `Peak risk: ${maxRisk}/100 · ${items[0].location_name}`;
        el.appendChild(sub);
        if (onSelectIncident) {
          const btn = document.createElement('button');
          btn.textContent = `Investigate ${items[0].tracking_code}`;
          btn.style.marginTop = '8px';
          btn.style.padding = '5px 10px';
          btn.style.fontSize = '11px';
          btn.style.background = '#2563eb';
          btn.style.color = '#fff';
          btn.style.borderRadius = '6px';
          btn.style.cursor = 'pointer';
          btn.onclick = () => onSelectIncident(items[0].id);
          el.appendChild(btn);
        }
        marker.bindPopup(el);
      });
    } else {
      incidents.forEach((inc) => {
        const color = tierColor(inc.risk_tier);
        const marker = L.circleMarker([inc.latitude, inc.longitude], {
          radius: inc.is_recurrence ? 8 : 6.5,
          fillColor: color,
          color: inc.is_recurrence ? '#f8fafc' : '#070d1a',
          weight: inc.is_recurrence ? 2 : 1.5,
          fillOpacity: 0.92,
        }).addTo(group);

        const el = document.createElement('div');
        el.style.minWidth = '220px';
        const code = document.createElement('div');
        code.style.fontSize = '10.5px';
        code.style.fontFamily = 'JetBrains Mono, monospace';
        code.style.color = color;
        code.textContent = `${inc.tracking_code} · ${inc.risk_tier} (${inc.risk_score}/100)`;

        const title = document.createElement('div');
        title.style.fontWeight = '600';
        title.style.fontSize = '13px';
        title.style.marginTop = '3px';
        title.style.color = '#f8fafc';
        title.textContent = inc.title;

        const meta = document.createElement('div');
        meta.style.fontSize = '11px';
        meta.style.color = '#94a3b8';
        meta.style.marginTop = '4px';
        meta.textContent = `${inc.category} · ${inc.status} · ${inc.location_name}`;

        el.append(code, title, meta);

        if (inc.is_recurrence) {
          const rec = document.createElement('div');
          rec.style.fontSize = '10.5px';
          rec.style.color = '#fbbf24';
          rec.style.marginTop = '4px';
          rec.textContent = 'Recurring corridor incident';
          el.appendChild(rec);
        }

        if (onSelectIncident) {
          const btn = document.createElement('button');
          btn.textContent = 'Open Investigation';
          btn.style.marginTop = '8px';
          btn.style.padding = '5px 10px';
          btn.style.fontSize = '11px';
          btn.style.background = '#2563eb';
          btn.style.color = '#fff';
          btn.style.borderRadius = '6px';
          btn.style.cursor = 'pointer';
          btn.onclick = () => onSelectIncident(inc.id);
          el.appendChild(btn);
        }

        marker.bindPopup(el);
      });
    }
  }, [incidents, zones, showZones, showHeatmap, showClusters]);

  return (
    <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800/80 relative`}>
      <div ref={containerRef} className="w-full h-full z-0" />
    </div>
  );
};

import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents, ZoomControl } from 'react-leaflet';
import type { DivIcon, MarkerCluster, MarkerClusterGroup, MarkerOptions } from 'leaflet';
import L from './leafletSetup';

/**
 * Plugin cluster dimuat dinamis SETELAH window.L terpasang (leafletSetup dievaluasi lebih dulu
 * karena merupakan import statis modul ini). Ini menjamin urutan yang benar di dev maupun build produksi.
 */
const clusterPluginReady: Promise<unknown> = import('leaflet.markercluster');
import { BASEMAPS, INDONESIA_CENTER, INDONESIA_LEAFLET_BOUNDS, MARKER_COLORS } from '@/constants';
import type { MarkerStatus } from '@/types';

export interface MapPoint {
  id: string;
  lat: number;
  lon: number;
  status: MarkerStatus;
  title: string;
  subtitle: string;
  selected?: boolean;
  manual?: boolean;
}

const STATUS_RANK: Record<MarkerStatus, number> = { red: 4, yellow: 3, blue: 2, green: 1, gray: 0 };

function markerIcon(p: MapPoint): DivIcon {
  const color = MARKER_COLORS[p.status];
  const size = p.selected ? 26 : 20;
  return L.divIcon({
    className: 'dd-marker',
    html: `<div style="width:${size}px;height:${size}px;background:${color};border:3px solid #fff;border-radius:9999px;box-shadow:0 0 0 ${
      p.selected ? 4 : 1
    }px ${p.selected ? 'rgba(11,31,58,.55)' : 'rgba(0,0,0,.35)'},0 2px 6px rgba(0,0,0,.35);${p.manual ? 'outline:2px dashed #0b1f3a;outline-offset:2px;' : ''}"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

interface StatusMarkerOptions extends MarkerOptions {
  ddStatus?: MarkerStatus;
}

function ClusterLayer({ points, onSelect }: { points: MapPoint[]; onSelect: (id: string) => void }) {
  const map = useMap();
  const groupRef = useRef<MarkerClusterGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let added: MarkerClusterGroup | null = null;
    void clusterPluginReady.then(() => {
      if (cancelled) return;
      const group = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 45,
        spiderfyOnMaxZoom: true,
        iconCreateFunction: (cluster: MarkerCluster) => {
          const children = cluster.getAllChildMarkers();
          let worst: MarkerStatus = 'green';
          for (const m of children) {
            const s = (m.options as StatusMarkerOptions).ddStatus ?? 'gray';
            if (STATUS_RANK[s] > STATUS_RANK[worst]) worst = s;
          }
          const n = children.length;
          const size = n < 10 ? 34 : n < 50 ? 40 : 46;
          return L.divIcon({
            className: 'dd-cluster',
            html: `<div style="width:${size}px;height:${size}px;background:#0b1f3a;color:#fff;border:4px solid ${MARKER_COLORS[worst]};border-radius:9999px;display:grid;place-items:center;font:600 12px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.35)">${n}</div>`,
            iconSize: [size, size],
          });
        },
      });
      map.addLayer(group);
      groupRef.current = group;
      added = group;
      setReady(true);
    });
    return () => {
      cancelled = true;
      if (added) map.removeLayer(added);
      groupRef.current = null;
      setReady(false);
    };
  }, [map]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    group.clearLayers();
    const markers = points.map((p) => {
      const opts: StatusMarkerOptions = { icon: markerIcon(p), title: p.title, ddStatus: p.status, zIndexOffset: p.selected ? 1000 : 0, keyboard: true };
      const m = L.marker([p.lat, p.lon], opts);
      m.bindTooltip(`<strong>${escapeHtml(p.title)}</strong><br/><span style="font-size:11px">${escapeHtml(p.subtitle)}</span>`, {
        direction: 'top',
        offset: [0, -10],
      });
      m.on('click', () => onSelectRef.current(p.id));
      return m;
    });
    group.addLayers(markers);
  }, [points, ready]);

  return null;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

function PickHandler({ active, onPick }: { active: boolean; onPick: (lat: number, lon: number) => void }) {
  const map = useMapEvents({
    click(e) {
      if (active) onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  useEffect(() => {
    map.getContainer().style.cursor = active ? 'crosshair' : '';
  }, [active, map]);
  return null;
}

function MapController({ resetSignal, focus }: { resetSignal: number; focus: { lat: number; lon: number; seq: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (resetSignal) map.fitBounds(INDONESIA_LEAFLET_BOUNDS);
  }, [resetSignal, map]);
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lon], Math.max(map.getZoom(), 12), { duration: 0.8 });
  }, [focus, map]);
  useEffect(() => {
    // perbaiki ukuran saat layout berubah (drawer/sidebar)
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

export interface DeploymentMapProps {
  points: MapPoint[];
  basemap: 'osm' | 'esri';
  onSelect: (id: string) => void;
  pickActive: boolean;
  onPick: (lat: number, lon: number) => void;
  resetSignal: number;
  focus: { lat: number; lon: number; seq: number } | null;
  /** Titik usulan (belum disetujui) — ditampilkan sementara, putus-putus. */
  preview?: { lat: number; lon: number; label: string } | null;
}

export function DeploymentMap({ points, basemap, onSelect, pickActive, onPick, resetSignal, focus, preview }: DeploymentMapProps) {
  const bm = BASEMAPS[basemap];
  const bounds = useMemo(() => L.latLngBounds(INDONESIA_LEAFLET_BOUNDS), []);
  return (
    <MapContainer center={INDONESIA_CENTER} zoom={5} minZoom={4} bounds={bounds} zoomControl={false} worldCopyJump className="h-full w-full" preferCanvas>
      <TileLayer key={basemap} url={bm.url} attribution={bm.attribution} maxZoom={bm.maxZoom} />
      <ZoomControl position="bottomright" />
      <ClusterLayer points={points} onSelect={onSelect} />
      <PickHandler active={pickActive} onPick={onPick} />
      <MapController resetSignal={resetSignal} focus={focus} />
      {preview && (
        <CircleMarker
          key={`${preview.lat},${preview.lon}`}
          center={[preview.lat, preview.lon]}
          radius={11}
          pathOptions={{ color: '#ff9500', weight: 3, dashArray: '4 4', fillColor: '#ff9500', fillOpacity: 0.25 }}
        >
          <Tooltip permanent direction="top" offset={[0, -10]}>
            Usulan: {preview.label}
          </Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  );
}

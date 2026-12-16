import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, MapPin, ShieldCheck } from 'lucide-react';
import { IITB_CENTER, IITB_ZONES, type PrivateProfile } from '../shared/campus';

interface CampusMapProps {
  me: PrivateProfile;
  connections: PrivateProfile[];
  selectedZone: string;
  onSelectZoneFilter: (zoneId: string) => void;
  onSelectUser: (user: PrivateProfile) => void;
  onUpdateMyLocation: (zoneId: string, lat?: number, lng?: number) => Promise<void>;
}

export function CampusMap({
  me,
  connections,
  selectedZone,
  onSelectZoneFilter,
  onSelectUser,
  onUpdateMyLocation,
}: CampusMapProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [locating, setLocating] = useState(false);

  const visibleConnections = connections.filter(
    (c) => c.share_location && c.lat !== null && c.lng !== null
  );

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: IITB_CENTER,
      zoom: 16,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();

    // Architectural zone labels with connection counts
    for (const z of IITB_ZONES) {
      const count = visibleConnections.filter((u) => u.zone_id === z.id).length;
      const zoneIcon = L.divIcon({
        className: 'zone-label-icon',
        html: `<div style="
          background: rgba(17,19,21,0.92);
          border: 1px solid ${count > 0 ? '#FF4D00' : '#23272D'};
          color: ${count > 0 ? '#F4F5F6' : '#8E95A0'};
          padding: 3px 8px;
          border-radius: 6px;
          font-family: 'JetBrains Mono', monospace;
          font-size: 9.5px;
          font-weight: 500;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          white-space: nowrap;
          box-shadow: 0 4px 12px rgba(0,0,0,0.55);
          transform: translate(-50%, -150%);
        ">${z.shortName}${count > 0 ? ` · ${count}` : ''}</div>`,
        iconSize: [0, 0],
      });
      L.marker([z.lat, z.lng], { icon: zoneIcon, interactive: false }).addTo(layer);
    }

    const pinsToRender: Array<{ user: PrivateProfile; isMe: boolean }> = [];
    if (me.lat !== null && me.lng !== null) {
      pinsToRender.push({ user: me, isMe: true });
    }
    for (const c of visibleConnections) {
      if (selectedZone === 'all' || c.zone_id === selectedZone) {
        pinsToRender.push({ user: c, isMe: false });
      }
    }

    for (const { user, isMe } of pinsToRender) {
      if (user.lat === null || user.lng === null) continue;
      const initials = user.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');

      const inner = user.photo_data
        ? `<img src="${user.photo_data}" alt="" />`
        : initials || '?';

      const markerIcon = L.divIcon({
        className: 'arch-pin-wrap',
        html: `<div class="arch-pin ${isMe ? 'me' : ''}">${inner}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      const marker = L.marker([user.lat, user.lng], { icon: markerIcon });
      if (!isMe) marker.on('click', () => onSelectUser(user));
      marker.addTo(layer);
    }

    if (selectedZone !== 'all') {
      const z = IITB_ZONES.find((item) => item.id === selectedZone);
      if (z) map.flyTo([z.lat, z.lng], 17, { duration: 0.55 });
    } else {
      map.flyTo(IITB_CENTER, 16, { duration: 0.55 });
    }
  }, [me, visibleConnections, selectedZone, onSelectUser]);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await onUpdateMyLocation(me.zone_id, pos.coords.latitude, pos.coords.longitude);
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        alert('GPS unavailable indoors — tap any IITB landmark pill below.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="security-badge">
          <ShieldCheck size={13} /> PRIVATE · ONLY SCANNED CONNECTIONS ({visibleConnections.length})
        </span>
      </div>

      <div className="zone-scroll">
        <button
          className={`pill-btn ${selectedZone === 'all' ? 'active' : ''}`}
          onClick={() => onSelectZoneFilter('all')}
        >
          ALL IITB ({visibleConnections.length})
        </button>
        {IITB_ZONES.map((z) => {
          const count = visibleConnections.filter((u) => u.zone_id === z.id).length;
          return (
            <button
              key={z.id}
              className={`pill-btn ${selectedZone === z.id ? 'active' : ''}`}
              onClick={() => onSelectZoneFilter(z.id)}
              style={{ flexShrink: 0 }}
            >
              {z.shortName} {count > 0 ? `· ${count}` : ''}
            </button>
          );
        })}
      </div>

      <div className="map-wrap">
        <div ref={mapElRef} style={{ width: '100%', height: '100%' }} />
      </div>

      <div className="panel" style={{ padding: 14 }}>
        <div className="panel-header" style={{ marginBottom: 10 }}>
          <span className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <MapPin size={15} color="#FF4D00" /> Check In at IIT Bombay
          </span>
          <button
            className="pill-btn"
            onClick={handleUseGps}
            disabled={locating}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#F4F5F6' }}
          >
            <Crosshair size={12} color="#FF4D00" />
            {locating ? 'Locating...' : 'Exact GPS'}
          </button>
        </div>
        <div className="pill-grid">
          {IITB_ZONES.map((z) => (
            <button
              key={z.id}
              className={`pill-btn ${me.zone_id === z.id ? 'active' : ''}`}
              onClick={() => onUpdateMyLocation(z.id)}
            >
              {z.shortName}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

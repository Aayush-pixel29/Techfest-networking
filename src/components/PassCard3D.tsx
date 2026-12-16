import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Copy,
  ExternalLink,
  MapPin,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { formatTimeAgo, getZoneById, type PrivateProfile } from '../shared/campus';

interface PassCard3DProps {
  profile: PrivateProfile;
  isOwn?: boolean;
  onUploadPhoto?: (file: File) => void;
  onRotateQr?: () => Promise<void>;
  onToggleLocation?: (next: boolean) => Promise<void>;
  onCopyLink?: () => void;
  onPing?: (target: PrivateProfile) => void;
}

export function PassCard3D({
  profile,
  isOwn = false,
  onUploadPhoto,
  onRotateQr,
  onToggleLocation,
  onCopyLink,
  onPing,
}: PassCard3DProps) {
  const [ry, setRy] = useState(0);
  const [rx, setRx] = useState(0);
  const [snapping, setSnapping] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [rotatingQr, setRotatingQr] = useState(false);

  const draggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const movedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const shareUrl = profile.connect_code
    ? `${window.location.origin}/?c=${profile.connect_code}`
    : '';

  useEffect(() => {
    if (!shareUrl) return;
    QRCode.toDataURL(shareUrl, {
      width: 360,
      margin: 1,
      color: { dark: '#090A0B', light: '#F5F5F2' },
    })
      .then(setQrUrl)
      .catch(console.error);
  }, [shareUrl]);

  const zone = profile.zone_id !== 'hidden' ? getZoneById(profile.zone_id) : null;
  const metZone = profile.met_zone_id ? getZoneById(profile.met_zone_id) : null;

  const initials = profile.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Allow interactive buttons/inputs inside the card to work normally
    if ((e.target as HTMLElement).closest('button, a, input, label')) return;
    draggingRef.current = true;
    movedRef.current = false;
    setSnapping(false);
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastPosRef.current.x;
    const dy = e.clientY - lastPosRef.current.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) movedRef.current = true;
    lastPosRef.current = { x: e.clientX, y: e.clientY };

    setRy((prev) => prev + dx * 0.6);
    setRx((prev) => Math.max(-26, Math.min(26, prev - dy * 0.28)));
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setSnapping(true);
    setRx(0);
    // Snap cleanly to the nearest 180deg face (Front or Back) while keeping full 360deg spin direction
    setRy((prev) => Math.round(prev / 180) * 180);
  };

  const flipCard = () => {
    setSnapping(true);
    setRx(0);
    setRy((prev) => Math.round(prev / 180) * 180 + 180);
  };

  const handleRotateClick = async () => {
    if (!onRotateQr || rotatingQr) return;
    setRotatingQr(true);
    try {
      await onRotateQr();
    } finally {
      window.setTimeout(() => setRotatingQr(false), 260);
    }
  };

  const sheenAngle = 115 + ry * 0.6;
  const isBackShowing = Math.abs(Math.round(ry / 180) % 2) === 1;

  return (
    <div className="pass-stage">
      <div
        className={`pass-rig ${snapping ? 'snapping' : ''}`}
        style={{
          transform: `rotateY(${ry}deg) rotateX(${rx}deg)`,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={flipCard}
      >
        {/* Physical Machined Edge Layers */}
        <div className="pass-edge" style={{ transform: 'translateZ(-1px)' }} />
        <div className="pass-edge" style={{ transform: 'translateZ(-2px)' }} />
        <div className="pass-edge" style={{ transform: 'translateZ(-3px)' }} />
        <div className="pass-edge" style={{ transform: 'translateZ(-4px)' }} />

        {/* FRONT FACE */}
        <div className="pass-face pass-face-front">
          <div className="pass-grain" />
          <div
            className="pass-sheen"
            style={{
              background: `linear-gradient(${sheenAngle}deg, transparent 22%, rgba(255,255,255,0.18) 49%, transparent 76%)`,
            }}
          />
          <div className="lanyard-slot" />

          <div className="pass-content">
            <div className="etched-bar">
              <div className="etched-coords">
                IITB TECHFEST
                <br />
                19.1334° N · 72.9133° E
              </div>
              <span className="workshop-tag">{profile.workshop}</span>
            </div>

            <div className="pass-photo-row">
              <div
                className="pass-photo-frame"
                onClick={() => isOwn && fileInputRef.current?.click()}
                style={{ cursor: isOwn ? 'pointer' : 'default' }}
                title={isOwn ? 'Tap to upload photo' : undefined}
              >
                {profile.photo_data ? (
                  <img src={profile.photo_data} alt={profile.name} />
                ) : (
                  <span style={{ fontSize: 24, fontWeight: 700, color: '#8E95A0' }}>
                    {initials || '?'}
                  </span>
                )}
                {isOwn && (
                  <span className="pass-photo-edit-badge">
                    <Camera size={12} />
                  </span>
                )}
                {isOwn && (
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && onUploadPhoto) onUploadPhoto(f);
                      e.target.value = '';
                    }}
                  />
                )}
              </div>

              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="pass-name">{profile.name}</div>
                <div className="pass-role">{profile.designation}</div>
                {profile.college && <div className="pass-college">{profile.college}</div>}
              </div>
            </div>

            <div className="pass-divider" />

            <div>
              <div className="pass-why-label">// HERE AT TECHFEST FOR</div>
              <div className="pass-why-text">{profile.why_here}</div>
            </div>

            <div className="pass-footer">
              <span className="zone-pill">
                <span
                  className="live-dot"
                  style={{
                    background: zone ? '#10B981' : '#525964',
                    boxShadow: zone ? '0 0 8px rgba(16,185,129,0.7)' : 'none',
                  }}
                />
                {zone ? zone.shortName : 'Location Off'}
              </span>
              <span className="spin-hint">
                <RotateCcw size={11} /> 360°
              </span>
            </div>
          </div>
        </div>

        {/* BACK FACE */}
        <div className="pass-face pass-face-back">
          <div className="pass-grain" />
          <div
            className="pass-sheen"
            style={{
              background: `linear-gradient(${sheenAngle + 180}deg, transparent 22%, rgba(255,255,255,0.16) 49%, transparent 76%)`,
            }}
          />
          <div className="lanyard-slot" />

          <div className="pass-content">
            {isOwn ? (
              <>
                <div className={`qr-bay ${rotatingQr ? 'rotating' : ''}`}>
                  {qrUrl ? (
                    <img src={qrUrl} alt="Your Private Techfest QR" />
                  ) : (
                    <div style={{ width: 174, height: 174 }} />
                  )}
                </div>

                <div className="telemetry-row">
                  <span>PASS #{profile.pass_serial}</span>
                  <span>MET: {profile.connection_count}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
                  <div className="hw-toggle-row">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <MapPin size={13} color="#FF4D00" />
                      Share IITB Location
                    </span>
                    <button
                      type="button"
                      className={`hw-switch ${profile.share_location ? 'on' : ''}`}
                      onClick={() => onToggleLocation?.(!profile.share_location)}
                      aria-label="Toggle live location sharing"
                    >
                      <span className="hw-switch-knob" />
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 7 }}>
                    <button
                      type="button"
                      className="btn btn-surface"
                      style={{ flex: 1, padding: '8px 10px', fontSize: 12 }}
                      onClick={onCopyLink}
                    >
                      <Copy size={13} /> Copy Link
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface"
                      style={{ flex: 1, padding: '8px 10px', fontSize: 12 }}
                      onClick={handleRotateClick}
                      disabled={rotatingQr}
                    >
                      <RefreshCw size={13} /> Rotate QR
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="etched-bar">
                  <span className="security-badge">
                    <ShieldCheck size={13} /> VERIFIED IN-PERSON
                  </span>
                  <span className="font-mono" style={{ fontSize: 10.5, color: '#8E95A0' }}>
                    #{profile.pass_serial}
                  </span>
                </div>

                <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <div className="pass-why-label">// MET AT IIT BOMBAY</div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>
                      {metZone ? metZone.name : 'IIT Bombay Campus'}
                    </div>
                    {profile.met_at && (
                      <div className="font-mono" style={{ fontSize: 11, color: '#8E95A0', marginTop: 2 }}>
                        CONNECTED {formatTimeAgo(profile.met_at)}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="pass-why-label">// CURRENT CAMPUS ZONE</div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>
                      {zone ? `${zone.name} (${zone.code})` : 'Location hidden by user'}
                    </div>
                  </div>

                  <div className="telemetry-row">
                    <span>CONNECTIONS</span>
                    <span>{profile.connection_count}</span>
                  </div>
                </div>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {onPing && (
                    <button
                      type="button"
                      className="btn btn-signal btn-full"
                      onClick={() => onPing(profile)}
                    >
                      <Send size={14} /> Send Direct Ping
                    </button>
                  )}
                  {profile.social_url && (
                    <a
                      href={profile.social_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="btn btn-surface btn-full"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={14} /> Open Social Profile
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tactile Control Bar Under 3D Stage */}
      <div className="pass-controls-bar">
        <button type="button" className="btn btn-surface" style={{ flex: 1 }} onClick={flipCard}>
          <RotateCcw size={14} />
          {isBackShowing ? 'Show Front' : isOwn ? 'Flip to QR' : 'Flip Pass'}
        </button>
        {isOwn && onCopyLink && (
          <button type="button" className="btn btn-signal" style={{ flex: 1 }} onClick={onCopyLink}>
            <Copy size={14} /> Share QR Link
          </button>
        )}
      </div>
    </div>
  );
}

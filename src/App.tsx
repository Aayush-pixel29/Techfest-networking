import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  CreditCard,
  Map as MapIcon,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  compressAvatarFile,
  connectByQrCode,
  createPass,
  fetchMe,
  fetchScanPreview,
  getSessionToken,
  rotateMyQrCode,
  saveSessionToken,
  sendPingToConnection,
  updateMyPass,
} from './api';
import {
  DESIGNATION_PRESETS,
  IITB_ZONES,
  QUICK_PINGS,
  WORKSHOP_OPTIONS,
  formatTimeAgo,
  getZoneById,
  type GraphEdge,
  type PingItem,
  type PrivateProfile,
  type ScanPreview,
} from './shared/campus';
import { LanyardCard3D } from './components/LanyardCard3D';
import { CampusMap } from './components/CampusMap';
import { NetworkGraph } from './components/NetworkGraph';

type Tab = 'pass' | 'connections' | 'map';

function getScannedCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('c')?.trim() ?? '';
  return /^[a-f0-9]{32}$/.test(code) ? code : null;
}

export function App() {
  const [tab, setTab] = useState<Tab>('pass');
  const [vaultView, setVaultView] = useState<'vault' | 'graph'>('vault');
  const [token, setToken] = useState<string | null>(() => getSessionToken());
  const [me, setMe] = useState<PrivateProfile | null>(null);
  const [connections, setConnections] = useState<PrivateProfile[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [pings, setPings] = useState<PingItem[]>([]);
  const [scanPreview, setScanPreview] = useState<ScanPreview | null>(null);
  const [scannedCode, setScannedCode] = useState<string | null>(() => getScannedCodeFromUrl());
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedZone, setSelectedZone] = useState('all');
  const [activeConnection, setActiveConnection] = useState<PrivateProfile | null>(null);
  const [pingTarget, setPingTarget] = useState<PrivateProfile | null>(null);
  const [pingText, setPingText] = useState<string>(QUICK_PINGS[0]);

  // Onboarding fields (NO skills, clean architectural pass fields)
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('Student');
  const [college, setCollege] = useState('');
  const [workshop, setWorkshop] = useState<string>('Full Stack Dev');
  const [whyHere, setWhyHere] = useState('');
  const [socialUrl, setSocialUrl] = useState('');
  const [zoneId, setZoneId] = useState('lhc');
  const [photoData, setPhotoData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const onboardingFileRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshVault = useCallback(async () => {
    const activeToken = getSessionToken();
    if (!activeToken) {
      setLoading(false);
      return;
    }
    try {
      const data = await fetchMe(activeToken);
      if (!data) {
        setMe(null);
      } else {
        setMe(data.me);
        setConnections(data.connections);
        setEdges(data.edges);
        setPings(data.pings);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshVault();
    const timer = window.setInterval(refreshVault, 20000);
    return () => window.clearInterval(timer);
  }, [refreshVault]);

  // Handle physical QR scan (?c=<128-bit-code>)
  useEffect(() => {
    if (!scannedCode) return;

    const activeToken = getSessionToken();
    if (activeToken) {
      connectByQrCode(activeToken, scannedCode)
        .then((connectedUser) => {
          if (navigator.vibrate) navigator.vibrate(25);
          showToast(`VERIFIED SCAN · CONNECTED WITH ${connectedUser.name.toUpperCase()}`);
          setActiveConnection(connectedUser);
          setTab('connections');
          window.history.replaceState({}, '', '/');
          setScannedCode(null);
          refreshVault();
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : 'QR pass expired or rotated');
          window.history.replaceState({}, '', '/');
          setScannedCode(null);
        });
    } else {
      fetchScanPreview(scannedCode)
        .then((preview) => {
          if (preview) setScanPreview(preview);
        })
        .catch(() => setScanPreview(null));
    }
  }, [scannedCode, refreshVault, showToast]);

  const handleOnboardingPhoto = async (file: File) => {
    try {
      const compressed = await compressAvatarFile(file);
      setPhotoData(compressed);
    } catch {
      showToast('Could not process image. Try a JPG or PNG.');
    }
  };

  const handlePassPhotoUpdate = async (file: File) => {
    if (!token) return;
    try {
      const compressed = await compressAvatarFile(file);
      const updated = await updateMyPass(token, { photo_data: compressed });
      setMe(updated);
      showToast('PASS PHOTO UPDATED');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed');
    }
  };

  const handleCreatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !whyHere.trim()) {
      showToast('Enter your name and why you are at Techfest');
      return;
    }
    setSubmitting(true);
    try {
      const res = await createPass({
        name: name.trim(),
        designation: designation.trim() || 'Student',
        college: college.trim(),
        workshop,
        why_here: whyHere.trim(),
        photo_data: photoData,
        social_url: socialUrl.trim(),
        zone_id: zoneId,
        share_location: true,
        connect_code: scannedCode,
      });

      saveSessionToken(res.session_token);
      setToken(res.session_token);
      setMe(res.user);
      if (scannedCode) {
        window.history.replaceState({}, '', '/');
        setScannedCode(null);
        setScanPreview(null);
      }
      showToast(
        res.connected_with
          ? `PASS MINTED · CONNECTED WITH ${res.connected_with.toUpperCase()}`
          : `PASS #${res.user.pass_serial} ISSUED`
      );
      setTab('pass');
      await refreshVault();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not issue pass');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRotateQr = async () => {
    if (!token) return;
    try {
      const nextCode = await rotateMyQrCode(token);
      setMe((prev) => (prev ? { ...prev, connect_code: nextCode } : prev));
      showToast('QR TOKEN ROTATED · OLD LINKS INVALIDATED');
    } catch {
      showToast('Could not rotate QR right now');
    }
  };

  const handleToggleLocation = async (next: boolean) => {
    if (!token) return;
    try {
      const updated = await updateMyPass(token, { share_location: next });
      setMe(updated);
      showToast(next ? 'IITB LOCATION VISIBLE TO CONNECTIONS' : 'LOCATION HIDDEN');
    } catch {
      showToast('Could not update location privacy');
    }
  };

  const handleUpdateMyLocation = async (newZone: string, lat?: number, lng?: number) => {
    if (!token) return;
    try {
      const updated = await updateMyPass(token, { zone_id: newZone, lat, lng });
      setMe(updated);
      const z = getZoneById(newZone);
      showToast(lat ? 'EXACT IITB GPS PIN UPDATED' : `CHECKED IN · ${z.shortName.toUpperCase()}`);
      await refreshVault();
    } catch {
      showToast('Check-in failed');
    }
  };

  const handleCopyMyLink = async () => {
    if (!me?.connect_code) return;
    const url = `${window.location.origin}/?c=${me.connect_code}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('PRIVATE QR LINK COPIED');
    } catch {
      showToast(url);
    }
  };

  const handleSendPing = async () => {
    if (!token || !pingTarget || !pingText.trim()) return;
    try {
      await sendPingToConnection(token, pingTarget.id, pingText.trim());
      showToast(`PING SENT TO ${pingTarget.name.toUpperCase()}`);
      setPingTarget(null);
      await refreshVault();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ping failed');
    }
  };

  const incomingPings = useMemo(
    () => pings.filter((p) => me && p.to_user_id === me.id),
    [pings, me]
  );

  // Onboarding Screen (Zero public directory shown before or after!)
  if (!loading && !me) {
    return (
      <div className="app-shell" style={{ paddingBottom: 32 }}>
        {toast && <div className="toast">{toast}</div>}

        <header className="topbar">
          <div className="brand">
            <div className="brand-mark">TF</div>
            <div>
              <div className="brand-title font-display">TF//PASS</div>
              <div className="brand-sub">IITB TECHFEST · PRIVATE QR</div>
            </div>
          </div>
          <span className="security-badge">
            <ShieldCheck size={12} /> QR-ONLY
          </span>
        </header>

        <main className="main-content">
          {scanPreview && (
            <div className="panel" style={{ borderColor: '#10B981' }}>
              <div className="font-mono" style={{ fontSize: 10, color: '#10B981', marginBottom: 10 }}>
                ● IN-PERSON QR SCANNED · #{scanPreview.pass_serial}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="vault-avatar" style={{ width: 58, height: 58 }}>
                  {scanPreview.photo_data ? (
                    <img src={scanPreview.photo_data} alt={scanPreview.name} />
                  ) : (
                    scanPreview.name.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <div className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>
                    {scanPreview.name}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#8E95A0' }}>
                    {scanPreview.designation}
                    {scanPreview.college ? ` · ${scanPreview.college}` : ''}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 13, color: '#E4E7EC', marginTop: 10 }}>
                “{scanPreview.why_here}”
              </div>
            </div>
          )}

          <form className="panel" onSubmit={handleCreatePass}>
            <div className="panel-header">
              <span className="panel-title">
                {scanPreview
                  ? `Issue Your Pass to Connect with ${scanPreview.name.split(' ')[0]}`
                  : 'Issue Your 3D Techfest Pass'}
              </span>
            </div>
            <p style={{ fontSize: 12.5, color: '#8E95A0', marginTop: 0, marginBottom: 16 }}>
              Private by design: strangers cannot browse you or send cold requests. Only people
              whose QR you scan in person unlock your card & IITB location.
            </p>

            {/* Photo Upload */}
            <div className="field">
              <label>Your Photo (Optional · Cropped & Compressed)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  className="pass-photo-frame"
                  style={{ width: 68, height: 68, cursor: 'pointer' }}
                  onClick={() => onboardingFileRef.current?.click()}
                >
                  {photoData ? (
                    <img src={photoData} alt="Preview" />
                  ) : (
                    <Camera size={22} color="#8E95A0" />
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-surface"
                  onClick={() => onboardingFileRef.current?.click()}
                >
                  <Camera size={14} /> {photoData ? 'Change Photo' : 'Upload Photo'}
                </button>
                <input
                  ref={onboardingFileRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleOnboardingPhoto(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <div className="field">
              <label>Full Name *</label>
              <input
                className="input"
                placeholder="e.g. Aayush Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Designation / Role *</label>
              <div className="pill-grid" style={{ marginBottom: 6 }}>
                {DESIGNATION_PRESETS.map((d) => (
                  <button
                    type="button"
                    key={d}
                    className={`pill-btn ${designation === d ? 'active' : ''}`}
                    onClick={() => setDesignation(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder="Or type custom role (e.g. B.Tech CS · Full Stack)"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                maxLength={50}
              />
            </div>

            <div className="field">
              <label>College / Company</label>
              <input
                className="input"
                placeholder="e.g. IIT Bombay / VJTI / Startup"
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                maxLength={70}
              />
            </div>

            <div className="field">
              <label>Techfest Workshop / Track</label>
              <div className="pill-grid">
                {WORKSHOP_OPTIONS.map((w) => (
                  <button
                    type="button"
                    key={w}
                    className={`pill-btn ${workshop === w ? 'active' : ''}`}
                    onClick={() => setWorkshop(w)}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Tell Me About You (Short Bio) *</label>
              <input
                className="input"
                placeholder="e.g. Full Stack Dev attending IITB Techfest — love building cool products!"
                value={whyHere}
                onChange={(e) => setWhyHere(e.target.value)}
                maxLength={140}
                required
              />
            </div>

            <div className="field">
              <label>Instagram / LinkedIn / GitHub / WhatsApp (Optional)</label>
              <input
                className="input"
                placeholder="aayushhh29_ or linkedin.com/in/you"
                value={socialUrl}
                onChange={(e) => setSocialUrl(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-signal btn-full"
              disabled={submitting}
              style={{ marginTop: 6, padding: '13px 16px' }}
            >
              {submitting
                ? 'Issuing Pass...'
                : scanPreview
                  ? `Issue Pass & Connect with ${scanPreview.name.split(' ')[0]}`
                  : 'Issue My 3D Techfest Pass'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">TF</div>
          <div>
            <div className="brand-title font-display">TF//PASS</div>
            <div className="brand-sub">
              {me ? `#${me.pass_serial} · ${connections.length} MET` : 'IITB TECHFEST'}
            </div>
          </div>
        </div>
        <button className="icon-btn" onClick={refreshVault} title="Refresh vault">
          <RefreshCw size={15} />
        </button>
      </header>

      <main className="main-content">
        {tab === 'pass' && me && (
          <>
            <LanyardCard3D
              profile={me}
              isOwn
              onUploadPhoto={handlePassPhotoUpdate}
              onRotateQr={handleRotateQr}
              onCopyLink={handleCopyMyLink}
            />

            <div className="hw-toggle-row" style={{ maxWidth: 340, margin: '0 auto', width: '100%' }}>
              <span style={{ fontSize: 12 }}>Share IITB Map Location with Connections</span>
              <button
                type="button"
                className={`hw-switch ${me.share_location ? 'on' : ''}`}
                onClick={() => handleToggleLocation(!me.share_location)}
                aria-label="Toggle live location sharing"
              >
                <span className="hw-switch-knob" />
              </button>
            </div>

            <div className="panel" style={{ padding: 14 }}>
              <div className="panel-header" style={{ marginBottom: 8 }}>
                <span className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Bell size={14} color="#FF4D00" /> Direct Pings ({incomingPings.length})
                </span>
                <span className="font-mono" style={{ fontSize: 10, color: '#8E95A0' }}>
                  CONNECTIONS ONLY
                </span>
              </div>
              {incomingPings.length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#8E95A0' }}>
                  No pings yet. Flip your 3D pass above and let someone scan your QR in person!
                </div>
              ) : (
                incomingPings.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 10,
                      background: '#181B1F',
                      border: '1px solid #23272D',
                      marginBottom: 8,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11.5,
                        marginBottom: 3,
                      }}
                    >
                      <strong>{p.from_name}</strong>
                      <span className="font-mono" style={{ fontSize: 10, color: '#8E95A0' }}>
                        {formatTimeAgo(p.created_at)}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: '#E4E7EC' }}>{p.message}</div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {tab === 'connections' && me && (
          <>
            <div className="segmented">
              <button
                className={`seg-btn ${vaultView === 'vault' ? 'active' : ''}`}
                onClick={() => setVaultView('vault')}
              >
                Vault ({connections.length})
              </button>
              <button
                className={`seg-btn ${vaultView === 'graph' ? 'active' : ''}`}
                onClick={() => setVaultView('graph')}
              >
                Connection Web
              </button>
            </div>

            {vaultView === 'graph' ? (
              <NetworkGraph
                me={me}
                connections={connections}
                edges={edges}
                onSelectUser={setActiveConnection}
              />
            ) : connections.length === 0 ? (
              <div className="panel" style={{ textAlign: 'center', padding: '28px 16px' }}>
                <div className="security-badge" style={{ marginBottom: 12 }}>
                  <ShieldCheck size={13} /> ZERO STRANGER ACCESS
                </div>
                <div className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>
                  Your Connection Vault is Empty
                </div>
                <p style={{ fontSize: 13, color: '#8E95A0', marginBottom: 16 }}>
                  You only unlock people you actually meet at IIT Bombay Techfest. Flip your 3D
                  pass to show your QR and scan each other in person.
                </p>
                <button className="btn btn-signal" onClick={() => setTab('pass')}>
                  Open My 3D Pass & QR
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {connections.map((c) => {
                  const zone = c.zone_id !== 'hidden' ? getZoneById(c.zone_id) : null;
                  return (
                    <button
                      key={c.id}
                      className="vault-item"
                      onClick={() => setActiveConnection(c)}
                    >
                      <div className="vault-avatar">
                        {c.photo_data ? (
                          <img src={c.photo_data} alt={c.name} />
                        ) : (
                          c.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>
                          {c.name}
                        </div>
                        <div style={{ fontSize: 12, color: '#8E95A0' }}>
                          {c.designation}
                          {c.college ? ` · ${c.college}` : ''}
                        </div>
                        <div
                          className="font-mono"
                          style={{ fontSize: 10, color: '#525964', marginTop: 4 }}
                        >
                          {zone ? `● ${zone.shortName.toUpperCase()}` : 'LOCATION HIDDEN'} ·{' '}
                          {c.workshop.toUpperCase()}
                        </div>
                      </div>
                      <span className="font-mono" style={{ fontSize: 10.5, color: '#FF4D00' }}>
                        3D →
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'map' && me && (
          <CampusMap
            me={me}
            connections={connections}
            selectedZone={selectedZone}
            onSelectZoneFilter={setSelectedZone}
            onSelectUser={setActiveConnection}
            onUpdateMyLocation={handleUpdateMyLocation}
          />
        )}
      </main>

      {/* 3-Tab Floating Architectural Glass Dock */}
      <nav className="bottom-dock">
        <button
          className={`dock-item ${tab === 'pass' ? 'active' : ''}`}
          onClick={() => setTab('pass')}
        >
          {tab === 'pass' && <span className="dock-pip" />}
          <CreditCard size={18} />
          My Pass
        </button>
        <button
          className={`dock-item ${tab === 'connections' ? 'active' : ''}`}
          onClick={() => setTab('connections')}
        >
          {tab === 'connections' && <span className="dock-pip" />}
          <Users size={18} />
          Connections
        </button>
        <button
          className={`dock-item ${tab === 'map' ? 'active' : ''}`}
          onClick={() => setTab('map')}
        >
          {tab === 'map' && <span className="dock-pip" />}
          <MapIcon size={18} />
          IITB Map
        </button>
      </nav>

      {/* Connection 3D Pass Inspection Sheet */}
      {activeConnection && (
        <div className="sheet-backdrop" onClick={() => setActiveConnection(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <span className="font-mono" style={{ fontSize: 11, color: '#10B981' }}>
                ● VERIFIED CONNECTION
              </span>
              <button className="icon-btn" onClick={() => setActiveConnection(null)}>
                <X size={16} />
              </button>
            </div>
            <LanyardCard3D
              profile={activeConnection}
              isOwn={false}
              onPing={(target) => {
                setActiveConnection(null);
                setPingTarget(target);
                setPingText(QUICK_PINGS[0]);
              }}
            />
          </div>
        </div>
      )}

      {/* Direct Ping Sheet (Connections Only) */}
      {pingTarget && (
        <div className="sheet-backdrop" onClick={() => setPingTarget(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <span className="panel-title">Ping {pingTarget.name}</span>
              <button className="icon-btn" onClick={() => setPingTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="pill-grid" style={{ marginBottom: 12 }}>
              {QUICK_PINGS.map((qp) => (
                <button
                  key={qp}
                  className={`pill-btn ${pingText === qp ? 'active' : ''}`}
                  onClick={() => setPingText(qp)}
                >
                  {qp}
                </button>
              ))}
            </div>
            <input
              className="input"
              value={pingText}
              onChange={(e) => setPingText(e.target.value)}
              maxLength={160}
              style={{ marginBottom: 12 }}
            />
            <button className="btn btn-signal btn-full" onClick={handleSendPing}>
              <Send size={14} /> Send Direct Ping
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

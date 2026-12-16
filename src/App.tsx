import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Compass,
  Copy,
  CreditCard,
  Map as MapIcon,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  clearSession,
  compressAvatarFile,
  connectByQrCode,
  createCard,
  deleteMyCard,
  fetchDiscover,
  fetchMe,
  fetchScanPreview,
  fetchStats,
  getCachedMe,
  getSessionToken,
  rotateMyQrCode,
  saveConnectionNote,
  sendPingToConnection,
  updateMyCard,
} from './api';
import {
  DESIGNATION_PRESETS,
  LOOKING_FOR_OPTIONS,
  QUICK_PINGS,
  WORKSHOP_OPTIONS,
  buildFollowUpDrafts,
  buildMatchSummary,
  formatTimeAgo,
  getZoneById,
  type DiscoverCard,
  type GraphEdge,
  type NetworkStats,
  type PingItem,
  type PrivateProfile,
  type ScanPreview,
} from './shared/campus';
import { LanyardCard3D } from './components/LanyardCard3D';
import { CampusMap } from './components/CampusMap';
import { NetworkGraph } from './components/NetworkGraph';

type Tab = 'card' | 'network' | 'discover' | 'map';

function getScannedCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('c')?.trim() ?? '';
  return /^[a-f0-9]{32}$/.test(code) ? code : null;
}

export function App() {
  const [tab, setTab] = useState<Tab>('card');
  const [vaultView, setVaultView] = useState<'vault' | 'graph'>('vault');
  const [token, setToken] = useState<string | null>(() => getSessionToken());
  const [me, setMe] = useState<PrivateProfile | null>(() => getCachedMe());
  const [connections, setConnections] = useState<PrivateProfile[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [pings, setPings] = useState<PingItem[]>([]);
  const [discoverCards, setDiscoverCards] = useState<DiscoverCard[]>([]);
  const [stats, setStats] = useState<NetworkStats>({ total_cards: 0, total_connections: 0 });
  const [scanPreview, setScanPreview] = useState<ScanPreview | null>(null);
  const [scannedCode, setScannedCode] = useState<string | null>(() => getScannedCodeFromUrl());
  const [loading, setLoading] = useState(() => Boolean(getSessionToken()) && !getCachedMe());
  const [toast, setToast] = useState<string | null>(null);

  const [selectedZone, setSelectedZone] = useState('all');
  const [activeConnection, setActiveConnection] = useState<PrivateProfile | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [pingTarget, setPingTarget] = useState<PrivateProfile | null>(null);
  const [pingText, setPingText] = useState<string>(QUICK_PINGS[0]);

  // Fast 15-second onboarding fields
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('Student');
  const [college, setCollege] = useState('');
  const [workshop, setWorkshop] = useState<string>('Full Stack Dev');
  const [lookingFor, setLookingFor] = useState<string>('Networking');
  const [whyHere, setWhyHere] = useState('');
  const [socialUrl, setSocialUrl] = useState('');
  const [photoData, setPhotoData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const onboardingFileRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshVault = useCallback(async () => {
    fetchStats().then(setStats).catch(() => {});
    const activeToken = getSessionToken();
    if (!activeToken) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetchMe(activeToken);
      if (res.unauthorized) {
        clearSession();
        setToken(null);
        setMe(null);
      } else if (res.data) {
        setMe(res.data.me);
        setConnections(res.data.connections);
        setEdges(res.data.edges);
        setPings(res.data.pings);
        const disc = await fetchDiscover(activeToken);
        setDiscoverCards(disc);
      }
    } catch (err) {
      // Keep cached session on transient mobile network hiccups — never bounce back to signup!
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshVault();
    const timer = window.setInterval(refreshVault, 25000);
    return () => window.clearInterval(timer);
  }, [refreshVault]);

  // Handle physical QR scan (?c=<128-bit-code>) WITHOUT ever showing signup to existing users!
  useEffect(() => {
    if (!scannedCode) return;

    const activeToken = getSessionToken();
    if (activeToken) {
      connectByQrCode(activeToken, scannedCode)
        .then((connectedUser) => {
          if (navigator.vibrate) navigator.vibrate(25);
          showToast(`CONNECTED WITH ${connectedUser.name.toUpperCase()}`);
          setActiveConnection(connectedUser);
          setNoteInput(connectedUser.my_note ?? '');
          setTab('network');
          window.history.replaceState({}, '', '/');
          setScannedCode(null);
          refreshVault();
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : 'QR card expired or rotated');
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

  // Keep activeConnection note synced when opening a card from the vault
  const openConnection = (c: PrivateProfile) => {
    setActiveConnection(c);
    setNoteInput(c.my_note ?? '');
  };

  const handleOnboardingPhoto = async (file: File) => {
    try {
      const compressed = await compressAvatarFile(file);
      setPhotoData(compressed);
    } catch {
      showToast('Could not process image. Try a JPG or PNG.');
    }
  };

  const handleCardPhotoUpdate = async (file: File) => {
    if (!token) return;
    try {
      const compressed = await compressAvatarFile(file);
      const updated = await updateMyCard(token, { photo_data: compressed });
      setMe(updated);
      showToast('CARD PHOTO UPDATED');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed');
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !whyHere.trim()) {
      showToast('Enter your name and a short line about you');
      return;
    }
    setSubmitting(true);
    try {
      const res = await createCard({
        name: name.trim(),
        designation: designation.trim() || 'Student',
        college: college.trim(),
        workshop,
        looking_for: lookingFor,
        why_here: whyHere.trim(),
        photo_data: photoData,
        social_url: socialUrl.trim(),
        zone_id: 'lhc',
        share_location: true,
        discoverable: false,
        connect_code: scannedCode,
      });

      setToken(res.session_token);
      setMe(res.user);
      if (scannedCode) {
        window.history.replaceState({}, '', '/');
        setScannedCode(null);
        setScanPreview(null);
      }
      if (res.connected_user) {
        showToast(`CARD READY · CONNECTED WITH ${res.connected_user.name.toUpperCase()}`);
        openConnection(res.connected_user);
        setTab('network');
      } else {
        showToast(`3D CARD #${res.user.pass_serial} READY`);
        setTab('card');
      }
      await refreshVault();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create card');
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
      const updated = await updateMyCard(token, { share_location: next });
      setMe(updated);
      showToast(next ? 'IITB LOCATION VISIBLE TO CONNECTIONS' : 'LOCATION HIDDEN');
    } catch {
      showToast('Could not update location privacy');
    }
  };

  const handleToggleDiscoverable = async (next: boolean) => {
    if (!token) return;
    try {
      const updated = await updateMyCard(token, { discoverable: next });
      setMe(updated);
      showToast(next ? 'DISCOVERABLE MODE ON' : 'PRIVATE QR-ONLY MODE ON');
    } catch {
      showToast('Could not update discoverability');
    }
  };

  const handleUpdateMyLocation = async (newZone: string, lat?: number, lng?: number) => {
    if (!token) return;
    try {
      const updated = await updateMyCard(token, { zone_id: newZone, lat, lng });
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

  const handleSaveNote = async () => {
    if (!token || !activeConnection) return;
    setSavingNote(true);
    try {
      await saveConnectionNote(token, activeConnection.id, noteInput);
      setActiveConnection((prev) => (prev ? { ...prev, my_note: noteInput } : prev));
      setConnections((prev) =>
        prev.map((c) => (c.id === activeConnection.id ? { ...c, my_note: noteInput } : c))
      );
      showToast('MEETING NOTE SAVED');
    } catch {
      showToast('Could not save note');
    } finally {
      setSavingNote(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label.toUpperCase()} DRAFT COPIED`);
    } catch {
      showToast('Copied');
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

  const handleDeleteAccount = async () => {
    if (!token) return;
    if (!window.confirm('Delete your Techfest Card and all connections permanently?')) return;
    try {
      await deleteMyCard(token);
      setToken(null);
      setMe(null);
      setConnections([]);
      setEdges([]);
      setPings([]);
      showToast('YOUR CARD & DATA DELETED');
    } catch {
      showToast('Delete failed');
    }
  };

  const incomingPings = useMemo(
    () => pings.filter((p) => me && p.to_user_id === me.id),
    [pings, me]
  );

  // Loading splash when token exists and fetching first time (never flashes signup!)
  if (loading && token && !me) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="font-mono" style={{ fontSize: 12, color: '#8E95A0' }}>
          LOADING YOUR 3D TECHFEST CARD...
        </div>
      </div>
    );
  }

  // Onboarding ONLY if no existing session token & no profile
  if (!token && !me) {
    return (
      <div className="app-shell" style={{ paddingBottom: 32 }}>
        {toast && <div className="toast">{toast}</div>}

        <header className="topbar">
          <div className="brand">
            <div className="brand-mark">TF</div>
            <div>
              <div className="brand-title font-display">TECHFEST CARD</div>
              <div className="brand-sub">
                IITB &apos;26 · {stats.total_cards} CARDS · {stats.total_connections} LINKS
              </div>
            </div>
          </div>
          <span className="security-badge">
            <ShieldCheck size={12} /> PRIVATE
          </span>
        </header>

        <main className="main-content">
          {scanPreview && (
            <div className="panel" style={{ borderColor: '#10B981' }}>
              <div className="font-mono" style={{ fontSize: 10, color: '#10B981', marginBottom: 10 }}>
                ● SCANNED IN PERSON · #{scanPreview.pass_serial}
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
                  <div className="font-mono" style={{ fontSize: 10, color: '#FF4D00', marginTop: 3 }}>
                    LOOKING FOR: {scanPreview.looking_for.toUpperCase()}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 13, color: '#E4E7EC', marginTop: 10 }}>
                “{scanPreview.why_here}”
              </div>
            </div>
          )}

          <form className="panel" onSubmit={handleCreateCard}>
            <div className="panel-header">
              <span className="panel-title">
                {scanPreview
                  ? `Create Your Card to Connect with ${scanPreview.name.split(' ')[0]}`
                  : 'Create Your 3D Techfest Card'}
              </span>
            </div>
            <p style={{ fontSize: 12.5, color: '#8E95A0', marginTop: 0, marginBottom: 14 }}>
              15-second setup. Your 3D card shows a crisp snapshot of who you are — private by
              default, with meeting notes & follow-up drafts.
            </p>

            <div className="field">
              <label>Your Photo (Optional · Auto-Cropped)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  className="pass-photo-frame"
                  style={{ width: 64, height: 64, cursor: 'pointer' }}
                  onClick={() => onboardingFileRef.current?.click()}
                >
                  {photoData ? (
                    <img src={photoData} alt="Preview" />
                  ) : (
                    <Camera size={20} color="#8E95A0" />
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
                placeholder="e.g. Aayush Shelar"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Role / Designation *</label>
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
                placeholder="Or type custom role"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                maxLength={50}
              />
            </div>

            <div className="field">
              <label>College / Company</label>
              <input
                className="input"
                placeholder="e.g. IIT Bombay / SITCOE / Startup"
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                maxLength={70}
              />
            </div>

            <div className="field">
              <label>Workshop / Track</label>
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
              <label>I&apos;m Looking For</label>
              <div className="pill-grid">
                {LOOKING_FOR_OPTIONS.map((lf) => (
                  <button
                    type="button"
                    key={lf}
                    className={`pill-btn ${lookingFor === lf ? 'active' : ''}`}
                    onClick={() => setLookingFor(lf)}
                  >
                    {lf}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Tell Me About You (Short 1-Line Bio) *</label>
              <input
                className="input"
                placeholder="e.g. Full Stack Dev attending IITB Techfest — building cool web apps!"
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
              style={{ marginTop: 4, padding: '13px 16px' }}
            >
              {submitting
                ? 'Creating Card...'
                : scanPreview
                  ? `Create Card & Connect with ${scanPreview.name.split(' ')[0]}`
                  : 'Create My 3D Card'}
            </button>

            <p style={{ fontSize: 11, color: '#525964', textAlign: 'center', marginBottom: 0 }}>
              Consent: Stored only for your Techfest network. Delete your card anytime in 1 tap.
            </p>
          </form>
        </main>
      </div>
    );
  }

  const activeMatch = activeConnection ? buildMatchSummary(me, activeConnection) : null;
  const followUpDrafts =
    me && activeConnection ? buildFollowUpDrafts(me, activeConnection, noteInput) : [];

  return (
    <div className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">TF</div>
          <div>
            <div className="brand-title font-display">TECHFEST CARD</div>
            <div className="brand-sub">
              {stats.total_cards} CARDS · {stats.total_connections} LINKS AT IITB
            </div>
          </div>
        </div>
        <button className="icon-btn" onClick={refreshVault} title="Refresh">
          <RefreshCw size={15} />
        </button>
      </header>

      <main className="main-content">
        {tab === 'card' && me && (
          <>
            <LanyardCard3D
              profile={me}
              isOwn
              onUploadPhoto={handleCardPhotoUpdate}
              onRotateQr={handleRotateQr}
              onCopyLink={handleCopyMyLink}
            />

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxWidth: 340,
                margin: '0 auto',
                width: '100%',
              }}
            >
              <div className="hw-toggle-row">
                <span style={{ fontSize: 12 }}>Share IITB Map Location (Connections Only)</span>
                <button
                  type="button"
                  className={`hw-switch ${me.share_location ? 'on' : ''}`}
                  onClick={() => handleToggleLocation(!me.share_location)}
                >
                  <span className="hw-switch-knob" />
                </button>
              </div>

              <div className="hw-toggle-row">
                <span style={{ fontSize: 12 }}>Opt-In Discoverable at Techfest</span>
                <button
                  type="button"
                  className={`hw-switch ${me.discoverable ? 'on' : ''}`}
                  onClick={() => handleToggleDiscoverable(!me.discoverable)}
                >
                  <span className="hw-switch-knob" />
                </button>
              </div>
            </div>

            <div className="panel" style={{ padding: 14 }}>
              <div className="panel-header" style={{ marginBottom: 8 }}>
                <span className="panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Bell size={14} color="#FF4D00" /> Direct Pings ({incomingPings.length})
                </span>
                <span className="font-mono" style={{ fontSize: 10, color: '#8E95A0' }}>
                  SCANNED ONLY
                </span>
              </div>
              {incomingPings.length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#8E95A0' }}>
                  No pings yet. Flip your 3D card above so someone can scan your QR!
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

            <button
              type="button"
              className="btn btn-surface"
              onClick={handleDeleteAccount}
              style={{
                maxWidth: 340,
                margin: '0 auto',
                width: '100%',
                color: '#8E95A0',
                fontSize: 12,
              }}
            >
              <Trash2 size={13} /> Delete My Card &amp; Data
            </button>
          </>
        )}

        {tab === 'network' && me && (
          <>
            <div className="segmented">
              <button
                className={`seg-btn ${vaultView === 'vault' ? 'active' : ''}`}
                onClick={() => setVaultView('vault')}
              >
                My Network ({connections.length})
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
                onSelectUser={openConnection}
              />
            ) : connections.length === 0 ? (
              <div className="panel" style={{ textAlign: 'center', padding: '28px 16px' }}>
                <div className="security-badge" style={{ marginBottom: 12 }}>
                  <ShieldCheck size={13} /> PRIVATE BY DEFAULT
                </div>
                <div className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>
                  No Connections Yet
                </div>
                <p style={{ fontSize: 13, color: '#8E95A0', marginBottom: 16 }}>
                  Show your 3D card’s QR when you meet someone at Techfest. Once scanned, you can
                  jot a 1-line note and copy instant follow-up drafts.
                </p>
                <button className="btn btn-signal" onClick={() => setTab('card')}>
                  Open My 3D Card
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {connections.map((c) => {
                  const match = buildMatchSummary(me, c);
                  return (
                    <button key={c.id} className="vault-item" onClick={() => openConnection(c)}>
                      <div className="vault-avatar">
                        {c.photo_data ? (
                          <img src={c.photo_data} alt={c.name} />
                        ) : (
                          c.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>
                            {c.name}
                          </span>
                          <span className="font-mono" style={{ fontSize: 10, color: '#10B981' }}>
                            {match.score}%
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#8E95A0' }}>
                          {c.designation}
                          {c.college ? ` · ${c.college}` : ''}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: c.my_note ? '#FACC15' : '#525964',
                            marginTop: 4,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {c.my_note ? `Note: ${c.my_note}` : `Looking for: ${c.looking_for}`}
                        </div>
                      </div>
                      <span className="font-mono" style={{ fontSize: 10.5, color: '#FF4D00' }}>
                        OPEN →
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'discover' && me && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="panel" style={{ padding: 13 }}>
              <div className="hw-toggle-row" style={{ border: 'none', padding: 0, background: 'none' }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Opt-In Discoverable Wall</div>
                  <div style={{ fontSize: 11.5, color: '#8E95A0' }}>
                    Only people who turn this ON appear here. Scan QR in person to connect!
                  </div>
                </div>
                <button
                  type="button"
                  className={`hw-switch ${me.discoverable ? 'on' : ''}`}
                  onClick={() => handleToggleDiscoverable(!me.discoverable)}
                >
                  <span className="hw-switch-knob" />
                </button>
              </div>
            </div>

            {discoverCards.length === 0 ? (
              <div className="panel" style={{ textAlign: 'center', padding: 26, color: '#8E95A0', fontSize: 13 }}>
                No one has turned on Discoverable Mode yet — turn yours ON above to be the first!
              </div>
            ) : (
              discoverCards.map((d) => {
                const match = buildMatchSummary(me, d);
                const zone = d.zone_id !== 'hidden' ? getZoneById(d.zone_id) : null;
                return (
                  <div key={d.id} className="panel" style={{ padding: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div className="vault-avatar">
                        {d.photo_data ? (
                          <img src={d.photo_data} alt={d.name} />
                        ) : (
                          d.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <strong className="font-display" style={{ fontSize: 15 }}>
                            {d.name}
                          </strong>
                          <span className="font-mono" style={{ fontSize: 10.5, color: '#10B981' }}>
                            {match.score}% MATCH
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#8E95A0' }}>
                          {d.designation}
                          {d.college ? ` · ${d.college}` : ''}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#E4E7EC', marginTop: 9 }}>{d.why_here}</div>
                    <div
                      className="font-mono"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        color: '#FF4D00',
                        marginTop: 9,
                      }}
                    >
                      <span>LOOKING FOR: {d.looking_for.toUpperCase()}</span>
                      <span style={{ color: '#8E95A0' }}>
                        {zone ? `● ${zone.shortName.toUpperCase()}` : d.workshop.toUpperCase()}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'map' && me && (
          <CampusMap
            me={me}
            connections={connections}
            selectedZone={selectedZone}
            onSelectZoneFilter={setSelectedZone}
            onSelectUser={openConnection}
            onUpdateMyLocation={handleUpdateMyLocation}
          />
        )}
      </main>

      {/* 4-Tab Floating Architectural Glass Dock */}
      <nav className="bottom-dock" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <button
          className={`dock-item ${tab === 'card' ? 'active' : ''}`}
          onClick={() => setTab('card')}
        >
          {tab === 'card' && <span className="dock-pip" />}
          <CreditCard size={18} />
          My Card
        </button>
        <button
          className={`dock-item ${tab === 'network' ? 'active' : ''}`}
          onClick={() => setTab('network')}
        >
          {tab === 'network' && <span className="dock-pip" />}
          <Users size={18} />
          Network
        </button>
        <button
          className={`dock-item ${tab === 'discover' ? 'active' : ''}`}
          onClick={() => setTab('discover')}
        >
          {tab === 'discover' && <span className="dock-pip" />}
          <Compass size={18} />
          Discover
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

      {/* Connection 3D Card + Why You Match + Meeting Note + Follow-Up Drafts Sheet */}
      {activeConnection && (
        <div className="sheet-backdrop" onClick={() => setActiveConnection(null)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header" style={{ marginBottom: 8 }}>
              <span className="font-mono" style={{ fontSize: 11, color: '#10B981' }}>
                ● VERIFIED CONNECTION
              </span>
              <button className="icon-btn" onClick={() => setActiveConnection(null)}>
                <X size={16} />
              </button>
            </div>

            {activeMatch && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: '#181B1F',
                  border: '1px solid rgba(16,185,129,0.35)',
                  marginBottom: 10,
                }}
              >
                <div
                  className="font-mono"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10.5,
                    color: '#10B981',
                    marginBottom: 6,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={12} /> WHY YOU TWO MATCH
                  </span>
                  <strong>{activeMatch.score}%</strong>
                </div>
                {activeMatch.points.map((pt) => (
                  <div key={pt} style={{ fontSize: 12.5, color: '#E4E7EC', marginTop: 2 }}>
                    · {pt}
                  </div>
                ))}
              </div>
            )}

            <LanyardCard3D
              profile={activeConnection}
              isOwn={false}
              onPing={(target) => {
                setActiveConnection(null);
                setPingTarget(target);
                setPingText(QUICK_PINGS[0]);
              }}
            />

            {/* Private 1-Line Meeting Note */}
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #23272D' }}>
              <div className="font-mono" style={{ fontSize: 10.5, color: '#8E95A0', marginBottom: 6 }}>
                YOUR PRIVATE MEETING NOTE (ONLY YOU SEE THIS)
              </div>
              <div style={{ display: 'flex', gap: 7 }}>
                <input
                  className="input"
                  placeholder="e.g. Talked about Next.js + internship opening"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  maxLength={180}
                />
                <button
                  type="button"
                  className="btn btn-signal"
                  onClick={handleSaveNote}
                  disabled={savingNote}
                >
                  <Check size={15} />
                </button>
              </div>
            </div>

            {/* Instant Post-Event Follow-Up Drafts */}
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #23272D' }}>
              <div
                className="font-mono"
                style={{
                  fontSize: 10.5,
                  color: '#8E95A0',
                  marginBottom: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <MessageSquare size={12} color="#FF4D00" /> 1-TAP FOLLOW-UP DRAFTS
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {followUpDrafts.map((d) => (
                  <div
                    key={d.label}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: '#090A0B',
                      border: '1px solid #23272D',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 5,
                      }}
                    >
                      <span className="font-mono" style={{ fontSize: 10, color: '#FF4D00' }}>
                        {d.label.toUpperCase()}
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="pill-btn"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={() => handleCopyText(d.text, d.label)}
                        >
                          <Copy size={11} /> Copy
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(d.text)}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="pill-btn"
                          style={{
                            padding: '4px 8px',
                            fontSize: 11,
                            textDecoration: 'none',
                            color: '#10B981',
                            borderColor: 'rgba(16,185,129,0.4)',
                          }}
                        >
                          WhatsApp
                        </a>
                      </div>
                    </div>
                    <div style={{ fontSize: 12, color: '#D1D5DB', lineHeight: 1.4 }}>{d.text}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Direct Ping Sheet */}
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

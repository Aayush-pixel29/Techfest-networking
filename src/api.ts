import type {
  DiscoverCard,
  GraphEdge,
  NetworkStats,
  PingItem,
  PrivateProfile,
  ScanPreview,
} from './shared/campus';

const TOKEN_KEY = 'tf_pass_session_token_v2';
const ME_CACHE_KEY = 'tf_card_cached_me_v2';

function readCookieToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)tf_sess=([a-f0-9]{64})/);
  return match ? match[1] : null;
}

export function getSessionToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || readCookieToken();
}

export function saveSessionToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
  document.cookie = `tf_sess=${token}; path=/; max-age=2592000; SameSite=Lax`;
}

export function getCachedMe(): PrivateProfile | null {
  try {
    const raw = localStorage.getItem(ME_CACHE_KEY);
    return raw ? (JSON.parse(raw) as PrivateProfile) : null;
  } catch {
    return null;
  }
}

export function saveCachedMe(me: PrivateProfile) {
  try {
    localStorage.setItem(ME_CACHE_KEY, JSON.stringify(me));
  } catch {
    // ignore quota errors
  }
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ME_CACHE_KEY);
  document.cookie = 'tf_sess=; path=/; max-age=0; SameSite=Lax';
}

export interface MePayload {
  me: PrivateProfile;
  connections: PrivateProfile[];
  edges: GraphEdge[];
  pings: PingItem[];
}

export async function fetchStats(): Promise<NetworkStats> {
  const res = await fetch('/api/stats');
  if (!res.ok) return { total_cards: 0, total_connections: 0 };
  return res.json();
}

export async function fetchMe(
  token: string
): Promise<{ unauthorized: boolean; data: MePayload | null }> {
  const res = await fetch('/api/me', {
    headers: { authorization: `Bearer ${token}` },
  });
  if (res.status === 401) return { unauthorized: true, data: null };
  if (!res.ok) throw new Error('Network error loading your card');
  const data = (await res.json()) as MePayload;
  saveCachedMe(data.me);
  return { unauthorized: false, data };
}

export async function fetchDiscover(token: string): Promise<DiscoverCard[]> {
  const res = await fetch('/api/discover', {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { cards: DiscoverCard[] };
  return data.cards ?? [];
}

export async function fetchScanPreview(connectCode: string): Promise<ScanPreview | null> {
  const res = await fetch(`/api/connect-preview/${encodeURIComponent(connectCode)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Invalid or expired QR card');
  const data = (await res.json()) as { preview: ScanPreview };
  return data.preview;
}

export interface CreateCardInput {
  name: string;
  designation: string;
  college: string;
  workshop: string;
  looking_for: string;
  why_here: string;
  photo_data: string;
  social_url: string;
  zone_id: string;
  share_location?: boolean;
  discoverable?: boolean;
  connect_code?: string | null;
}

export async function createCard(
  payload: CreateCardInput
): Promise<{
  user: PrivateProfile;
  session_token: string;
  connected_user: PrivateProfile | null;
}> {
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Card creation failed');
  const typed = data as {
    user: PrivateProfile;
    session_token: string;
    connected_user: PrivateProfile | null;
  };
  saveSessionToken(typed.session_token);
  saveCachedMe(typed.user);
  return typed;
}

export async function updateMyCard(
  token: string,
  patch: Partial<CreateCardInput & { lat?: number; lng?: number }>
): Promise<PrivateProfile> {
  const res = await fetch('/api/me', {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Update failed');
  const me = (data as { me: PrivateProfile }).me;
  saveCachedMe(me);
  return me;
}

export async function deleteMyCard(token: string): Promise<void> {
  const res = await fetch('/api/me', {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Could not delete card');
  clearSession();
}

export async function rotateMyQrCode(token: string): Promise<string> {
  const res = await fetch('/api/me/rotate-code', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Rotation failed');
  return (data as { connect_code: string }).connect_code;
}

export async function connectByQrCode(
  token: string,
  connectCode: string
): Promise<PrivateProfile> {
  const res = await fetch('/api/connect', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ connect_code: connectCode }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Could not connect');
  return (data as { connected_user: PrivateProfile }).connected_user;
}

export async function saveConnectionNote(
  token: string,
  targetUserId: string,
  note: string
): Promise<void> {
  const res = await fetch(`/api/connections/${encodeURIComponent(targetUserId)}/note`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ note }),
  });
  if (!res.ok) throw new Error('Could not save note');
}

export async function sendPingToConnection(
  token: string,
  toUserId: string,
  message: string
): Promise<void> {
  const res = await fetch('/api/pings', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ to_user_id: toUserId, message }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Could not send ping');
}

export function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format'));
      img.onload = () => {
        const size = 280;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

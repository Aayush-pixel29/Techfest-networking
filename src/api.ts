import type { GraphEdge, PingItem, PrivateProfile, ScanPreview } from './shared/campus';

const TOKEN_KEY = 'tf_pass_session_token_v2';

export function getSessionToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveSessionToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearSessionToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export interface MePayload {
  me: PrivateProfile;
  connections: PrivateProfile[];
  edges: GraphEdge[];
  pings: PingItem[];
}

export async function fetchMe(token: string): Promise<MePayload | null> {
  const res = await fetch('/api/me', {
    headers: { authorization: `Bearer ${token}` },
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error('Failed to load your vault');
  return res.json();
}

export async function fetchScanPreview(connectCode: string): Promise<ScanPreview | null> {
  const res = await fetch(`/api/connect-preview/${encodeURIComponent(connectCode)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Invalid or expired QR pass');
  const data = (await res.json()) as { preview: ScanPreview };
  return data.preview;
}

export interface CreatePassInput {
  name: string;
  designation: string;
  college: string;
  workshop: string;
  why_here: string;
  photo_data: string;
  social_url: string;
  zone_id: string;
  share_location?: boolean;
  connect_code?: string | null;
}

export async function createPass(
  payload: CreatePassInput
): Promise<{ user: PrivateProfile; session_token: string; connected_with: string | null }> {
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Pass creation failed');
  return data as { user: PrivateProfile; session_token: string; connected_with: string | null };
}

export async function updateMyPass(
  token: string,
  patch: Partial<CreatePassInput & { lat?: number; lng?: number }>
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
  return (data as { me: PrivateProfile }).me;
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

/**
 * Center-crops and compresses any uploaded image to a crisp 280x280 JPEG (< 45 KB)
 * so it uploads fast on campus 4G and passes strict Worker magic-byte validation.
 */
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

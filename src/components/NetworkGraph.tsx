import type { GraphEdge, PrivateProfile } from '../shared/campus';

interface NetworkGraphProps {
  me: PrivateProfile;
  connections: PrivateProfile[];
  edges: GraphEdge[];
  onSelectUser: (user: PrivateProfile) => void;
}

export function NetworkGraph({ me, connections, edges, onSelectUser }: NetworkGraphProps) {
  const width = 360;
  const height = 280;
  const cx = width / 2;
  const cy = height / 2;

  const nodes = [me, ...connections.slice(0, 16)];
  const posMap = new Map<string, { x: number; y: number }>();

  nodes.forEach((u, idx) => {
    if (idx === 0) {
      posMap.set(u.id, { x: cx, y: cy });
    } else if (idx <= 6) {
      const innerTotal = Math.min(6, nodes.length - 1);
      const angle = ((idx - 1) / innerTotal) * Math.PI * 2 - Math.PI / 2;
      posMap.set(u.id, {
        x: cx + Math.cos(angle) * 76,
        y: cy + Math.sin(angle) * 68,
      });
    } else {
      const outerTotal = Math.max(1, nodes.length - 7);
      const angle = ((idx - 7) / outerTotal) * Math.PI * 2 - Math.PI / 3;
      posMap.set(u.id, {
        x: cx + Math.cos(angle) * 134,
        y: cy + Math.sin(angle) * 108,
      });
    }
  });

  return (
    <div className="panel" style={{ padding: 14 }}>
      <div className="panel-header">
        <span className="panel-title">Your Private Connection Web</span>
        <span className="font-mono" style={{ fontSize: 10.5, color: '#8E95A0' }}>
          {connections.length} MET · {edges.length} LINKS
        </span>
      </div>

      {connections.length === 0 ? (
        <div
          className="font-mono"
          style={{
            textAlign: 'center',
            padding: '32px 12px',
            color: '#8E95A0',
            fontSize: 11.5,
            border: '1px dashed #23272D',
            borderRadius: 12,
          }}
        >
          FLIP YOUR 3D PASS TO SHOW YOUR QR CODE.
          <br />
          YOUR GRAPH GROWS ONLY WHEN YOU MEET IN PERSON.
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{
            width: '100%',
            height: 'auto',
            background: '#090A0B',
            borderRadius: 12,
            border: '1px solid #23272D',
          }}
        >
          {edges.map((e, i) => {
            const p1 = posMap.get(e.user_a);
            const p2 = posMap.get(e.user_b);
            if (!p1 || !p2) return null;
            const isMine = e.user_a === me.id || e.user_b === me.id;
            return (
              <line
                key={`${e.user_a}-${e.user_b}-${i}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={isMine ? 'rgba(255, 77, 0, 0.55)' : 'rgba(142, 149, 160, 0.25)'}
                strokeWidth={isMine ? 1.6 : 1}
              />
            );
          })}

          {nodes.map((u) => {
            const pos = posMap.get(u.id);
            if (!pos) return null;
            const isMe = u.id === me.id;
            const r = isMe ? 20 : 14;
            const initials = u.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? '')
              .join('');

            return (
              <g
                key={u.id}
                style={{ cursor: isMe ? 'default' : 'pointer' }}
                onClick={() => !isMe && onSelectUser(u)}
              >
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={r}
                  fill={isMe ? '#FF4D00' : '#181B1F'}
                  stroke={isMe ? '#F4F5F6' : '#525964'}
                  strokeWidth={isMe ? 2 : 1.5}
                />
                <text
                  x={pos.x}
                  y={pos.y + 4}
                  textAnchor="middle"
                  fill="#F4F5F6"
                  fontSize={isMe ? '11' : '9.5'}
                  fontWeight="700"
                  fontFamily="Instrument Sans, sans-serif"
                >
                  {initials}
                </text>
                <text
                  x={pos.x}
                  y={pos.y + r + 12}
                  textAnchor="middle"
                  fill="#8E95A0"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isMe ? 'YOU' : u.name.split(' ')[0].toUpperCase().slice(0, 9)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

# Techfest-networking

Private, QR-gated **3D Lanyard Pass & IIT Bombay Techfest Networking App** built on **Cloudflare Workers + D1 + React + Three.js + Leaflet**.

- **Live App:** https://techfest-pulse.shelaraayush535.workers.dev
- **3D 360° Interactive Topographic Lanyard Pass:** Three.js WebGL physical badge with metallic clasp, 5 curated themes, photo upload, "About Me", and crisp "SCAN ME" QR back face.
- **Privacy-First QR-Only Connections:** Zero public stranger directory. Unlock connections only by scanning each other's rotatable 128-bit QR code in person, with opt-in IIT Bombay campus map location sharing.
- **Hardened Security:** SHA-256 hashed 256-bit Bearer sessions, constant-time token checks, opaque `cn_` connection IDs, strict JPEG/WebP magic-byte upload validation, allowlisted HTTPS social URLs, CSP/HSTS/X-Frame-Options headers, and rate limits.

## Quick Start

```bash
npm install
npm run db:local
npm run build
npm run worker:dev
```

## Deploy to Cloudflare

```bash
npx wrangler login
npm run db:remote
npm run deploy
```

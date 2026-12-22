# ◈ Shortly — Full-Stack URL Shortener & Click Analytics

A production-ready URL shortener built from scratch without frontend frameworks or external chart libraries. Features real-time click streaming, dynamic SVG QR codes, bulk CSV processing, and a mobile-first PWA interface.

## 🌐 Live Demo
- **App**: `https://YOUR-RENDER-URL.onrender.com`
- **Health Check**: `https://YOUR-RENDER-URL.onrender.com/health`

*(Note: Hosted on Render's free tier; first visit may take ~30s to wake up.)*

## ✨ Key Features

- **Instant URL Shortening**: Validates URLs, generates collision-free 6-character codes, and persists them in SQLite.
- **Real-Time Click Streaming (SSE)**: Open any link's Analytics view and watch clicks arrive live without refreshing the page.
- **Native SVG QR Codes**: Backend-generated vector QR codes (zero external API dependency) with one-click SVG download.
- **Bulk CSV Upload**: Upload a `.csv` of URLs and insert up to hundreds of short links in a single database transaction.
- **Click Analytics Dashboard**: 14-day bar chart (hand-coded SVG), top referrers breakdown, and daily click counters.
- **Link History Management**: Two-click safety confirmation to delete single links or clear all history.
- **PWA & Mobile-First UX**: Installable on Android/iOS home screens, offline UI caching via Service Worker, touch-optimized controls, and safe-area support.
- **Smart LAN + Cloud URL Detection**: Automatically uses local Wi-Fi IP for local mobile QR testing, and HTTPS domain when deployed.

## 🛠 Tech Stack

- **Backend**: Node.js, Express, better-sqlite3, express-rate-limit, multer, csv-parse, qrcode
- **Frontend**: Vanilla HTML5, CSS3 (custom design system, dark mode), Vanilla JS, Server-Sent Events (SSE), SVG
- **PWA**: Web App Manifest, Service Worker, offline caching
- **Deployment**: Render (Node.js), Git/GitHub

## 🚀 Run Locally

```bash
git clone https://github.com/janhvi123456/shortly-url-shortener.git
cd shortly-url-shortener
npm install
node server.js
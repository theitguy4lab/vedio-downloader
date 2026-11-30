# VideoDownloader

A production-grade, permission-first MERN application for inspecting, downloading, transcoding, and organizing media files asynchronously with real-time WebSocket progress feedback and an in-browser media player.

Built strictly according to the system specifications in `docs/PRD.md` and engineering standards in `GEMINI.md`.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend SPA (React 19 + TypeScript + Tailwind CSS)"]
        UI[UrlInspector & Format Selector]
        WS_Client[Socket.IO Client]
        Library[Media Library & Custom Player]
    end

    subgraph Gateway["Express API & Security Gateway"]
        SSRF[SSRF Defense Engine & DNS Resolver]
        RateLimit[Rate Limiting & Helmet Security]
        Auth[JWT & HTTP-Only Cookie Auth]
        StreamRouter[HTTP 206 Range Stream Router]
    end

    subgraph Workers["Asynchronous Processing Engine"]
        Queue[Download Queue Manager]
        Worker[Download & Transcode Worker]
        FFmpeg[FFmpeg / FFprobe Media Transcoder]
    end

    subgraph Storage["Storage & Persistence Tier"]
        Mongo[(MongoDB 7.0 - Metadata Only)]
        Disk[(Isolated Disk Storage - UUID Paths)]
    end

    UI -->|1. Submit Media URL| SSRF
    SSRF -->|2. Safe Direct Inspection| Gateway
    UI -->|3. Enqueue Job| RateLimit --> Auth --> Queue
    Queue --> Worker
    Worker -->|4. Chunked Download & Stream| Disk
    Worker -->|5. Audio Extraction / MP4 Remux| FFmpeg
    Worker -->|6. Save Final Media File| Disk
    Worker -->|7. Record Metadata| Mongo
    Worker -.->|8. Real-Time Progress / ETA / Speed| WS_Client
    Library -->|9. Seekable Range Streaming| StreamRouter --> Disk
```

---

## Key Features

1. **SSRF Defense Engine:** Multi-layer URL inspection that resolves DNS queries prior to network requests, strictly blocking loopback (`127.0.0.0/8`), private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), cloud metadata endpoints (`169.254.169.254`), and unauthorized schemes.
2. **Asynchronous Download Engine:** Non-blocking background worker queue with concurrency controls, backpressure management, real-time speed calculation (KB/s, MB/s), ETA countdown, and graceful cancellation.
3. **Media Transcoding Pipeline:** Embedded FFmpeg/FFprobe binaries for high-bitrate MP3 audio extraction (320kbps), stream remuxing, metadata probing, and automated thumbnail extraction.
4. **Real-Time WebSocket Streaming:** Authenticated private Socket.IO rooms (`user:<userId>`) ensuring instant, zero-leakage download progress and state transitions.
5. **Personal Media Library & In-Browser Player:**
   - Seekable media playback powered by **HTTP 206 Partial Content Range requests**.
   - Storage quota tracking (5GB default quota per user).
   - Custom audio/video player modal with speed control (0.5x–2x), volume scrub, and fullscreen.
   - Media collections and playlists CRUD.
   - Direct download attachments (`Content-Disposition: attachment`).
6. **Automated Maintenance:** Background cleanup service automatically purges stale temporary files and handles TTL media asset expiration.
7. **Production Containerization:** Multi-stage `Dockerfile` (non-root `USER node`) and `docker-compose.yml` orchestrating App, MongoDB 7.0, and Redis 7.2.

---

## Quick Start Guide

### Prerequisites
- [Node.js](https://nodejs.org/) v20+ LTS or v22+
- [Docker](https://www.docker.com/) & Docker Compose (for containerized deployment)
- [MongoDB](https://www.mongodb.com/) (running locally or via Docker)

---

### Option 1: Docker Compose (Production Deployment)

Run the complete multi-container stack (App + MongoDB + Redis) with a single command:

```bash
# 1. Clone the repository and enter the directory
cd vedio-downloader

# 2. Build and launch all services in detached mode
docker compose up --build -d

# 3. View live operational logs
docker compose logs -f app
```

The application is now accessible at:
- **Web Application & API:** [http://localhost:5000](http://localhost:5000)
- **API Healthcheck:** [http://localhost:5000/api/v1/health](http://localhost:5000/api/v1/health)

To stop the containers:
```bash
docker compose down
```

---

### Option 2: Local Development Setup

```bash
# 1. Install root, server, and client dependencies
npm install

# 2. Configure environment files
# Copy .env.example to server/.env if needed
```

#### Run Development Servers:
```bash
# Start backend API (with hot-reload via tsx)
npm run dev --workspace=server

# Start frontend client (Vite dev server)
npm run dev --workspace=client
```

- **Frontend Client:** [http://localhost:5173](http://localhost:5173)
- **Backend API:** [http://localhost:5000](http://localhost:5000)

---

## Verification & Testing Suite

VideoDownloader features an extensive automated test suite with **77 automated tests** spanning unit, integration, and security layers:

```bash
# Run complete monorepo test suite (server + client)
npm run test

# Run build verification for both workspaces
npm run build
```

### Test Coverage Highlights:
- **SSRF & Security (`media.test.ts`):** DNS resolution, loopback blocking, RFC1918 private IP rejection, oversized payload guards.
- **Authentication (`auth.test.ts`):** Registration, password hashing, JWT issue/refresh, HTTP-only cookies, session revocation.
- **Download Engine (`download.test.ts`):** State transitions, worker lifecycle, storage quota enforcement, cancellation.
- **WebSocket Streaming (`socket.test.ts`):** JWT handshake authorization, private room isolation, event broadcasting.
- **Transcoding (`transcode.test.ts`, `cleanup.test.ts`):** FFmpeg audio extraction, thumbnail generation, temp file purging.
- **Media Library & Range Requests (`files.test.ts`, `collection.test.ts`):** HTTP 206 Partial Content, Content-Range headers, 416 range boundary errors, attachment headers, collections CRUD.
- **Rate Limiting (`ratelimit.test.ts`):** Brute-force throttling and standard header verification.
- **Client Foundation (`App.test.ts`):** Auth token state, speed/ETA calculations, duration formatting, and library filtering.

---

## REST API Specification Summary

All API endpoints are prefixed with `/api/v1`.

### 1. Health & System
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Server status, database connection, uptime |

### 2. Authentication
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/auth/register` | Register new user account (rate-limited) |
| `POST` | `/auth/login` | Authenticate user & issue JWT tokens |
| `POST` | `/auth/refresh` | Refresh access token using refresh token |
| `POST` | `/auth/logout` | Revoke session & clear cookies |
| `GET` | `/auth/me` | Get current authenticated user profile |

### 3. Media Inspection
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/media/inspect` | SSRF-guarded media inspection & format discovery |
| `GET` | `/media/sources` | List supported adapters & platform policies |

### 4. Download Management
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/downloads` | Create and enqueue asynchronous download job |
| `GET` | `/downloads` | List user download jobs (paginated) |
| `GET` | `/downloads/:id` | Get job status & progress details |
| `POST` | `/downloads/:id/cancel` | Cancel in-progress or queued download |
| `POST` | `/downloads/:id/retry` | Retry eligible failed job |
| `DELETE` | `/downloads/:id` | Delete job record under retention policy |

### 5. Media Library & Streaming
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/files` | List completed media files with search & filters |
| `GET` | `/files/stats/storage` | Get storage quota and utilization metrics |
| `GET` | `/files/:id` | Get file metadata |
| `GET` | `/files/:id/stream` | **HTTP 206 Range request seekable media stream** |
| `GET` | `/files/:id/download` | Download file with attachment disposition |
| `GET` | `/files/:id/thumbnail` | Retrieve generated video thumbnail image |
| `PATCH` | `/files/:id` | Update metadata (rename title, toggle favorite) |
| `DELETE` | `/files/:id` | Delete file, delete disk asset, reclaim storage |

### 6. Collections & Playlists
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/collections` | Create new media collection |
| `GET` | `/collections` | List user collections with populated items |
| `GET` | `/collections/:id` | Get collection details |
| `PATCH` | `/collections/:id` | Update collection name/description |
| `DELETE` | `/collections/:id` | Delete collection |
| `POST` | `/collections/:id/files` | Add media file to collection |
| `DELETE` | `/collections/:id/files/:fileId` | Remove media file from collection |

---

## Detailed Documentation Directory

Comprehensive architectural specifications and runbooks are available in the [`docs/`](file:///c:/Users/IT/Documents/vedio-downloader/docs) folder:

* [Product Requirements Document (PRD)](file:///c:/Users/IT/Documents/vedio-downloader/docs/PRD.md)
* [System Architecture Specification](file:///c:/Users/IT/Documents/vedio-downloader/docs/ARCHITECTURE.md)
* [Database Schema Specification](file:///c:/Users/IT/Documents/vedio-downloader/docs/DATABASE_SCHEMA.md)
* [REST API Documentation](file:///c:/Users/IT/Documents/vedio-downloader/docs/API_DOCUMENTATION.md)
* [Development Roadmap](file:///c:/Users/IT/Documents/vedio-downloader/docs/DEVELOPMENT_ROADMAP.md)

---

## License

MIT License. Designed and built as a production-grade MERN reference application.

# PoC Sprint 0 - Contentful + Google Calendar

PoC chica para daily:
- Frontend React para leer contenido de Contentful y mostrar cards.
- Backend Express con login Google OAuth y lectura de eventos de Google Calendar.

## Estructura

- `frontend/`: app React + Vite
- `backend/`: API Express + OAuth Google

## 1) Configuracion de Contentful (frontend)

Crea `frontend/.env` tomando de base `frontend/.env.example`:

```env
VITE_CONTENTFUL_SPACE_ID=...
VITE_CONTENTFUL_ENVIRONMENT=master
VITE_CONTENTFUL_ACCESS_TOKEN=...
VITE_CONTENTFUL_CONTENT_TYPE=...
VITE_BACKEND_URL=
```

Notas:
- `VITE_CONTENTFUL_ACCESS_TOKEN` debe ser un Content Delivery API token.
- `VITE_CONTENTFUL_CONTENT_TYPE` es el ID del content type que queres listar.
- El mapping actual espera campos `title`, `description` e `image` (link a Asset).

## 2) Configuracion de Google OAuth + Calendar (backend)

Crea `backend/.env` tomando de base `backend/.env.example`:

```env
PORT=4000
FRONTEND_URL=http://localhost:5173
SESSION_SECRET=...
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=http://localhost:4000/auth/google/callback
```

En Google Cloud Console:
1. Crea un proyecto.
2. Habilita Google Calendar API.
3. Crea credenciales OAuth 2.0 Web Application.
4. Agrega URI autorizada de callback: `http://localhost:4000/auth/google/callback`.

## 3) Ejecutar local

Terminal 1:

```bash
cd backend
npm install
npm run dev
```

Terminal 2:

```bash
cd frontend
npm install
npm run dev
```

Abri `http://localhost:5173`.

## Endpoints backend

- `GET /api/health`
- `GET /auth/google`
- `GET /auth/google/callback`
- `POST /auth/logout`
- `GET /api/me`
- `GET /api/calendar/events?maxResults=5`

## Flujo esperado

1. El frontend lee cards desde Contentful usando CDA.
2. Boton "Conectarme con Google" redirige a OAuth.
3. Al volver, el frontend consulta `/api/me` y `/api/calendar/events`.
4. Se muestran datos del usuario y proximos eventos.

## Limites de esta PoC

- Session store en memoria (no usar asi en produccion).
- Sin refresh token persistido a DB.
- Mapping de campos de Contentful fijo para simplificar demo.

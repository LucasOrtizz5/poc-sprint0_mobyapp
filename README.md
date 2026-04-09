# PoC Sprint 0 - Contentful + Google Calendar/Tasks

PoC chica para daily:
- Frontend React para leer contenido de Contentful y mostrar cards.
- Backend Express con login Google OAuth y lectura/escritura en Google Calendar + Google Tasks.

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

## 2) Configuracion de Google OAuth + Calendar + Tasks (backend)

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
3. Habilita Google Tasks API.
4. Crea credenciales OAuth 2.0 Web Application.
5. Agrega URI autorizada de callback: `http://localhost:4000/auth/google/callback`.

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
- `GET /api/calendar/events?maxResults=50`
- `GET /api/tasks`
- `POST /api/tasks`
- `PATCH /api/tasks/:taskId`
- `DELETE /api/tasks/:taskId`

## Flujo esperado

1. El frontend lee cards desde Contentful usando CDA.
2. Boton "Conectarme con Google" redirige a OAuth.
3. Al volver, el frontend consulta `/api/me`, `/api/calendar/events` y `/api/tasks`.
4. Calendar se muestra como agenda semanal por hora (lunes a viernes).
5. Tasks permite ABM basico: crear, editar, marcar completada y eliminar.

## Pantallas implementadas

- Cards de Contentful en carrusel (maximo 4 visibles por viewport desktop).
- Perfil de usuario Google (foto o fallback con iniciales).
- Agenda semanal con eventos por franja horaria laboral (8:00 a 17:00).
- Panel Google Tasks con CRUD.

## Limites de esta PoC

- Session store en memoria (no usar asi en produccion).
- Sin refresh token persistido a DB.
- Mapping de campos de Contentful fijo para simplificar demo.
- Calendar UI enfocada en horario laboral (8:00-17:00).

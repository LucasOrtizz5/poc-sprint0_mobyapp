import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const BACKEND_BASE = import.meta.env.VITE_BACKEND_URL || ''
const CONTENTFUL_SPACE_ID = import.meta.env.VITE_CONTENTFUL_SPACE_ID
const CONTENTFUL_ENVIRONMENT = import.meta.env.VITE_CONTENTFUL_ENVIRONMENT || 'master'
const CONTENTFUL_ACCESS_TOKEN = import.meta.env.VITE_CONTENTFUL_ACCESS_TOKEN
const CONTENTFUL_CONTENT_TYPE = import.meta.env.VITE_CONTENTFUL_CONTENT_TYPE

const formatDate = (value) => {
  if (!value) {
    return 'Sin fecha'
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    return new Date(year, month - 1, day).toLocaleDateString('es-AR', {
      dateStyle: 'medium',
    })
  }

  return new Date(value).toLocaleString('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const buildAssetMap = (items = []) => {
  const map = new Map()

  items.forEach((item) => {
    map.set(item.sys.id, item)
  })

  return map
}

function App() {
  const [entries, setEntries] = useState([])
  const [contentfulError, setContentfulError] = useState('')
  const [loadingCards, setLoadingCards] = useState(false)
  const cardsTrackRef = useRef(null)
  const [activeCardId, setActiveCardId] = useState(null)

  const [user, setUser] = useState(null)
  const [events, setEvents] = useState([])
  const [authError, setAuthError] = useState('')
  const [avatarBroken, setAvatarBroken] = useState(false)

  const missingContentfulVars = useMemo(() => {
    return [
      !CONTENTFUL_SPACE_ID && 'VITE_CONTENTFUL_SPACE_ID',
      !CONTENTFUL_ACCESS_TOKEN && 'VITE_CONTENTFUL_ACCESS_TOKEN',
      !CONTENTFUL_CONTENT_TYPE && 'VITE_CONTENTFUL_CONTENT_TYPE',
    ].filter(Boolean)
  }, [])

  const fetchMe = async () => {
    try {
      const response = await fetch(`${BACKEND_BASE}/api/me`, {
        credentials: 'include',
      })

      if (!response.ok) {
        setUser(null)
        return
      }

      const data = await response.json()
      setUser(data)
    } catch {
      setAuthError('No pude conectar con el backend para obtener usuario.')
    }
  }

  const fetchEvents = async () => {
    try {
      const response = await fetch(`${BACKEND_BASE}/api/calendar/events?maxResults=50`, {
        credentials: 'include',
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setAuthError(errorData.details || 'No pude obtener eventos de Google Calendar.')
        setEvents([])
        return
      }

      const data = await response.json()
      setAuthError('')
      setEvents(data.events || [])
    } catch {
      setAuthError('No pude obtener eventos de Google Calendar.')
    }
  }

  const fetchContentfulEntries = async () => {
    if (missingContentfulVars.length > 0) {
      return
    }

    setLoadingCards(true)
    setContentfulError('')

    try {
      const url = `https://cdn.contentful.com/spaces/${CONTENTFUL_SPACE_ID}/environments/${CONTENTFUL_ENVIRONMENT}/entries?content_type=${CONTENTFUL_CONTENT_TYPE}&include=2`
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${CONTENTFUL_ACCESS_TOKEN}`,
        },
      })

      if (!response.ok) {
        throw new Error(`Contentful status ${response.status}`)
      }

      const data = await response.json()
      const assetMap = buildAssetMap(data.includes?.Asset || [])

      const mappedEntries = (data.items || []).map((item) => {
        const imageId = item.fields.image?.sys?.id
        const imageAsset = imageId ? assetMap.get(imageId) : null
        const imageUrl = imageAsset?.fields?.file?.url

        return {
          id: item.sys.id,
          title: item.fields.title || 'Sin titulo',
          description: item.fields.description || 'Sin descripcion',
          image: imageUrl ? `https:${imageUrl}` : '',
        }
      })

      setEntries(mappedEntries)
    } catch (error) {
      setContentfulError(`Error leyendo Contentful: ${error.message}`)
      setEntries([])
    } finally {
      setLoadingCards(false)
    }
  }

  const handleLogout = async () => {
    await fetch(`${BACKEND_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    })

    setUser(null)
    setEvents([])
  }

  const scrollCards = (direction) => {
    const track = cardsTrackRef.current

    if (!track) {
      return
    }

    const cardWidth = track.querySelector('.card')?.getBoundingClientRect().width || 280
    track.scrollBy({
      left: direction * (cardWidth + 16),
      behavior: 'smooth',
    })
  }

  const toggleCardDescription = (cardId) => {
    setActiveCardId((currentCardId) => (currentCardId === cardId ? null : cardId))
  }

  const avatarSrc = user?.photo || ''
  const avatarInitials = (user?.displayName || 'User')
    .split(' ')
    .filter(Boolean)
    .map((chunk) => chunk[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const toLocalDateKey = (value) => {
    if (!value) {
      return ''
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value
    }

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
      return ''
    }

    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const weekdayColumns = useMemo(() => {
    const now = new Date()
    const day = now.getDay()
    const diffToMonday = day === 0 ? -6 : 1 - day
    const monday = new Date(now)
    monday.setDate(now.getDate() + diffToMonday)
    monday.setHours(0, 0, 0, 0)

    return Array.from({ length: 5 }).map((_, index) => {
      const date = new Date(monday)
      date.setDate(monday.getDate() + index)

      return {
        key: toLocalDateKey(date),
        weekdayLabel: date.toLocaleDateString('es-AR', { weekday: 'short' }),
        dayLabel: date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }),
      }
    })
  }, [])

  const eventsByWeekday = useMemo(() => {
    const map = new Map(weekdayColumns.map((column) => [column.key, []]))

    events.forEach((event) => {
      const key = toLocalDateKey(event.start)
      if (map.has(key)) {
        map.get(key).push(event)
      }
    })

    map.forEach((dayEvents, key) => {
      dayEvents.sort((a, b) => {
        const aTime = new Date(a.start || key).getTime()
        const bTime = new Date(b.start || key).getTime()
        return aTime - bTime
      })
    })

    return map
  }, [events, weekdayColumns])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('auth') === 'error') {
      setAuthError('Fallo el login con Google. Revisa credenciales y callback URL.')
    }

    fetchMe()
    fetchContentfulEntries()
  }, [])

  useEffect(() => {
    if (user) {
      fetchEvents()
    }
  }, [user])

  useEffect(() => {
    setAvatarBroken(false)
  }, [user?.photo, user?.displayName])

  return (
    <main className="page">
      <header className="hero">
        <p className="label">PoC Sprint 0 - MobyApp</p>
        <h1>Contentful + Google Calendar</h1>
        <p className="subtitle">
          Front en React para leer contenido desde Contentful en el punto 1 y backend minimo con login de Google para ver perfil y eventos de calendar en el punto 2.
        </p>
      </header>

      <section className="panel">
        <div className="section-header">
          <div>
            <h2>1. Cards desde Contentful</h2>
            <p className="muted">Deslizá hacia la derecha para ver todas las cards publicadas.</p>
          </div>

          <div className="carousel-actions">
            <button type="button" className="carousel-button" onClick={() => scrollCards(-1)} aria-label="Ver card anterior">
              ←
            </button>
            <button type="button" className="carousel-button" onClick={() => scrollCards(1)} aria-label="Ver card siguiente">
              →
            </button>
          </div>
        </div>

        {missingContentfulVars.length > 0 && (
          <p className="warning">
            Faltan variables: {missingContentfulVars.join(', ')}
          </p>
        )}
        {contentfulError && <p className="error">{contentfulError}</p>}
        {loadingCards && <p className="muted">Cargando cards...</p>}

        <div className="carousel-track" ref={cardsTrackRef}>
          {entries.map((entry) => (
            <button
              type="button"
              className={`card ${activeCardId === entry.id ? 'card-open' : ''}`}
              key={entry.id}
              onClick={() => toggleCardDescription(entry.id)}
            >
              {entry.image && <img src={entry.image} alt={entry.title} className="card-image" />}
              <div className="card-body">
                <h3>{entry.title}</h3>
                {activeCardId === entry.id && <p className="card-description">{entry.description}</p>}
              </div>
            </button>
          ))}

          {!loadingCards && entries.length === 0 && !contentfulError && (
            <p className="muted">No hay entries para ese content type.</p>
          )}
        </div>
      </section>

      <section className="panel">
        <h2>2. Login Google + Calendar</h2>
        {authError && <p className="error">{authError}</p>}

        {!user ? (
          <a className="button" href={`${BACKEND_BASE}/auth/google`}>
            Conectarme con Google
          </a>
        ) : (
          <div>
            <div className="user-row">
              {!avatarBroken && avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={user.displayName}
                  className="avatar"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                <div className="avatar avatar-fallback" aria-label={user.displayName}>
                  {avatarInitials}
                </div>
              )}
              <div>
                <p className="user-name">{user.displayName}</p>
                <p className="muted">{user.email}</p>
              </div>
            </div>

            <button className="button ghost" onClick={handleLogout}>
              Cerrar sesion
            </button>

            <h3 className="calendar-title">Eventos de esta semana</h3>
            <div className="week-grid">
              {weekdayColumns.map((column) => {
                const dayEvents = eventsByWeekday.get(column.key) || []

                return (
                  <article key={column.key} className="day-column">
                    <p className="day-column-title">
                      <span>{column.weekdayLabel}</span>
                      <small>{column.dayLabel}</small>
                    </p>

                    <div className="day-events">
                      {dayEvents.length > 0 ? (
                        dayEvents.map((event) => (
                          <a key={event.id} className="event" href={event.htmlLink || '#'} target="_blank" rel="noreferrer">
                            <p>{event.summary}</p>
                            <small>{formatDate(event.start)}</small>
                          </a>
                        ))
                      ) : (
                        <p className="muted">Sin eventos</p>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        )}
      </section>
    </main>
  )
}

export default App

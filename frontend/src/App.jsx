import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const BACKEND_BASE = import.meta.env.VITE_BACKEND_URL || ''
const CONTENTFUL_SPACE_ID = import.meta.env.VITE_CONTENTFUL_SPACE_ID
const CONTENTFUL_ENVIRONMENT = import.meta.env.VITE_CONTENTFUL_ENVIRONMENT || 'master'
const CONTENTFUL_ACCESS_TOKEN = import.meta.env.VITE_CONTENTFUL_ACCESS_TOKEN
const CONTENTFUL_CONTENT_TYPE = import.meta.env.VITE_CONTENTFUL_CONTENT_TYPE
const HOUR_HEIGHT = 64
const WORKDAY_START_HOUR = 8
const WORKDAY_END_HOUR = 17

const isDateOnly = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)

const formatDate = (value) => {
  if (!value) {
    return 'Sin fecha'
  }

  if (isDateOnly(value)) {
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

const formatEventTimeRange = (start, end, isAllDay) => {
  if (isAllDay || !start) {
    return 'Todo el dia'
  }

  const startDate = new Date(start)
  const endDate = end ? new Date(end) : new Date(startDate.getTime() + 60 * 60 * 1000)

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return 'Horario no disponible'
  }

  const options = {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }

  return `${startDate.toLocaleTimeString('es-AR', options)} - ${endDate.toLocaleTimeString('es-AR', options)}`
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
  const [tasks, setTasks] = useState([])
  const [authError, setAuthError] = useState('')
  const [avatarBroken, setAvatarBroken] = useState(false)
  const [tasksError, setTasksError] = useState('')
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskNotes, setNewTaskNotes] = useState('')
  const [editingTaskId, setEditingTaskId] = useState(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [editingNotes, setEditingNotes] = useState('')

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
        cache: 'no-store',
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

  const fetchTasks = async () => {
    try {
      const response = await fetch(`${BACKEND_BASE}/api/tasks`, {
        credentials: 'include',
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setTasksError(errorData.details || 'No pude obtener tasks de Google.')
        setTasks([])
        return
      }

      const data = await response.json()
      setTasksError('')
      setTasks(data.tasks || [])
    } catch {
      setTasksError('No pude obtener tasks de Google.')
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
    setTasks([])
  }

  const handleCreateTask = async (event) => {
    event.preventDefault()

    if (!newTaskTitle.trim()) {
      return
    }

    try {
      const response = await fetch(`${BACKEND_BASE}/api/tasks`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          notes: newTaskNotes.trim(),
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setTasksError(errorData.details || 'No pude crear la task.')
        return
      }

      setNewTaskTitle('')
      setNewTaskNotes('')
      await fetchTasks()
    } catch {
      setTasksError('No pude crear la task.')
    }
  }

  const startEditingTask = (task) => {
    setEditingTaskId(task.id)
    setEditingTitle(task.title)
    setEditingNotes(task.notes || '')
  }

  const cancelEditingTask = () => {
    setEditingTaskId(null)
    setEditingTitle('')
    setEditingNotes('')
  }

  const handleUpdateTask = async (taskId, payload) => {
    try {
      const response = await fetch(`${BACKEND_BASE}/api/tasks/${taskId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setTasksError(errorData.details || 'No pude actualizar la task.')
        return false
      }

      setTasksError('')
      await fetchTasks()
      return true
    } catch {
      setTasksError('No pude actualizar la task.')
      return false
    }
  }

  const handleSaveTask = async (task) => {
    const updated = await handleUpdateTask(task.id, {
      title: editingTitle.trim() || task.title,
      notes: editingNotes,
      status: task.status,
    })

    if (updated) {
      cancelEditingTask()
    }
  }

  const handleToggleTaskStatus = async (task) => {
    await handleUpdateTask(task.id, {
      title: task.title,
      notes: task.notes,
      status: task.status === 'completed' ? 'needsAction' : 'completed',
    })
  }

  const handleDeleteTask = async (taskId) => {
    try {
      const response = await fetch(`${BACKEND_BASE}/api/tasks/${taskId}`, {
        method: 'DELETE',
        credentials: 'include',
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setTasksError(errorData.details || 'No pude eliminar la task.')
        return
      }

      setTasksError('')
      await fetchTasks()
    } catch {
      setTasksError('No pude eliminar la task.')
    }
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

    if (isDateOnly(value)) {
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

  const hourSlots = useMemo(() => {
    const length = WORKDAY_END_HOUR - WORKDAY_START_HOUR

    return Array.from({ length }).map((_, index) => {
      const hour = WORKDAY_START_HOUR + index
      const hourDate = new Date()
      hourDate.setHours(hour, 0, 0, 0)

      return {
        hour,
        label: hourDate.toLocaleTimeString('es-AR', {
          hour: 'numeric',
          minute: '2-digit',
        }),
      }
    })
  }, [])

  const positionedEventsByDay = useMemo(() => {
    const workdayStartMinutes = WORKDAY_START_HOUR * 60
    const workdayEndMinutes = WORKDAY_END_HOUR * 60
    const map = new Map(weekdayColumns.map((column) => [column.key, []]))

    events.forEach((event) => {
      const dayKey = toLocalDateKey(event.start)
      if (!map.has(dayKey)) {
        return
      }

      if (isDateOnly(event.start)) {
        const startMinutes = workdayStartMinutes
        map.get(dayKey).push({
          ...event,
          startMinutes,
          endMinutes: startMinutes + 45,
          isAllDay: true,
        })
        return
      }

      const startDate = new Date(event.start)
      const endDate = event.end ? new Date(event.end) : new Date(startDate.getTime() + 60 * 60 * 1000)

      const startMinutes = startDate.getHours() * 60 + startDate.getMinutes()
      const rawEndMinutes = endDate.getHours() * 60 + endDate.getMinutes()
      const endMinutes = Math.max(startMinutes + 20, rawEndMinutes)
      const clippedStart = Math.max(startMinutes, workdayStartMinutes)
      const clippedEnd = Math.min(endMinutes, workdayEndMinutes)

      if (clippedEnd <= clippedStart) {
        return
      }

      map.get(dayKey).push({
        ...event,
        startMinutes: clippedStart,
        endMinutes: clippedEnd,
        isAllDay: false,
      })
    })

    map.forEach((dayEvents) => {
      dayEvents.sort((a, b) => a.startMinutes - b.startMinutes)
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
      fetchTasks()
      return
    }

    return undefined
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
        <h2>2. Login Google, Calendar y Tasks</h2>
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

            <h3 className="calendar-title">Agenda semanal por hora</h3>
            <div className="timeline-shell">
              <div className="timeline-grid">
                <aside className="timeline-hours">
                  <div className="timeline-top-spacer" />
                  {hourSlots.map((slot) => (
                    <div key={slot.hour} className="timeline-hour-cell" style={{ height: `${HOUR_HEIGHT}px` }}>
                      {slot.label}
                    </div>
                  ))}
                </aside>

                <div className="timeline-days">
                  <div className="timeline-top-spacer">
                    {weekdayColumns.map((column) => (
                      <div key={column.key} className="timeline-day-label">
                        <strong>{column.weekdayLabel}</strong>
                        <small>{column.dayLabel}</small>
                      </div>
                    ))}
                  </div>

                  <div className="timeline-body">
                    {weekdayColumns.map((column) => {
                      const dayEvents = positionedEventsByDay.get(column.key) || []

                      return (
                        <div key={column.key} className="timeline-day-column" style={{ minHeight: `${hourSlots.length * HOUR_HEIGHT}px` }}>
                          {hourSlots.map((slot) => (
                            <div key={`${column.key}-${slot.hour}`} className="timeline-hour-line" style={{ height: `${HOUR_HEIGHT}px` }} />
                          ))}

                          {dayEvents.map((event) => {
                            const top = ((event.startMinutes - WORKDAY_START_HOUR * 60) / 60) * HOUR_HEIGHT
                            const height = Math.max(((event.endMinutes - event.startMinutes) / 60) * HOUR_HEIGHT, 46)

                            return (
                              <a
                                key={event.id}
                                className={`timeline-event ${event.isAllDay ? 'all-day' : ''}`}
                                href={event.htmlLink || '#'}
                                target="_blank"
                                rel="noreferrer"
                                style={{ top: `${top}px`, height: `${height}px` }}
                              >
                                <p>{event.summary}</p>
                                <small>{formatEventTimeRange(event.start, event.end, event.isAllDay)}</small>
                              </a>
                            )
                          })}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>

            <h3 className="calendar-title">Google Tasks (ABM)</h3>
            {tasksError && <p className="error">{tasksError}</p>}

            <form className="task-form" onSubmit={handleCreateTask}>
              <input
                type="text"
                placeholder="Nueva task"
                value={newTaskTitle}
                onChange={(event) => setNewTaskTitle(event.target.value)}
                required
              />
              <input
                type="text"
                placeholder="Notas (opcional)"
                value={newTaskNotes}
                onChange={(event) => setNewTaskNotes(event.target.value)}
              />
              <button type="submit" className="button">
                Crear
              </button>
            </form>

            <div className="tasks-list">
              {tasks.length === 0 && <p className="muted">No hay tasks todavia.</p>}

              {tasks.map((task) => (
                <article key={task.id} className="task-item">
                  <label className="task-check">
                    <input
                      type="checkbox"
                      checked={task.status === 'completed'}
                      onChange={() => handleToggleTaskStatus(task)}
                    />
                    <span>{task.status === 'completed' ? 'Hecha' : 'Pendiente'}</span>
                  </label>

                  {editingTaskId === task.id ? (
                    <div className="task-editing">
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(event) => setEditingTitle(event.target.value)}
                      />
                      <input
                        type="text"
                        value={editingNotes}
                        onChange={(event) => setEditingNotes(event.target.value)}
                      />
                    </div>
                  ) : (
                    <div className="task-content">
                      <p className={task.status === 'completed' ? 'task-title done' : 'task-title'}>{task.title}</p>
                      {task.notes && <small>{task.notes}</small>}
                    </div>
                  )}

                  <div className="task-actions">
                    {editingTaskId === task.id ? (
                      <>
                        <button type="button" className="button small" onClick={() => handleSaveTask(task)}>
                          Guardar
                        </button>
                        <button type="button" className="button ghost small" onClick={cancelEditingTask}>
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="button small" onClick={() => startEditingTask(task)}>
                          Editar
                        </button>
                        <button type="button" className="button ghost small" onClick={() => handleDeleteTask(task.id)}>
                          Eliminar
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  )
}

export default App

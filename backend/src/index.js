require('dotenv').config();

const express = require('express');
const cors = require('cors');
const session = require('express-session');
const passport = require('passport');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');
const { google } = require('googleapis');

const app = express();

const {
  PORT = 4000,
  FRONTEND_URL = 'http://localhost:5173',
  SESSION_SECRET = 'change-this-secret',
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_CALLBACK_URL = 'http://localhost:4000/auth/google/callback',
} = process.env;

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.warn('Google OAuth credentials are missing. Complete backend/.env before testing auth.');
}

const createOAuthClient = (accessToken, refreshToken) => {
  const oauth2Client = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_CALLBACK_URL
  );

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  return oauth2Client;
};

app.use(
  cors({
    origin: FRONTEND_URL,
    credentials: true,
  })
);

app.use(express.json());
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    },
  })
);

app.use(passport.initialize());
app.use(passport.session());

passport.use(
  new GoogleStrategy(
    {
      clientID: GOOGLE_CLIENT_ID || 'missing-client-id',
      clientSecret: GOOGLE_CLIENT_SECRET || 'missing-client-secret',
      callbackURL: GOOGLE_CALLBACK_URL,
      passReqToCallback: false,
    },
    (accessToken, refreshToken, profile, done) => {
      const user = {
        id: profile.id,
        displayName: profile.displayName,
        emails: profile.emails || [],
        photos: profile.photos || [],
        picture: profile._json?.picture || null,
        accessToken,
        refreshToken,
      };

      done(null, user);
    }
  )
);

passport.serializeUser((user, done) => {
  done(null, user);
});

passport.deserializeUser((user, done) => {
  done(null, user);
});

const ensureAuth = (req, res, next) => {
  if (req.isAuthenticated && req.isAuthenticated()) {
    return next();
  }

  return res.status(401).json({ error: 'Not authenticated' });
};

app.get('/api/health', (req, res) => {
  res.json({ ok: true, message: 'Backend running' });
});

app.get(
  '/auth/google',
  passport.authenticate('google', {
    scope: [
      'openid',
      'profile',
      'email',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/tasks',
    ],
    accessType: 'offline',
    prompt: 'consent',
  })
);

app.get(
  '/auth/google/callback',
  passport.authenticate('google', {
    failureRedirect: `${FRONTEND_URL}/?auth=error`,
  }),
  (req, res) => {
    res.redirect(`${FRONTEND_URL}/?auth=success`);
  }
);

app.post('/auth/logout', (req, res) => {
  req.logout(() => {
    req.session.destroy(() => {
      res.clearCookie('connect.sid');
      res.status(200).json({ ok: true });
    });
  });
});

app.get('/api/me', ensureAuth, async (req, res) => {
  const { id, displayName, emails, photos, picture, accessToken, refreshToken } = req.user;

  let photo = photos?.[0]?.value || picture || null;

  if (!photo) {
    try {
      const oauth2Client = createOAuthClient(accessToken, refreshToken);
      const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
      const me = await oauth2.userinfo.get();
      photo = me.data.picture || null;
    } catch {
      photo = null;
    }
  }

  res.json({
    id,
    displayName,
    email: emails?.[0]?.value || null,
    photo,
  });
});

app.get('/api/calendar/events', ensureAuth, async (req, res) => {
  try {
    const oauth2Client = createOAuthClient(req.user.accessToken, req.user.refreshToken);

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    const maxResults = Number(req.query.maxResults) || 100;
    const now = new Date();

    // Start week on Monday to make the demo predictable across weekdays.
    const day = now.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() + diffToMonday);
    startOfWeek.setHours(0, 0, 0, 0);

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);

    const response = await calendar.events.list({
      calendarId: 'primary',
      timeMin: startOfWeek.toISOString(),
      timeMax: endOfWeek.toISOString(),
      maxResults,
      singleEvents: true,
      orderBy: 'startTime',
    });

    const events = (response.data.items || []).map((event) => ({
      id: event.id,
      summary: event.summary || 'Sin titulo',
      start: event.start?.dateTime || event.start?.date || null,
      end: event.end?.dateTime || event.end?.date || null,
      htmlLink: event.htmlLink || null,
    }));

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({ events });
  } catch (error) {
    const googleMessage = error?.response?.data?.error?.message;
    res.status(500).json({
      error: 'Unable to fetch calendar events',
      details: googleMessage || error.message,
    });
  }
});

const getDefaultTaskListId = async (tasksClient) => {
  const taskListsResponse = await tasksClient.tasklists.list({ maxResults: 100 });
  const taskLists = taskListsResponse.data.items || [];

  if (taskLists.length > 0) {
    return taskLists[0].id;
  }

  const createdList = await tasksClient.tasklists.insert({
    requestBody: { title: 'Mis tareas' },
  });

  return createdList.data.id;
};

app.get('/api/tasks', ensureAuth, async (req, res) => {
  try {
    const oauth2Client = createOAuthClient(req.user.accessToken, req.user.refreshToken);
    const tasksClient = google.tasks({ version: 'v1', auth: oauth2Client });
    const tasklist = await getDefaultTaskListId(tasksClient);

    const response = await tasksClient.tasks.list({
      tasklist,
      maxResults: 100,
      showCompleted: true,
      showHidden: false,
    });

    const tasks = (response.data.items || []).map((task) => ({
      id: task.id,
      title: task.title || 'Sin titulo',
      notes: task.notes || '',
      due: task.due || null,
      status: task.status || 'needsAction',
      updated: task.updated || null,
    }));

    res.json({ tasklistId: tasklist, tasks });
  } catch (error) {
    const googleMessage = error?.response?.data?.error?.message;
    res.status(500).json({
      error: 'Unable to fetch tasks',
      details: googleMessage || error.message,
    });
  }
});

app.post('/api/tasks', ensureAuth, async (req, res) => {
  try {
    const { title, notes = '', due = null } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const oauth2Client = createOAuthClient(req.user.accessToken, req.user.refreshToken);
    const tasksClient = google.tasks({ version: 'v1', auth: oauth2Client });
    const tasklist = await getDefaultTaskListId(tasksClient);

    const response = await tasksClient.tasks.insert({
      tasklist,
      requestBody: {
        title: title.trim(),
        notes,
        due,
      },
    });

    res.status(201).json({
      id: response.data.id,
      title: response.data.title || 'Sin titulo',
      notes: response.data.notes || '',
      due: response.data.due || null,
      status: response.data.status || 'needsAction',
      updated: response.data.updated || null,
    });
  } catch (error) {
    const googleMessage = error?.response?.data?.error?.message;
    res.status(500).json({
      error: 'Unable to create task',
      details: googleMessage || error.message,
    });
  }
});

app.patch('/api/tasks/:taskId', ensureAuth, async (req, res) => {
  try {
    const { taskId } = req.params;
    const { title, notes, due, status } = req.body;

    const oauth2Client = createOAuthClient(req.user.accessToken, req.user.refreshToken);
    const tasksClient = google.tasks({ version: 'v1', auth: oauth2Client });
    const tasklist = await getDefaultTaskListId(tasksClient);

    const response = await tasksClient.tasks.patch({
      tasklist,
      task: taskId,
      requestBody: {
        title,
        notes,
        due,
        status,
      },
    });

    res.json({
      id: response.data.id,
      title: response.data.title || 'Sin titulo',
      notes: response.data.notes || '',
      due: response.data.due || null,
      status: response.data.status || 'needsAction',
      updated: response.data.updated || null,
    });
  } catch (error) {
    const googleMessage = error?.response?.data?.error?.message;
    res.status(500).json({
      error: 'Unable to update task',
      details: googleMessage || error.message,
    });
  }
});

app.delete('/api/tasks/:taskId', ensureAuth, async (req, res) => {
  try {
    const { taskId } = req.params;

    const oauth2Client = createOAuthClient(req.user.accessToken, req.user.refreshToken);
    const tasksClient = google.tasks({ version: 'v1', auth: oauth2Client });
    const tasklist = await getDefaultTaskListId(tasksClient);

    await tasksClient.tasks.delete({
      tasklist,
      task: taskId,
    });

    res.status(204).send();
  } catch (error) {
    const googleMessage = error?.response?.data?.error?.message;
    res.status(500).json({
      error: 'Unable to delete task',
      details: googleMessage || error.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
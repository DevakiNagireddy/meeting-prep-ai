
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, AudioLines, Bell, BrainCircuit, CalendarDays,
  CheckCircle2, ChevronRight, CircleHelp, Clock3, FileAudio,
  FileText, FolderKanban, LayoutDashboard, LogOut,
  MessageSquareText, Mic, Plus, RefreshCw, Search, Send,
  Settings, ShieldCheck, Sparkles, Target, Users, Volume2,
  X, Upload, AlertTriangle, Check, Menu
} from 'lucide-react';
import './style.css';

const API = '/api';

async function req(path, opts = {}) {
  const token = localStorage.getItem('mp_token');
  const headers = {
    ...(opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...opts.headers
  };

  const r = await fetch(API + path, { ...opts, headers });
  const data = await r.json().catch(() => ({}));

  if (!r.ok) throw new Error(data.detail || 'Request failed');
  return data;
}

function App() {
  const [token, setToken] = useState(localStorage.getItem('mp_token'));
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [teams, setTeams] = useState([]);
  const [team, setTeam] = useState(null);
  const [dashboard, setDashboard] = useState({});
  const [meetings, setMeetings] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [mobile, setMobile] = useState(false);

  const notify = m => {
    setToast(m);
    setTimeout(() => setToast(''), 3500);
  };

  async function loadBase() {
    const [me, ts, d, n] = await Promise.all([
      req('/auth/me'),
      req('/teams'),
      req('/dashboard'),
      req('/notifications')
    ]);

    setUser(me);
    setTeams(ts);
    setDashboard(d);
    setNotifications(n);

    if (team) {
      const fresh = ts.find(x => x.id === team.id);
      if (fresh) setTeam(fresh);
    }
  }

  useEffect(() => {
    if (token) {
      loadBase().catch(() => {
        localStorage.removeItem('mp_token');
        setToken(null);
      });

      const timer = window.setInterval(
        () => req('/notifications').then(setNotifications).catch(() => {}),
        30000
      );

      return () => window.clearInterval(timer);
    }
  }, [token]);

  async function openTeam(t) {
    setTeam(t);
    setPage('team');
    setBusy(true);

    try {
      const [m, c] = await Promise.all([
        req(`/teams/${t.id}/meetings`),
        req(`/teams/${t.id}/commitments`)
      ]);
      setMeetings(m);
      setTasks(c);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (team) await openTeam(team);
    await loadBase();
  }

  function logout() {
    localStorage.removeItem('mp_token');
    setToken(null);
    setUser(null);
    setTeam(null);
  }

  if (!token) {
    return (
      <Auth
        onAuth={x => {
          localStorage.setItem('mp_token', x.token);
          setToken(x.token);
        }}
      />
    );
  }

  return (
    <div className="app">
      <aside className={`sidebar ${mobile ? 'show' : ''}`}>
        <div className="brand">
          <div className="brandmark"><BrainCircuit /></div>
          <div>
            <b>Meeting Prep</b>
            <small>AI WORKSPACE</small>
          </div>
          <button className="iconbtn closemobile" onClick={() => setMobile(false)}>
            <X />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <button
          className={`nav ${page === 'dashboard' ? 'active' : ''}`}
          onClick={() => {
            setPage('dashboard');
            setTeam(null);
            setMobile(false);
          }}
        >
          <LayoutDashboard /> Overview
        </button>

        <button
          className={`nav ${page === 'team' ? 'active' : ''}`}
          onClick={() => team && openTeam(team)}
        >
          <FolderKanban /> Team workspace
        </button>

        <button
          className={`nav ${page === 'briefing' ? 'active' : ''}`}
          onClick={() => setPage('briefing')}
        >
          <Sparkles /> My briefing
        </button>

        <button
          className={`nav ${page === 'notifications' ? 'active' : ''}`}
          onClick={() => setPage('notifications')}
        >
          <Bell /> Notifications
          {notifications.filter(n => !n.read).length > 0 && (
            <em>{notifications.filter(n => !n.read).length}</em>
          )}
        </button>

        <div className="workspace-label teams-label">
          YOUR TEAMS
          <button onClick={() => document.getElementById('create-team')?.scrollIntoView({ behavior: 'smooth' })}>
            <Plus size={14} />
          </button>
        </div>

        <div className="team-nav">
          {teams.map(t => (
            <button
              key={t.id}
              className={team?.id === t.id ? 'selected' : ''}
              onClick={() => {
                openTeam(t);
                setMobile(false);
              }}
            >
              <span className="team-dot">{t.name?.[0]?.toUpperCase()}</span>
              {t.name}
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar">{user?.name?.[0] || 'M'}</div>
            <div>
              <b>{user?.name}</b>
              <small>Me · {user?.email}</small>
            </div>
          </div>
          <button className="nav logout" onClick={logout}>
            <LogOut /> Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="iconbtn mobilemenu" onClick={() => setMobile(true)}>
            <Menu />
          </button>

          <div className="crumb">
            Workspace <ChevronRight size={14} />
            <b>
              {page === 'dashboard' ? 'Overview' :
                page === 'team' ? team?.name :
                page === 'briefing' ? 'My briefing' :
                page === 'notifications' ? 'Notifications' : 'Meeting'}
            </b>
          </div>

          <div className="top-actions">
            <span className="status-dot" /> AI systems ready
            <button className="iconbtn" onClick={refresh} title="Refresh">
              <RefreshCw size={17} />
            </button>
            <div className="avatar">{user?.name?.[0] || 'M'}</div>
          </div>
        </header>

        <div className="content">
          {page === 'dashboard' ? (
            <Dashboard
              user={user}
              teams={teams}
              dashboard={dashboard}
              openTeam={openTeam}
              refresh={refresh}
              notify={notify}
            />
          ) : page === 'team' && team ? (
            <TeamPage
              team={team}
              meetings={meetings}
              tasks={tasks}
              busy={busy}
              openMeeting={id => {
                setPage('meeting');
                window.history.replaceState({}, '', `#meeting/${id}`);
                setSelectedMeeting(id);
              }}
              refresh={refresh}
              notify={notify}
            />
          ) : page === 'meeting' ? (
            <MeetingPageWrapper refresh={refresh} notify={notify} />
          ) : page === 'briefing' ? (
            <Briefing team={team || teams[0]} notify={notify} />
          ) : page === 'notifications' ? (
            <Notifications items={notifications} refresh={loadBase} />
          ) : (
            <Dashboard
              user={user}
              teams={teams}
              dashboard={dashboard}
              openTeam={openTeam}
              refresh={refresh}
              notify={notify}
            />
          )}
        </div>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

let selectedMeeting = '';

function setSelectedMeeting(id) {
  selectedMeeting = id;
}

function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const x = await req(`/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(
          mode === 'login'
            ? { email, password: pw }
            : { name, email, password: pw }
        )
      });
      onAuth(x);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-left">
        <div className="brand large">
          <div className="brandmark"><BrainCircuit /></div>
          <div>
            <b>Meeting Prep AI</b>
            <small>YOUR MEETINGS. REMEMBERED.</small>
          </div>
        </div>

        <div className="hero-copy">
          <span className="eyebrow">
            <Sparkles size={15} /> CONTEXT THAT COMPOUNDS
          </span>
          <h1>Every meeting<br />moves you <i>forward.</i></h1>
          <p>
            Your AI memory for decisions, commitments and what comes next.
            Stop losing context between conversations.
          </p>
          <div className="hero-points">
            <span><CheckCircle2 /> Persistent meeting memory</span>
            <span><CheckCircle2 /> Personal action insights</span>
            <span><CheckCircle2 /> Ready-before-you-meet briefings</span>
          </div>
        </div>

        <div className="auth-foot">
          Built for teams that turn conversations into progress.
        </div>
      </div>

      <div className="auth-right">
        <form className="auth-card" onSubmit={submit}>
          <div className="eyebrow">WELCOME TO YOUR WORKSPACE</div>
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p>
            {mode === 'login'
              ? 'Sign in to pick up where your team left off.'
              : 'Start building a memory that makes every meeting count.'}
          </p>

          {mode === 'register' && (
            <label>
              Your name
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Alex Morgan"
                required
              />
            </label>
          )}

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={pw}
              onChange={e => setPw(e.target.value)}
              placeholder="At least 8 characters"
              minLength="8"
              required
            />
          </label>

          {error && <div className="error">{error}</div>}

          <button className="primary full" disabled={loading}>
            {loading ? 'Please wait…' :
              mode === 'login' ? 'Sign in' : 'Create account'}
            <ChevronRight size={17} />
          </button>

          <div className="switch-auth">
            {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}
            {' '}
            <button
              type="button"
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? 'Create one' : 'Sign in'}
            </button>
          </div>

          <div className="secure">
            <ShieldCheck size={14} />
            Your workspace is private and access-controlled.
          </div>
        </form>
      </div>
    </div>
  );
}

function SectionTitle({ eyebrow, title, sub, action }) {
  return (
    <div className="section-title">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

function Dashboard({ user, teams, dashboard, openTeam, refresh, notify }) {
  const [show, setShow] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [creating, setCreating] = useState(false);

  async function create(e) {
    e.preventDefault();
    setCreating(true);

    try {
      await req('/teams', {
        method: 'POST',
        body: JSON.stringify({ name, description: desc })
      });

      setName('');
      setDesc('');
      setShow(false);
      await refresh();
      notify('Team created successfully');
    } catch (e) {
      notify(e.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <SectionTitle
        eyebrow="YOUR COMMAND CENTER"
        title={`Good day, ${user?.name?.split(' ')[0] || 'there'}.`}
        sub="Here's what needs your attention across all your teams."
        action={
          <button className="primary" onClick={() => setShow(!show)}>
            <Plus size={17} /> Create team
          </button>
        }
      />

      {show && (
        <form className="inline-create panel" onSubmit={create}>
          <div>
            <b>Create a new team</b>
            <p>Keep each project's meetings and memory separate.</p>
          </div>
          <input
            placeholder="Team name"
            value={name}
            onChange={e => setName(e.target.value)}
            required
          />
          <input
            placeholder="Short description (optional)"
            value={desc}
            onChange={e => setDesc(e.target.value)}
          />
          <button className="primary" disabled={creating}>Create</button>
          <button type="button" className="secondary" onClick={() => setShow(false)}>
            Cancel
          </button>
        </form>
      )}

      <div className="stat-grid">
        <Stat icon={<FolderKanban />} label="Your teams" value={teams.length} tone="violet" />
        <Stat icon={<Target />} label="Active commitments" value={dashboard.pending?.length || 0} tone="orange" />
        <Stat icon={<CalendarDays />} label="Upcoming meetings" value={dashboard.upcoming?.length || 0} tone="blue" />
        <Stat icon={<Bell />} label="Unread notifications" value="—" tone="green" />
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Your teams</h3>
              <p>Separate workspaces, one clear view.</p>
            </div>
            <span className="muted-count">{teams.length} TOTAL</span>
          </div>

          {teams.length === 0 ? (
            <Empty
              icon={<Users />}
              title="Your workspace starts here"
              text="Create a team for a project, group or initiative to begin capturing meeting intelligence."
            />
          ) : (
            <div className="team-cards">
              {teams.map((t, i) => (
                <button className="team-card" key={t.id} onClick={() => openTeam(t)}>
                  <div className={`team-icon tone-${i % 4}`}>
                    <FolderKanban />
                  </div>
                  <div className="team-info">
                    <b>{t.name}</b>
                    <small>
                      {t.description || 'Team workspace'} · {t.member_count || 1}
                      {' '}members · {t.meeting_count || 0} meetings
                    </small>
                  </div>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Upcoming meetings</h3>
              <p>Get prepared before you join.</p>
            </div>
            <CalendarDays size={18} />
          </div>

          {(dashboard.upcoming || []).length === 0 ? (
            <Empty
              icon={<CalendarDays />}
              title="Nothing scheduled yet"
              text="Schedule a team meeting from its workspace."
            />
          ) : (
            <div className="list">
              {dashboard.upcoming.map(m => (
                <div className="list-row" key={m.id}>
                  <div className="date-chip">
                    <b>{m.scheduled_at ? new Date(m.scheduled_at).getDate() : '—'}</b>
                    <small>
                      {m.scheduled_at
                        ? new Date(m.scheduled_at).toLocaleString('en', { month: 'short' })
                        : 'TBD'}
                    </small>
                  </div>
                  <div className="row-main">
                    <b>{m.title}</b>
                    <small>
                      {m.scheduled_at
                        ? new Date(m.scheduled_at).toLocaleString()
                        : 'Time not set'}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="panel attention">
        <div className="panel-head">
          <div>
            <h3>Commitments to keep moving</h3>
            <p>Open work remembered from previous meetings.</p>
          </div>
          <Target size={18} />
        </div>

        {(dashboard.pending || []).length === 0 ? (
          <Empty
            icon={<CheckCircle2 />}
            title="You're all caught up"
            text="When your team records commitments, they will appear here until resolved."
          />
        ) : (
          <div className="task-list">
            {dashboard.pending.map(t => (
              <div className="task-row" key={t.id}>
                <span className={`task-status ${t.status}`} />
                <div className="row-main">
                  <b>{t.description}</b>
                  <small>
                    {t.owner_name || 'Owner not assigned'} · {t.status?.replace('_', ' ')}
                  </small>
                </div>
                <span className="task-team">
                  {teams.find(x => x.id === t.team_id)?.name || 'Team'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function Stat({ icon, label, value, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function Empty({ icon, title, text }) {
  return (
    <div className="empty">
      <div>{icon}</div>
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

function TeamPage({ team, meetings, tasks, busy, openMeeting, refresh, notify }) {
  const [tab, setTab] = useState('meetings');
  const [showUpload, setShowUpload] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [transcript, setTranscript] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [asking, setAsking] = useState(false);

  async function upload(e) {
    e.preventDefault();
    setUploading(true);

    try {
      const fd = new FormData();
      fd.append('title', title);
      if (date) fd.append('scheduled_at', new Date(date).toISOString());
      if (transcript) fd.append('transcript', transcript);
      if (file) fd.append('file', file);

      await req(`/teams/${team.id}/meetings/upload`, {
        method: 'POST',
        body: fd
      });

      notify('Meeting submitted. AI processing has started.');
      setShowUpload(false);
      setTitle('');
      setTranscript('');
      setFile(null);
      await refresh();
    } catch (e) {
      notify(e.message);
    } finally {
      setUploading(false);
    }
  }

  async function schedule(e) {
    e.preventDefault();

    try {
      await req(`/teams/${team.id}/meetings`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          scheduled_at: new Date(date).toISOString()
        })
      });

      notify('Meeting scheduled. Reminder set for 15 minutes before.');
      setShowSchedule(false);
      setTitle('');
      setDate('');
      await refresh();
    } catch (e) {
      notify(e.message);
    }
  }

  async function ask(e) {
    e.preventDefault();
    setAsking(true);

    try {
      const x = await req(`/teams/${team.id}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question })
      });
      setAnswer(x.answer);
    } catch (e) {
      notify(e.message);
    } finally {
      setAsking(false);
    }
  }

  async function changeStatus(t, status) {
    try {
      await req(`/commitments/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      await refresh();
      notify('Commitment updated');
    } catch (e) {
      notify(e.message);
    }
  }

  return (
    <>
      <SectionTitle
        eyebrow="TEAM WORKSPACE"
        title={team.name}
        sub={team.description || "Your team's shared meeting memory and action center."}
        action={
          <>
            <button className="secondary" onClick={() => setShowSchedule(!showSchedule)}>
              <CalendarDays size={16} /> Schedule
            </button>
            <button className="primary" onClick={() => setShowUpload(!showUpload)}>
              <Upload size={16} /> Add meeting
            </button>
          </>
        }
      />

      <div className="team-tabs">
        {[
          ['meetings', 'Meetings'],
          ['commitments', 'Commitments'],
          ['ask', 'Ask team memory']
        ].map(([id, label]) => (
          <button
            className={tab === id ? 'on' : ''}
            onClick={() => setTab(id)}
            key={id}
          >
            {label}
          </button>
        ))}
      </div>

      <TeamMembers team={team} notify={notify} />

      {showSchedule && (
        <form className="panel form-panel" onSubmit={schedule}>
          <h3>Schedule a meeting</h3>
          <div className="form-row">
            <label>
              Meeting title
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                required
                placeholder="Weekly project sync"
              />
            </label>
            <label>
              Date and time
              <input
                type="datetime-local"
                value={date}
                onChange={e => setDate(e.target.value)}
                required
              />
            </label>
          </div>
          <div className="actions">
            <button className="primary">Save meeting & reminder</button>
            <button type="button" className="secondary" onClick={() => setShowSchedule(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {showUpload && (
        <form className="panel form-panel" onSubmit={upload}>
          <div className="panel-head">
            <div>
              <h3>Process a meeting</h3>
              <p>Upload a transcript or meeting recording to create lasting team memory.</p>
            </div>
            <button type="button" className="iconbtn" onClick={() => setShowUpload(false)}>
              <X />
            </button>
          </div>

          <label>
            Meeting title
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Sprint planning — Week 4"
              required
            />
          </label>

          <label>
            Transcript <span className="optional">(paste text, or upload a file below)</span>
            <textarea
              value={transcript}
              onChange={e => setTranscript(e.target.value)}
              rows="5"
              placeholder="Paste meeting transcript with speaker names if available…"
            />
          </label>

          <label className="upload-drop">
            <FileAudio size={22} />
            <span>
              <b>{file ? file.name : 'Choose audio, video or document'}</b>
              <small>TXT, MD, PDF, DOCX, MP3, WAV, M4A, MP4, OGG, WEBM (max 250 MB)</small>
            </span>
            <input
              type="file"
              accept=".txt,.md,.pdf,.docx,.mp3,.wav,.m4a,.mp4,.mpeg,.mpga,.ogg,.webm,.flac"
              onChange={e => setFile(e.target.files[0])}
            />
          </label>

          <div className="actions">
            <button
              className="primary"
              disabled={uploading || (!transcript.trim() && !file)}
            >
              {uploading ? 'Uploading & processing…' : 'Analyze meeting'}
              <Sparkles size={16} />
            </button>
            <button type="button" className="secondary" onClick={() => setShowUpload(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab === 'meetings' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Meeting history</h3>
              <p>Every conversation becomes part of your team's memory.</p>
            </div>
            <span className="muted-count">{meetings.length} MEETINGS</span>
          </div>

          {busy ? (
            <div className="loading">Loading meetings…</div>
          ) : meetings.length === 0 ? (
            <Empty
              icon={<FileText />}
              title="No meetings yet"
              text="Add a transcript or recording to create your first meeting record."
            />
          ) : (
            <div className="meeting-grid">
              {meetings.map(m => (
                <button className="meeting-card" key={m.id} onClick={() => openMeeting(m.id)}>
                  <div className="meeting-card-top">
                    <span className={`status-pill ${m.status}`}>{m.status}</span>
                    <span className="meeting-date">
                      {new Date(m.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <h3>{m.title}</h3>
                  <p>{m.meeting_summary || 'AI summary will appear here once processing is complete.'}</p>
                  <div className="meeting-card-foot">
                    <span>
                      <MessageSquareText size={14} />
                      {' '}{m.analysis?.commitments?.length || 0} commitments
                    </span>
                    <span>Open details <ChevronRight size={14} /></span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'commitments' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Commitment lifecycle</h3>
              <p>Tasks remain active until they are explicitly resolved.</p>
            </div>
          </div>

          {tasks.length === 0 ? (
            <Empty
              icon={<Target />}
              title="No commitments extracted yet"
              text="Process a meeting transcript to identify owners, targets and follow-ups."
            />
          ) : (
            <div className="task-list">
              {tasks.map(t => (
                <div className="commitment-card" key={t.id}>
                  <div className="task-row">
                    <span className={`task-status ${t.status}`} />
                    <div className="row-main">
                      <b>{t.description}</b>
                      <small>
                        {t.owner_name || 'Unassigned'} · {t.deadline_text || 'No deadline'}
                        {' '}· Last updated {t.updated_at ? new Date(t.updated_at).toLocaleDateString() : ''}
                      </small>
                    </div>
                    <span className={`status-pill ${t.status}`}>
                      {t.status?.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="commitment-actions">
                    <select value={t.status} onChange={e => changeStatus(t, e.target.value)}>
                      <option value="pending">Pending</option>
                      <option value="in_progress">In progress</option>
                      <option value="completed">Completed</option>
                      <option value="blocked">Blocked</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <small>Changing status records your confirmation in the audit history.</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'ask' && (
        <div className="panel ask-panel">
          <div className="ask-icon"><BrainCircuit /></div>
          <h2>Ask your team's memory</h2>
          <p>Ask about decisions, commitments, blockers or anything discussed across previous meetings.</p>

          <div className="suggestions">
            {[
              'What commitments are still pending?',
              'What did we decide about the project?',
              'What should we discuss in our next meeting?'
            ].map(s => (
              <button key={s} onClick={() => setQuestion(s)}>{s}</button>
            ))}
          </div>

          <form className="ask-input" onSubmit={ask}>
            <input
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder="Ask anything about your meeting history…"
              required
            />
            <button className="primary" disabled={asking}>
              {asking ? 'Thinking…' : <Send size={17} />}
            </button>
          </form>

          {answer && (
            <div className="answer">
              <div className="eyebrow">
                <Sparkles size={13} /> MEETING MEMORY ANSWER
              </div>
              {answer}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function TeamMembers({ team, notify }) {
  const [data, setData] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const x = await req(`/teams/${team.id}`);
      setData(x.members || []);
    } catch (e) {
      notify(e.message);
    }
  }

  useEffect(() => {
    load();
  }, [team.id]);

  async function invite(e) {
    e.preventDefault();
    setBusy(true);

    try {
      const x = await req(`/teams/${team.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ email, role })
      });

      notify(x.message);
      setEmail('');
      await load();
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel members-panel">
      <div className="panel-head">
        <div>
          <h3><Users size={17} /> Team members</h3>
          <p>People who share this team's meeting memory.</p>
        </div>
        <span className="muted-count">{data.length} MEMBERS</span>
      </div>

      <div className="members-list">
        {data.map(m => (
          <div className="member-chip" key={m.id}>
            <div className="avatar">{m.name?.[0] || '?'}</div>
            <div>
              <b>{m.name}</b>
              <small>{m.email}</small>
            </div>
            <span>{m.role}</span>
          </div>
        ))}
      </div>

      <form className="invite-row" onSubmit={invite}>
        <input
          type="email"
          placeholder="Add existing user's email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
        />

        <select value={role} onChange={e => setRole(e.target.value)}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>

        <button className="secondary" disabled={busy}>
          {busy ? 'Adding…' : <><Plus size={15} /> Add member</>}
        </button>
      </form>

      <small className="muted">
        The invited person must register first. Team owner/admin permissions are enforced by the backend.
      </small>
    </div>
  );
}

function MeetingPageWrapper({ refresh, notify }) {
  const [id, setId] = useState(selectedMeeting);
  const [data, setData] = useState(null);

  useEffect(() => {
    if (id) {
      req(`/meetings/${id}`)
        .then(setData)
        .catch(e => notify(e.message));
    }
  }, [id]);

  if (!id) {
    return (
      <div className="panel">
        <Empty
          icon={<FileText />}
          title="Select a meeting"
          text="Open a meeting from your team workspace."
        />
      </div>
    );
  }

  if (!data) return <div className="loading">Loading meeting intelligence…</div>;

  const m = data.meeting;
  const a = m.analysis || {};

  return (
    <>
      <SectionTitle
        eyebrow="MEETING INTELLIGENCE"
        title={m.title}
        sub={`Processed ${m.processed_at ? new Date(m.processed_at).toLocaleString() : 'meeting details'}`}
      />

      <div className="panel summary-panel">
        <div className="panel-head">
          <h3><Sparkles size={18} /> Meeting summary</h3>
          <span className={`status-pill ${m.status}`}>{m.status}</span>
        </div>
        <p>{m.meeting_summary || 'Summary is not available yet.'}</p>
        <Speak text={m.meeting_summary || ''} />
      </div>

      <div className="insight-grid">
        <InsightCard title="Key discussions" icon={<MessageSquareText />} items={a.key_discussions} />
        <InsightCard title="Decisions" icon={<CheckCircle2 />} items={a.decisions} />
        <InsightCard
          title="Risks & blockers"
          icon={<AlertTriangle />}
          items={[...(a.risks || []), ...(a.blockers || [])]}
        />
        <InsightCard
          title="Questions for next meeting"
          icon={<CircleHelp />}
          items={a.questions_for_next_meeting}
        />
      </div>

      <div className="panel">
        <h3>Follow-ups & commitments</h3>
        {data.commitments.map(t => (
          <div className="task-row" key={t.id}>
            <span className={`task-status ${t.status}`} />
            <div className="row-main">
              <b>{t.description}</b>
              <small>{t.owner_name || 'Unassigned'} · {t.status}</small>
            </div>
          </div>
        ))}
      </div>

      <div className="panel">
        <h3>Transcript</h3>
        <details>
          <summary>View original transcript</summary>
          <pre className="transcript">{m.transcript}</pre>
        </details>
      </div>

      <button
        className="secondary"
        onClick={() => {
          window.history.replaceState({}, '', '#');
          refresh();
        }}
      >
        Back to workspace
      </button>
    </>
  );
}

function InsightCard({ title, icon, items = [] }) {
  return (
    <div className="panel insight-card">
      <h3>{icon}{title}</h3>
      {items.length ? (
        <ul>
          {items.map((x, i) => (
            <li key={i}>{typeof x === 'string' ? x : JSON.stringify(x)}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">No items identified.</p>
      )}
    </div>
  );
}

function Speak({ text }) {
  const [speaking, setSpeaking] = useState(false);

  function play() {
    if (!text) return;

    if (speaking) {
      speechSynthesis.cancel();
      setSpeaking(false);
    } else {
      const u = new SpeechSynthesisUtterance(text);
      u.onend = () => setSpeaking(false);
      speechSynthesis.speak(u);
      setSpeaking(true);
    }
  }

  return (
    <button className="speak" onClick={play}>
      <Volume2 size={16} />
      {speaking ? 'Stop listening' : 'Listen to summary'}
    </button>
  );
}

function Briefing({ team, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    if (!team) return;

    setLoading(true);
    try {
      setData(await req(`/teams/${team.id}/briefing`));
    } catch (e) {
      notify(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [team?.id]);

  return (
    <>
      <SectionTitle
        eyebrow="PERSONAL MEETING PREPARATION"
        title="Your next-meeting briefing"
        sub="A concise preparation brief built from your team's recent meetings and persistent memory."
        action={
          <button className="secondary" onClick={load}>
            <RefreshCw size={16} /> Refresh
          </button>
        }
      />

      {!team ? (
        <div className="panel">
          <Empty
            icon={<Users />}
            title="Join or create a team first"
            text="Your personal briefing is generated from a team's meeting history."
          />
        </div>
      ) : (
        <div className="briefing-layout">
          <div className="panel briefing-main">
            <div className="briefing-badge">
              <Sparkles size={15} /> YOUR AI BRIEFING
            </div>

            {loading ? (
              <div className="loading">
                Recalling your meeting history and preparing your briefing…
              </div>
            ) : (
              <>
                <div className="briefing-text">
                  {data?.briefing || 'No briefing available yet. Process some meetings first.'}
                </div>
                <Speak text={data?.briefing || ''} />
              </>
            )}
          </div>

          <div className="panel">
            <h3><Target /> Active commitments</h3>

            {(data?.pending || []).length ? (
              data.pending.map(t => (
                <div className="task-row" key={t.id}>
                  <span className={`task-status ${t.status}`} />
                  <div className="row-main">
                    <b>{t.description}</b>
                    <small>{t.owner_name || 'Unassigned'} · {t.status}</small>
                  </div>
                </div>
              ))
            ) : (
              <p className="muted">No active commitments found.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Notifications({ items, refresh }) {
  return (
    <>
      <SectionTitle
        eyebrow="STAY IN THE LOOP"
        title="Notifications"
        sub="Reminders and updates from your teams."
        action={
          <button className="secondary" onClick={refresh}>
            <RefreshCw size={16} /> Refresh
          </button>
        }
      />

      <div className="panel">
        {items.length ? (
          items.map(n => (
            <div className={`notification ${n.read ? '' : 'unread'}`} key={n.id}>
              <div className="notification-icon"><Bell /></div>
              <div>
                <b>{n.title}</b>
                <p>{n.body}</p>
                <small>{new Date(n.created_at).toLocaleString()}</small>
              </div>
            </div>
          ))
        ) : (
          <Empty
            icon={<Bell />}
            title="You're all caught up"
            text="Meeting reminders and processing updates will appear here."
          />
        )}
      </div>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);

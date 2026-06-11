const { ipcRenderer } = require('electron');
const { createClient } = require('@supabase/supabase-js');

// Bridge logs to main process
const originalLog = console.log;
const originalError = console.error;

console.log = function (...args) {
  originalLog.apply(console, args);
  ipcRenderer.send('log-to-main', 'info', args.map(arg => typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)).join(' '));
};

console.error = function (...args) {
  originalError.apply(console, args);
  ipcRenderer.send('log-to-main', 'error', args.map(arg => typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)).join(' '));
};

const stage = document.getElementById('stage');
const receipt = document.getElementById('receipt');
const printBtn = document.getElementById('printBtn');
const printerText = document.querySelector('.printer-text');
const receiptDate = document.getElementById('receiptDate');
const eventsContainer = document.getElementById('eventsContainer');
const todosContainer = document.getElementById('todosContainer');

// Settings UI Elements
const settingsBtn = document.getElementById('settingsBtn');
const settingsPanel = document.getElementById('settingsPanel');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const minimizeBtn = document.getElementById('minimizeBtn');
const closeBtn = document.getElementById('closeBtn');

// Supabase Setup Elements (Configured via .env)

const googleActionBtn = document.getElementById('googleActionBtn');
const googleForm = document.getElementById('googleForm');
const googleLoginBtn = document.getElementById('googleLoginBtn');
const googleStatus = document.getElementById('googleStatus');

const outlookActionBtn = document.getElementById('outlookActionBtn');
const outlookForm = document.getElementById('outlookForm');
const outlookLoginBtn = document.getElementById('outlookLoginBtn');
const outlookStatus = document.getElementById('outlookStatus');

const canvasActionBtn = document.getElementById('canvasActionBtn');
const canvasForm = document.getElementById('canvasForm');
const canvasSaveBtn = document.getElementById('canvasSaveBtn');
const canvasStatus = document.getElementById('canvasStatus');

const canvasUrlInput = document.getElementById('canvasUrlInput');
const startupCheckbox = document.getElementById('startupCheckbox');

let config = {};
let supabase = null;

// Helper to select random array element
const randomItem = (arr) => arr[Math.floor(Math.random() * arr.length)];

// --- Receipt date stamp ---
const today = new Date();
receiptDate.textContent = `${today.getMonth() + 1}/${today.getDate()}/${today.getFullYear()}`;

// --- Typewriter heading ---
const HEADING_PREFIX = "Daily Summary ";
const ROTATING_WORDS = ['Tasks', 'Events', 'Plans'];
const TYPE_DELAY = 90;
const DELETE_DELAY = 60;
const HOLD_AFTER_TYPE = 1400;
const HOLD_AFTER_DELETE = 300;

const heading = document.querySelector('.intro h1');
heading.textContent = '';

const caret = document.createElement('span');
caret.className = 'caret';
caret.textContent = '|';
heading.appendChild(caret);

function typeString(str, i, done) {
  if (i >= str.length) return done();
  caret.before(str[i]);
  setTimeout(() => typeString(str, i + 1, done), TYPE_DELAY);
}

function deleteChars(n, done) {
  if (n <= 0) return done();
  const prev = caret.previousSibling;
  if (prev) {
    if (prev.nodeType === Node.TEXT_NODE && prev.data.length > 1) {
      prev.data = prev.data.slice(0, -1);
    } else {
      prev.remove();
    }
  }
  setTimeout(() => deleteChars(n - 1, done), DELETE_DELAY);
}

function loopWord(idx) {
  const word = ROTATING_WORDS[idx % ROTATING_WORDS.length];
  typeString(word, 0, () => {
    setTimeout(() => {
      deleteChars(word.length, () => {
        setTimeout(() => loopWord(idx + 1), HOLD_AFTER_DELETE);
      });
    }, HOLD_AFTER_TYPE);
  });
}

setTimeout(() => {
  typeString(HEADING_PREFIX, 0, () => {
    setTimeout(() => loopWord(0), HOLD_AFTER_DELETE);
  });
}, 1000);

// --- Electron Window Actions ---
minimizeBtn.addEventListener('click', () => ipcRenderer.send('window-minimize'));
closeBtn.addEventListener('click', () => ipcRenderer.send('window-close'));

// --- Settings and Connections Logic ---
settingsBtn.addEventListener('click', () => settingsPanel.classList.toggle('hidden'));
closeSettingsBtn.addEventListener('click', () => settingsPanel.classList.add('hidden'));

// Helper to configure button expansions
googleActionBtn.addEventListener('click', () => googleForm.classList.toggle('hidden'));
outlookActionBtn.addEventListener('click', () => outlookForm.classList.toggle('hidden'));
canvasActionBtn.addEventListener('click', () => canvasForm.classList.toggle('hidden'));

// Initialize Supabase Client from environment
function initSupabase() {
  if (config.supabaseUrl && config.supabaseAnonKey) {
    supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
  } else {
    supabase = null;
    alert('Warning: Supabase keys are missing from your local .env file! Please populate SUPABASE_URL and SUPABASE_ANON_KEY to enable 1-click logins.');
  }
}

// Load Config on startup
async function initApp() {
  config = await ipcRenderer.invoke('get-config');

  // Supabase Configuration Load
  initSupabase();

  // Update Canvas/iCal Inputs
  renderIcalLinks();

  // Restore Active Sign In states if session is present from localStorage
  const savedProvider = localStorage.getItem('provider_name');
  const savedToken = localStorage.getItem('provider_token');
  console.log(`[initApp DEBUG] Saved provider: ${savedProvider}, token length: ${savedToken ? savedToken.length : 0}`);
  if (savedToken) {
    if (savedProvider === 'google') {
      updateStatusBadge(googleStatus, true);
    } else if (savedProvider === 'azure') {
      updateStatusBadge(outlookStatus, true);
    }
  }

  // Startup auto launch checkbox state
  startupCheckbox.checked = !!config.autoLaunch;

  // Onboarding Trigger: if no calendars connected, show connections overlay immediately
  if ((!config.canvasFeedUrls || config.canvasFeedUrls.length === 0) && !supabase) {
    settingsPanel.classList.remove('hidden');
  }
}

const icalLinksContainer = document.getElementById('icalLinksContainer');

function renderIcalLinks() {
  icalLinksContainer.innerHTML = '';
  const urls = config.canvasFeedUrls || [];

  if (urls.length === 0) {
    updateStatusBadge(canvasStatus, false);
    canvasStatus.textContent = '0 Connected';
    icalLinksContainer.innerHTML = '<div style="font-size:12px; font-style:italic; opacity:0.6;">No iCal feeds added.</div>';
    return;
  }

  updateStatusBadge(canvasStatus, true);
  canvasStatus.textContent = `${urls.length} Connected`;

  urls.forEach((url, index) => {
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.justifyContent = 'space-between';
    row.style.alignItems = 'center';
    row.style.gap = '8px';
    row.style.padding = '4px 8px';
    row.style.background = 'rgba(199, 110, 171, 0.1)';
    row.style.border = '1px dashed rgba(199, 110, 171, 0.3)';
    row.style.borderRadius = '4px';

    const text = document.createElement('span');
    text.style.fontSize = '12px';
    text.style.textOverflow = 'ellipsis';
    text.style.overflow = 'hidden';
    text.style.whiteSpace = 'nowrap';
    text.style.flex = '1';
    text.style.color = '#AC4C95';
    text.textContent = url;

    const delBtn = document.createElement('button');
    delBtn.style.background = 'transparent';
    delBtn.style.border = 'none';
    delBtn.style.color = '#ea4335';
    delBtn.style.cursor = 'pointer';
    delBtn.style.fontSize = '12px';
    delBtn.style.padding = '2px 6px';
    delBtn.textContent = '✕';

    delBtn.addEventListener('click', async () => {
      config.canvasFeedUrls.splice(index, 1);
      config = await ipcRenderer.invoke('save-canvas-urls', config.canvasFeedUrls);
      renderIcalLinks();
    });

    row.appendChild(text);
    row.appendChild(delBtn);
    icalLinksContainer.appendChild(row);
  });
}

function updateStatusBadge(badgeElement, isConnected) {
  if (isConnected) {
    badgeElement.textContent = 'Connected';
    badgeElement.classList.remove('disconnected');
    badgeElement.classList.add('connected');
  } else {
    badgeElement.textContent = 'Disconnected';
    badgeElement.classList.remove('connected');
    badgeElement.classList.add('disconnected');
  }
}

// Canvas / iCal Links Saving
canvasSaveBtn.addEventListener('click', async () => {
  const url = canvasUrlInput.value.trim();
  if (!url) return;

  if (!config.canvasFeedUrls) config.canvasFeedUrls = [];
  if (config.canvasFeedUrls.includes(url)) {
    alert('This iCal link has already been added!');
    return;
  }

  config.canvasFeedUrls.push(url);
  config = await ipcRenderer.invoke('save-canvas-urls', config.canvasFeedUrls);
  canvasUrlInput.value = '';
  renderIcalLinks();
});

// Windows Boot Auto-Launch Register
startupCheckbox.addEventListener('change', async (e) => {
  const response = await ipcRenderer.invoke('toggle-auto-launch', e.target.checked);
  if (!response.success) {
    alert('Failed to update startup configuration: ' + response.error);
    startupCheckbox.checked = !e.target.checked;
  }
});

// --- Supabase Sign In with OAuth 1-Click Handlers ---

googleLoginBtn.addEventListener('click', async () => {
  if (!supabase) {
    alert('Please save your Supabase Database credentials first!');
    return;
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: 'typewriter://auth-callback',
      scopes: 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks.readonly',
      skipBrowserRedirect: true // Prevents Supabase from hijacking the Electron window!
    }
  });

  if (error) {
    alert('Google login failed: ' + error.message);
  } else if (data.url) {
    ipcRenderer.send('open-external-url', data.url);
  }
});

outlookLoginBtn.addEventListener('click', async () => {
  if (!supabase) {
    alert('Please save your Supabase Database credentials first!');
    return;
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'azure',
    options: {
      redirectTo: 'typewriter://auth-callback',
      scopes: 'Calendars.Read offline_access',
      skipBrowserRedirect: true // Prevents Supabase from hijacking the Electron window!
    }
  });

  if (error) {
    alert('Outlook login failed: ' + error.message);
  } else if (data.url) {
    ipcRenderer.send('open-external-url', data.url);
  }
});

// --- Listen to Native Deep Link Callback from Windows Registry ---
ipcRenderer.on('supabase-auth-callback', async (event, deepLink) => {
  console.log('[script.js DEBUG] Received deep link callback event:', deepLink);
  if (!supabase) {
    console.error('[script.js DEBUG] Supabase is not initialized yet!');
    return;
  }

  try {
    const urlObj = new URL(deepLink.replace('typewriter://auth-callback', 'http://localhost'));
    console.log('[script.js DEBUG] urlObj hash fragment:', urlObj.hash);
    const hashParams = new URLSearchParams(urlObj.hash.substring(1));

    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    const providerToken = hashParams.get('provider_token'); // Extract directly from hash parameters!
    const provider = hashParams.get('provider'); // google or azure

    if (accessToken) {
      console.log('[script.js DEBUG] Calling supabase.auth.setSession with tokens...');
      const { data, error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });

      if (error) {
        console.error('[script.js DEBUG] setSession error:', error);
        throw error;
      }

      console.log('[script.js DEBUG] setSession successful. Data:', data);
      alert(`Authentication successful! Connected to your Calendar.`);
      settingsPanel.classList.add('hidden');

      if (data && data.session && data.session.user) {
        const providerName = data.session.user.app_metadata.provider;
        console.log(`[script.js DEBUG] Provider: ${providerName} | Token: ${providerToken ? 'Present' : 'Missing!'}`);
        if (providerToken) {
          localStorage.setItem('provider_token', providerToken);
          localStorage.setItem('provider_name', providerName);
          console.log('[script.js DEBUG] Tokens saved to localStorage successfully.');
        }
        if (providerName === 'google') {
          updateStatusBadge(googleStatus, true);
          googleForm.classList.add('hidden');
        } else if (providerName === 'azure') {
          updateStatusBadge(outlookStatus, true);
          outlookForm.classList.add('hidden');
        }
      }
    }
  } catch (err) {
    alert('Failed to set login session: ' + err.message);
  }
});

// Helper to verify if two dates fall on the same local calendar day
function isSameDay(d1, d2) {
  return d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate();
}

// --- Unified Calendar Fetcher inside the Desktop client ---
async function fetchCalendarEvents() {
  const mergedEvents = [];
  const currentPrintDay = new Date(); // Dynamic print day check
  const startOfDay = new Date(currentPrintDay.getFullYear(), currentPrintDay.getMonth(), currentPrintDay.getDate());
  const endOfDay = new Date(currentPrintDay.getFullYear(), currentPrintDay.getMonth(), currentPrintDay.getDate(), 23, 59, 59);

  // Helper format time HH:MM
  const formatTime = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

  // 1. Fetch Canvas & iCal Feeds (Supports multiple feeds!)
  if (config.canvasFeedUrls && config.canvasFeedUrls.length > 0) {
    const ical = require('node-ical');
    for (const url of config.canvasFeedUrls) {
      try {
        const webEvents = await ical.async.fromURL(url);
        for (const k in webEvents) {
          if (Object.prototype.hasOwnProperty.call(webEvents, k)) {
            const ev = webEvents[k];
            if (ev.type === 'VEVENT') {
              const startDate = new Date(ev.start);
              console.log(`[iCal DEBUG] Event: "${ev.summary}" | Original Start: ${ev.start} | Parsed System Date: ${startDate} | Today: ${currentPrintDay} | matchesToday: ${isSameDay(startDate, currentPrintDay)}`);
              if (isSameDay(startDate, currentPrintDay)) {
                const endDate = ev.end ? new Date(ev.end) : null;
                mergedEvents.push({
                  source: 'canvas',
                  label: ev.summary,
                  time: formatTime(startDate) + (endDate ? `–${formatTime(endDate)}` : ''),
                  link: ev.url || null,
                  timestamp: startDate.getTime()
                });
              }
            }
          }
        }
      } catch (err) {
        console.error('iCal feed URL fetch error for link:', url, err);
      }
    }
  }

  // 2. Fetch Google & Outlook Calendar events directly from stored localStorage provider token
  const providerToken = localStorage.getItem('provider_token');
  const providerName = localStorage.getItem('provider_name');
  console.log(`[script.js DEBUG] fetchCalendarEvents - localStorage state: token=${providerToken ? 'Present' : 'Missing!'} | provider=${providerName}`);

  if (providerToken && providerName) {
    if (providerName === 'google') {
      try {
        console.log(`[Google API DEBUG] Fetching calendar events. window: timeMin=${startOfDay.toISOString()} | timeMax=${endOfDay.toISOString()}`);
        const response = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${startOfDay.toISOString()}&timeMax=${endOfDay.toISOString()}&singleEvents=true&orderBy=startTime`,
          { headers: { Authorization: `Bearer ${providerToken}` } }
        );
        const data = await response.json();
        console.log(`[Google API DEBUG] Response:`, JSON.stringify(data, null, 2));
        if (data.items) {
          data.items.forEach(ev => {
            const start = ev.start.dateTime || ev.start.date;
            const startDate = new Date(start);
            const endDate = ev.end.dateTime || ev.end.date ? new Date(ev.end.dateTime || ev.end.date) : null;
            mergedEvents.push({
              source: 'work',
              label: ev.summary || 'No Title',
              time: formatTime(startDate) + (endDate ? `–${formatTime(endDate)}` : ''),
              link: ev.htmlLink || null,
              timestamp: startDate.getTime()
            });
          });
        }
      } catch (err) {
        console.error('Google Calendar fetch error:', err);
      }

      // Fetch Google Tasks (outstanding checklist items!)
      try {
        const tasksResponse = await fetch(
          `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false`,
          { headers: { Authorization: `Bearer ${providerToken}` } }
        );
        const tasksData = await tasksResponse.json();
        if (tasksData.items) {
          tasksData.items.forEach(task => {
            if (task.title) {
              mergedEvents.push({
                source: 'canvas', // Injects it directly into To-Do checklist section!
                label: `${task.title}`,
                time: task.due ? new Date(task.due).toLocaleDateString() : '',
                timestamp: task.due ? new Date(task.due).getTime() : Date.now()
              });
            }
          });
        }
      } catch (err) {
        console.error('Google Tasks fetch error:', err);
      }
    } else if (providerName === 'azure') {
      try {
        const response = await fetch(
          `https://graph.microsoft.com/v1.0/me/calendarview?startDateTime=${startOfDay.toISOString()}&endDateTime=${endOfDay.toISOString()}`,
          {
            headers: {
              Authorization: `Bearer ${providerToken}`,
              Prefer: 'outlook.timezone="Local"'
            }
          }
        );
        const data = await response.json();
        if (data.value) {
          data.value.forEach(ev => {
            const startDate = new Date(ev.start.dateTime);
            const endDate = new Date(ev.end.dateTime);
            mergedEvents.push({
              source: 'personal',
              label: ev.subject || 'No Title',
              time: formatTime(startDate) + `–${formatTime(endDate)}`,
              link: ev.webLink || null,
              timestamp: startDate.getTime()
            });
          });
        }
      } catch (err) {
        console.error('Outlook Calendar fetch error:', err);
      }
    }
  }

  mergedEvents.sort((a, b) => a.timestamp - b.timestamp);
  return mergedEvents;
}

// --- Dynamic Event Listing & Formatter ---
async function loadCalendarEvents() {
  eventsContainer.innerHTML = '<li class="loading-state">Syncing calendars...</li>';
  todosContainer.innerHTML = '<li class="loading-state">Loading tasks...</li>';

  try {
    const events = await fetchCalendarEvents();
    eventsContainer.innerHTML = '';
    todosContainer.innerHTML = '';

    const calEvents = events.filter(e => e.source !== 'canvas');
    const canvasTasks = events.filter(e => e.source === 'canvas');

    if (calEvents.length === 0) {
      eventsContainer.innerHTML = '<li><span class="event-icon event-personal">personal</span><span class="label">All clear! Rest up! ૮( ˶ˆᗜˆ˵ )ა</span></li>';
    } else {
      calEvents.forEach(ev => {
        const li = document.createElement('li');
        const iconSpan = document.createElement('span');
        iconSpan.className = `event-icon event-${ev.source}`;
        iconSpan.textContent = ev.source;

        const labelSpan = document.createElement('span');
        labelSpan.className = 'label';
        labelSpan.textContent = ev.label;

        const timeSpan = document.createElement('span');
        timeSpan.className = 'time';
        timeSpan.textContent = ev.time;

        li.appendChild(iconSpan);
        li.appendChild(labelSpan);
        li.appendChild(timeSpan);

        if (ev.link) {
          const a = document.createElement('a');
          a.href = '#';
          a.textContent = 'link';
          a.addEventListener('click', (e) => {
            e.preventDefault();
            ipcRenderer.send('open-external-url', ev.link);
          });
          li.appendChild(a);
        }

        eventsContainer.appendChild(li);
      });
    }

    if (canvasTasks.length === 0) {
      todosContainer.innerHTML = '<li><span class="todo-icon todo-personal">personal</span><span class="label">No school assignments today!</span></li>';
    } else {
      canvasTasks.forEach(task => {
        const li = document.createElement('li');
        li.className = 'todo';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'todo-icon todo-work';
        iconSpan.textContent = 'canvas';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'label';
        labelSpan.textContent = task.label;

        li.appendChild(iconSpan);
        li.appendChild(labelSpan);

        li.addEventListener('click', (e) => {
          const willBeDone = !li.classList.contains('done');
          li.classList.toggle('done');
          if (willBeDone) spawnSparkles(e.clientX, e.clientY);
        });

        todosContainer.appendChild(li);
      });
    }
  } catch (err) {
    eventsContainer.innerHTML = `<li class="loading-state" style="color:red">Error: ${err.message}</li>`;
    todosContainer.innerHTML = `<li class="loading-state" style="color:red">Failed to populate calendar feed.</li>`;
  }
}

// --- Printer idle / printing text ---
const IDLE_FRAMES = ['₊✩‧₊˚print me₊✩‧₊˚', '₊˚₊✩‧print me₊˚₊✩‧'];
const PRINTING_FRAMES = ['₊ ⊹ . ݁printing₊ ⊹ . ݁˖', '⊹ . ݁₊ printing₊ . ݁˖⊹ '];

let idleFrame = 0;
printerText.textContent = IDLE_FRAMES[0];
const idleInterval = setInterval(() => {
  idleFrame = (idleFrame + 1) % IDLE_FRAMES.length;
  printerText.textContent = IDLE_FRAMES[idleFrame];
}, 600);

// --- Sparkle and Drift animations ---
const SPARKLE_GLYPHS = ['✦', '✧', '⋆', '✩', '✶'];
const SPARKLE_COLORS = ['#EC6E9E', '#9E6EDA', '#C76EAB', '#FFD978'];
const SPARKLES_PER_BURST = 8;

function spawnSparkles(x, y) {
  for (let i = 0; i < SPARKLES_PER_BURST; i++) {
    const sparkle = document.createElement('span');
    sparkle.className = 'sparkle';
    sparkle.textContent = randomItem(SPARKLE_GLYPHS);
    sparkle.style.left = `${x}px`;
    sparkle.style.top = `${y}px`;
    sparkle.style.color = randomItem(SPARKLE_COLORS);
    sparkle.style.fontSize = `${12 + Math.random() * 12}px`;

    const angle = (i / SPARKLES_PER_BURST) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 32 + Math.random() * 28;
    sparkle.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    sparkle.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);

    document.body.appendChild(sparkle);
    sparkle.addEventListener('animationend', () => sparkle.remove());
  }
}

// --- Receipt wiggle ---
function wiggleReceipt() {
  receipt.classList.remove('is-wiggle');
  void receipt.offsetWidth;
  receipt.classList.add('is-wiggle');
}

receipt.addEventListener('click', (e) => {
  if (e.target.closest('.todo') || e.target.closest('a')) return;
  wiggleReceipt();
});

receipt.addEventListener('animationend', (e) => {
  if (e.animationName === 'receipt-wiggle') receipt.classList.remove('is-wiggle');
});

// --- Print button flow ---
printBtn.addEventListener('click', async () => {
  // Sync all connected calendars right as the print trigger kicks off
  await loadCalendarEvents();

  clearInterval(idleInterval);
  stage.classList.add('is-printing');

  let frame = 0;
  printerText.textContent = PRINTING_FRAMES[0];
  const textInterval = setInterval(() => {
    frame = 1 - frame;
    printerText.textContent = PRINTING_FRAMES[frame];
  }, 400);

  receipt.addEventListener('transitionend', function onPrintEnd(e) {
    if (e.propertyName !== 'transform') return;
    receipt.removeEventListener('transitionend', onPrintEnd);
    clearInterval(textInterval);
    stage.classList.add('is-done');

    receipt.addEventListener('transitionend', function onSettle(e2) {
      if (e2.propertyName !== 'transform') return;
      receipt.removeEventListener('transitionend', onSettle);
      wiggleReceipt();
    });
  });
});

// --- Background sparkles ---
const BG_SPARKLE_COUNT = 90;
const bgSparkleContainer = document.querySelector('.bg-sparkles');

for (let i = 0; i < BG_SPARKLE_COUNT; i++) {
  const sparkle = document.createElement('span');
  sparkle.className = 'bg-sparkle';
  const size = 2 + Math.floor(Math.random() * 3);
  sparkle.style.width = `${size}px`;
  sparkle.style.height = `${size}px`;
  sparkle.style.left = `${Math.random() * 100}%`;
  sparkle.style.top = `${Math.random() * 100}%`;
  sparkle.style.setProperty('--dur', `${2 + Math.random() * 3}s`);
  sparkle.style.setProperty('--delay', `${Math.random() * 4}s`);
  bgSparkleContainer.appendChild(sparkle);
}

// --- Drifting decor images ---
const DECOR_IMAGES = [
  { src: 'assets/background-decors/big1.png', size: 45 },
  { src: 'assets/background-decors/big1.png', size: 65 },
  { src: 'assets/background-decors/big1.png', size: 55 },
  { src: 'assets/background-decors/big2.png', size: 40 },
  { src: 'assets/background-decors/big2.png', size: 60 },
  { src: 'assets/background-decors/big2.png', size: 70 },
  { src: 'assets/background-decors/big3.png', size: 50 },
  { src: 'assets/background-decors/big4.png', size: 35 },
  { src: 'assets/background-decors/big4.png', size: 58 },
  { src: 'assets/background-decors/big4.png', size: 66 },
  { src: 'assets/background-decors/big5.png', size: 42 },
  { src: 'assets/background-decors/Layer 5.png', size: 22, wander: true },
  { src: 'assets/background-decors/Layer 5.png', size: 18, wander: true },
  { src: 'assets/background-decors/Layer 6.png', size: 24, wander: true },
  { src: 'assets/background-decors/Layer 6.png', size: 20, wander: true },
  { src: 'assets/background-decors/Layer 7.png', size: 20, wander: true },
  { src: 'assets/background-decors/Layer 7.png', size: 26, wander: true },
  { src: 'assets/background-decors/Layer 9.png', size: 22, wander: true },
  { src: 'assets/background-decors/Layer 9.png', size: 17, wander: true },
  { src: 'assets/background-decors/Layer 10.png', size: 18, wander: true },
  { src: 'assets/background-decors/Layer 10.png', size: 24, wander: true },
  { src: 'assets/background-decors/Layer 12.png', size: 20, wander: true },
  { src: 'assets/background-decors/Layer 12.png', size: 26, wander: true },
  { src: 'assets/background-decors/Layer 13.png', size: 22, wander: true },
  { src: 'assets/background-decors/Layer 13.png', size: 18, wander: true },
  { src: 'assets/background-decors/Layer 14.png', size: 16, wander: true },
  { src: 'assets/background-decors/Layer 14.png', size: 22, wander: true },
  { src: 'assets/background-decors/Layer 15.png', size: 16, wander: true },
  { src: 'assets/background-decors/Layer 15.png', size: 20, wander: true },
  { src: 'assets/background-decors/Layer 16.png', size: 24, wander: true },
  { src: 'assets/background-decors/Layer 16.png', size: 18, wander: true },
  { src: 'assets/background-decors/Layer 17.png', size: 20, wander: true },
  { src: 'assets/background-decors/Layer 17.png', size: 25, wander: true },
  { src: 'assets/background-decors/Layer 18.png', size: 26, wander: true },
  { src: 'assets/background-decors/Layer 18.png', size: 18, wander: true },
];

const KICK_SPEED = 45;
const BOUNCE_DURATION = 0.35;
const BOUNCE_AMPLITUDE = 0.22;
const MAX_FRAME_DT = 0.05;

const viewportWidth = () => window.innerWidth;
const viewportHeight = () => window.innerHeight;

const decorContainer = document.querySelector('.bg-decors');
const decors = [];

DECOR_IMAGES.forEach((config) => {
  const el = document.createElement('img');
  el.src = config.src;
  el.alt = '';
  el.className = 'bg-decor';
  el.draggable = false;
  el.style.width = `${config.size}px`;
  el.style.height = `${config.size}px`;
  decorContainer.appendChild(el);

  const speed = 12 + Math.random() * 14;
  const angle = Math.random() * Math.PI * 2;
  const decor = {
    el,
    x: Math.random() * Math.max(0, viewportWidth() - config.size),
    y: Math.random() * Math.max(0, viewportHeight() - config.size),
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: config.size / 2,
    size: config.size,
    wander: !!config.wander,
    bounceTime: 0,
  };
  decors.push(decor);

  el.addEventListener('click', (e) => {
    const cx = decor.x + decor.r;
    const cy = decor.y + decor.r;
    let dx = cx - e.clientX;
    let dy = cy - e.clientY;
    let len = Math.hypot(dx, dy);
    if (len < 0.001) {
      const a = Math.random() * Math.PI * 2;
      dx = Math.cos(a);
      dy = Math.sin(a);
      len = 1;
    }
    decor.vx = (dx / len) * KICK_SPEED;
    decor.vy = (dy / len) * KICK_SPEED;
    decor.bounceTime = BOUNCE_DURATION;
  });
});

function stepMotion(decor, dt, w, h) {
  decor.x += decor.vx * dt;
  decor.y += decor.vy * dt;

  if (decor.wander) {
    if (decor.x > w) decor.x = -decor.size;
    else if (decor.x + decor.size < 0) decor.x = w;
    if (decor.y > h) decor.y = -decor.size;
    else if (decor.y + decor.size < 0) decor.y = h;
    return;
  }

  if (decor.x < 0) { decor.x = 0; decor.vx = -decor.vx; }
  else if (decor.x + decor.size > w) { decor.x = w - decor.size; decor.vx = -decor.vx; }
  if (decor.y < 0) { decor.y = 0; decor.vy = -decor.vy; }
  else if (decor.y + decor.size > h) { decor.y = h - decor.size; decor.vy = -decor.vy; }
}

function resolveCollision(a, b) {
  const dx = (b.x + b.r) - (a.x + a.r);
  const dy = (b.y + b.r) - (a.y + a.r);
  const minD = a.r + b.r;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minD * minD || distSq <= 0.0001) return;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (minD - dist) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;

  const dot = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (dot < 0) {
    a.vx += dot * nx; a.vy += dot * ny;
    b.vx -= dot * nx; b.vy -= dot * ny;
  }
}

function renderDecor(decor, dt) {
  let scale = 1;
  if (decor.bounceTime > 0) {
    decor.bounceTime = Math.max(0, decor.bounceTime - dt);
    const t = 1 - decor.bounceTime / BOUNCE_DURATION;
    scale = 1 + BOUNCE_AMPLITUDE * Math.sin(t * Math.PI);
  }
  decor.el.style.transform = `translate(${decor.x}px, ${decor.y}px) scale(${scale})`;
}

let decorLastTime = performance.now();
function tickDecors(now) {
  const dt = Math.min(MAX_FRAME_DT, (now - decorLastTime) / 1000);
  decorLastTime = now;
  const w = viewportWidth();
  const h = viewportHeight();

  for (const decor of decors) stepMotion(decor, dt, w, h);

  for (let i = 0; i < decors.length; i++) {
    const a = decors[i];
    if (!a.wander) {
      for (let j = i + 1; j < decors.length; j++) {
        const b = decors[j];
        if (!b.wander) resolveCollision(a, b);
      }
    }
    renderDecor(a, dt);
  }

  requestAnimationFrame(tickDecors);
}

requestAnimationFrame((t) => {
  decorLastTime = t;
  tickDecors(t);
});

// Run Init
initApp();

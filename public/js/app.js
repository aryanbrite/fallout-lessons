import { parseLessonFile } from './frontmatter.js';
import { highlightPython } from './highlight.js';

const STORE_KEY = 'fallout-lessons.v1';
const RUN_TIMEOUT = 20000;
const SUBMIT_TIMEOUT = 30000;

const $ = (id) => document.getElementById(id);

const el = {
  app: $('app'),
  crumb: $('crumb'),
  lessonScroll: $('lessonScroll'),
  lessonTitle: $('lessonTitle'),
  hero: $('hero'),
  heroArt: $('heroArt'),
  heroLine: $('heroLine'),
  lessonBody: $('lessonBody'),
  progress: $('progress'),
  progressFill: $('progressFill'),
  editor: $('editor'),
  highlight: $('highlight'),
  gutter: $('gutter'),
  outputBody: $('outputBody'),
  outputStatus: $('outputStatus'),
  submitBtn: $('submitBtn'),
  submitLabel: $('submitLabel'),
  runBtn: $('runBtn'),
  solutionBtn: $('solutionBtn'),
  revertBtn: $('revertBtn'),
  clearOutBtn: $('clearOutBtn'),
  nextBtn: $('nextBtn'),
  menuBtn: $('menuBtn'),
  drawer: $('drawer'),
  drawerScrim: $('drawerScrim'),
  drawerList: $('drawerList'),
  drawerCourse: $('drawerCourse'),
  drawerSub: $('drawerSub'),
  drawerDone: $('drawerDone'),
  drawerTotal: $('drawerTotal'),
  bookmarkBtn: $('bookmarkBtn'),
  shareBtn: $('shareBtn'),
  layoutBtn: $('layoutBtn'),
  resetBtn: $('resetBtn'),
  focusBtn: $('focusBtn'),
  gearBtn: $('gearBtn'),
  gearMenu: $('gearMenu'),
  fontValue: $('fontValue'),
  tabValue: $('tabValue'),
  toast: $('toast'),
};

const state = {
  course: null,
  lessons: [],
  current: 0,
  lesson: null,
  worker: null,
  workerReady: false,
  pending: new Map(),
  sequence: 0,
  timer: null,
  busy: false,
  solutionOpen: false,
};

let store = loadStore();

// ---------------------------------------------------------------- storage

function loadStore() {
  const empty = { completed: {}, bookmarks: {}, drafts: {}, submitted: {}, font: 15, tab: 4 };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return empty;
    return { ...empty, ...JSON.parse(raw) };
  } catch {
    return empty;
  }
}

function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* storage full or blocked; the page still works, it just forgets */
  }
}

// ---------------------------------------------------------------- helpers

const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function toast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2400);
}

function setStatus(kind, label) {
  el.outputStatus.className = 'output-status' + (kind ? ' ' + kind : '');
  el.outputStatus.textContent = label || '';
  el.outputStatus.hidden = !label;
}

function setBusy(busy) {
  state.busy = busy;
  el.runBtn.disabled = busy;
  el.submitBtn.disabled = busy;
  el.solutionBtn.disabled = busy;
}

function slugFromHash() {
  const match = /^#\/lesson\/(.+)$/.exec(location.hash);
  return match ? decodeURIComponent(match[1]) : null;
}

function completionCount() {
  return state.lessons.filter((lesson) => store.completed[lesson.slug]).length;
}

// ---------------------------------------------------------------- boot

init();

async function init() {
  bindEvents();
  applyEditorSettings();
  renderMarkdownFallback();

  let index;
  try {
    const response = await fetch('/content/index.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    index = await response.json();
  } catch (error) {
    el.lessonTitle.textContent = 'The lessons could not be loaded';
    el.lessonBody.innerHTML =
      '<p>The lesson index is missing. Run <code>npm run build</code> and reload: the build writes ' +
      '<code>dist/content/index.json</code> from the markdown files in <code>content/lessons/</code>.</p>';
    return;
  }

  state.course = index.course;
  state.lessons = index.lessons;
  if (!state.lessons.length) {
    el.lessonTitle.textContent = 'No lessons yet';
    el.lessonBody.innerHTML =
      '<p>Add a markdown file to <code>content/lessons/</code> and run <code>npm run build</code>. ' +
      'The README explains the front matter.</p>';
    return;
  }

  renderDrawerMeta();
  const slug = slugFromHash();
  await openLesson(slug && state.lessons.some((l) => l.slug === slug) ? slug : state.lessons[0].slug, {
    updateHash: !slug,
  });
}

// ---------------------------------------------------------------- lessons

async function openLesson(slug, { updateHash = true } = {}) {
  const position = state.lessons.findIndex((lesson) => lesson.slug === slug);
  state.current = position < 0 ? 0 : position;
  const entry = state.lessons[state.current];

  let raw;
  try {
    const response = await fetch('/content/lessons/' + entry.file, { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    raw = await response.text();
  } catch (error) {
    el.lessonTitle.textContent = 'This lesson could not be loaded';
    el.lessonBody.innerHTML = '<p>The file <code>' + escapeHtml(entry.file) + '</code> is missing from the build.</p>';
    return;
  }

  const parsed = parseLessonFile(raw);
  state.lesson = { ...parsed.data, body: parsed.body, slug: entry.slug, file: entry.file, number: entry.number };
  state.solutionOpen = false;

  if (updateHash) history.replaceState(null, '', '#/lesson/' + encodeURIComponent(entry.slug));
  document.title = state.lesson.title + ' · ' + state.course.title;

  renderLesson();
  renderDrawerList();
  renderProgress();
}

function renderLesson() {
  const lesson = state.lesson;

  el.crumb.textContent = 'Lesson ' + lesson.number + ' of ' + state.lessons.length;
  el.lessonTitle.textContent = lesson.title || 'Untitled lesson';

  const heroLine = lesson.hero && lesson.hero.line;
  const heroImage = lesson.hero && lesson.hero.image;
  if (heroLine || heroImage) {
    el.hero.hidden = false;
    el.heroLine.textContent = heroLine || '';
    el.heroArt.innerHTML = heroImage
      ? '<img src="' + escapeHtml(heroImage) + '" alt="' + escapeHtml((lesson.hero && lesson.hero.alt) || '') + '">'
      : badgeMarkup(lesson);
  } else {
    el.hero.hidden = true;
  }

  el.lessonBody.innerHTML = renderMarkdown(lesson.body || '');

  const draft = store.drafts[lesson.slug];
  el.editor.value = typeof draft === 'string' ? draft : lesson.starter || '';
  syncEditor();

  el.lessonScroll.scrollTop = 0;
  el.submitLabel.textContent = store.submitted[lesson.slug] ? 'Resubmit' : 'Submit';
  el.bookmarkBtn.classList.toggle('on', Boolean(store.bookmarks[lesson.slug]));
  el.bookmarkBtn.setAttribute('aria-pressed', String(Boolean(store.bookmarks[lesson.slug])));

  el.nextBtn.disabled = state.current >= state.lessons.length - 1;
  el.nextBtn.title = el.nextBtn.disabled ? 'This is the last lesson' : 'Next lesson';

  setStatus('', '');
  if (state.workerReady) {
    showHint('Press Run to execute your code. Submit checks it against this lesson.');
  } else {
    showHint('Python starts the first time you press Run. It takes a few seconds.');
  }
}

function badgeMarkup(lesson) {
  return (
    '<div class="hero-badge" aria-hidden="true"><span class="hero-badge-num">' +
    escapeHtml(String(lesson.number).padStart(2, '0')) +
    '</span><span class="hero-badge-tag">' +
    escapeHtml((state.course && state.course.short) || 'LESSON') +
    '</span></div>'
  );
}

function renderMarkdown(markdown) {
  const withChips = markdown.replace(/\[\[([^\]|]+?)(?:\|([a-z]+))?\]\]/g, (_, label, tone) => {
    const cls = 'kbd' + (tone ? ' ' + tone : '');
    return '<span class="' + cls + '">' + escapeHtml(label) + '</span>';
  });
  if (window.marked) {
    return window.marked.parse(withChips, { gfm: true, breaks: false });
  }
  return '<pre>' + escapeHtml(withChips) + '</pre>';
}

function renderMarkdownFallback() {
  if (!window.marked) {
    const script = document.createElement('script');
    script.src = '/vendor/marked.min.js';
    script.onload = () => {
      if (state.lesson) renderLesson();
    };
    document.head.appendChild(script);
  }
}

// ---------------------------------------------------------------- editor

function syncEditor() {
  const code = el.editor.value;
  el.highlight.innerHTML = highlightPython(code) + '\n';
  const lines = code.split('\n').length;
  let gutter = '';
  for (let n = 1; n <= lines; n++) gutter += n + '\n';
  el.gutter.textContent = gutter;
  syncScroll();
}

function syncScroll() {
  el.highlight.scrollTop = el.editor.scrollTop;
  el.highlight.scrollLeft = el.editor.scrollLeft;
  el.gutter.scrollTop = el.editor.scrollTop;
}

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!state.lesson) return;
    store.drafts[state.lesson.slug] = el.editor.value;
    saveStore();
  }, 400);
}

function applyEditorSettings() {
  const font = Number(store.font) || 15;
  const tab = Number(store.tab) || 4;
  document.documentElement.style.setProperty('--code-size', font + 'px');
  document.documentElement.style.setProperty('--tab', tab);
  el.fontValue.textContent = font;
  el.tabValue.textContent = tab;
}

function insertTab(event) {
  const { selectionStart, selectionEnd, value } = el.editor;
  const width = Number(store.tab) || 4;

  if (event.shiftKey) {
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const line = value.slice(lineStart, selectionStart);
    const trimmed = line.replace(new RegExp('^ {1,' + width + '}'), '');
    const removed = line.length - trimmed.length;
    if (!removed) return false;
    el.editor.value = value.slice(0, lineStart) + trimmed + value.slice(selectionStart);
    el.editor.selectionStart = el.editor.selectionEnd = selectionStart - removed;
  } else {
    const column = selectionStart - (value.lastIndexOf('\n', selectionStart - 1) + 1);
    const spaces = ' '.repeat(width - (column % width));
    el.editor.value = value.slice(0, selectionStart) + spaces + value.slice(selectionEnd);
    el.editor.selectionStart = el.editor.selectionEnd = selectionStart + spaces.length;
  }
  syncEditor();
  scheduleSave();
  return true;
}

// ---------------------------------------------------------------- python

function ensureWorker() {
  if (state.worker) return;
  state.worker = new Worker('/js/pyworker.js');
  state.worker.onmessage = onWorkerMessage;
  state.worker.onerror = () => {
    setStatus('fail', 'python failed');
    appendOutput('Python could not start in this browser. Reload the page and try again.\n', 'out-err');
    state.worker = null;
    state.workerReady = false;
    setBusy(false);
  };
  setStatus('wait', 'starting python');
  showHint('Starting Python. The first run downloads about 10 MB.');
  state.worker.postMessage({ type: 'boot' });
}

function onWorkerMessage(event) {
  const message = event.data || {};
  if (message.type === 'ready') {
    state.workerReady = true;
    setStatus('', '');
    showHint('Python ' + (message.version || '') + ' is ready. Press Run.');
    return;
  }
  if (message.type === 'fatal') {
    state.workerReady = false;
    setStatus('fail', 'python failed');
    appendOutput(message.message + '\n', 'out-err');
    setBusy(false);
    return;
  }
  if (message.type === 'result') {
    const resolve = state.pending.get(message.id);
    if (!resolve) return;
    state.pending.delete(message.id);
    clearTimeout(state.timer);
    resolve(message);
  }
}

function execInWorker(payload, timeout) {
  return new Promise((resolve) => {
    const id = ++state.sequence;
    state.pending.set(id, resolve);
    state.worker.postMessage({ type: 'exec', id, ...payload });
    state.timer = setTimeout(() => {
      state.pending.delete(id);
      restartWorker();
      resolve({
        timedOut: true,
        stdout: '',
        error:
          'Stopped after ' + Math.round(timeout / 1000) + ' seconds. Code that never finishes looks exactly like this. Python has been restarted.',
        checks: [],
      });
    }, timeout);
  });
}

function restartWorker() {
  if (state.worker) state.worker.terminate();
  state.worker = null;
  state.workerReady = false;
}

async function runLesson(mode) {
  if (state.busy) return;
  const lesson = state.lesson;
  if (!lesson) return;

  const code = el.editor.value;
  if (!code.trim()) {
    setStatus('fail', 'nothing to run');
    showHint('The editor is empty. Write some code, or press the reset arrow to restore the starter code.');
    return;
  }

  const checks = mode === 'submit' ? normalizeChecks(lesson.checks) : [];
  if (mode === 'submit' && !checks.length) {
    setStatus('fail', 'no checks');
    showHint(
      'This lesson has no checks in its front matter, so there is nothing to grade. Press Run instead, ' +
        'or add a <code>checks:</code> list to the lesson file.'
    );
    return;
  }

  setBusy(true);
  setStatus('run', mode === 'submit' ? 'checking' : 'running');
  showHint(mode === 'submit' ? 'Running your code, then the lesson checks.' : 'Running…');
  ensureWorker();

  // wait for a booting worker
  const started = Date.now();
  while (!state.workerReady) {
    if (Date.now() - started > 60000) {
      setBusy(false);
      setStatus('fail', 'python did not start');
      showHint('Python did not start within a minute. Check your connection and reload.');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (!state.worker) ensureWorker();
  }

  const result = await execInWorker(
    { code, stdin: normalizeStdin(lesson.stdin), checks, mode },
    mode === 'submit' ? SUBMIT_TIMEOUT : RUN_TIMEOUT
  );

  setBusy(false);
  renderResult(result, mode);
}

function normalizeChecks(checks) {
  if (!Array.isArray(checks)) return [];
  return checks
    .filter((check) => check && typeof check === 'object')
    .map((check, index) => ({
      name: check.name || 'Check ' + (index + 1),
      kind: check.kind || 'python',
      value: check.value === undefined || check.value === null ? '' : String(check.value),
      code: check.code || '',
    }));
}

function normalizeStdin(stdin) {
  if (!stdin) return [];
  if (Array.isArray(stdin)) return stdin.map((line) => String(line));
  return String(stdin)
    .split('\n')
    .map((line) => line.replace(/\r$/, ''));
}

function renderResult(result, mode) {
  const chunks = [];

  if (mode === 'submit' && result.checks && result.checks.length) {
    const passed = result.checks.filter((check) => check.pass).length;
    const allPass = passed === result.checks.length && !result.error;

    for (const check of result.checks) {
      chunks.push(
        '<span class="out-check ' +
          (check.pass ? 'pass' : 'fail') +
          '"><span class="mark">' +
          (check.pass ? '✓' : '✗') +
          ' ' +
          escapeHtml(check.name) +
          '</span>' +
          (check.message
            ? '\n<span class="detail">' + escapeHtml(indent(check.message)) + '</span>'
            : '') +
          '</span>'
      );
    }
    chunks.push('');
    chunks.push(passed + ' of ' + result.checks.length + ' checks passed.');

    setStatus(allPass ? 'pass' : 'fail', allPass ? 'passed' : 'not yet');

    if (allPass) {
      store.completed[state.lesson.slug] = true;
      store.submitted[state.lesson.slug] = true;
      saveStore();
      el.submitLabel.textContent = 'Resubmit';
      renderProgress();
      renderDrawerList();
      toast('Lesson passed');
    } else {
      store.submitted[state.lesson.slug] = true;
      saveStore();
      el.submitLabel.textContent = 'Resubmit';
    }
  } else {
    setStatus(result.error ? 'fail' : 'pass', result.error ? 'error' : 'ran');
  }

  if (result.stdout) chunks.push(result.stdout.replace(/\s+$/, ''));
  if (result.error) chunks.push('<span class="out-err">' + escapeHtml(result.error) + '</span>');

  if (!chunks.length) chunks.push('<span class="out-dim">No output. The code ran without printing anything.</span>');

  el.outputBody.innerHTML = chunks.join('\n');
  el.outputBody.scrollTop = 0;
}

const indent = (text) =>
  String(text)
    .split('\n')
    .map((line) => '    ' + line)
    .join('\n');

function showHint(html) {
  setStatus('', '');
  el.outputBody.innerHTML = '<span class="out-dim">' + html + '</span>';
}

function appendOutput(text, cls) {
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = text;
  el.outputBody.appendChild(span);
}

function showSolution() {
  const lesson = state.lesson;
  if (!lesson) return;
  if (state.solutionOpen) {
    state.solutionOpen = false;
    showHint('Press Run to execute your code. Submit checks it against this lesson.');
    return;
  }
  if (!lesson.solution) {
    setStatus('fail', 'no solution');
    showHint('This lesson has no <code>solution:</code> in its front matter.');
    return;
  }
  state.solutionOpen = true;
  setStatus('wait', 'solution');
  el.outputBody.innerHTML =
    '<span class="out-dim">Solution for this lesson. Nothing was changed in your editor.</span>\n\n' +
    escapeHtml(lesson.solution.trimEnd()) +
    '\n\n<span class="out-dim">Press Solution again to close it.</span>';
}

// ---------------------------------------------------------------- chrome

function renderProgress() {
  const total = state.lessons.length || 1;
  const done = completionCount();
  const percent = Math.round((done / total) * 100);
  el.progressFill.style.width = percent + '%';
  el.progress.setAttribute('aria-valuenow', String(percent));
  el.drawerDone.textContent = String(done);
  el.drawerTotal.textContent = String(total);
}

function renderDrawerMeta() {
  el.drawerCourse.textContent = state.course.title;
  el.drawerSub.textContent = state.course.description || '';
}

function renderDrawerList() {
  el.drawerList.innerHTML = '';
  state.lessons.forEach((lesson, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className =
      'drawer-item' +
      (index === state.current ? ' current' : '') +
      (store.completed[lesson.slug] ? ' done' : '');
    button.innerHTML =
      '<span class="drawer-num">' +
      (store.completed[lesson.slug] ? '✓' : String(lesson.number)) +
      '</span><span class="drawer-title">' +
      escapeHtml(lesson.title) +
      '</span>';
    button.addEventListener('click', () => {
      closeDrawer();
      openLesson(lesson.slug);
    });
    item.appendChild(button);
    el.drawerList.appendChild(item);
  });
}

function openDrawer() {
  renderDrawerList();
  el.drawer.hidden = false;
  el.drawerScrim.hidden = false;
}

function closeDrawer() {
  el.drawer.hidden = true;
  el.drawerScrim.hidden = true;
}

function setLayout(layout) {
  const classes = ['layout-lesson', 'layout-code'];
  el.app.classList.remove(...classes);
  if (layout === 'lesson') el.app.classList.add('layout-lesson');
  if (layout === 'code') el.app.classList.add('layout-code');
  el.layoutBtn.classList.toggle('on', layout !== 'split');
  el.layoutBtn.title =
    layout === 'split' ? 'Show only the lesson' : layout === 'lesson' ? 'Show only the code' : 'Show both again';
  state.layout = layout;
}

// ---------------------------------------------------------------- events

function bindEvents() {
  el.editor.addEventListener('input', () => {
    syncEditor();
    scheduleSave();
  });
  el.editor.addEventListener('scroll', syncScroll);
  el.editor.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      if (insertTab(event)) event.preventDefault();
      return;
    }
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key === 'Enter') {
      event.preventDefault();
      runLesson(event.shiftKey ? 'submit' : 'run');
    }
  });

  el.runBtn.addEventListener('click', () => runLesson('run'));
  el.submitBtn.addEventListener('click', () => runLesson('submit'));
  el.solutionBtn.addEventListener('click', showSolution);

  el.revertBtn.addEventListener('click', () => {
    if (!state.lesson) return;
    el.editor.value = state.lesson.starter || '';
    syncEditor();
    store.drafts[state.lesson.slug] = el.editor.value;
    saveStore();
    toast('Starter code restored');
  });

  el.clearOutBtn.addEventListener('click', () => {
    state.solutionOpen = false;
    showHint('Press Run to execute your code. Submit checks it against this lesson.');
  });

  el.nextBtn.addEventListener('click', () => {
    if (state.current >= state.lessons.length - 1) return;
    openLesson(state.lessons[state.current + 1].slug);
  });

  el.bookmarkBtn.addEventListener('click', () => {
    if (!state.lesson) return;
    const slug = state.lesson.slug;
    if (store.bookmarks[slug]) delete store.bookmarks[slug];
    else store.bookmarks[slug] = true;
    saveStore();
    el.bookmarkBtn.classList.toggle('on', Boolean(store.bookmarks[slug]));
    toast(store.bookmarks[slug] ? 'Bookmarked' : 'Bookmark removed');
  });

  el.shareBtn.addEventListener('click', async () => {
    if (!state.lesson) return;
    const url = location.origin + location.pathname + '#/lesson/' + encodeURIComponent(state.lesson.slug);
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch {
      history.replaceState(null, '', '#/lesson/' + encodeURIComponent(state.lesson.slug));
      toast('Link is in the address bar');
    }
  });

  el.layoutBtn.addEventListener('click', () => {
    setLayout(state.layout === 'split' ? 'lesson' : state.layout === 'lesson' ? 'code' : 'split');
  });

  el.resetBtn.addEventListener('click', () => {
    if (!state.lesson) return;
    const slug = state.lesson.slug;
    delete store.drafts[slug];
    delete store.completed[slug];
    delete store.submitted[slug];
    saveStore();
    openLesson(slug, { updateHash: false });
    renderProgress();
    toast('Lesson reset');
  });

  el.focusBtn.addEventListener('click', () => {
    setLayout(state.layout === 'lesson' ? 'split' : 'lesson');
  });

  el.menuBtn.addEventListener('click', openDrawer);
  el.drawerScrim.addEventListener('click', closeDrawer);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeDrawer();
      if (!el.gearMenu.hidden) el.gearMenu.hidden = true;
      return;
    }
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key === 'Enter' && document.activeElement !== el.editor) {
      event.preventDefault();
      runLesson(event.shiftKey ? 'submit' : 'run');
    }
  });

  el.gearBtn.addEventListener('click', () => {
    el.gearMenu.hidden = !el.gearMenu.hidden;
  });

  el.gearMenu.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.font) {
      store.font = Math.min(22, Math.max(12, (Number(store.font) || 15) + Number(button.dataset.font)));
      saveStore();
      applyEditorSettings();
      syncEditor();
    }
    if (button.dataset.tab) {
      store.tab = Math.min(8, Math.max(2, (Number(store.tab) || 4) + Number(button.dataset.tab)));
      saveStore();
      applyEditorSettings();
    }
  });

  window.addEventListener('hashchange', () => {
    const slug = slugFromHash();
    if (slug && state.lesson && slug === state.lesson.slug) return;
    if (slug) openLesson(slug, { updateHash: false });
  });
}

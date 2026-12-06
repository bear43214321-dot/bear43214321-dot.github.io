const STORAGE_KEY = 'daily-inspiration-box-v3';
const KEYWORD_LIBRARY_URL = './creative_keyword_library_v1.json';
const KEYWORD_LIBRARY = await fetch(KEYWORD_LIBRARY_URL).then((response) => {
  if (!response.ok) throw new Error(`关键词库加载失败：${response.status}`);
  return response.json();
});
const CATEGORY_BY_ID = new Map(KEYWORD_LIBRARY.categories.map((category) => [category.id, category]));
const DRAW_SLOTS = KEYWORD_LIBRARY.selection.slots;

const PLAY_MODES = [
  {
    id: 'free',
    icon: '✦',
    name: '自由创作',
    short: '不设边界',
    description: '根据三个关键词自由发挥，写故事、随笔、对话、诗歌，形式不限。',
    accent: 'coral',
  },
  {
    id: 'scene',
    icon: '▣',
    name: '故事场景',
    short: '把画面写出来',
    description: '从关键词出发，进入一个具体的故事情境，写下完整故事或其中一个片段。',
    accent: 'blue',
  },
  {
    id: 'monologue',
    icon: '◌',
    name: '人物独白',
    short: '听见心里的话',
    description: '以第一人称写出人物此刻的内心独白，放进真正的想法、欲望或秘密。',
    accent: 'yellow',
  },
  {
    id: 'emotion',
    icon: '≈',
    name: '情绪片段',
    short: '让情绪发生',
    description: '用动作、对话和感官细节呈现情绪，不要直接解释它。',
    accent: 'green',
  },
];

const PROMPT_TEMPLATES = {
  scene: [
    ({ a, b, c }) => `一个和“${a}”有关的人，在“${b}”发生时发现了与“${c}”有关的线索。那一刻，某个原本不会发生的决定被迫提前。请围绕这个情境写一个具体场景，让人物通过行动把故事推向下一步。`,
    ({ a, b, c }) => `当“${b}”出现时，${a}遇见了一个只说了一句话的人。那句话和“${c}”有关。请写下这次相遇的片段，尽量让重要的信息藏在细节里。`,
    ({ a, b, c }) => `如果${a}必须在“${b}”之后完成一件和“${c}”有关的事，会发生什么？请写一个有明确画面和转折的故事片段。`,
  ],
  monologue: [
    ({ a, b, c }) => `人物设定：${a}独自面对${b}，手边只有一样和“${c}”有关的东西。请以人物第一人称写一段独白，写出人物真正想做的事，以及一直没有说出口的那句话。`,
    ({ a, b, c }) => `人物设定：${a}在${b}等待一个结果，而“${c}”让这场等待变得无法逃避。请以第一人称写下此刻的内心独白，可以让人物自我辩解，也可以让秘密露出一点边角。`,
    ({ a, b, c }) => `人物设定：${a}终于决定对某人说出真相，但“${c}”让人物在最后一刻停了下来。请以第一人称写一段独白，让读者听见人物想说与不敢说的两种声音。`,
  ],
  emotion: [
    ({ a, b, c }) => `情绪：${c}。${a}与另一个人在带着${b}的场景里意外相遇。`,
    ({ a, b, c }) => `情绪状态：某件和“${c}”有关的事在${b}出现，${a}也在场。`,
    ({ a, b, c }) => `情绪状态：一种和“${c}”有关的情绪，在${a}身上慢慢出现；场景里有${b}。`,
  ],
};

const app = document.querySelector('#app');
const state = {
  view: 'home',
  selectedWorkId: null,
  data: loadData(),
};

function localDate() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

function id() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadData() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const data = {
      daily: parsed.daily || { date: localDate(), draws: 0, combinations: [] },
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      selectedTaskId: parsed.selectedTaskId || null,
      works: Array.isArray(parsed.works) ? parsed.works : [],
    };
    if (data.daily.date !== localDate()) {
      data.daily = { date: localDate(), draws: 0, combinations: [] };
      data.tasks = [];
      data.selectedTaskId = null;
    }
    if (!Array.isArray(data.daily.combinations)) data.daily.combinations = [];
    return data;
  } catch {
    return { daily: { date: localDate(), draws: 0, combinations: [] }, tasks: [], selectedTaskId: null, works: [] };
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
}

function resetDailyIfNeeded() {
  if (state.data.daily.date !== localDate()) {
    state.data.daily = { date: localDate(), draws: 0, combinations: [] };
    state.data.tasks = [];
    state.data.selectedTaskId = null;
    persist();
  }
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function drawKeywords() {
  const categoryIds = DRAW_SLOTS.map((slot) => pick(slot.categories));
  if (new Set(categoryIds).size !== 3) throw new Error('关键词库抽取位置必须对应三个不同类别');
  return categoryIds.map((categoryId) => {
    const category = CATEGORY_BY_ID.get(categoryId);
    if (!category) throw new Error(`关键词库缺少类别：${categoryId}`);
    const entry = pick(category.words);
    return {
      categoryId,
      category: category.name,
      text: entry.word,
      tags: [...entry.tags],
    };
  });
}

function combinationKey(keywords) {
  return keywords.map((keyword) => `${keyword.categoryId}:${keyword.text}`).join('|');
}

function drawFreshKeywords() {
  const usedCombinations = state.data.daily.combinations;
  let keywords = drawKeywords();
  let attempts = 0;
  while (usedCombinations.includes(combinationKey(keywords)) && attempts < 30) {
    keywords = drawKeywords();
    attempts += 1;
  }
  return keywords;
}

function selectedTask() {
  return state.data.tasks.find((task) => task.id === state.data.selectedTaskId) || null;
}

function buildPrompt(playId, keywords) {
  if (playId === 'free') return '';
  const template = pick(PROMPT_TEMPLATES[playId]);
  return template({ a: keywords[0].text, b: keywords[1].text, c: keywords[2].text });
}

function formatDate(dateString, withTime = false) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat('zh-CN', withTime ? { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}

function modeById(modeId) {
  return PLAY_MODES.find((mode) => mode.id === modeId) || null;
}

function keywordChips(keywords) {
  return keywords.map((keyword, index) => `<div class="keyword-chip keyword-${index + 1}"><span>${escapeHtml(keyword.category)}</span><strong>${escapeHtml(keyword.text)}</strong></div>`).join('');
}

function candidateCard(task, index) {
  const selected = task.id === state.data.selectedTaskId;
  return `<article class="candidate-card ${selected ? 'selected' : ''}"><div class="candidate-head"><div><span>候选组 ${index + 1}</span><small>${selected ? '已选择' : '可选择'}</small></div><button class="small-button" data-action="select-task" data-task-id="${task.id}">${selected ? '开始创作' : '选择这组'} <b>→</b></button></div><div class="candidate-keywords">${keywordChips(task.keywords)}</div></article>`;
}

function layout(content) {
  resetDailyIfNeeded();
  const remaining = Math.max(0, 3 - state.data.daily.draws);
  return `
    <div class="app-shell">
      <header class="topbar">
        <button class="brand" data-action="go-home" aria-label="回到首页">
          <span class="brand-mark">✳</span>
          <span><b>每日灵感</b><small>盲盒</small></span>
        </button>
        <nav class="nav-tabs" aria-label="主导航">
          <button class="nav-tab ${state.view === 'home' || state.view === 'play' ? 'active' : ''}" data-action="go-home">今日抽取</button>
          <button class="nav-tab ${state.view === 'archives' ? 'active' : ''}" data-action="go-archives">作品档案 <em>${state.data.works.length}</em></button>
        </nav>
        <div class="remaining"><span class="dot"></span> 今日还可抽 <b>${remaining}</b> 次</div>
      </header>
      <main>${content}</main>
      <footer class="footer-note">灵感不必等准备好 · 每天给自己一个小小的开始</footer>
    </div>`;
}

function renderHome() {
  const { tasks, daily } = state.data;
  const remaining = Math.max(0, 3 - daily.draws);
  const drawLabel = daily.draws > 0 ? '重新抽取' : '抽取三个关键词';
  if (tasks.length) {
    return layout(`
      <section class="page home-page">
        <div class="eyebrow">今天的候选灵感</div>
        <div class="hero-row">
          <div>
            <h1>选一组，<br><span>开始写。</span></h1>
            <p class="hero-copy">今天可以抽取三组关键词，只完成你最想写的一组。</p>
          </div>
          <div class="pending-stamp">PICK ONE<br><small>选一组</small></div>
        </div>
        <div class="draw-panel candidate-panel">
          <div class="box-top"><span>DAILY INSPIRATION</span><span>${daily.draws}/3 已抽取</span></div>
          <div class="candidate-list">${tasks.map(candidateCard).join('')}</div>
          <button class="primary-button draw-button" data-action="draw" ${remaining === 0 ? 'disabled' : ''}>${remaining === 0 ? '三组已抽完' : drawLabel} <span>${remaining === 0 ? '✓' : '✦'}</span></button>
          <p class="draw-hint">抽取三组后，选择一组完成即可。</p>
        </div>
      </section>`);
  }

  return layout(`
    <section class="page home-page">
      <div class="eyebrow">你的每日创作小盲盒</div>
      <div class="hero-row">
        <div>
          <h1>今天，写点<br><span>没想过的。</span></h1>
          <p class="hero-copy">三个词，一小段文字。让随机性替你打开创作的第一扇门。</p>
        </div>
        <div class="scribble" aria-hidden="true"><span>open<br>the box</span><i>↗</i></div>
      </div>
      <div class="draw-panel">
        <div class="box-top"><span>DAILY INSPIRATION</span><span>${daily.draws}/3 已抽取</span></div>
        <div class="empty-box"><span class="box-star">✦</span><strong>准备好接住今天的灵感了吗？</strong><small>每次抽取会得到一组独立关键词</small></div>
        <button class="primary-button draw-button" data-action="draw" ${remaining === 0 ? 'disabled' : ''}>${remaining === 0 ? '今天的盲盒已开完' : drawLabel} <span>${remaining === 0 ? '✓' : '✦'}</span></button>
      </div>
      <div class="rule-strip"><span>01</span><p>每天最多抽取三组</p><span>02</span><p>三组里选一组完成即可</p><span>03</span><p>所有作品只保存在你的设备里</p></div>
    </section>`);
}

function renderPlay() {
  const task = selectedTask();
  if (!task) return renderHome();
  const selectedMode = modeById(task.playId);
  return layout(`
    <section class="page play-page">
      <div class="page-heading compact-heading">
        <div><div class="eyebrow">第二步 · 选择你的入口</div><h1>让关键词<br><span>换一种说法。</span></h1></div>
        <button class="text-button" data-action="go-home">← 返回首页</button>
      </div>
      <div class="keyword-board play-keywords">${keywordChips(task.keywords)}</div>
      <div class="mode-layout">
        <div class="mode-list">
          <div class="section-label">选择一种创作玩法</div>
          ${PLAY_MODES.map((mode) => `<button class="mode-card ${mode.accent} ${task.playId === mode.id ? 'selected' : ''}" data-action="select-mode" data-mode="${mode.id}"><span class="mode-icon">${mode.icon}</span><span class="mode-info"><strong>${mode.name}</strong><small>${mode.description}</small></span><span class="mode-arrow">${task.playId === mode.id ? '✓' : '↗'}</span></button>`).join('')}
        </div>
        <div class="prompt-column">
          ${selectedMode ? `<div class="prompt-card ${selectedMode.accent}"><div class="prompt-label">${selectedMode.icon} ${selectedMode.name} · 创作提示</div>${task.prompt ? `<p>${escapeHtml(task.prompt)}</p>` : `<p class="free-prompt">不设额外限制。把这三个词放在一起，写成任何你想写的东西。</p>`}</div>
          <div class="writing-card"><div><span class="writing-kicker">最后一步 · 保存作品</span><h2>写完后，把它留在这里。</h2><p>可以直接粘贴你在外部编辑器完成的文字。</p></div><form id="save-form"><label>作品标题<input id="work-title" name="title" placeholder="给这段文字一个名字" required></label><label>作品正文<textarea id="work-body" name="body" rows="9" placeholder="把你的文字粘贴到这里……" required></textarea></label><button class="primary-button" type="submit">保存这篇作品 <span>→</span></button></form></div>` : `<div class="select-prompt"><span>✦</span><h2>先选一种玩法</h2><p>选中后，这里会出现专属提示。<br>同一组关键词也可以换一种方式继续写。</p></div>`}
        </div>
      </div>
    </section>`);
}

function renderArchives() {
  const works = state.data.works;
  const selected = works.find((work) => work.id === state.selectedWorkId) || works[0];
  if (selected && !state.selectedWorkId) state.selectedWorkId = selected.id;
  return layout(`
    <section class="page archives-page">
      <div class="page-heading"><div><div class="eyebrow">你的创作痕迹</div><h1>作品<br><span>档案。</span></h1></div><div class="archive-count"><strong>${works.length}</strong><span>篇已保存</span></div></div>
      ${works.length ? `<div class="archive-layout"><aside class="work-list"><div class="section-label">按时间倒序</div>${works.map((work) => `<button class="work-list-item ${selected?.id === work.id ? 'selected' : ''}" data-action="open-work" data-work-id="${work.id}"><span class="work-date">${formatDate(work.createdAt)}</span><strong>${escapeHtml(work.title)}</strong><small>${escapeHtml(work.keywords.map((item) => item.text).join(' · '))}</small></button>`).join('')}</aside><article class="work-detail">${renderWorkDetail(selected)}</article></div>` : `<div class="empty-archive"><span>◎</span><h2>还没有作品档案</h2><p>每一次抽取，都是一页空白的开始。<br>写完第一篇，它就会出现在这里。</p><button class="primary-button" data-action="go-home">去抽取第一组关键词 <span>→</span></button></div>`}
    </section>`);
}

function renderWorkDetail(work) {
  if (!work) return '';
  const mode = modeById(work.playId);
  return `<div class="detail-top"><div><span class="detail-date">${formatDate(work.createdAt, true)}</span><h2>${escapeHtml(work.title)}</h2></div><button class="icon-button" data-action="delete-work" data-work-id="${work.id}" title="删除这篇作品">⌫</button></div><div class="detail-meta"><span class="mode-pill ${mode?.accent || 'coral'}">${mode?.icon || '✦'} ${mode?.name || '自由创作'}</span>${work.keywords.map((keyword) => `<span class="mini-keyword">${escapeHtml(keyword.text)}</span>`).join('')}</div>${work.prompt ? `<div class="saved-prompt"><span>当时的创作提示</span><p>${escapeHtml(work.prompt)}</p></div>` : ''}<div class="saved-body">${escapeHtml(work.body).replaceAll('\n', '<br>')}</div>`;
}

function render() {
  if (state.view === 'play') app.innerHTML = renderPlay();
  else if (state.view === 'archives') app.innerHTML = renderArchives();
  else app.innerHTML = renderHome();
}

function handleDraw() {
  resetDailyIfNeeded();
  if (state.data.daily.draws >= 3) return;
  const keywords = drawFreshKeywords();
  state.data.daily.draws += 1;
  state.data.daily.combinations.push(combinationKey(keywords));
  state.data.tasks.push({ id: id(), createdAt: new Date().toISOString(), keywords, playId: null, prompt: '' });
  persist();
  state.view = 'home';
  render();
}

function chooseMode(modeId) {
  const task = selectedTask();
  if (!task) return;
  task.playId = modeId;
  task.prompt = buildPrompt(modeId, task.keywords);
  persist();
  render();
}

function saveWork(form) {
  const task = selectedTask();
  if (!task || !task.playId) return;
  const formData = new FormData(form);
  const title = String(formData.get('title') || '').trim();
  const body = String(formData.get('body') || '').trim();
  if (!title || !body) return;
  state.data.works.unshift({ id: id(), createdAt: new Date().toISOString(), title, body, keywords: task.keywords, playId: task.playId, prompt: task.prompt });
  state.data.tasks = [];
  state.data.selectedTaskId = null;
  persist();
  state.selectedWorkId = state.data.works[0].id;
  state.view = 'archives';
  render();
}

function deleteWork(workId) {
  const work = state.data.works.find((item) => item.id === workId);
  if (!work || !window.confirm(`确定删除《${work.title}》吗？`)) return;
  state.data.works = state.data.works.filter((item) => item.id !== workId);
  state.selectedWorkId = state.data.works[0]?.id || null;
  persist();
  render();
}

app.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'draw') handleDraw();
  if (action === 'select-task') { state.data.selectedTaskId = target.dataset.taskId; state.view = 'play'; persist(); render(); }
  if (action === 'continue-task') { state.view = 'play'; render(); }
  if (action === 'go-home') { state.view = 'home'; render(); }
  if (action === 'go-archives') { state.view = 'archives'; render(); }
  if (action === 'select-mode') chooseMode(target.dataset.mode);
  if (action === 'open-work') { state.selectedWorkId = target.dataset.workId; state.view = 'archives'; render(); }
  if (action === 'delete-work') deleteWork(target.dataset.workId);
});

app.addEventListener('submit', (event) => {
  if (event.target.id === 'save-form') {
    event.preventDefault();
    saveWork(event.target);
  }
});

render();

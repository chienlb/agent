const storageKey = 'trace.studio';

const state = {
  session: loadSession(),
  workspaces: [],
  workspaceId: null,
  conversations: [],
  conversationId: null,
  messages: [],
  provider: '',
  busy: false,
  agents: [],
  usage: null,
  agentId: '',
  agentBusy: false,
  agentModels: {},
  agentPoll: null,
};

const emailInput = document.querySelector('#email');
const passwordInput = document.querySelector('#password');
const notice = document.querySelector('#notice');
const authForm = document.querySelector('#auth');
const bench = document.querySelector('#bench');
const who = document.querySelector('#who');
const workspaceBox = document.querySelector('#workspaces');
const conversationBox = document.querySelector('#conversations');
const thread = document.querySelector('#thread');
const draft = document.querySelector('#draft');
const send = document.querySelector('#send');

document.querySelector('#auth').addEventListener('submit', onAuth);
document.querySelector('#workspace-form').addEventListener('submit', onCreateWorkspace);
document.querySelector('#conversation-form').addEventListener('submit', onCreateConversation);
document.querySelector('#composer').addEventListener('submit', onReply);
document.querySelector('#logout').addEventListener('click', onLogout);
document.querySelector('#tiles').addEventListener('click', onProviderClick);
document.querySelector('#chips').addEventListener('click', onProviderClick);
document.querySelector('#agent-form').addEventListener('submit', onCreateAgent);
document.querySelector('#agent-run-form').addEventListener('submit', onRunAgent);
document.querySelector('#agent-select').addEventListener('change', (event) => {
  state.agentId = event.target.value;
  document.querySelector('#agent-result').hidden = true;
  renderAgents();
  loadAgentRuns().catch(showError);
});
document.querySelector('#agent-refresh').addEventListener('click', () => loadAgentRuns().catch(showError));
document.querySelector('#agent-provider').addEventListener('change', renderAgentModels);
draft.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    document.querySelector('#composer').requestSubmit();
  }
});

boot();

async function boot() {
  render();
  const searchParams = new URLSearchParams(window.location.search);
  const oauthError =
    searchParams.get('github_error') || searchParams.get('google_error');
  if (oauthError) {
    const message = searchParams.get('message') || 'Đăng nhập OAuth thất bại';
    showError(new Error(message));
    window.history.replaceState(null, '', '/studio');
  }
  if (!state.session) {
    return;
  }
  try {
    const me = await api('/auth/me', { auth: true });
    state.session.email = me.email;
    saveSession(state.session);
    await loadWorkspaces();
    await Promise.all([
      loadAgents().catch(showError),
      loadUsage().catch(showError),
    ]);
  } catch (error) {
    state.session = null;
    saveSession(null);
    showError(error);
  }
  render();
}

async function onAuth(event) {
  event.preventDefault();
  const mode = event.submitter?.dataset.mode === 'register' ? 'register' : 'login';
  clearNotice();
  try {
    const data = await api(`/auth/${mode}`, {
      method: 'POST',
      body: {
        email: emailInput.value,
        password: passwordInput.value,
      },
    });
    state.session = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      email: data.user?.email ?? emailInput.value,
    };
    saveSession(state.session);
    passwordInput.value = '';
    await loadWorkspaces();
    await Promise.all([
      loadAgents().catch(showError),
      loadUsage().catch(showError),
    ]);
  } catch (error) {
    showError(error);
  }
  render();
}

async function onLogout() {
  const refreshToken = state.session?.refreshToken;
  state.session = null;
  state.workspaces = [];
  state.workspaceId = null;
  state.conversations = [];
  state.conversationId = null;
  state.messages = [];
  state.agents = [];
  state.usage = null;
  state.agentId = '';
  clearTimeout(state.agentPoll);
  document.querySelector('#agent-result').hidden = true;
  document.querySelector('#agent-runs').replaceChildren();
  saveSession(null);
  render();
  if (!refreshToken) {
    return;
  }
  try {
    await api('/auth/logout', { method: 'POST', body: { refreshToken } });
  } catch {
    clearNotice();
  }
}

async function onCreateWorkspace(event) {
  event.preventDefault();
  const name = document.querySelector('#workspace-name').value;
  clearNotice();
  try {
    const workspace = await api('/workspaces', {
      method: 'POST',
      auth: true,
      body: { name },
    });
    document.querySelector('#workspace-name').value = '';
    state.workspaceId = workspace.id;
    await loadWorkspaces();
  } catch (error) {
    showError(error);
    render();
  }
}

async function loadAgents() {
  state.agentModels = await api('/agents/models', { auth: true });
  renderAgentModels();
  state.agents = await api('/agents', { auth: true });
  if (!state.agents.some((agent) => agent.id === state.agentId)) {
    state.agentId = state.agents[0]?.id ?? '';
  }
  renderAgents();
  await loadAgentRuns();
}

async function onCreateAgent(event) {
  event.preventDefault();
  const button = document.querySelector('#agent-create');
  button.disabled = true;
  clearNotice();
  try {
    const agent = await api('/agents', { method: 'POST', auth: true, body: {
      name: document.querySelector('#agent-name').value.trim(),
      systemPrompt: document.querySelector('#agent-prompt').value.trim(),
      provider: document.querySelector('#agent-provider').value,
      model: document.querySelector('#agent-model').value,
      allowedTools: document.querySelector('#agent-clock').checked ? ['current_time'] : [],
    } });
    state.agents.unshift(agent);
    state.agentId = agent.id;
    event.target.reset();
    renderAgentModels();
    document.querySelector('#agent-result').hidden = true;
    renderAgents();
    await loadAgentRuns();
  } catch (error) { showError(error); }
  finally { button.disabled = false; }
}

function renderAgentModels() {
  const provider = document.querySelector('#agent-provider').value;
  const select = document.querySelector('#agent-model');
  select.replaceChildren();
  for (const model of state.agentModels[provider] ?? []) select.add(new Option(model.id, model.id));
}

async function onRunAgent(event) {
  event.preventDefault();
  const content = document.querySelector('#agent-task').value.trim();
  if (!state.agentId || !content || state.agentBusy) return;
  const agentId = state.agentId;
  state.agentBusy = true;
  clearNotice();
  const result = document.querySelector('#agent-result');
  result.hidden = false;
  result.textContent = 'Agent đang xử lý…';
  renderAgents();
  try {
    await api(`/agents/${agentId}/runs`, { method: 'POST', auth: true, body: { content } });
    if (state.agentId === agentId && state.session) result.textContent = 'Đã bắt đầu. Xem tiến trình trong lịch sử bên dưới.';
  } catch (error) {
    result.hidden = true;
    showError(error);
  } finally {
    state.agentBusy = false;
    renderAgents();
    if (state.session && state.agentId === agentId) await loadAgentRuns().catch(showError);
  }
}

async function loadAgentRuns() {
  clearTimeout(state.agentPoll);
  const agentId = state.agentId;
  const container = document.querySelector('#agent-runs');
  if (!agentId) { container.textContent = 'Chưa có lượt chạy.'; return; }
  try {
    const runs = await api(`/agents/${agentId}/runs`, { auth: true });
    if (state.agentId !== agentId || !state.session) return;
    const open = new Set([...container.querySelectorAll('details[open]')].map((item) => item.dataset.runId));
    container.replaceChildren();
    if (!runs.length) { container.textContent = 'Chưa có lượt chạy.'; return; }
    const labels = { RUNNING: 'Đang chạy', COMPLETED: 'Hoàn thành', FAILED: 'Thất bại', CANCELLED: 'Đã huỷ' };
    for (const run of runs) {
      const item = document.createElement('details');
      item.className = 'agent-run-item';
      item.dataset.runId = run.id;
      item.open = open.has(run.id) || run.status === 'RUNNING';
      const summary = document.createElement('summary');
      summary.textContent = `${labels[run.status] ?? run.status} · ${new Date(run.createdAt).toLocaleString('vi-VN')}`;
      const input = document.createElement('p');
      input.textContent = `Nhiệm vụ: ${run.input}`;
      const output = document.createElement('p');
      output.textContent = run.output ? `Kết quả: ${run.output}` : run.error ? `Lỗi: ${run.error}` : run.status === 'CANCELLED' ? 'Lượt chạy đã bị huỷ.' : 'Đang chờ kết quả.';
      item.append(summary, input, output);
      if (run.steps?.length) {
        const steps = document.createElement('ol');
        for (const step of run.steps) {
          const row = document.createElement('li');
          const name = step.kind === 'MODEL_CALL' ? 'Gọi model' : step.kind === 'TOOL:current_time' ? 'Lấy giờ UTC' : step.kind;
          row.textContent = `${name} · ${labels[step.status] ?? step.status}${step.error ? ` · ${step.error}` : ''}${step.output ? ` · ${step.output}` : ''}`;
          steps.append(row);
        }
        item.append(steps);
      }
      if (run.status === 'RUNNING') {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'text-button';
        cancel.textContent = 'Huỷ lượt chạy';
        cancel.addEventListener('click', async () => {
          cancel.disabled = true;
          try { await api(`/agents/${agentId}/runs/${run.id}/cancel`, { method: 'POST', auth: true }); await loadAgentRuns(); }
          catch (error) { showError(error); cancel.disabled = false; }
        });
        item.append(cancel);
      }
      container.append(item);
    }
    if (runs.some((run) => run.status === 'RUNNING')) state.agentPoll = setTimeout(() => { if (state.session && state.agentId === agentId) loadAgentRuns().catch(showError); }, 2000);
  } catch (error) {
    if (state.agentId === agentId) container.textContent = 'Không tải được lịch sử.';
    throw error;
  }
}

function renderAgents() {
  const select = document.querySelector('#agent-select');
  select.replaceChildren();
  if (!state.agents.length) select.add(new Option('Chưa có agent', ''));
  for (const agent of state.agents) select.add(new Option(agent.name, agent.id));
  select.value = state.agentId;
  select.disabled = state.agentBusy || !state.agents.length;
  const agent = state.agents.find((item) => item.id === state.agentId);
  document.querySelector('#agent-details').textContent = agent ? `${providerLabel[agent.provider] ?? agent.provider} · ${agent.model ?? state.agentModels[agent.provider]?.[0]?.id ?? ''} · ${agent.allowedTools?.includes('current_time') ? 'Có tool giờ UTC · ' : ''}${agent.systemPrompt}` : 'Tạo agent để bắt đầu.';
  const button = document.querySelector('#agent-run-button');
  button.disabled = state.agentBusy || !agent;
  button.textContent = state.agentBusy ? 'Đang chạy…' : 'Chạy thử';
}

async function onCreateConversation(event) {
  event.preventDefault();
  if (!state.workspaceId) {
    showError(new Error('Tạo workspace trước.'));
    return;
  }
  const name = document.querySelector('#conversation-name').value;
  clearNotice();
  try {
    const conversation = await api(
      `/workspaces/${state.workspaceId}/conversations`,
      { method: 'POST', auth: true, body: { name } },
    );
    document.querySelector('#conversation-name').value = '';
    state.conversationId = conversation.id;
    await loadConversations();
  } catch (error) {
    showError(error);
    render();
  }
}

async function onReply(event) {
  event.preventDefault();
  const content = draft.value.trim();
  if (!state.conversationId || content.length === 0 || state.busy) {
    return;
  }
  state.busy = true;
  clearNotice();
  render();
  const body = { content };
  if (state.provider) {
    body.provider = state.provider;
  }
  try {
    await streamReply(
      `/workspaces/${state.workspaceId}/conversations/${state.conversationId}/messages/reply/stream`,
      body,
    );
    draft.value = '';
    await loadMessages();
  } catch (error) {
    showError(error);
    await loadMessages().catch(() => undefined);
  } finally {
    await loadUsage().catch(showError);
    state.busy = false;
    render();
  }
}

async function streamReply(path, body, retried = false) {
  const headers = { 'content-type': 'application/json' };
  if (state.session?.accessToken) {
    headers.authorization = `Bearer ${state.session.accessToken}`;
  }
  const response = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (
    response.status === 401 &&
    !retried &&
    (await refresh())
  ) {
    return streamReply(path, body, true);
  }
  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new Error(json?.message || 'Request failed');
  }
  if (!response.body) {
    throw new Error('Streaming response is unavailable');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let assistant = null;
  let completed = false;

  function handleFrame(frame) {
    let event = 'message';
    const dataLines = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const data = JSON.parse(dataLines.join('\n'));
    if (event === 'start') {
      state.messages.push(data.user);
      render();
    } else if (event === 'provider') {
      assistant = {
        role: 'ASSISTANT',
        content: '',
        provider: data.provider,
        streaming: true,
      };
      state.messages.push(assistant);
      render();
    } else if (event === 'delta' && assistant) {
      assistant.content += data.text;
      render();
      thread.scrollTop = thread.scrollHeight;
    } else if (event === 'error') {
      throw new Error(data.message || 'Language model request failed');
    } else if (event === 'done') {
      completed = true;
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleFrame(frame);
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  if (!completed) {
    throw new Error('Reply stream ended before completion');
  }
}

function onProviderClick(event) {
  const button = event.target.closest('[data-provider]');
  if (!button) {
    return;
  }
  state.provider = button.dataset.provider ?? '';
  render();
}

async function loadWorkspaces() {
  state.workspaces = await api('/workspaces', { auth: true });
  if (!state.workspaces.some((item) => item.id === state.workspaceId)) {
    state.workspaceId = state.workspaces[0]?.id ?? null;
  }
  await loadConversations();
}

async function loadConversations() {
  if (!state.workspaceId) {
    state.conversations = [];
    state.conversationId = null;
    state.messages = [];
    render();
    return;
  }
  state.conversations = await api(
    `/workspaces/${state.workspaceId}/conversations`,
    { auth: true },
  );
  if (!state.conversations.some((item) => item.id === state.conversationId)) {
    state.conversationId = state.conversations[0]?.id ?? null;
  }
  await loadMessages();
}

async function loadMessages() {
  if (!state.workspaceId || !state.conversationId) {
    state.messages = [];
    render();
    return;
  }
  state.messages = await api(
    `/workspaces/${state.workspaceId}/conversations/${state.conversationId}/messages`,
    { auth: true },
  );
  render();
  thread.scrollTop = thread.scrollHeight;
}

async function loadUsage() {
  state.usage = await api('/usage', { auth: true });
  render();
}

async function api(path, options = {}) {
  const headers = {};
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (options.auth && state.session?.accessToken) {
    headers.authorization = `Bearer ${state.session.accessToken}`;
  }
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (response.status === 401 && options.auth && !options.retried && (await refresh())) {
    return api(path, { ...options, retried: true });
  }
  if (response.status === 204) {
    return null;
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(json?.message || 'Request failed');
  }
  return json?.data ?? null;
}

async function refresh() {
  if (!state.session?.refreshToken) {
    return false;
  }
  const response = await fetch('/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: state.session.refreshToken }),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.data?.accessToken) {
    state.session = null;
    saveSession(null);
    return false;
  }
  state.session = {
    ...state.session,
    accessToken: json.data.accessToken,
    refreshToken: json.data.refreshToken ?? state.session.refreshToken,
  };
  saveSession(state.session);
  return true;
}

function render() {
  const signedIn = Boolean(state.session);
  const quotaExhausted = state.usage?.requests.remaining === 0;
  authForm.hidden = signedIn;
  bench.hidden = !signedIn;
  document.querySelector('#agent-panel').hidden = !signedIn;
  who.hidden = !signedIn;
  who.textContent = state.session?.email ?? '';
  send.disabled = state.busy || quotaExhausted;
  send.textContent = state.busy
    ? 'Đang trả lời…'
    : quotaExhausted
      ? 'Hết quota tháng'
      : 'Gửi';
  const usageSummary = document.querySelector('#usage-summary');
  usageSummary.hidden = !signedIn;
  usageSummary.textContent = formatUsageSummary(state.usage);
  renderPicks(workspaceBox, state.workspaces, state.workspaceId, async (id) => {
    state.workspaceId = id;
    state.conversationId = null;
    clearNotice();
    try {
      await loadConversations();
    } catch (error) {
      showError(error);
      render();
    }
  });
  renderPicks(conversationBox, state.conversations, state.conversationId, async (id) => {
    state.conversationId = id;
    clearNotice();
    try {
      await loadMessages();
    } catch (error) {
      showError(error);
      render();
    }
  });
  renderThread();
  renderProviders();
}

function formatUsageSummary(usage) {
  if (!usage) return 'Đang tải usage…';
  const format = (value) => new Intl.NumberFormat('vi-VN').format(value);
  const cost =
    usage.estimatedCostUsd === null
      ? 'chưa có dữ liệu'
      : `$${usage.estimatedCostUsd.toFixed(6)}`;
  return `Tháng này: ${usage.requests.used}/${usage.requests.limit} request · ${format(usage.tokens.total)} tokens · Ước tính ${cost}`;
}

function renderPicks(container, items, selectedId, onPick) {
  container.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'tile-model';
    empty.textContent = 'Chưa có.';
    container.append(empty);
    return;
  }
  for (const item of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `pill pick${item.id === selectedId ? ' is-on' : ''}`;
    button.textContent = item.name;
    button.addEventListener('click', () => {
      onPick(item.id);
    });
    container.append(button);
  }
}

const providerLabel = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  groq: 'Groq',
  you: 'You.com',
};

function renderThread() {
  thread.replaceChildren();
  if (!state.conversationId) {
    thread.append(emptyCard('Chọn hoặc tạo một hội thoại.'));
    return;
  }
  if (state.messages.length === 0) {
    thread.append(emptyCard('Chưa có message. Gửi câu đầu tiên.'));
    return;
  }
  for (const message of state.messages) {
    const item = document.createElement('article');
    item.className = `bubble bubble-${message.role.toLowerCase()}`;
    const label = document.createElement('small');
    label.textContent = providerLabel[message.provider] ?? message.role;
    const body = document.createElement('p');
    body.textContent = message.content;
    item.append(label, body);
    thread.append(item);
  }
}

function emptyCard(text) {
  const card = document.createElement('p');
  card.className = 'empty';
  card.textContent = text;
  return card;
}

function renderProviders() {
  for (const button of document.querySelectorAll('[data-provider]')) {
    button.classList.toggle('is-on', button.dataset.provider === state.provider);
  }
}

function showError(error) {
  notice.hidden = false;
  notice.textContent = error instanceof Error ? error.message : 'Request failed';
}

function clearNotice() {
  notice.hidden = true;
  notice.textContent = '';
}

function loadSession() {
  try {
    if (window.location.hash.startsWith('#accessToken=')) {
      const oauth = new URLSearchParams(window.location.hash.slice(1));
      const accessToken = oauth.get('accessToken');
      const refreshToken = oauth.get('refreshToken');
      if (accessToken && refreshToken) {
        const session = {
          accessToken,
          refreshToken,
          email: oauth.get('email') || '',
          expiresIn: Number(oauth.get('expiresIn') || '0'),
        };
        sessionStorage.setItem(storageKey, JSON.stringify(session));
        window.history.replaceState(null, '', '/studio');
        return session;
      }
    }
    return JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  } catch {
    return null;
  }
}

function saveSession(session) {
  if (!session) {
    sessionStorage.removeItem(storageKey);
    return;
  }
  sessionStorage.setItem(storageKey, JSON.stringify(session));
}

import { api, authApi } from 'aws-blocks';
import { AccountMenuBar, onAuthChange } from '@aws-blocks/blocks/ui';
import { useChat, type ChatMessage } from '@aws-blocks/bb-agent/client';
import { html, render } from 'lit-html';

const root = document.getElementById('app')!;
root.style.cssText = 'display:flex;flex-direction:column;height:100vh;font-family:system-ui,sans-serif;';

const header = document.createElement('header');
header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 16px;border-bottom:1px solid #ddd;';
header.appendChild(Object.assign(document.createElement('h1'), {
  textContent: 'Block Agent Chat',
  style: 'font-size:18px;margin:0;',
}));
header.appendChild(AccountMenuBar(authApi));
root.appendChild(header);

const body = document.createElement('main');
body.style.cssText = 'flex:1;min-height:0;';
root.appendChild(body);

let currentApp: Node | null = null;
async function refresh() {
  const state = await authApi.getAuthState();
  body.replaceChildren();
  currentApp = state.state === 'signedIn' ? renderChatApp() : renderSignedOut();
  body.appendChild(currentApp);
}
onAuthChange(authApi, () => { void refresh(); });
void refresh();

function renderSignedOut(): Node {
  const el = document.createElement('div');
  el.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;color:#888;';
  el.textContent = 'Sign in from the top-right to start chatting.';
  return el;
}

type ChatUI = {
  messages: ChatMessage[];
  loading: boolean;
  conversations: Array<{ conversationId: string; updatedAt?: number }>;
  activeConversationId: string | null;
  input: string;
};

function renderChatApp(): Node {
  const container = document.createElement('div');
  container.style.cssText = 'display:grid;grid-template-columns:260px 1fr;height:100%;';

  const sidebar = document.createElement('aside');
  sidebar.style.cssText = 'border-right:1px solid #ddd;overflow:auto;padding:8px;';
  const main = document.createElement('section');
  main.style.cssText = 'display:flex;flex-direction:column;min-height:0;';
  container.appendChild(sidebar);
  container.appendChild(main);

  const state: ChatUI = {
    messages: [],
    loading: false,
    conversations: [],
    activeConversationId: null,
    input: '',
  };

  const chat = useChat({
    api: {
      sendMessage: (convId, msg, chId) => api.sendMessage(convId, msg, chId),
      createConversation: () => api.createConversation(),
      getConversation: (id) => api.getConversation(id),
      resume: (chId, responses, convId) => api.resume(chId, responses, convId!),
    },
    subscribe: async (channelId, handler) => {
      const channel = await api.getChannel(channelId);
      return channel.subscribe(handler);
    },
    onMessagesChange: (msgs) => { state.messages = msgs; draw(); },
    onLoadingChange: (loading) => { state.loading = loading; draw(); },
    onError: (err) => console.error('Agent error:', err),
  });

  async function refreshConversations() {
    state.conversations = await api.listConversations();
    draw();
  }

  async function openConversation(id: string) {
    state.activeConversationId = id;
    await chat.loadConversation(id);
    draw();
  }

  function startNewConversation() {
    state.activeConversationId = null;
    state.messages = [];
    draw();
  }

  async function submit() {
    const text = state.input.trim();
    if (!text || state.loading) return;
    state.input = '';
    draw();
    await chat.sendMessage(text);
    const convId = chat.getConversationId();
    if (convId && convId !== state.activeConversationId) {
      state.activeConversationId = convId;
    }
    await refreshConversations();
  }

  function draw() {
    render(sidebarTpl(state, { onNew: startNewConversation, onOpen: openConversation }), sidebar);
    render(mainTpl(state, { onInput: (v) => { state.input = v; draw(); }, onSubmit: submit }), main);
  }

  draw();
  void refreshConversations();

  return container;
}

function sidebarTpl(
  state: ChatUI,
  handlers: { onNew: () => void; onOpen: (id: string) => void },
) {
  return html`
    <button
      @click=${handlers.onNew}
      style="width:100%;padding:8px;margin-bottom:8px;cursor:pointer;"
    >+ New chat</button>
    <div style="display:flex;flex-direction:column;gap:4px;">
      ${state.conversations.map((c) => html`
        <button
          @click=${() => handlers.onOpen(c.conversationId)}
          style=${`text-align:left;padding:6px 8px;cursor:pointer;background:${
            c.conversationId === state.activeConversationId ? '#e6f0ff' : 'transparent'
          };border:1px solid #eee;border-radius:4px;`}
          title=${c.conversationId}
        >${c.conversationId.slice(0, 8)}…</button>
      `)}
      ${state.conversations.length === 0
        ? html`<p style="color:#888;font-size:12px;">No conversations yet.</p>`
        : ''}
    </div>
  `;
}

function mainTpl(
  state: ChatUI,
  handlers: { onInput: (v: string) => void; onSubmit: () => void },
) {
  return html`
    <div style="flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px;">
      ${state.messages.map((m) => html`
        <div style=${`align-self:${m.role === 'user' ? 'flex-end' : 'flex-start'};max-width:70%;`}>
          <div style="font-size:11px;color:#888;margin-bottom:2px;">${m.role}</div>
          <div style=${`padding:8px 12px;border-radius:12px;background:${
            m.role === 'user' ? '#0b74ff' : '#f1f1f1'
          };color:${m.role === 'user' ? '#fff' : '#111'};white-space:pre-wrap;`}
          >${m.content}</div>
        </div>
      `)}
      ${state.loading ? html`<div style="color:#888;">…thinking</div>` : ''}
    </div>
    <form
      @submit=${(e: Event) => { e.preventDefault(); handlers.onSubmit(); }}
      style="display:flex;gap:8px;border-top:1px solid #ddd;padding:12px;"
    >
      <input
        .value=${state.input}
        @input=${(e: Event) => handlers.onInput((e.target as HTMLInputElement).value)}
        placeholder="Type a message…"
        style="flex:1;padding:8px;border:1px solid #ccc;border-radius:6px;"
      />
      <button type="submit" ?disabled=${state.loading || !state.input.trim()} style="padding:8px 16px;">Send</button>
    </form>
  `;
}

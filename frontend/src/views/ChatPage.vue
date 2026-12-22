<script setup lang="ts">
import { ref, watch, nextTick, onMounted, type PropType } from 'vue'
import { useRouter } from 'vue-router'
import { useChatStore } from '../stores/chat'
import { API_BASE_URL } from '../assets/scripts/config'

const router = useRouter()
const store = useChatStore()
const input = ref('')
const isFullscreen = ref(false)
const pageRef = ref<HTMLDivElement | null>(null)
const messagesRef = ref<HTMLDivElement | null>(null)

type ChatMessage = { role: string; text: string }

onMounted(() => {
  store.load()
  const draft = localStorage.getItem('chat-draft')
  if (draft) {
    input.value = draft
    localStorage.removeItem('chat-draft')
    setTimeout(() => {
      if (input.value && input.value.trim()) sendMessage()
    }, 250)
  }
  scrollToBottom()
})

async function sendMessage() {
  const text = input.value.trim()
  if (!text) return
  store.addMessage({ role: 'user', text })
  input.value = ''
  store.loading = true
  store.startGenerationSequence()
  try {
    // Prior turns, excluding the current user message just pushed above
    // (sent separately as `message`) and local-only system/error
    // messages, which aren't conversation roles the backend understands.
    const history = store.messages
      .slice(0, -1)
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, text: m.text }))
    const resp = await fetch(`${API_BASE_URL}/api/llm/`, {
      method: 'POST',
      // ngrok-skip-browser-warning: harmless against a normal backend, but
      // required when API_BASE_URL points at an ngrok tunnel (free tier),
      // which otherwise serves an HTML interstitial instead of real JSON.
      headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
      body: JSON.stringify({ message: text, history })
    })
    if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`)
    const data = await resp.json()
    const reply = data.reply || data.choices?.[0]?.message?.content || String(data)
    store.addMessage({ role: 'assistant', text: String(reply) })
  } catch (e) {
    store.addMessage({ role: 'system', text: 'LLM error: ' + (e instanceof Error ? e.message : String(e)) })
  } finally {
    store.loading = false
    store.stopGenerationSequence()
  }
}

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
}

function scrollToBottom() {
  const scrollTarget = messagesRef.value
  if (scrollTarget) {
    requestAnimationFrame(() => {
      if (scrollTarget) {
        scrollTarget.scrollTop = scrollTarget.scrollHeight
      }
    })
  }
}

watch(() => store.messages.length, async () => {
  await nextTick()
  scrollToBottom()
})

watch(() => store.loading, async () => {
  await nextTick()
  scrollToBottom()
})

function looksLikeSparql(text = ''): boolean {
  if (!text) return false
  const lower = text.toLowerCase()
  if (lower.includes('```sparql') || lower.includes('select ') || lower.includes('construct ') || lower.includes('prefix ') || lower.includes('where')) return true
  return false
}

// Whether `text` has at least one fenced code block that renderMarkdown
// will already give its own per-block "Open in SPARQL Editor" actions —
// used to skip the message-level fallback button in that case, so a
// multi-block reply doesn't get a redundant, ambiguous extra button.
function hasFencedSparqlBlock(text = ''): boolean {
  const re = /```(\w*)\n?([\s\S]*?)```/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m[1].toLowerCase() === 'sparql' || looksLikeSparqlCode(m[2].trim())) return true
  }
  return false
}

function extractSparql(text = ''): string {
  let cleaned = text.replace(/```sparql/gi, '').replace(/```/g, '').trim()
  const fenceMatch = text.match(/```sparql\s*([\s\S]*?)\s*```/i)
  if (fenceMatch?.[1]) {
    cleaned = fenceMatch[1].trim()
  }
  const keywordIndex = cleaned.toLowerCase().search(/\b(select|construct|ask|describe|prefix)\b/)
  if (keywordIndex >= 0) {
    cleaned = cleaned.slice(keywordIndex).trim()
  }
  return cleaned
}

function escapeHtml(str = ''): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function renderInline(text = ''): string {
  let out = escapeHtml(text)
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
  return out
}

// A reply can contain more than one fenced block (e.g. one query to test
// the connection, another to answer the actual question) — detect SPARQL
// per block, not per message, so each gets its own, independently correct
// "Open in SPARQL Editor"/"Download" actions rather than a single
// message-level action that can only ever target the first block.
function looksLikeSparqlCode(code = ''): boolean {
  return /\b(select|construct|ask|describe|prefix)\b/i.test(code)
}

// Mirrors backend/core/sparql_client.py's is_read_only_query -- same
// keyword list, same word-boundary/case-insensitive match -- so a block
// only ever gets one-click "Open in SPARQL Editor"/"Download" actions
// when it couldn't modify the triplestore even against a custom endpoint
// the Editor's own backend read-only check doesn't cover. A false
// positive here only costs a legitimate query its direct-run convenience
// (the raw query is still shown, just not wired to a button); a false
// negative would offer a one-click path to run a write.
const UPDATE_KEYWORDS_RE = /\b(insert|delete|load|clear|create|drop|copy|move|add)\b/i
function isReadOnlySparql(code = ''): boolean {
  return !UPDATE_KEYWORDS_RE.test(code)
}

// Minimal Markdown -> HTML renderer for LLM replies: headers, bold/italic,
// inline code, fenced code blocks (tagged sparql or otherwise), and
// ordered/unordered lists. Deliberately small and dependency-free rather
// than pulling in a full markdown library for a handful of LLM-chat needs.
function renderMarkdown(text = ''): string {
  if (!text) return ''
  const codeBlocks: string[] = []
  // Placed on its own line via surrounding newlines so it survives
  // per-line trimming intact and is matched as a whole line below, never
  // passed through inline rendering/escaping like ordinary text would be.
  const withoutCode = text.replace(/```(\w*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
    const trimmedCode = code.trim()
    const cls = lang ? ` class="lang-${escapeHtml(lang)}"` : ''
    let block = `<pre class="chat-code-block"><code${cls}>${escapeHtml(trimmedCode)}</code></pre>`
    if (lang.toLowerCase() === 'sparql' || looksLikeSparqlCode(trimmedCode)) {
      if (isReadOnlySparql(trimmedCode)) {
        // encodeURIComponent only ever produces characters that are safe
        // unquoted or double-quoted in an HTML attribute (no literal ", <,
        // >, or &), so this needs no separate HTML-escaping of the query.
        const encoded = encodeURIComponent(trimmedCode)
        block += `<div class="bubble_actions"><button type="button" class="yasrbtn" data-sparql-action="open" data-sparql="${encoded}">Open in SPARQL Editor</button><button type="button" class="yasrbtn" data-sparql-action="download" data-sparql="${encoded}">Download</button></div>`
      } else {
        block += `<p class="sparql-blocked-warning">⚠ This query contains a write/update keyword and was not made available for direct execution. Review it carefully before running it anywhere.</p>`
      }
    }
    codeBlocks.push(block)
    return `\n@@CODEBLOCK${codeBlocks.length - 1}@@\n`
  })

  const htmlLines: string[] = []
  let listType: 'ul' | 'ol' | null = null
  const closeList = () => {
    if (listType) {
      htmlLines.push(listType === 'ul' ? '</ul>' : '</ol>')
      listType = null
    }
  }

  for (const rawLine of withoutCode.split('\n')) {
    const line = rawLine.trim()
    if (!line) {
      closeList()
      continue
    }
    const placeholderMatch = line.match(/^@@CODEBLOCK(\d+)@@$/)
    if (placeholderMatch) {
      closeList()
      htmlLines.push(codeBlocks[Number(placeholderMatch[1])])
      continue
    }
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/)
    const ulMatch = line.match(/^[-*]\s+(.*)$/)
    const olMatch = line.match(/^\d+\.\s+(.*)$/)

    if (headingMatch) {
      closeList()
      const level = headingMatch[1].length + 2
      htmlLines.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`)
    } else if (ulMatch) {
      if (listType !== 'ul') { closeList(); htmlLines.push('<ul>'); listType = 'ul' }
      htmlLines.push(`<li>${renderInline(ulMatch[1])}</li>`)
    } else if (olMatch) {
      if (listType !== 'ol') { closeList(); htmlLines.push('<ol>'); listType = 'ol' }
      htmlLines.push(`<li>${renderInline(olMatch[1])}</li>`)
    } else {
      closeList()
      htmlLines.push(`<p>${renderInline(line)}</p>`)
    }
  }
  closeList()

  return htmlLines.join('')
}

function openInSparqlEditor(text = '') {
  try {
    const cleaned = extractSparql(text)
    // Defense in depth: renderMarkdown already withholds this button for a
    // non-read-only block, but this function is the one actual gate before
    // a query reaches the Editor, so it checks again rather than trusting
    // only the caller.
    if (!isReadOnlySparql(cleaned)) {
      console.warn('Blocked: query contains a write/update keyword.')
      return
    }
    localStorage.setItem('sparql-query-from-chat', cleaned)
    // Build a fully-qualified URL rather than handing window.open a bare
    // relative path: relative paths are supposed to resolve against the
    // current origin, but in some embedding/extension contexts they don't
    // reliably do so — an explicit origin removes that ambiguity entirely.
    const path = router.resolve({ path: '/sparql-editor' }).href
    const url = new URL(path, window.location.origin).href
    const win = window.open(url, '_blank')
    if (!win) {
      console.warn('Popup blocked — navigating in the current tab instead.')
      window.location.href = url
    }
  } catch (e) {
    console.error(e)
  }
}

// Event delegation for the per-code-block actions injected as raw HTML by
// renderMarkdown (v-html content isn't compiled by Vue, so it can't carry
// its own @click bindings).
function handleBubbleClick(event: MouseEvent) {
  const target = (event.target as HTMLElement).closest('[data-sparql-action]') as HTMLElement | null
  if (!target) return
  const encoded = target.dataset.sparql
  if (!encoded) return
  const query = decodeURIComponent(encoded)
  if (target.dataset.sparqlAction === 'open') openInSparqlEditor(query)
  else if (target.dataset.sparqlAction === 'download') downloadSparql(query)
}

function downloadSparql(text = '') {
  const cleaned = extractSparql(text)
  const blob = new Blob([cleaned], { type: 'text/plain' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'query.sparql'
  link.click()
  URL.revokeObjectURL(link.href)
}

function simulateResponse() {
  const text = input.value.trim() || 'Sample LLM response: SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10';
  if (!text) return
  store.addMessage({ role: 'assistant', text })
  input.value = ''
  scrollToBottom()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    sendMessage()
  }
}
</script>

<template>
  <div class="chat-page" ref="pageRef">
    <div class="chat-header-bar">
      <div class="chat-header-text">
        <span class="chat-tag">AI Assistant</span>
        <h1>Chat with the AI</h1>
        <p>Exchange with the model to generate SPARQL queries, explain results, and explore your data.</p>
      </div>
      <button class="yasrbtn primary" @click="store.clear()">New conversation</button>
    </div>
    <div class="chat-container">
      <div class="text_box" :class="{ 'full-screen': isFullscreen }">
        <div class="chat_header">
          <span>AI Assistant</span>
          <!--<div class="header_actions">
            <button class="icon_btn" type="button" @click="toggleFullscreen" :title="isFullscreen ? 'Exit full screen' : 'Full screen'">{{ isFullscreen ? '⤫' : '⤢' }}</button>
            <div v-if="store.loading" class="loading_dot" aria-hidden="true" title="Loading">●</div>
          </div>-->
        </div>
        <div class="chat_messages" ref="messagesRef">
          <div v-for="(m, i) in store.messages" :key="i" class="chat_msg" :data-role="m.role">
            <div class="bubble" :class="m.role">
              <div class="bubble_text" v-html="renderMarkdown(m.text)" @click="handleBubbleClick"></div>
              <div v-if="m.role === 'assistant' && looksLikeSparql(m.text) && !hasFencedSparqlBlock(m.text) && isReadOnlySparql(m.text)" class="bubble_actions">
                <button class="yasrbtn" type="button" @click="openInSparqlEditor(m.text)">Open in SPARQL Editor</button>
                <button class="yasrbtn" type="button" @click="downloadSparql(m.text)">Download</button>
              </div>
            </div>
          </div>
        </div>
        <div class="chat_input">
          <textarea v-model="input" @keydown="handleKeydown" :disabled="store.loading"
            placeholder="Ask a question or request a SPARQL query..."></textarea>
          <div class="chat_input_actions">
            <button class="send_btn" @click="sendMessage" :disabled="store.loading">
              <span>{{ store.loading ? '...' : 'Send' }}</span>
            </button>
            <!-- <button class="yasrbtn" type="button" @click="simulateResponse">
              Simulate LLM response
            </button> -->
          </div>
        </div>

        <div v-if="store.loading || store.connectionState !== 'idle'" class="loading-overlay">
          <div class="loading-box">
            <div class="spinner"></div>
            <div class="loading-text">{{ store.connectionState === 'connecting' ? 'Connecting to LLM…' :
              store.connectionState === 'generating' ? 'Generating response…' : 'Waiting…' }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chat-page {
  width: 100%;
  height: calc(100vh - 8rem);
  max-height: calc(100vh - 8rem);
  background: linear-gradient(180deg, #f9fef3 0%, #f0f6e8 45%, #eff4df 100%);
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow-y: auto;
  overflow-x: hidden;
  box-sizing: border-box;
}

h1 {
  color: #0f6912
}

.chat-header-bar {
  max-width: 1200px;
  margin: 0 auto 22px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
}

.chat-header-text {
  max-width: 820px;
  color: #13401a;
}

.chat-tag {
  display: inline-flex;
  align-items: center;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(15, 105, 18, 0.12);
  color: #0f6912;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin-bottom: 12px;
}

.chat-header-text h1 {
  margin: 0 0 10px;
  font-size: clamp(2rem, 2.5vw, 2.75rem);
  line-height: 1.05;
}

.chat-header-text p {
  margin: 0;
  max-width: 760px;
  color: #425237;
  line-height: 1.7;
}

.yasrbtn.primary {
  background: #0f6912;
  color: #fff;
  border: none;
  padding: 0.9rem 1.3rem;
  border-radius: 12px;
  box-shadow: 0 12px 30px rgba(15, 105, 18, 0.22);
}

.chat-wrapper {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  justify-content: center;
  flex: 1;
}

.chat-container {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.text_box {
  width: 100%;
  min-height: 0;
  height: 100%;
  flex: 1 1 auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid rgba(15, 105, 18, 0.18);
  border-radius: 24px;
  box-shadow: 0 18px 40px rgba(15, 105, 18, 0.12);
  overflow: visible;
  font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.text_box.full-screen {
  position: fixed;
  top: 16px;
  right: 16px;
  bottom: 16px;
  left: 16px;
  width: auto;
  height: auto;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  background: #ffffff;
}

.chat_header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 28px;
  border-bottom: 1px solid rgba(15, 105, 18, 0.12);
  background: #0f6912;
}

.chat_header span {
  color: #ffffff;
  font-size: 1rem;
  font-weight: 700;
}

.header_actions {
  display: flex;
  align-items: center;
  gap: 12px
}

.icon_btn {
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  color: #ffffff;
  cursor: pointer;
  font-size: 14px;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.loading_dot {
  color: #d97706;
  font-size: 18px
}

.loading-overlay {
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
}

.loading-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px 18px;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 10px 30px rgba(15, 105, 18, 0.14);
}

.spinner {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 4px solid #d1d5db;
  border-top-color: #86b817;
  animation: spin 1s linear infinite;
}

.loading-text {
  font-size: 13px;
  color: #13401a
}

@keyframes spin {
  to {
    transform: rotate(360deg)
  }
}

.chat_messages {
  padding: 22px 20px;
  overflow-y: auto;
  flex: 1 1 auto;
  min-height: 0;
  background: #f4f7ee;
  scroll-behavior: smooth;
}

.chat_msg {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 18px
}

.chat_msg.assistant {
  justify-content: flex-start;
}

.chat_msg.user {
  justify-content: flex-end;
}

.bubble {
  max-width: 78%;
  padding: 16px 18px;
  border-radius: 18px;
  white-space: pre-wrap;
  line-height: 1.7;
  font-size: 15px;
  box-shadow: 0 8px 20px rgba(15, 105, 18, 0.08);
}

.bubble.user {
  background: #0f6912;
  color: #ffffff;
  border-bottom-right-radius: 4px;
  margin-left: auto;
}

.bubble.assistant {
  background: #ffffff;
  color: #13401a;
  border: 1px solid rgba(15, 105, 18, 0.16);
  border-bottom-left-radius: 4px;
}

.bubble_text {
  white-space: normal;
}

.bubble_text :deep(p) {
  margin: 0 0 10px;
}

.bubble_text :deep(p:last-child) {
  margin-bottom: 0;
}

.bubble_text :deep(h3),
.bubble_text :deep(h4),
.bubble_text :deep(h5),
.bubble_text :deep(h6) {
  margin: 14px 0 8px;
  color: #0f6912;
}

.bubble_text :deep(ul),
.bubble_text :deep(ol) {
  margin: 0 0 10px;
  padding-left: 22px;
}

.bubble_text :deep(li) {
  margin: 4px 0;
}

.bubble_text :deep(code) {
  background: rgba(15, 105, 18, 0.1);
  color: #0f6912;
  padding: 2px 6px;
  border-radius: 6px;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 0.9em;
}

.bubble_text :deep(pre.chat-code-block) {
  background: #0f1f10;
  color: #d7f5d3;
  padding: 14px 16px;
  border-radius: 12px;
  overflow-x: auto;
  margin: 6px 0 10px;
  white-space: pre;
}

.bubble_text :deep(pre.chat-code-block code) {
  background: transparent;
  color: inherit;
  padding: 0;
  font-size: 13px;
  line-height: 1.6;
}

.bubble_text :deep(.sparql-blocked-warning) {
  margin: 6px 0 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(217, 119, 6, 0.12);
  border: 1px solid rgba(217, 119, 6, 0.35);
  color: #92400e;
  font-size: 13px;
}

.bubble.user .bubble_text :deep(code) {
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

.chat_msg[data-role="system"] .bubble {
  background: transparent;
  color: #4b5563;
  font-style: italic;
  padding: 0;
  box-shadow: none;
}

.bubble .bubble_actions,
.bubble_text :deep(.bubble_actions) {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px
}

.bubble .bubble_actions .yasrbtn,
.bubble_text :deep(.bubble_actions .yasrbtn) {
  padding: 10px 14px;
  border-radius: 999px;
  background: #0f6912;
  border: 1px solid transparent;
  color: #fff;
  cursor: pointer;
  font-size: 13px;
}

.bubble .bubble_actions .yasrbtn:hover,
.bubble_text :deep(.bubble_actions .yasrbtn:hover) {
  background: #86b817;
}

.chat_input {
  display: flex;
  gap: 12px;
  padding: 18px 20px 22px;
  border-top: 1px solid rgba(15, 105, 18, 0.12);
  background: #f4f7ee;
}

.chat_input_actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.chat_input textarea {
  flex: 1 1 auto;
  min-height: 56px;
  max-height: 150px;
  resize: none;
  padding: 16px;
  border-radius: 18px;
  border: 1px solid rgba(15, 105, 18, 0.18);
  background: #ffffff;
  color: #13401a;
  font-size: 14px;
}

.chat_input textarea::placeholder {
  color: #6b7280;
}

.send_btn {
  background: #0f6912;
  color: white;
  border: 0;
  height: 100%;
  padding: 0 18px;
  border-radius: 14px;
  min-width: 110px;
  font-weight: 700;
  box-shadow: 0 12px 30px rgba(15, 105, 18, 0.18);
  cursor: pointer
}

.send_btn:disabled {
  opacity: 0.5;
  cursor: not-allowed
}
</style>

/*
 * Embeddable AI chat widget.
 * Add to any website:
 *   <script src="https://YOUR-APP.vercel.app/widget.js" data-title="Blue Mahoe Solar" data-color="#1d4ed8" defer></script>
 * Options (data attributes): data-title, data-subtitle, data-color, data-greeting, data-open="true"
 */
(function () {
  if (window.__tajeWidget) return;
  window.__tajeWidget = true;

  const script = /** @type {HTMLScriptElement} */ (
    document.currentScript || document.querySelector('script[src*="widget.js"]')
  );
  const base = new URL(script.src, location.href).origin;
  const cfg = {
    title: script.dataset.title || 'Blue Mahoe Solar',
    subtitle: script.dataset.subtitle || 'Usually replies instantly',
    // The test passes only for a colour the page gave.
    color: /^#[0-9a-f]{3,8}$/i.test(script.dataset.color || '')
      ? /** @type {string} */ (script.dataset.color)
      : '#1d4ed8',
    greeting:
      script.dataset.greeting ||
      "Hi! 👋 Thinking about solar? I can answer questions and give you a quick savings estimate. What's your average monthly JPS bill?",
    open: script.dataset.open === 'true',
  };
  // Use a six-digit colour so alpha suffixes like ${cfg.color}66 stay valid.
  {
    let c = cfg.color.slice(1);
    if (c.length === 3 || c.length === 4)
      c = c
        .slice(0, 3)
        .split('')
        .map((x) => x + x)
        .join('');
    cfg.color = `#${c.length >= 6 ? c.slice(0, 6) : '1d4ed8'}`;
  }

  const newId = () =>
    window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  /** @type {string} */
  let sessionId;
  try {
    sessionId = localStorage.getItem('tw-session') || newId();
    localStorage.setItem('tw-session', sessionId);
  } catch (e) {
    sessionId = newId();
  }

  const css = `
  .tw-btn{position:fixed;right:22px;bottom:22px;width:62px;height:62px;border-radius:50%;border:0;background:linear-gradient(135deg,${cfg.color},${cfg.color}cc);color:#fff;font-size:26px;line-height:1;box-shadow:0 10px 30px ${cfg.color}66,0 2px 6px rgba(0,0,0,.18);cursor:pointer;z-index:2147483000;transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s}
  .tw-btn:hover{transform:translateY(-2px) scale(1.04);box-shadow:0 14px 36px ${cfg.color}80,0 2px 6px rgba(0,0,0,.18)}
  .tw-btn::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid ${cfg.color};opacity:0;animation:tw-ring 2.6s infinite}
  @keyframes tw-ring{0%{transform:scale(.9);opacity:.55}80%,100%{transform:scale(1.35);opacity:0}}
  .tw-panel{position:fixed;right:22px;bottom:96px;width:380px;max-width:calc(100vw - 24px);height:580px;max-height:calc(100vh - 120px);background:#fff;border-radius:22px;box-shadow:0 24px 64px rgba(10,14,28,.28),0 2px 6px rgba(10,14,28,.08);display:none;flex-direction:column;overflow:hidden;z-index:2147483000;font-family:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0f1424;border:1px solid rgba(10,14,28,.06);transform-origin:bottom right}
  .tw-panel.open{display:flex;animation:tw-in .28s cubic-bezier(.2,.8,.2,1)}
  @keyframes tw-in{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
  .tw-head{background:linear-gradient(135deg,${cfg.color},${cfg.color}d9);color:#fff;padding:16px 18px;display:flex;align-items:center;gap:12px;position:relative}
  .tw-head::before{content:"✦";width:38px;height:38px;flex:none;border-radius:12px;display:grid;place-items:center;background:rgba(255,255,255,.18);font-size:16px}
  .tw-head strong{display:block;font-size:15.5px;letter-spacing:-.01em}.tw-head span{font-size:12px;opacity:.85;display:inline-flex;align-items:center;gap:6px}
  .tw-head span::before{content:"";width:7px;height:7px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.25)}
  .tw-x{margin-left:auto;background:rgba(255,255,255,.12);border:0;color:#fff;font-size:15px;width:32px;height:32px;border-radius:10px;cursor:pointer}
  .tw-x:hover{background:rgba(255,255,255,.22)}
  .tw-body{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:9px;background:linear-gradient(180deg,#f7f8fb,#f2f4f8)}
  .tw-m{max-width:85%;padding:10px 13px;border-radius:16px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-wrap:break-word;animation:tw-rise .25s cubic-bezier(.2,.8,.2,1)}
  @keyframes tw-rise{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
  .tw-md{white-space:normal}.tw-md p{margin:0 0 6px}.tw-md p:last-child,.tw-md ul:last-child,.tw-md ol:last-child{margin-bottom:0}.tw-md ul,.tw-md ol{margin:2px 0 6px;padding-left:20px}.tw-md li{margin:2px 0}.tw-md li::marker{color:${cfg.color}}
  .tw-in{background:#fff;border:1px solid #e6e8ef;align-self:flex-start;border-bottom-left-radius:5px;box-shadow:0 1px 2px rgba(15,20,36,.05)}
  .tw-out{background:${cfg.color};color:#fff;align-self:flex-end;border-bottom-right-radius:5px;box-shadow:0 4px 12px ${cfg.color}40}
  .tw-ev{align-self:center;font-size:12px;font-weight:500;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;padding:6px 12px;border-radius:999px;animation:tw-rise .3s ease}
  .tw-err{align-self:center;max-width:92%;font-size:12.5px;font-weight:500;line-height:1.45;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;padding:7px 12px;border-radius:12px;text-align:center;animation:tw-rise .3s ease}
  .tw-est{align-self:stretch;background:#fff;border:1px solid #e6e8ef;border-radius:16px;padding:14px;font-size:12.5px;color:#6b7280;display:grid;grid-template-columns:1fr 1fr;gap:10px;box-shadow:0 4px 14px rgba(15,20,36,.06);animation:tw-rise .3s ease}
  .tw-est div{background:#f8f9fc;border-radius:12px;padding:9px 10px}
  .tw-est b{display:block;font-size:17px;color:${cfg.color};letter-spacing:-.02em}.tw-est small{grid-column:1/-1;color:#5f6880;line-height:1.4}
  .tw-dots{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;background:#fff;border:1px solid #e6e8ef;border-radius:16px;border-bottom-left-radius:5px}
  .tw-dots i{width:7px;height:7px;border-radius:50%;background:#a3aab8;animation:tw-blink 1.2s infinite}
  .tw-dots i:nth-child(2){animation-delay:.2s}.tw-dots i:nth-child(3){animation-delay:.4s}
  @keyframes tw-blink{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-2px)}}
  .tw-form{display:flex;gap:8px;padding:12px;border-top:1px solid #eef0f5;background:#fff}
  .tw-form input{flex:1;border:1px solid #e6e8ef;border-radius:999px;padding:11px 16px;font-size:14px;outline:none;background:#fbfcfe;transition:border-color .15s,box-shadow .15s}
  .tw-form input:focus{border-color:${cfg.color};box-shadow:0 0 0 4px ${cfg.color}26;background:#fff}
  .tw-form button{border:0;background:${cfg.color};color:#fff;border-radius:999px;padding:0 18px;font-weight:600;cursor:pointer;font-size:14px}
  .tw-form button:disabled{opacity:.5}
  .tw-foot{text-align:center;font-size:11px;color:#5f6880;padding:0 0 10px;background:#fff}
  @media (prefers-reduced-motion:reduce){.tw-btn::after,.tw-panel.open,.tw-m,.tw-dots i{animation:none}}`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.className = 'tw-btn';
  btn.setAttribute('aria-label', 'Open chat');
  btn.textContent = '💬';
  const panel = document.createElement('div');
  panel.className = 'tw-panel';
  panel.setAttribute('role', 'dialog');
  panel.innerHTML = `<div class="tw-head"><div><strong></strong><span></span></div><button class="tw-x" aria-label="Close chat">✕</button></div>
    <div class="tw-body"></div>
    <form class="tw-form"><input maxlength="1000" placeholder="Type your message..." aria-label="Message"><button>Send</button></form>
    <div class="tw-foot">AI assistant · Powered by Claude</div>`;
  // Everything queried from the panel below was written into it just above.
  /** @type {HTMLElement} */ (panel.querySelector('strong')).textContent = cfg.title;
  /** @type {HTMLElement} */ (panel.querySelector('.tw-head span')).textContent = cfg.subtitle;
  document.body.appendChild(btn);
  document.body.appendChild(panel);

  const body = /** @type {HTMLElement} */ (panel.querySelector('.tw-body'));
  const form = /** @type {HTMLFormElement} */ (panel.querySelector('form'));
  const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
  const sendBtn = /** @type {HTMLButtonElement} */ (form.querySelector('button'));

  /** @param {unknown} s */
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
          c
        ],
    );
  // Answers can use simple markdown: **bold**, "- " or "1. " lists, blank lines between paragraphs.
  // Everything is escaped first and only fixed tags are added, so no HTML from an answer ever runs.
  /** @param {string} s */
  const mdInline = (s) =>
    s
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  /** @param {string | null | undefined} src */
  const md = (src) => {
    let out = '';
    /** @type {'ul' | 'ol' | null} */
    let list = null;
    /** @type {string[]} */
    let para = [];
    const flush = () => {
      if (para.length) {
        out += `<p>${para.map(mdInline).join('<br>')}</p>`;
        para = [];
      }
    };
    const close = () => {
      if (list) {
        out += `</${list}>`;
        list = null;
      }
    };
    for (const raw of esc(src ?? '')
      .replace(/\r/g, '')
      .split('\n')) {
      const line = raw.trim();
      const m = line.match(/^(?:([-*•])|(\d{1,2})[.)])\s+(.+)$/);
      if (m) {
        flush();
        const tag = m[1] ? 'ul' : 'ol';
        if (list !== tag) {
          close();
          out += `<${tag}>`;
          list = tag;
        }
        out += `<li>${mdInline(m[3])}</li>`;
        continue;
      }
      close();
      if (!line) {
        flush();
        continue;
      }
      const h = line.match(/^#{1,6}\s+(.+)$/);
      para.push(h ? `**${h[1].replace(/\*\*/g, '')}**` : line);
    }
    flush();
    close();
    return out;
  };
  /** @param {unknown} n */
  const jmd = (n) => `JMD ${Number(n).toLocaleString()}`;
  /** @param {string} html @param {string} cls */
  function add(html, cls) {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
    return el;
  }

  let greeted = false;
  /** @param {boolean} open */
  function toggle(open) {
    panel.classList.toggle('open', open);
    btn.textContent = open ? '✕' : '💬';
    if (open && !greeted) {
      greeted = true;
      add(md(cfg.greeting), 'tw-m tw-in tw-md');
    }
    if (open) input.focus();
  }
  btn.addEventListener('click', () => toggle(!panel.classList.contains('open')));
  /** @type {HTMLElement} */ (panel.querySelector('.tw-x')).addEventListener('click', () => toggle(false));

  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true;
    sendBtn.disabled = true;
    add(esc(text), 'tw-m tw-out');
    input.value = '';
    const dots = add('<i></i><i></i><i></i>', 'tw-dots');
    try {
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, message: text, page: location.href }),
      });
      /** @type {{ reply?: string, events?: LeadChatEvent[], error?: string }} */
      const data = await res.json();
      dots.remove();
      if (!res.ok) throw new Error(data.error || 'Something went wrong.');
      (data.events || []).forEach((ev) => {
        if (ev.type === 'estimate') {
          const d = ev.data;
          add(
            `<div><b>${d.estimated_system_kw} kW</b>System size</div><div><b>${jmd(d.estimated_monthly_savings_jmd)}</b>Monthly savings</div>
            <div><b>${jmd(d.estimated_cost_jmd)}</b>Estimated cost</div><div><b>${d.estimated_payback_years} yrs</b>Payback</div><small>${esc(d.note)}</small>`,
            'tw-est',
          );
        } else if (ev.type === 'lead') add(`✅ ${esc(ev.text)}`, 'tw-ev');
      });
      if (data.reply) add(md(data.reply), 'tw-m tw-in tw-md');
    } catch (err) {
      dots.remove();
      const msg =
        err instanceof TypeError
          ? 'Could not reach the chat right now. Check your connection and try again.'
          : err instanceof SyntaxError
            ? 'Something went wrong on our side. Please try again.'
            : /** @type {Error} */ (err).message;
      add(`⚠️ ${esc(msg)}`, 'tw-err');
    } finally {
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    }
  });

  if (cfg.open) toggle(true);
})();

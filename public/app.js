(function(){
  function qs(sel, root){return (root || document).querySelector(sel)}
  function qsa(sel, root){return Array.from((root || document).querySelectorAll(sel))}
  function on(el, ev, fn){if(el) el.addEventListener(ev, fn)}

  const toast = qs("[data-toast]");
  if (toast) {
    const close = qs("[data-toast-close]", toast);
    const hide = () => { toast.style.opacity = "0"; toast.style.transform = "translateY(10px)"; setTimeout(() => toast.remove(), 250) };
    on(close, "click", hide);
    setTimeout(hide, 4200);
  }

  qsa("[data-accordion]").forEach(acc => {
    const buttons = qsa("[data-acc]", acc);
    buttons.forEach(btn => {
      on(btn, "click", () => {
        const body = btn.nextElementSibling;
        const open = body.classList.contains("open");
        qsa("[data-acc-body]", acc).forEach(b => b.classList.remove("open"));
        qsa(".acc-x", acc).forEach(x => x.textContent = "+");
        if (!open) {
          body.classList.add("open");
          const x = qs(".acc-x", btn);
          if (x) x.textContent = "–";
        }
      });
    });
  });

  function createLightbox(){
    let overlay = null;
    let imgEl = null;
    let sources = [];
    let index = 0;
    let keyHandler = null;
    let touchStartX = null;

    function build(){
      overlay = document.createElement("div");
      overlay.className = "lb-overlay";
      overlay.setAttribute("hidden", "");
      overlay.style.display = "none";
      overlay.style.pointerEvents = "none";

      const dialog = document.createElement("div");
      dialog.className = "lb-dialog";

      const wrap = document.createElement("div");
      wrap.className = "lb-imgwrap";

      imgEl = document.createElement("img");
      imgEl.className = "lb-img";
      imgEl.alt = "";

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "lb-close";
      closeBtn.textContent = "×";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "lb-nav lb-prev";
      prevBtn.textContent = "‹";

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "lb-nav lb-next";
      nextBtn.textContent = "›";

      wrap.appendChild(imgEl);
      dialog.appendChild(wrap);
      dialog.appendChild(closeBtn);
      dialog.appendChild(prevBtn);
      dialog.appendChild(nextBtn);
      overlay.appendChild(dialog);
      document.body.appendChild(overlay);

      overlay.addEventListener("click", (e) => {
        let t = e.target;
        if (t && t.nodeType === 3) t = t.parentElement;
        const b = t && t.closest ? t.closest(".lb-close") : null;
        if (b) { e.preventDefault(); e.stopPropagation(); close(); }
      }, true);

      on(overlay, "click", (e) => {
        if (e.target === overlay) close();
      });
      on(closeBtn, "click", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } close(); });
      on(closeBtn, "pointerup", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } close(); });
      on(closeBtn, "touchend", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } close(); });
      on(closeBtn, "pointerdown", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } close(); });
      on(closeBtn, "mousedown", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } close(); });
      on(closeBtn, "touchstart", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } close(); });
      on(document, "click", (e) => {
        if (!overlay || overlay.hasAttribute("hidden")) return;
        let t = e.target;
        if (t && t.nodeType === 3) t = t.parentElement;
        const b = t && t.closest ? t.closest(".lb-close") : null;
        if (b) { e.preventDefault(); e.stopPropagation(); close(); }
      }, true);
      on(prevBtn, "click", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } step(-1); });
      on(nextBtn, "click", (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } step(1); });

      keyHandler = (e) => {
        if (!overlay || overlay.hasAttribute("hidden")) return;
        if (e.key === "Escape") close();
        if (e.key === "ArrowLeft") step(-1);
        if (e.key === "ArrowRight") step(1);
      };
      on(document, "keydown", keyHandler);

      on(dialog, "touchstart", (e) => {
        const t = e.touches && e.touches[0];
        if (!t) return;
        touchStartX = t.clientX;
      });
      on(dialog, "touchend", (e) => {
        if (touchStartX == null) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        const dx = t.clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) < 50) return;
        if (dx < 0) step(1);
        else step(-1);
      });
    }

    function render(){
      if (!imgEl) return;
      imgEl.src = sources[index];
    }

    function openAt(srcs, i){
      sources = Array.isArray(srcs) ? srcs.filter(Boolean) : [];
      if (!sources.length) return;
      index = Math.max(0, Math.min(sources.length - 1, Number(i) || 0));
      if (!overlay) build();
      overlay.hidden = false;
      overlay.removeAttribute("hidden");
      overlay.style.display = "flex";
      overlay.style.pointerEvents = "auto";
      document.body.style.overflow = "hidden";
      render();
    }

    function close(){
      if (!overlay) return;
      overlay.hidden = true;
      overlay.setAttribute("hidden", "");
      overlay.style.display = "none";
      overlay.style.pointerEvents = "none";
      document.body.style.overflow = "";
    }

    function step(dir){
      if (!sources.length) return;
      index = (index + dir + sources.length) % sources.length;
      render();
    }

    return { openAt, close };
  }

  const lightbox = createLightbox();

  const galleryRoot = qs("[data-gallery]");
  if (galleryRoot) {
    const coverWrap = qs(".product-cover");
    const coverImg = qs(".product-cover img");
    const thumbs = qsa("[data-thumb]", galleryRoot);
    const sources = thumbs.map(t => t.getAttribute("data-src")).filter(Boolean);
    let currentIndex = 0;

    function setActive(i){
      currentIndex = Math.max(0, Math.min(sources.length - 1, i));
      thumbs.forEach(b => b.classList.remove("active"));
      const btn = thumbs.find(b => Number(b.getAttribute("data-idx")) === currentIndex) || thumbs[currentIndex];
      if (btn) btn.classList.add("active");
      const src = sources[currentIndex];
      if (coverImg && src) coverImg.src = src;
    }

    thumbs.forEach(btn => {
      on(btn, "click", () => {
        const idx = Number(btn.getAttribute("data-idx")) || 0;
        setActive(idx);
      });
    });

    on(coverWrap, "click", () => {
      lightbox.openAt(sources, currentIndex);
    });

    setActive(0);
  }

  const topupForm = qs("[data-topup-form]");
  if (topupForm) {
    const buttons = qsa("[data-amt]", topupForm);
    const custom = qs("[data-amt-custom]", topupForm);
    const hidden = qs("[data-amt-hidden]", topupForm);
    const total = qs("[data-topup-total]", topupForm);

    function setAmount(v){
      const n = Math.max(10, Math.min(50000, Math.trunc(Number(v || 0))));
      if (hidden) hidden.value = String(n);
      if (custom) custom.value = String(n);
      if (total) total.textContent = new Intl.NumberFormat("ru-RU").format(n) + " ₽";
      buttons.forEach(b => b.classList.toggle("active", b.getAttribute("data-amt") === String(n)));
    }

    buttons.forEach(b => on(b, "click", () => setAmount(b.getAttribute("data-amt"))));
    on(custom, "input", () => setAmount(custom.value));
    setAmount(hidden ? hidden.value : 100);
  }

  function fmtTime(iso){
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  async function uploadChatImage(endpoint, file){
    const fd = new FormData();
    fd.append("image", file);
    const r = await fetch(endpoint, { method: "POST", body: fd });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data || !data.ok || !data.url) return null;
    return data.url;
  }

  const chatFab = qs(".chat-fab");
  const chatPop = qs("[data-chat-pop]");
  if (chatFab && chatPop) {
    const isAuth = chatFab.getAttribute("data-chat-auth") === "1";
    const openBtn = qs("[data-chat-open]", chatFab);
    const closeBtn = qs("[data-chat-close]", chatPop);
    const body = qs("[data-chat-body]", chatPop);
    const form = qs("[data-chat-form]", chatPop);
    const input = qs("[data-chat-input]", chatPop);
    const quick = qs("[data-chat-quick]", chatPop);
    const attachBtn = qs("[data-chat-attach]", chatPop);
    const fileInput = qs("[data-chat-file]", chatPop);
    let poll = null;
    let lastCount = -1;

    function scrollBottom(){
      if (!body) return;
      body.scrollTop = body.scrollHeight + 200;
    }

    function renderMessages(messages){
      if (!body) return;
      const imgSources = (messages || []).filter(m => m && m.kind === "image" && m.media_url).map(m => m.media_url);
      body.innerHTML = "";
      if (!messages || !messages.length) {
        const e = document.createElement("div");
        e.className = "chat-empty";
        e.textContent = "Напишите сообщение и мы ответим";
        body.appendChild(e);
        if (quick) quick.hidden = false;
        scrollBottom();
        return;
      }
      if (quick) quick.hidden = true;
      messages.forEach(m => {
        const isMe = m.sender === "user";
        const b = document.createElement("div");
        b.className = "chat-bubble " + (isMe ? "me" : "admin");

        if (m.kind === "image" && m.media_url) {
          const wrap = document.createElement("div");
          wrap.className = "chat-img-wrap";
          const img = document.createElement("img");
          img.className = "chat-img";
          img.src = m.media_url;
          img.alt = "";
          on(img, "click", () => { const i = imgSources.indexOf(m.media_url); if (i >= 0) lightbox.openAt(imgSources, i); });
          wrap.appendChild(img);
          b.appendChild(wrap);
        } else {
          const t = document.createElement("div");
          t.textContent = String(m.body || "");
          b.appendChild(t);
        }

        const tm = document.createElement("div");
        tm.className = "chat-time";
        tm.textContent = fmtTime(m.created_at);
        b.appendChild(tm);
        body.appendChild(b);
      });
      scrollBottom();
    }

    async function fetchMessages(){
      try {
        const r = await fetch("/api/chat/messages", { headers: { "Accept": "application/json" } });
        if (!r.ok) return;
        const data = await r.json();
        if (!data || !Array.isArray(data.messages)) return;
        if (data.messages.length !== lastCount) {
          lastCount = data.messages.length;
          renderMessages(data.messages);
        }
      } catch {}
    }

    async function sendMessage(payload){
      try {
        const r = await fetch("/api/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!r.ok) return;
        await fetchMessages();
      } catch {}
    }

    function openChat(){
      if (!isAuth) {
        const next = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = "/login?next=" + next;
        return;
      }
      chatPop.hidden = false;
      lastCount = -1;
      fetchMessages();
      poll = setInterval(fetchMessages, 2500);
      setTimeout(() => { if (input) input.focus(); }, 60);
    }

    function closeChat(){
      chatPop.hidden = true;
      if (poll) clearInterval(poll);
      poll = null;
    }

    on(openBtn, "click", openChat);
    on(closeBtn, "click", closeChat);
    on(chatPop, "click", (e) => { if (e.target === chatPop) closeChat(); });

    if (form) {
      on(form, "submit", (e) => {
        e.preventDefault();
        const text = String(input && input.value || "").trim();
        if (!text) return;
        if (input) input.value = "";
        sendMessage({ kind: "text", text });
      });
    }

    if (quick) {
      qsa("[data-chat-quick-text]", quick).forEach(btn => {
        on(btn, "click", () => {
          const text = String(btn.getAttribute("data-chat-quick-text") || "").trim();
          if (!text) return;
          sendMessage({ kind: "text", text });
        });
      });
    }

    if (attachBtn && fileInput) {
      on(attachBtn, "click", () => fileInput.click());
      on(fileInput, "change", async () => {
        const f = fileInput.files && fileInput.files[0];
        fileInput.value = "";
        if (!f) return;
        try {
          const url = await uploadChatImage("/api/chat/upload", f);
          if (!url) return;
          await sendMessage({ kind: "image", media_url: url });
        } catch {}
      });
    }
  }

  const adminChat = qs("[data-admin-chat]");
  if (adminChat) {
    const threadsEl = qs("[data-admin-threads]", adminChat);
    const bodyEl = qs("[data-admin-body]", adminChat);
    const formEl = qs("[data-admin-form]", adminChat);
    const inputEl = qs("[data-admin-input]", adminChat);
    const titleEl = qs("[data-admin-thread-title]", adminChat);
    const attachBtn = qs("[data-admin-attach]", adminChat);
    const fileEl = qs("[data-admin-file]", adminChat);

    let selectedId = null;
    let threadsPoll = null;
    let messagesPoll = null;
    let lastMsgCount = -1;

    function renderThreads(list){
      if (!threadsEl) return;
      threadsEl.innerHTML = "";
      if (!list || !list.length) {
        const e = document.createElement("div");
        e.className = "empty";
        e.innerHTML = `<div class="empty-title">Нет диалогов</div><div class="muted">Сообщения появятся здесь</div>`;
        threadsEl.appendChild(e);
        return;
      }
      list.forEach(t => {
        const item = document.createElement("div");
        item.className = "admin-thread" + (String(t.id) === String(selectedId) ? " active" : "");
        item.setAttribute("data-thread-id", String(t.id));
        const top = document.createElement("div");
        top.className = "admin-thread-top";
        const name = document.createElement("div");
        name.className = "admin-thread-name";
        name.textContent = (t.username || t.email || "Пользователь") + "";
        top.appendChild(name);
        if (t.unread && Number(t.unread) > 0) {
          const b = document.createElement("div");
          b.className = "admin-thread-badge";
          b.textContent = String(t.unread);
          top.appendChild(b);
        }
        const last = document.createElement("div");
        last.className = "admin-thread-last";
        const preview = t.last_kind === "image" ? "Фото" : String(t.last_body || "");
        last.textContent = preview.slice(0, 80);
        item.appendChild(top);
        item.appendChild(last);
        on(item, "click", () => selectThread(String(t.id), t.username || t.email || "Диалог"));
        threadsEl.appendChild(item);
      });
    }

    function scrollAdminBottom(){
      if (!bodyEl) return;
      bodyEl.scrollTop = bodyEl.scrollHeight + 200;
    }

    function renderAdminMessages(messages){
      if (!bodyEl) return;
      const imgSources = (messages || []).filter(m => m && m.kind === "image" && m.media_url).map(m => m.media_url);
      bodyEl.innerHTML = "";
      if (!messages || !messages.length) {
        const e = document.createElement("div");
        e.className = "chat-empty";
        e.textContent = "Сообщений нет";
        bodyEl.appendChild(e);
        return;
      }
      messages.forEach(m => {
        const isMe = m.sender !== "user";
        const b = document.createElement("div");
        b.className = "chat-bubble " + (isMe ? "me" : "admin");

        if (m.kind === "image" && m.media_url) {
          const wrap = document.createElement("div");
          wrap.className = "chat-img-wrap";
          const img = document.createElement("img");
          img.className = "chat-img";
          img.src = m.media_url;
          img.alt = "";
          on(img, "click", () => { const i = imgSources.indexOf(m.media_url); if (i >= 0) lightbox.openAt(imgSources, i); });
          wrap.appendChild(img);
          b.appendChild(wrap);
        } else {
          const t = document.createElement("div");
          t.textContent = String(m.body || "");
          b.appendChild(t);
        }

        const tm = document.createElement("div");
        tm.className = "chat-time";
        tm.textContent = fmtTime(m.created_at);
        b.appendChild(tm);
        bodyEl.appendChild(b);
      });
      scrollAdminBottom();
    }

    async function fetchThreads(){
      try {
        const r = await fetch("/api/admin/chat/threads", { headers: { "Accept": "application/json" } });
        if (!r.ok) return;
        const data = await r.json();
        renderThreads(data.threads || []);
      } catch {}
    }

    async function fetchThreadMessages(){
      if (!selectedId) return;
      try {
        const r = await fetch("/api/admin/chat/thread/" + encodeURIComponent(selectedId), { headers: { "Accept": "application/json" } });
        if (!r.ok) return;
        const data = await r.json();
        if (!data || !Array.isArray(data.messages)) return;
        if (data.messages.length !== lastMsgCount) {
          lastMsgCount = data.messages.length;
          renderAdminMessages(data.messages);
        }
      } catch {}
    }

    async function sendAdmin(payload){
      if (!selectedId) return;
      try {
        const r = await fetch("/api/admin/chat/thread/" + encodeURIComponent(selectedId), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!r.ok) return;
        await fetchThreadMessages();
        await fetchThreads();
      } catch {}
    }

    function selectThread(id, label){
      selectedId = id;
      lastMsgCount = -1;
      if (titleEl) titleEl.textContent = label;
      if (formEl) formEl.hidden = false;
      fetchThreads();
      fetchThreadMessages();
      if (messagesPoll) clearInterval(messagesPoll);
      messagesPoll = setInterval(fetchThreadMessages, 2000);
      setTimeout(() => { if (inputEl) inputEl.focus(); }, 60);
    }

    if (formEl) {
      on(formEl, "submit", (e) => {
        e.preventDefault();
        const text = String(inputEl && inputEl.value || "").trim();
        if (!text) return;
        if (inputEl) inputEl.value = "";
        sendAdmin({ kind: "text", text });
      });
    }

    if (attachBtn && fileEl) {
      on(attachBtn, "click", () => fileEl.click());
      on(fileEl, "change", async () => {
        const f = fileEl.files && fileEl.files[0];
        fileEl.value = "";
        if (!f) return;
        try {
          const url = await uploadChatImage("/api/admin/chat/thread/" + encodeURIComponent(selectedId) + "/upload", f);
          if (!url) return;
          await sendAdmin({ kind: "image", media_url: url });
        } catch {}
      });
    }

    fetchThreads();
    threadsPoll = setInterval(fetchThreads, 4000);
  }
  const mobBtn = qs("[data-mobnav-btn]");
  const mobNav = qs("[data-mobnav]");
  if (mobBtn && mobNav) {
    const closeBtn = qs("[data-mobnav-close]", mobNav);

    function openMenu(){
      mobNav.hidden = false;
      document.body.style.overflow = "hidden";
    }

    function closeMenu(){
      mobNav.hidden = true;
      document.body.style.overflow = "";
    }

    function toggleMenu(){
      if (mobNav.hidden) openMenu();
      else closeMenu();
    }

    on(mobBtn, "click", (e) => {
      if (e) e.preventDefault();
      toggleMenu();
    });

    on(closeBtn, "click", (e) => {
      if (e) e.preventDefault();
      closeMenu();
    });

    on(mobNav, "click", (e) => {
      if (e.target === mobNav) closeMenu();
    });

    qsa("a", mobNav).forEach(a => on(a, "click", closeMenu));

    on(document, "keydown", (e) => {
      if (e.key === "Escape" && !mobNav.hidden) closeMenu();
    });
  }
})();

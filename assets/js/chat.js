// Ask Projectile chat. Opens from the floating button on every page except the booking page.
// Talks to /api/chat, and books a Process Review through /api/book once the visitor confirms.
(function () {
  // Works from any folder depth (for example /blog/): paths are built from where this script lives.
  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  var BASE = SCRIPT_SRC ? SCRIPT_SRC.replace(/assets\/js\/chat\.js.*$/, '') : '';
  function init() {
  var WHATSAPP = '2349071696358';
  var STORE_KEY = 'ask-projectile-chat-v1';
  var GREETING = "Hi, I'm Ask Projectile. Tell me how work gets done in your business and where it gets stuck, ask me what Projectile builds, or book a free 45-minute Process Review.";
  var STARTERS = ['What does Projectile build?', 'Which system fits my business?', 'How does an engagement work?', 'I want to book a Process Review'];

  var fab = document.getElementById('ask-projectile-fab');
  if (!fab) return;

  // ---------- state ----------
  var state = { messages: [], pending: null, booked: null };
  function save() {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }
  function load() {
    try {
      var raw = sessionStorage.getItem(STORE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.messages)) state = s;
      }
    } catch (e) { /* ignore */ }
  }

  // ---------- DOM ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var panel = el('div', 'fixed z-[60] inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[400px] sm:h-[600px] sm:max-h-[calc(100vh-2.5rem)] bg-white sm:rounded-2xl shadow-2xl border border-light-outline-variant flex flex-col overflow-hidden');
  panel.id = 'ask-projectile-chat';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Ask Projectile chat');

  var head = el('div', 'flex items-center gap-3 px-4 py-3 bg-projectile-teal text-on-projectile-teal shrink-0');
  var logo = el('span', 'w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0');
  var img = el('img', 'h-7 w-auto'); img.src = BASE + 'assets/img/emblem.svg'; img.alt = '';
  logo.appendChild(img);
  var titles = el('div', 'flex-1 min-w-0');
  titles.appendChild(el('div', 'font-headline text-[17px] font-semibold leading-tight', 'Ask Projectile'));
  titles.appendChild(el('div', 'font-body text-[12px] opacity-80', 'Answers about Projectile, and bookings'));
  var newBtn = el('button', 'px-2 py-1 rounded font-label text-[12px] opacity-90 hover:bg-white/10', 'New chat');
  newBtn.type = 'button';
  var closeBtn = el('button', 'w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 text-[22px] leading-none', '\u00d7');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close chat');
  head.appendChild(logo); head.appendChild(titles); head.appendChild(newBtn); head.appendChild(closeBtn);

  var list = el('div', 'flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3 bg-light-surface-container');
  list.setAttribute('aria-live', 'polite');

  var starters = el('div', 'flex flex-wrap gap-2 px-4 py-2 bg-light-surface-container shrink-0');

  var composer = el('form', 'flex items-end gap-2 p-3 border-t border-light-outline-variant bg-white shrink-0');
  var input = el('textarea', 'flex-1 resize-none max-h-32 rounded-xl border-light-outline-variant font-body text-body-md focus:border-projectile-teal focus:ring-projectile-teal');
  input.rows = 1;
  input.maxLength = 2000;
  input.placeholder = 'Type your message';
  input.setAttribute('aria-label', 'Message');
  var send = el('button', 'h-11 px-4 rounded-xl bg-projectile-coral text-on-projectile-coral font-label text-label-lg disabled:opacity-50', 'Send');
  send.type = 'submit';
  composer.appendChild(input); composer.appendChild(send);

  panel.appendChild(head); panel.appendChild(list); panel.appendChild(starters); panel.appendChild(composer);
  document.body.appendChild(panel);

  // ---------- rendering ----------
  function paragraphs(container, text) {
    String(text).split(/\n{2,}/).forEach(function (para) {
      var p = el('p', '');
      para.split('\n').forEach(function (line, i) {
        if (i) p.appendChild(document.createElement('br'));
        p.appendChild(document.createTextNode(line));
      });
      container.appendChild(p);
    });
  }

  function bubble(msg) {
    var mine = msg.role === 'user';
    var wrap = el('div', 'flex ' + (mine ? 'justify-end' : 'justify-start'));
    var b = el('div', (mine
      ? 'bg-projectile-teal text-on-projectile-teal rounded-2xl rounded-br-md'
      : 'bg-white text-light-on-surface border border-light-outline-variant rounded-2xl rounded-bl-md') +
      ' max-w-[85%] px-3.5 py-2.5 font-body text-body-sm flex flex-col gap-2');
    paragraphs(b, msg.content);
    if (msg.actions) {
      var row = el('div', 'flex flex-wrap gap-2 pt-1');
      msg.actions.forEach(function (a) {
        var link = el('a', 'inline-flex px-3 py-1.5 rounded-full border border-projectile-teal text-projectile-teal font-label text-label-md hover:bg-projectile-teal hover:text-on-projectile-teal', a.label);
        link.href = a.href;
        if (a.href.indexOf('http') === 0) { link.target = '_blank'; link.rel = 'noopener'; }
        row.appendChild(link);
      });
      b.appendChild(row);
    }
    wrap.appendChild(b);
    return wrap;
  }

  function bookingCard(p) {
    var card = el('div', 'bg-white border-2 border-projectile-teal rounded-2xl p-4 flex flex-col gap-3');
    var top = el('div', 'flex items-center gap-2');
    var i2 = el('img', 'h-5 w-auto'); i2.src = BASE + 'assets/img/emblem.svg'; i2.alt = '';
    top.appendChild(i2);
    top.appendChild(el('span', 'font-label text-label-md uppercase tracking-wide text-projectile-teal', 'Confirm your Process Review'));
    card.appendChild(top);
    var dl = el('dl', 'grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 font-body text-body-sm');
    [['Name', p.booking.name], ['Company', p.booking.company], ['Email', p.booking.email], ['WhatsApp', p.booking.whatsapp],
      ['When', p.slot_label], ['Need', p.booking.need], ['Suggested', p.booking.suggested_system]].forEach(function (r) {
      if (!r[1]) return;
      dl.appendChild(el('dt', 'text-light-on-surface-variant', r[0]));
      dl.appendChild(el('dd', 'text-light-on-surface break-words', r[1]));
    });
    card.appendChild(dl);
    var row = el('div', 'flex flex-wrap gap-2');
    var ok = el('button', 'px-4 py-2 rounded-lg bg-projectile-coral text-on-projectile-coral font-label text-label-lg disabled:opacity-60', 'Confirm booking');
    ok.type = 'button';
    var change = el('button', 'px-4 py-2 rounded-lg border border-light-outline-variant text-light-on-surface font-label text-label-lg', 'Change something');
    change.type = 'button';
    ok.addEventListener('click', function () { confirmBooking(ok); });
    change.addEventListener('click', function () {
      input.value = 'I want to change ';
      input.focus();
    });
    row.appendChild(ok); row.appendChild(change);
    card.appendChild(row);
    return card;
  }

  function typing() {
    var wrap = el('div', 'flex justify-start');
    wrap.id = 'ap-typing';
    var b = el('div', 'bg-white border border-light-outline-variant rounded-2xl rounded-bl-md px-4 py-3 flex gap-1');
    for (var i = 0; i < 3; i++) {
      var dot = el('span', 'w-2 h-2 rounded-full bg-projectile-teal/60 animate-pulse');
      dot.style.animationDelay = (i * 150) + 'ms';
      b.appendChild(dot);
    }
    wrap.appendChild(b);
    return wrap;
  }

  function render(busy) {
    list.textContent = '';
    list.appendChild(bubble({ role: 'assistant', content: GREETING }));
    state.messages.forEach(function (m) { list.appendChild(bubble(m)); });
    if (state.pending && !state.booked) list.appendChild(bookingCard(state.pending));
    if (busy) list.appendChild(typing());
    starters.hidden = state.messages.length > 0;
    list.scrollTop = list.scrollHeight;
  }

  STARTERS.forEach(function (t) {
    var chip = el('button', 'px-3 py-1.5 rounded-full bg-white border border-light-outline-variant font-body text-body-sm text-light-on-surface hover:border-projectile-teal', t);
    chip.type = 'button';
    chip.addEventListener('click', function () { sendMessage(t); });
    starters.appendChild(chip);
  });

  var diagnosis = el('a', 'px-3 py-1.5 rounded-full bg-projectile-teal text-on-projectile-teal font-body text-body-sm', 'Get a free business diagnosis');
  diagnosis.href = BASE + 'free-diagnosis.html';
  starters.insertBefore(diagnosis, starters.firstChild);

  // ---------- talking to the server ----------
  var busy = false;

  function history() {
    return state.messages.filter(function (m) { return !m.local; }).map(function (m) {
      return { role: m.role, content: m.content };
    });
  }

  function transcript() {
    return state.messages.filter(function (m) { return !m.local; }).map(function (m) {
      return (m.role === 'user' ? 'Visitor: ' : 'Ask Projectile: ') + m.content;
    }).join('\n');
  }

  function offline() {
    state.messages.push({
      role: 'assistant', local: true,
      content: "Sorry, I can't answer right now. You can book a Process Review on the booking page, or message the team on WhatsApp.",
      actions: [
        { label: 'Book a Process Review', href: BASE + 'book-a-review.html' },
        { label: 'WhatsApp us', href: 'https://wa.me/' + WHATSAPP }
      ]
    });
  }

  function sendMessage(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true;
    send.disabled = true;
    state.messages.push({ role: 'user', content: text });
    save();
    render(true);
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history() })
    }).then(function (res) {
      return res.json().then(function (b) { return { status: res.status, body: b }; }, function () { return { status: res.status, body: {} }; });
    }).then(function (r) {
      if (r.body && r.body.ok) {
        state.messages.push({ role: 'assistant', content: r.body.reply });
        state.pending = r.body.booking_ready ? { booking: r.body.booking, slot_label: r.body.slot_label } : null;
        if (state.pending) state.booked = null;
      } else if (r.status === 429 && r.body && r.body.error) {
        state.messages.push({ role: 'assistant', local: true, content: r.body.error });
      } else {
        offline();
      }
    }).catch(offline).then(function () {
      busy = false;
      send.disabled = false;
      save();
      render(false);
      input.focus();
    });
  }

  function confirmBooking(btn) {
    var p = state.pending;
    if (!p) return;
    btn.disabled = true;
    btn.textContent = 'Booking...';
    var b = p.booking;
    var payload = {
      source: 'chat', name: b.name, company: b.company, email: b.email, whatsapp: b.whatsapp,
      preferred_date: b.preferred_date, preferred_time: b.preferred_time, need: b.need,
      suggested_system: b.suggested_system, suggested_modules: [], suggestion_summary: '',
      pain_points: [], transcript: transcript()
    };
    var waText = 'Process Review request\n\nName: ' + b.name + '\nCompany: ' + b.company + '\nWork email: ' + b.email +
      '\nWhatsApp: ' + b.whatsapp + '\nPreferred time: ' + p.slot_label + '\nNeed: ' + b.need;
    fetch('/api/book', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().then(function (body) { return { status: res.status, body: body }; }, function () { return { status: res.status, body: {} }; });
    }).then(function (r) {
      if (r.body && r.body.ok) {
        state.booked = r.body.reference;
        state.pending = null;
        state.messages.push({
          role: 'assistant',
          content: 'You are booked. Your reference is ' + r.body.reference + '. We have emailed a confirmation to ' + r.body.email +
            ', and a principal will confirm ' + r.body.slot_label + ' with you within one business day.'
        });
      } else if (r.status === 400 && r.body && r.body.fields) {
        state.pending = null;
        state.messages.push({ role: 'assistant', local: true, content: 'Some details need fixing: ' + r.body.fields.join(', ').replace(/_/g, ' ') + '. Tell me the correct details and I will update the booking.' });
      } else {
        state.messages.push({
          role: 'assistant', local: true,
          content: "I couldn't save the booking just now. Tap below to send the same details to the team on WhatsApp.",
          actions: [{ label: 'Send on WhatsApp', href: 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(waText) }]
        });
      }
    }).catch(function () {
      state.messages.push({
        role: 'assistant', local: true,
        content: "I couldn't save the booking just now. Tap below to send the same details to the team on WhatsApp.",
        actions: [{ label: 'Send on WhatsApp', href: 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(waText) }]
      });
    }).then(function () {
      save();
      render(false);
    });
  }

  // ---------- open / close ----------
  function open() {
    panel.hidden = false;
    fab.hidden = true;
    render(busy);
    setTimeout(function () { input.focus(); }, 50);
  }
  function close() {
    panel.hidden = true;
    fab.hidden = false;
    fab.focus();
  }

  fab.addEventListener('click', function (e) { e.preventDefault(); open(); });
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
  newBtn.addEventListener('click', function () {
    state = { messages: [], pending: null, booked: null };
    save();
    render(false);
    input.focus();
  });
  composer.addEventListener('submit', function (e) {
    e.preventDefault();
    var t = input.value;
    input.value = '';
    input.style.height = '';
    sendMessage(t);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); composer.requestSubmit ? composer.requestSubmit() : composer.dispatchEvent(new Event('submit')); }
  });
  input.addEventListener('input', function () {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 128) + 'px';
  });

  load();
  fab.setAttribute('aria-label', 'Open the Ask Projectile chat');
  fab.setAttribute('aria-haspopup', 'dialog');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

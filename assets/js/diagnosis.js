// Free Business Diagnosis page. Asks one question at a time, keeps the notes beside it,
// then shows the diagnosis, the registration form and the full report. Talks to /api/diagnose.
(function () {
  var LABELS = ['What brings in the money', 'How a sale moves', 'What to protect', 'Where it slows down', 'What the numbers say'];
  var FIRST = 'What do you sell, and which part of it brings in most of your money?';
  var HINTS = [
    'For example: “We sell wigs. The ready-made ones under ₦80,000 sell the most.”',
    'For example: “She sends a DM, I reply with prices, she pays, my sister packs it, the rider collects it.”',
    'It could be your quality, your speed, how you talk to people, or anything customers mention.',
    'Think of what you were still chasing at the end of last week.',
    'A guess is fine. We will only use the figures you give us.'
  ];
  var WHATSAPP = 'https://wa.me/2349071696358';
  var STORE = 'projectile-diagnosis-v1';
  var PASS = 'projectile-diagnosis-pass';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('dx-form');
  if (!form) return;

  var fresh = function () { return { answers: [], turns: [], draft: '', brief: null, sig: '', report: null, step: 'ask', saved: null }; };
  var state = fresh();
  var held = { pass: '', left: 0, freeUsed: false, email: '' };
  var busy = false;

  function store(area, key, value) { try { window[area].setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ } }
  function recall(area, key) { try { return JSON.parse(window[area].getItem(key)); } catch (e) { return null; } }
  function save() { store('sessionStorage', STORE, state); store('localStorage', PASS, held); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }

  // The test copy supplies its own transport; the website uses the server.
  function call(body) {
    if (window.__diagnose) return window.__diagnose(body);
    return fetch('/api/diagnose', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }

  // ---------- the interview ----------
  function notes(working) {
    var list = $('dx-notes');
    list.textContent = '';
    LABELS.forEach(function (label, i) {
      var turn = state.turns[i];
      var now = i === state.answers.length;
      var row = el('li', 'py-3 border-b border-white/20 last:border-0');
      add(row, el('p', 'font-label text-label-lg ' + (turn || now ? 'text-white' : 'text-white/70'), label));
      var line = turn ? turn.note : working && i === state.answers.length - 1 ? 'Writing this down…' : now ? 'We are here' : '';
      if (line) add(row, el('p', 'mt-1 font-body text-body-md ' + (turn ? 'text-primary-90' : 'text-white/70'), line));
      list.appendChild(row);
    });
  }

  function ask() {
    var i = state.answers.length;
    var last = state.turns[i - 1];
    $('dx-intro').hidden = i > 0;
    $('dx-interview').hidden = false;
    $('dx-result').hidden = true;
    form.hidden = false;
    $('dx-count').textContent = 'Question ' + (i + 1) + ' of 5';
    $('dx-ack').hidden = !(last && last.ack);
    $('dx-ack').textContent = last ? last.ack : '';
    $('dx-question').textContent = last ? last.question : FIRST;
    $('dx-hint').textContent = HINTS[i];
    $('dx-answer').value = state.draft;
    $('dx-back').hidden = i === 0;
    $('dx-send').textContent = i === 4 ? 'Show my diagnosis' : 'Continue';
    notes(false);
  }

  function working(on, text) {
    busy = on;
    $('dx-send').disabled = on;
    $('dx-back').disabled = on;
    $('dx-answer').readOnly = on;
    if (on) $('dx-send').textContent = text;
  }
  function problem(text) { $('dx-error').hidden = !text; $('dx-error').textContent = text || ''; }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    var text = $('dx-answer').value.trim();
    if (text.length < 3) { problem('Please write a few words first.'); $('dx-answer').focus(); return; }
    problem('');
    state.answers.push(text);
    state.draft = '';
    notes(true);
    var isLast = state.answers.length === 5;
    working(true, isLast ? 'Working out your diagnosis…' : 'Reading your answer…');
    var next = call({ action: 'next', answers: state.answers });
    var brief = isLast ? call({ action: 'brief', answers: state.answers, pass: held.pass || undefined }) : null;
    // A failed note never stops the interview: the visitor's own words stand in for it.
    next = next.then(function (r) { return r && r.ok ? r : null; }, function () { return null; });
    Promise.all([next, brief]).then(function (r) {
      var turn = r[0] || { note: text.slice(0, 90), ack: '', question: isLast ? '' : ['', 'Think of your last sale. What happened, step by step, from the customer’s first message to the money landing?', 'What do you do so well that customers come back or tell others?', 'Where does work wait, get repeated or get forgotten?', 'In a normal week, about how many people ask to buy, and how many pay? Rough figures are fine.'][state.answers.length] };
      if (!isLast) { state.turns.push({ note: turn.note, ack: turn.ack, question: turn.question }); return; }
      var b = r[1];
      if (b && b.ok) {
        state.turns.push({ note: turn.note, ack: '', question: '' });
        state.brief = b.brief; state.sig = b.sig; state.step = 'brief';
        if (b.pass) { held.pass = b.pass; held.left = b.left; } else held.freeUsed = true;
        return;
      }
      state.answers.pop(); state.draft = text;
      if (b && (b.error === 'used_up' || b.error === 'free_used')) { state.step = 'finished'; return; }
      throw new Error('busy');
    }).catch(function () {
      if (state.answers.length === 5) { state.answers.pop(); state.draft = text; }
      problem('We could not finish your diagnosis just now. Your answers are safe. Please wait a minute and press the button again.');
    }).then(function () {
      working(false);
      save();
      show(true);
    });
  });

  $('dx-answer').addEventListener('input', function () { state.draft = $('dx-answer').value; problem(''); save(); });
  $('dx-back').addEventListener('click', function () {
    if (busy || !state.answers.length) return;
    state.draft = state.answers.pop();
    state.turns.length = state.answers.length;
    save(); ask(); $('dx-answer').focus();
  });

  // ---------- the diagnosis ----------
  var card = 'bg-light-surface rounded-lg border border-light-outline-variant p-gutter-lg md:p-gutter-xl';
  var button = 'inline-flex items-center justify-center px-gutter-lg py-3 rounded bg-projectile-coral text-on-projectile-coral font-label text-label-lg hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-projectile-teal disabled:opacity-60 disabled:cursor-wait';
  var quiet = 'inline-flex items-center justify-center px-gutter-lg py-3 rounded border border-projectile-teal text-projectile-teal font-label text-label-lg hover:bg-light-surface-container';

  function part(title, text) {
    if (!text) return null;
    return add(el('div', 'flex flex-col gap-1'), el('h3', 'font-headline text-title-lg text-projectile-teal', title), el('p', 'font-body text-body-md text-light-on-surface max-w-prose', text));
  }

  function briefView() {
    var b = state.brief;
    var box = el('section', card + ' flex flex-col gap-gutter-lg');
    add(box, add(el('div', 'flex flex-col gap-gutter-sm max-w-3xl'),
      el('p', 'font-label text-label-lg text-projectile-teal', 'Your first diagnosis'),
      el('h1', 'font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance', b.headline)));
    var grid = el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg lg:gap-x-section');
    var left = add(el('div', 'flex flex-col gap-gutter-lg'), part('What makes you money', b.money), part('What to protect', b.keep));
    var right = add(el('div', 'flex flex-col gap-gutter-lg'), part('Where money may be slipping', b.leak));
    if (b.calc) {
      add(right, add(el('div', 'flex flex-wrap items-baseline gap-x-gutter-md gap-y-1'),
        el('p', 'font-headline text-headline-lg text-projectile-teal', b.calc.figure),
        el('p', 'font-body text-body-md text-light-on-surface', b.calc.meaning),
        el('p', 'w-full font-body text-body-sm text-light-on-surface-variant', 'Worked out from your figures: ' + b.calc.sum + '.')));
    }
    add(right, part('Start writing this number down', b.find));
    add(grid, left, right);
    add(box, grid, add(el('div', 'bg-projectile-teal text-on-projectile-teal rounded p-gutter-lg'),
      el('h3', 'font-headline text-title-lg', 'Do this week'), el('p', 'mt-1 font-body text-body-lg max-w-prose', b.this_week)));
    return box;
  }

  function field(id, label, type, auto, placeholder) {
    var wrap = el('div', 'flex flex-col gap-gutter-xs');
    var l = el('label', 'font-label text-label-lg text-light-on-surface', label); l.htmlFor = id;
    var i = el('input', 'rounded border-light-outline-variant bg-light-surface text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-light-primary');
    i.id = id; i.type = type; i.required = true; i.autocomplete = auto; i.placeholder = placeholder;
    return add(wrap, l, i);
  }

  function registerView() {
    var box = el('section', card);
    var f = el('form', 'grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg lg:gap-x-section');
    f.id = 'dx-register';
    var list = el('ul', 'list-disc pl-5 flex flex-col gap-1 font-body text-body-md text-light-on-surface');
    ['Each step of your sale: what to keep, watch and fix', 'A plan for this week, this month and the next three months', 'How you will know each step worked', 'Two more diagnoses, for another part of the business or later on'].forEach(function (t) { list.appendChild(el('li', '', t)); });
    add(f, add(el('div', 'flex flex-col gap-gutter-md'),
      el('h2', 'font-headline text-headline-md text-light-on-surface', 'Get the full report'),
      el('p', 'font-body text-body-md text-light-on-surface-variant', 'Tell us who it is for. It opens here, and we email you a copy.'), list));
    var err = el('p', 'font-body text-body-sm text-coral-text'); err.hidden = true; err.setAttribute('role', 'alert');
    var go = el('button', button, 'Open my full report'); go.type = 'submit';
    add(f, add(el('div', 'flex flex-col gap-gutter-md'),
      field('dx-name', 'Your name', 'text', 'name', 'Chinedu Okafor'), field('dx-company', 'Business name', 'text', 'organization', 'Okafor Foods'),
      field('dx-email', 'Email', 'email', 'email', 'A Gmail address is fine'), field('dx-whatsapp', 'WhatsApp number', 'tel', 'tel', '0803 000 0000'),
      err, go, el('p', 'font-body text-body-sm text-light-on-surface-variant', 'We use these details to send your report and to talk with you about it. Nothing else.')));
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      err.hidden = true;
      openReport({ name: $('dx-name').value, company: $('dx-company').value, email: $('dx-email').value, whatsapp: $('dx-whatsapp').value }, go, function (m) { err.textContent = m; err.hidden = false; });
    });
    return add(box, f);
  }

  function openReport(contact, btn, fail) {
    busy = true;
    var label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Writing your report…';
    call({ action: 'report', answers: state.answers, brief: state.brief, sig: state.sig, contact: contact || undefined, pass: held.pass || undefined }).then(function (r) {
      if (!r || !r.ok) {
        var names = { name: 'your name', company: 'your business name', email: 'your email', whatsapp: 'your WhatsApp number' };
        var bad = r && r.fields ? 'Please check ' + r.fields.map(function (x) { return names[x] || x; }).join(' and ') + '.' : '';
        if (r && r.error === 'expired') bad = 'This diagnosis has expired. Please start again.';
        throw new Error(bad || 'We could not open your report just now. Please try again in a minute.');
      }
      if (r.pass) { held.pass = r.pass; held.left = r.left; }
      if (contact) held.email = contact.email;
      state.report = r.report; state.step = 'report'; state.saved = null;
      save();
      sendCopy(r.save_sig);
      busy = false;
      show(true);
    }).catch(function (e) {
      busy = false; btn.disabled = false; btn.textContent = label;
      fail(/^(Please|We|This)/.test(e.message) ? e.message : 'We could not open your report just now. Please try again in a minute.');
    });
  }

  function sendCopy(sig) {
    call({ action: 'save', answers: state.answers, brief: state.brief, sig: state.sig, report: state.report, pass: held.pass, save_sig: sig })
      .then(function (r) { state.saved = Boolean(r && r.ok); if (r && r.trial) state.saved = 'trial'; }, function () { state.saved = false; })
      .then(function () { save(); var n = $('dx-saved'); if (n) savedLine(n); });
  }
  function savedLine(n) {
    n.textContent = state.saved === 'trial' ? 'On the live site, this is where the report is emailed and added to your Google Sheet.'
      : state.saved === true ? 'We have emailed a copy to ' + (held.email || 'you') + '.'
      : state.saved === false ? 'We could not email your copy. Please keep this page open and send us a message on WhatsApp.' : 'Emailing your copy…';
  }

  function reportView() {
    var r = state.report;
    var box = el('section', card + ' flex flex-col gap-gutter-xl');
    var saved = el('p', 'font-body text-body-md text-light-on-surface-variant'); saved.id = 'dx-saved'; savedLine(saved);
    add(box, add(el('div', 'flex flex-col gap-1'), el('h2', 'font-headline text-headline-md text-light-on-surface', r ? 'Your full report' : 'Your full report is on its way'), saved));
    if (!r) { add(box, el('p', 'font-body text-body-md max-w-prose', 'We could not finish it on this page. A member of our team has your answers and will send it to you.')); return box; }
    var tone = { keep: ['Keep', 'bg-pale-teal text-projectile-teal'], watch: ['Watch', 'bg-light-surface-container-high text-charcoal'], fix: ['Fix', 'bg-pale-coral text-coral-text'] };
    var ol = el('ol', 'mt-gutter-sm');
    r.steps.forEach(function (s) {
      var t = tone[s.state];
      add(ol, add(el('li', 'grid grid-cols-[72px,minmax(0,1fr)] gap-gutter-md py-3 border-b border-light-outline-variant last:border-0'),
        add(el('div', ''), el('span', 'inline-block px-3 py-1 rounded font-label text-label-lg ' + t[1], t[0])),
        add(el('div', ''), el('p', 'font-label text-body-md font-semibold text-light-on-surface', s.step), el('p', 'font-body text-body-md text-light-on-surface-variant max-w-prose', s.note))));
    });
    add(box, add(el('div', ''), el('h3', 'font-headline text-headline-sm text-projectile-teal', 'How your sale moves'), ol));
    var plan = el('div', 'grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg');
    r.plan.forEach(function (p) {
      add(plan, add(el('div', 'flex flex-col gap-gutter-sm border-t-2 border-projectile-teal pt-gutter-md'),
        el('h4', 'font-headline text-title-lg text-light-on-surface', p.when), el('p', 'font-body text-body-md text-light-on-surface', p.action),
        p.why && el('p', 'font-body text-body-sm text-light-on-surface-variant', 'Why: ' + p.why),
        p.measure && el('p', 'font-body text-body-sm text-light-on-surface-variant', 'How you will know: ' + p.measure)));
    });
    add(box, add(el('div', 'flex flex-col gap-gutter-md'), el('h3', 'font-headline text-headline-sm text-projectile-teal', 'The plan'), plan));
    add(box, add(el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg lg:gap-x-section'), part('What we would confirm with you', r.check), part('Where a system could help', r.fit)));
    return box;
  }

  function closing() {
    var box = el('section', 'flex flex-col gap-gutter-md');
    var review = el('a', button, 'Book a free Process Review'); review.href = 'book-a-review.html';
    var row = add(el('div', 'flex flex-wrap gap-gutter-md'), review);
    if (held.pass && held.left > 0) {
      var again = el('button', quiet, 'Start another diagnosis'); again.type = 'button';
      again.addEventListener('click', restart);
      add(row, again);
    }
    return add(box, el('p', 'font-body text-body-md text-light-on-surface max-w-prose', 'This is a first diagnosis based only on what you told us. In a free 45-minute Process Review, one of our principals goes through it with you and checks it against how the business really runs.'),
      row, held.pass ? el('p', 'font-body text-body-sm text-light-on-surface-variant', held.left > 0 ? 'Diagnoses left: ' + held.left : 'You have used all your free diagnoses.') : null);
  }

  function restart() { state = fresh(); save(); problem(''); show(true); }

  function finishedView() {
    var wa = el('a', quiet, 'Message us on WhatsApp'); wa.href = WHATSAPP; wa.target = '_blank'; wa.rel = 'noopener';
    var review = el('a', button, 'Book a free Process Review'); review.href = 'book-a-review.html';
    return add(el('section', card + ' flex flex-col gap-gutter-md'),
      el('h1', 'font-headline text-headline-md text-light-on-surface', 'You have used your free diagnoses'),
      el('p', 'font-body text-body-lg text-light-on-surface-variant max-w-prose', 'The next step is a conversation. Book a free Process Review and one of our principals will look at your business with you.'),
      add(el('div', 'flex flex-wrap gap-gutter-md'), review, wa));
  }

  function show(move) {
    if (state.step === 'ask') {
      if (held.pass ? held.left < 1 : held.freeUsed && !state.answers.length) state.step = 'finished';
      else { ask(); if (move) $('dx-answer').focus(); return; }
    }
    $('dx-intro').hidden = true;
    $('dx-interview').hidden = true;
    var out = $('dx-result');
    out.hidden = false;
    out.textContent = '';
    if (state.step === 'finished') add(out, finishedView());
    else {
      add(out, briefView());
      if (state.step === 'report') add(out, reportView(), closing());
      else if (held.pass) {
        var err = el('p', 'font-body text-body-sm text-coral-text'); err.hidden = true; err.setAttribute('role', 'alert');
        var go = el('button', button + ' self-start', 'Open my full report'); go.type = 'button';
        go.addEventListener('click', function () { if (!busy) openReport(null, go, function (m) { err.textContent = m; err.hidden = false; }); });
        add(out, go, err);
      } else add(out, registerView());
    }
    if (move) {
      var target = state.step === 'report' ? out.children[1] : out;
      target.setAttribute('tabindex', '-1');
      target.style.outline = 'none';
      target.focus({ preventScroll: true });
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 96 });
    }
  }

  window.__diagnosisReset = function () { held = { pass: '', left: 0, freeUsed: false, email: '' }; restart(); };

  var s = recall('sessionStorage', STORE);
  if (s && Array.isArray(s.answers) && Array.isArray(s.turns)) state = s;
  var h = recall('localStorage', PASS);
  if (h && typeof h === 'object') held = Object.assign(held, h);
  show(false);
})();

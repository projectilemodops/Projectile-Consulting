// Free Business Diagnosis page. Asks one question at a time, keeps the notes beside it,
// asks where to send the report, shows it, and books the review that leads to the full one. Talks to /api/diagnose.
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
  var STORE = 'projectile-diagnosis-v3';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('dx-form');
  if (!form) return;

  var fresh = function () { return { answers: [], turns: [], draft: '', report: null, sig: '', step: 'ask', contact: {}, lead: null, booked: null }; };
  var state = fresh();
  var busy = false;

  function store(area, key, value) { try { window[area].setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ } }
  function recall(area, key) { try { return JSON.parse(window[area].getItem(key)); } catch (e) { return null; } }
  function save() { store('sessionStorage', STORE, state); }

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
    $('dx-contact').hidden = true;
    $('dx-count').textContent = 'Question ' + (i + 1) + ' of 5';
    $('dx-ack').hidden = !(last && last.ack);
    $('dx-ack').textContent = last ? last.ack : '';
    $('dx-question').textContent = last ? last.question : FIRST;
    $('dx-hint').textContent = HINTS[i];
    $('dx-answer').value = state.draft;
    $('dx-back').hidden = i === 0;
    $('dx-send').textContent = i === 4 ? 'Finish' : 'Continue';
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
    working(true, 'Reading your answer…');
    var next = call({ action: 'next', answers: state.answers });
    // A failed note never stops the interview: the visitor's own words stand in for it.
    next = next.then(function (r) { return r && r.ok ? r : null; }, function () { return null; });
    next.then(function (r) {
      var turn = r || { note: text.slice(0, 90), ack: '', question: isLast ? '' : ['', 'Think of your last sale. What happened, step by step, from the customer’s first message to the money landing?', 'What do you do so well that customers come back or tell others?', 'Where does work wait, get repeated or get forgotten?', 'In a normal week, about how many people ask to buy, and how many pay? Rough figures are fine.'][state.answers.length] };
      state.turns.push({ note: turn.note, ack: isLast ? '' : turn.ack, question: turn.question });
      if (isLast) state.step = 'contact';
    }).then(function () {
      working(false);
      save();
      show(true);
    });
  });

  $('dx-answer').addEventListener('input', function () { state.draft = $('dx-answer').value; problem(''); save(); });
  $('dx-back').addEventListener('click', function () {
    if (!busy && state.answers.length) goBack();
  });

  // ---------- where to send it ----------
  function goBack() {
    state.draft = state.answers.pop();
    state.turns.length = state.answers.length;
    state.step = 'ask';
    save(); ask(); $('dx-answer').focus();
  }
  function contactView() {
    $('dx-intro').hidden = true;
    $('dx-interview').hidden = false;
    $('dx-result').hidden = true;
    form.hidden = true;
    $('dx-contact').hidden = false;
    var box = $('dx-contact-fields');
    box.textContent = '';
    var wa = field('whatsapp', 'WhatsApp number (optional)', 'tel', 'tel', '0803 000 0000');
    wa.querySelector('input').required = false;
    add(box, field('name', 'Your name', 'text', 'name', 'Chinedu Okafor'), field('email', 'Email', 'email', 'email', 'A Gmail address is fine'), wa);
    notes(false);
  }
  $('dx-contact-back').addEventListener('click', function () { if (!busy) goBack(); });
  $('dx-contact').addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    var err = $('dx-contact-error'), go = $('dx-contact-send');
    var set = function (on) { busy = on; go.disabled = on; $('dx-contact-back').disabled = on; go.textContent = on ? 'Writing your report…' : 'Show my report'; };
    err.hidden = true; set(true);
    var tries = 0;
    // A busy minute or a dropped connection is retried twice before the visitor sees an error.
    var write = function () {
      return call({ action: 'report', answers: state.answers, contact: state.contact }).then(function (r) { return r; }, function () { return null; }).then(function (r) {
        if ((r && r.error !== 'busy') || tries >= 2) return r;
        tries++;
        go.textContent = tries === 1 ? 'Still writing…' : 'Almost there…';
        return new Promise(function (done) { setTimeout(done, tries * 8000); }).then(write);
      });
    };
    write().then(function (r) {
      set(false);
      if (r && r.ok) {
        state.report = r.report; state.sig = r.sig; state.step = 'report'; state.lead = null;
        save(); show(true); sendCopy(); return;
      }
      if (r && r.error === 'free_used') { state.step = 'finished'; save(); show(true); return; }
      var names = { name: 'your name', email: 'your email', whatsapp: 'your WhatsApp number' };
      err.textContent = r && r.fields ? 'Please check ' + r.fields.map(function (x) { return names[x]; }).join(' and ') + '.' : !r ? 'We could not reach our server. Please check your internet connection and press the button again. Your answers are safe.' : 'We could not finish your report just now. Your answers are safe. Please wait a minute and press the button again.';
      err.hidden = false;
    });
  });

  // Emails the report and files it for the team, while the visitor reads it on the page.
  function sendCopy() {
    call({ action: 'lead', answers: state.answers, report: state.report, sig: state.sig, contact: state.contact }).then(function (r) { return r; }, function () { return null; }).then(function (r) {
      state.lead = r && r.ok ? { reference: r.reference, email: r.email, trial: r.trial } : { failed: true };
      save();
      if ($('dx-sent')) sentLine($('dx-sent'));
    });
  }
  function sentLine(n) {
    var l = state.lead;
    n.textContent = !l ? 'Emailing your copy…' : l.failed ? 'We could not email your copy just now. Please save or screenshot this page.' : l.trial ? 'On the live site, a copy is now emailed to ' + l.email + '.' : 'We have emailed a copy to ' + l.email + '.';
  }

  // ---------- the diagnosis ----------
  var card = 'bg-light-surface rounded-lg border border-light-outline-variant p-gutter-lg md:p-gutter-xl';
  var button = 'inline-flex items-center justify-center px-gutter-lg py-3 rounded bg-projectile-coral text-on-projectile-coral font-label text-label-lg hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-projectile-teal disabled:opacity-60 disabled:cursor-wait';
  var quiet = 'inline-flex items-center justify-center px-gutter-lg py-3 rounded border border-projectile-teal text-projectile-teal font-label text-label-lg hover:bg-light-surface-container';

  var inputCls = 'rounded border-light-outline-variant bg-light-surface text-light-on-surface font-body text-body-md focus:border-light-primary focus:ring-light-primary';

  function group(title) { return add(el('section', 'flex flex-col gap-gutter-sm'), el('h2', 'font-headline text-headline-sm text-projectile-teal', title)); }
  function proof(said) { return said && el('p', 'mt-1 font-body text-body-sm text-light-on-surface-variant', 'You said: “' + said + '”'); }

  function reportView() {
    var r = state.report;
    var box = el('article', card + ' flex flex-col gap-gutter-xl');
    add(box, add(el('div', 'flex flex-col gap-gutter-sm max-w-3xl'),
      el('p', 'font-label text-label-lg text-projectile-teal', 'Your preliminary report'),
      el('h1', 'font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance', r.headline),
      el('p', 'font-body text-body-lg text-light-on-surface-variant max-w-prose', r.money)));
    var sent = el('p', 'font-body text-body-sm text-light-on-surface-variant'); sent.id = 'dx-sent'; sent.setAttribute('role', 'status'); sentLine(sent);
    add(box.firstChild, sent);

    var good = group('What is working');
    r.working.forEach(function (w) { add(good, add(el('div', 'py-gutter-sm'), el('p', 'font-body text-body-md text-light-on-surface', w.point), proof(w.said))); });
    if (r.calc) {
      add(good, add(el('div', 'mt-gutter-sm border-t border-light-outline-variant pt-gutter-md'),
        el('p', 'font-label text-label-lg text-light-on-surface', 'What your figures show'),
        el('p', 'mt-1 font-headline text-headline-lg text-projectile-teal', r.calc.figure),
        el('p', 'font-body text-body-md text-light-on-surface', r.calc.meaning),
        el('p', 'font-body text-body-sm text-light-on-surface-variant', 'Worked out from your figures: ' + r.calc.sum + '.')));
    }
    var bad = group('Where it is going wrong');
    r.wrong.forEach(function (w) {
      add(bad, add(el('div', 'rounded bg-pale-coral p-gutter-md'),
        !w.said && el('p', 'mb-1 font-label text-label-lg text-coral-text', 'Worth checking'),
        el('p', 'font-body text-body-md font-semibold text-light-on-surface', w.point),
        w.effect && el('p', 'mt-1 font-body text-body-md text-light-on-surface', w.effect), proof(w.said)));
    });
    add(box, add(el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl lg:gap-x-section'), good, bad));

    var last = el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl rounded bg-projectile-teal text-on-projectile-teal p-gutter-lg md:p-gutter-xl');
    if (r.lacking.length) {
      var ul = el('ul', 'mt-gutter-sm list-disc pl-5 flex flex-col gap-gutter-sm font-body text-body-md');
      r.lacking.forEach(function (t) { ul.appendChild(el('li', '', t)); });
      add(last, add(el('div', ''), el('h2', 'font-headline text-headline-sm', 'What is missing'), ul));
    }
    add(last, add(el('div', ''), el('h2', 'font-headline text-headline-sm', 'What a system could look like'), el('p', 'mt-gutter-sm font-body text-body-md', r.system)));
    return add(box, last);
  }

  function field(key, label, type, auto, placeholder) {
    var l = el('label', 'font-label text-label-lg text-light-on-surface', label); l.htmlFor = 'dx-' + key;
    var i = el('input', inputCls);
    i.id = 'dx-' + key; i.type = type; i.required = true; i.autocomplete = auto; i.placeholder = placeholder || '';
    i.value = state.contact[key] || '';
    i.addEventListener('input', function () { state.contact[key] = i.value; save(); });
    return add(el('div', 'flex flex-col gap-gutter-xs'), l, i);
  }

  function isoDay(add) {
    var d = new Date(Date.now() + 3600000 + add * 86400000); // Lagos is one hour ahead of UTC
    return d.toISOString().slice(0, 10);
  }

  function bookView() {
    var f = el('form', card + ' grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl lg:gap-x-section');
    f.id = 'dx-book';
    var list = el('ul', 'list-disc pl-5 flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface');
    ['The review is free. A principal checks these findings with you, including anything marked “Worth checking”.', 'If you decide to work with us, we agree a retainer and study the business in more depth.', 'You then get the full report: all our findings, and the system we propose for you.'].forEach(function (t) { list.appendChild(el('li', '', t)); });
    add(f, add(el('div', 'flex flex-col gap-gutter-md'),
      el('h2', 'font-headline text-headline-md text-light-on-surface', 'Go through this with our team'),
      el('p', 'font-body text-body-md text-light-on-surface-variant max-w-prose', 'This report shows what is happening. Finding the right answer takes a conversation. Book a free 45-minute review, and we will take it from here.'), list));

    var time = el('select', inputCls); time.id = 'dx-preferred_time'; time.required = true;
    [['', 'Choose a time'], ['09:00', '9:00 am'], ['10:00', '10:00 am'], ['11:00', '11:00 am'], ['12:00', '12:00 pm'], ['13:00', '1:00 pm'], ['14:00', '2:00 pm'], ['15:00', '3:00 pm'], ['16:00', '4:00 pm']].forEach(function (o) {
      var op = el('option', '', o[1]); op.value = o[0]; time.appendChild(op);
    });
    time.value = state.contact.preferred_time || '';
    time.addEventListener('change', function () { state.contact.preferred_time = time.value; save(); });
    var tl = el('label', 'font-label text-label-lg text-light-on-surface', 'Preferred time'); tl.htmlFor = time.id;
    var date = field('preferred_date', 'Preferred date', 'date', 'off');
    var di = date.querySelector('input'); di.min = isoDay(1); di.max = isoDay(90);

    var err = el('p', 'font-body text-body-sm text-coral-text'); err.hidden = true; err.setAttribute('role', 'alert');
    var go = el('button', button, 'Book my review'); go.type = 'submit';
    var two = function (a, b) { return add(el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-gutter-md'), a, b); };
    add(f, add(el('div', 'flex flex-col gap-gutter-md'),
      two(field('name', 'Your name', 'text', 'name', 'Chinedu Okafor'), field('company', 'Business name', 'text', 'organization', 'Okafor Foods')),
      two(field('email', 'Email', 'email', 'email', 'A Gmail address is fine'), field('whatsapp', 'WhatsApp number', 'tel', 'tel', '0803 000 0000')),
      two(date, add(el('div', 'flex flex-col gap-gutter-xs'), tl, time)),
      el('p', '-mt-2 font-body text-body-sm text-light-on-surface-variant', 'Monday to Friday, Lagos time.'),
      err, go, el('p', 'font-body text-body-sm text-light-on-surface-variant', 'We use these details to prepare for your review and to reach you about it. Nothing else.')));

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      var day = new Date(di.value + 'T12:00:00Z').getUTCDay();
      if (day === 0 || day === 6) { err.textContent = 'Please choose a day from Monday to Friday.'; err.hidden = false; return; }
      busy = true; err.hidden = true; go.disabled = true; go.textContent = 'Booking…';
      var c = state.contact;
      call({ action: 'book', answers: state.answers, report: state.report, sig: state.sig, contact: c, lead: state.lead && state.lead.reference }).then(function (r) { return r; }, function () { return null; }).then(function (r) {
        busy = false; go.disabled = false; go.textContent = 'Book my review';
        if (r && r.ok) { state.booked = { reference: r.reference, slot: r.slot_label, email: r.email, trial: r.trial }; state.step = 'booked'; save(); show(true); return; }
        err.textContent = '';
        if (r && r.error === 'invalid') {
          var names = { name: 'your name', company: 'your business name', email: 'your email', whatsapp: 'your WhatsApp number', preferred_date: 'the date', preferred_time: 'the time' };
          err.textContent = 'Please check ' + r.fields.map(function (x) { return names[x] || x; }).join(', ') + '.';
        } else {
          err.textContent = 'We could not save your booking just now. ';
          var a = el('a', 'underline', 'Send it to us on WhatsApp instead.'); a.target = '_blank'; a.rel = 'noopener';
          a.href = WHATSAPP + '?text=' + encodeURIComponent('Process Review request\n\nName: ' + c.name + '\nBusiness: ' + c.company + '\nEmail: ' + c.email + '\nPreferred time: ' + c.preferred_date + ', ' + c.preferred_time + '\n\nPreliminary report: ' + state.report.headline);
          err.appendChild(a);
        }
        err.hidden = false;
      });
    });
    return f;
  }

  function bookedView() {
    var b = state.booked;
    return add(el('section', card + ' flex flex-col gap-gutter-md'),
      el('h2', 'font-headline text-headline-md text-light-on-surface', 'Your review is requested'),
      el('p', 'font-body text-body-lg text-light-on-surface max-w-prose', b.slot + '. A principal will confirm the time with you within one business day.'),
      el('p', 'font-body text-body-md text-light-on-surface-variant max-w-prose', b.trial
        ? 'On the live site, this preliminary report would now be emailed to ' + b.email + ' and to your team, and added to your Google Sheet.'
        : 'We have emailed this preliminary report to ' + b.email + '. Our team has it too, and will read it before you speak. Your reference is ' + b.reference + '.'));
  }

  function restart() { state = fresh(); save(); problem(''); show(true); }

  function finishedView() {
    var wa = el('a', quiet, 'Message us on WhatsApp'); wa.href = WHATSAPP; wa.target = '_blank'; wa.rel = 'noopener';
    var review = el('a', button, 'Book a free Process Review'); review.href = 'book-a-review';
    return add(el('section', card + ' flex flex-col gap-gutter-md'),
      el('h1', 'font-headline text-headline-md text-light-on-surface', 'That is all the free reports for today'),
      el('p', 'font-body text-body-lg text-light-on-surface-variant max-w-prose', 'The next step is a conversation. Book a free Process Review and our team will look at your business with you.'),
      add(el('div', 'flex flex-wrap gap-gutter-md'), review, wa));
  }

  function show(move) {
    if (state.step === 'ask') { ask(); if (move) $('dx-answer').focus(); return; }
    $('dx-contact-fields').textContent = ''; // the booking form reuses these field names
    if (state.step === 'contact') { contactView(); if (move) { $('dx-name').focus({ preventScroll: true }); window.scrollTo({ top: $('dx-contact').getBoundingClientRect().top + window.scrollY - 96 }); } return; }
    $('dx-intro').hidden = true;
    $('dx-interview').hidden = true;
    var out = $('dx-result');
    out.hidden = false;
    out.textContent = '';
    if (state.step === 'finished') add(out, finishedView());
    else {
      var again = el('button', 'self-start py-3 font-label text-label-lg text-projectile-teal underline underline-offset-4', 'Start again with another business'); again.type = 'button';
      again.addEventListener('click', restart);
      add(out, reportView(), state.step === 'booked' ? bookedView() : bookView(), again);
    }
    if (move) {
      var target = state.step === 'booked' ? out.children[1] : out;
      target.setAttribute('tabindex', '-1');
      target.style.outline = 'none';
      target.focus({ preventScroll: true });
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 96 });
    }
  }

  window.__diagnosisReset = restart;

  var s = recall('sessionStorage', STORE);
  if (s && Array.isArray(s.answers) && Array.isArray(s.turns)) state = Object.assign(fresh(), s);
  show(false);
  // The page closed before the copy went out: send it now. The sheet files each person once.
  if (state.report && (!state.lead || state.lead.failed)) { state.lead = null; if ($('dx-sent')) sentLine($('dx-sent')); sendCopy(); }
})();

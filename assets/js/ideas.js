// The Idea bank screen: what Ask Projectile has been taught. Used by /admin.
// ProjectileIdeas(box, api, flash) draws into `box`; api(action, data) returns a promise.
window.ProjectileIdeas = function (box, api, flash) {
  var ideas = [];
  var drafts = [];

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function btn(text, cls, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; }
  var main = 'px-4 py-2 rounded bg-projectile-coral text-on-projectile-coral font-label text-label-lg disabled:opacity-60';
  var plain = 'px-3 py-2 rounded border border-light-outline-variant bg-white text-[14px] hover:border-projectile-teal disabled:opacity-60';
  var input = 'w-full rounded border-light-outline-variant focus:border-projectile-teal focus:ring-projectile-teal';
  var card = 'bg-white rounded-xl border border-light-outline-variant p-4 sm:p-5';

  function wait(b, text, promise) {
    var old = b.textContent; b.disabled = true; b.textContent = text;
    return promise.catch(function (e) { flash(e.message, 'error'); }).then(function () { b.disabled = false; b.textContent = old; });
  }
  function save(idea) { return api('ideas-save', { idea: idea }).then(function (r) { idea.id = r.id || idea.id; }); }

  // ---------- add ----------
  var notes = el('textarea', input); notes.id = 'idea-notes'; notes.rows = 7; notes.maxLength = 12000;
  notes.placeholder = 'Paste a page from a book, your own notes, or a lesson from a client.';
  var source = el('input', input); source.id = 'idea-source'; source.maxLength = 160; source.placeholder = 'For example: a book title, or “my own experience”';
  var draftBox = el('div', 'flex flex-col gap-3');
  var lists = el('div', 'flex flex-col gap-8');
  var status = el('div', 'mt-3 flex flex-col gap-2 text-[14px]');

  function label(text, control) { var l = el('label', 'text-[14px] font-medium', text); l.htmlFor = control.id; return add(el('div', 'flex flex-col gap-1.5'), l, control); }

  var turn = btn('Turn into ideas', main, function (b) {
    if (notes.value.trim().length < 20) { flash('Please paste a little more text.', 'error'); return; }
    wait(b, 'Reading your notes...', api('ideas-draft', { notes: notes.value }).then(function (r) {
      drafts = r.ideas.map(function (i) { i.source = source.value.trim(); i.status = 'In use'; return i; }).concat(drafts);
      drawDrafts();
      flash('Check each idea below, change what you like, then add it.', 'info');
    }));
  });
  var own = btn('Write one myself', plain, function () { drafts.unshift({ title: '', idea: '', use_when: '', source: source.value.trim(), status: 'In use' }); drawDrafts(); var f = draftBox.querySelector('input'); if (f) f.focus(); });

  add(box,
    el('h1', 'font-headline text-[26px] font-semibold', 'Idea bank'),
    el('p', 'text-[15px] text-light-on-surface-variant mt-1 max-w-2xl', 'What you add here changes how Ask Projectile thinks. An idea in use reaches the website in about two minutes, with no redeploy.'),
    add(el('div', card + ' mt-5 flex flex-col gap-4'), label('Your notes', notes), label('Where it came from (only you see this)', source), add(el('div', 'flex flex-wrap gap-2'), turn, own)),
    add(el('div', 'mt-4'), draftBox), add(el('div', 'mt-8'), lists));

  function editor(idea, onSave, onCancel, saveText) {
    var id = 'i' + Math.random().toString(36).slice(2);
    var t = el('input', input); t.id = id + 't'; t.maxLength = 80; t.value = idea.title;
    var d = el('textarea', input); d.id = id + 'd'; d.rows = 3; d.maxLength = 600; d.value = idea.idea;
    var u = el('input', input); u.id = id + 'u'; u.maxLength = 300; u.value = idea.use_when; u.placeholder = 'delivery, rider, late, waiting';
    // Typing is kept if another card is saved first.
    t.addEventListener('input', function () { if (onSave.live) idea.title = t.value; });
    d.addEventListener('input', function () { if (onSave.live) idea.idea = d.value; });
    u.addEventListener('input', function () { if (onSave.live) idea.use_when = u.value; });
    return add(el('div', card + ' flex flex-col gap-3 border-projectile-teal'), label('Title', t), label('The idea', d), label('Use it when they mention these words (or write “always”)', u),
      add(el('div', 'flex flex-wrap gap-2'), btn(saveText, main, function (b) {
        if (!t.value.trim() || !d.value.trim()) { flash('Please add a title and the idea.', 'error'); return; }
        onSave({ id: idea.id, title: t.value.trim(), idea: d.value.trim(), use_when: u.value.trim() || 'always', source: idea.source, status: idea.status === 'Waiting' ? 'In use' : idea.status }, b);
      }), btn(onCancel.text, plain, onCancel.run)));
  }

  function drawDrafts() {
    draftBox.textContent = '';
    if (drafts.length) add(draftBox, el('h2', 'font-headline text-[18px] font-semibold', 'Ready to add'));
    drafts.forEach(function (d) {
      var gone = function () { drafts.splice(drafts.indexOf(d), 1); drawDrafts(); };
      var keep = function (v, b) { wait(b, 'Adding...', save(v).then(function () { ideas.unshift(v); gone(); draw(); flash('Added. Ask Projectile will start using it in about two minutes.', 'info'); })); };
      keep.live = true;
      add(draftBox, editor(d, keep, { text: 'Discard', run: gone }, 'Add to the idea bank'));
    });
  }

  // ---------- the bank ----------
  function row(i) {
    var holder = el('div', '');
    function view() {
      holder.textContent = '';
      var set = function (to, text) { return function (b) { var was = i.status; i.status = to; wait(b, 'Saving...', save(i).then(function () { flash(text, 'info'); }, function (e) { i.status = was; throw e; }).then(draw)); }; };
      add(holder, add(el('div', card),
        el('h3', 'font-headline text-[17px] font-semibold', i.title),
        el('p', 'mt-1 text-[15px] max-w-3xl', i.idea),
        el('p', 'mt-2 text-[13px] text-light-on-surface-variant', 'Used when they mention: ' + i.use_when + (i.source ? ' · ' + i.source : '')),
        add(el('div', 'mt-3 flex flex-wrap gap-2'),
          i.status === 'In use' ? btn('Turn off', plain, set('Off', 'Turned off.')) : btn(i.status === 'Waiting' ? 'Approve' : 'Turn on', i.status === 'Waiting' ? main : plain, set('In use', 'In use. Ask Projectile will apply it in about two minutes.')),
          btn('Edit', plain, function () {
            holder.textContent = '';
            add(holder, editor(i, function (v, b) { wait(b, 'Saving...', save(v).then(function () { Object.assign(i, v); draw(); flash('Saved.', 'info'); })); }, { text: 'Cancel', run: view }, i.status === 'Waiting' ? 'Save and approve' : 'Save'));
          }),
          askDelete())));
    }
    function askDelete() {
      var sure = false;
      return btn('Delete', plain + ' text-coral-text', function (b) {
        if (!sure) { sure = true; b.textContent = 'Press again to delete'; setTimeout(function () { sure = false; if (!b.disabled) b.textContent = 'Delete'; }, 4000); return; }
        wait(b, 'Deleting...', api('ideas-delete', { id: i.id }).then(function () { ideas.splice(ideas.indexOf(i), 1); draw(); }));
      });
    }
    view();
    return holder;
  }

  function draw() {
    lists.textContent = '';
    [['Waiting', 'Learned from visitors, waiting for you', 'Ask Projectile noticed these patterns in what people told it. Approve the true and useful ones. It does not use them until you do.'],
      ['In use', 'In use', ''], ['Off', 'Turned off', '']].forEach(function (g) {
      var some = ideas.filter(function (i) { return i.status === g[0]; });
      if (!some.length && g[0] !== 'In use') return;
      var sec = add(el('section', 'flex flex-col gap-3'), el('h2', 'font-headline text-[18px] font-semibold', g[1] + ' (' + some.length + ')'), g[2] ? el('p', '-mt-2 text-[14px] text-light-on-surface-variant max-w-2xl', g[2]) : null);
      if (!some.length) add(sec, el('p', 'text-[15px] text-light-on-surface-variant', 'Nothing added yet. Ask Projectile is working from its built-in starter ideas.'));
      some.forEach(function (i) { add(sec, row(i)); });
      add(lists, sec);
    });
    add(lists, add(el('section', card), el('h2', 'font-headline text-[18px] font-semibold', 'AI connections'),
      el('p', 'mt-1 mb-3 text-[14px] text-light-on-surface-variant', 'Sends one short test message to each AI you have connected.'),
      btn('Test the connections', plain, function (b) {
        wait(b, 'Testing...', api('ai-status').then(function (r) {
          status.textContent = '';
          if (!r.providers.length) add(status, el('p', '', 'No AI keys are set.'));
          r.providers.forEach(function (p) { add(status, el('p', p.working ? 'text-projectile-teal' : 'text-coral-text', p.label + ' (' + p.model + '): ' + (p.working ? 'working, ' + p.seconds + ' seconds' : p.problem))); });
        }));
      }), status));
  }

  return {
    load: function () {
      lists.textContent = ''; add(lists, el('p', 'text-light-on-surface-variant', 'Loading ideas...'));
      return api('ideas-list').then(function (r) { ideas = r.ideas; draw(); }, function (e) { ideas = []; draw(); flash(e.message, 'error'); });
    }
  };
};

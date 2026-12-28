(function () {
  // Older links end in .html. Show the short address instead (both hosts serve it).
  var old = location.pathname.match(/^\/(?:(what-we-build|who-we-serve|how-we-work|case-studies|our-story|book-a-review|free-diagnosis)\.html|((?:blog\/)?)index\.html)$/);
  if (old && window.history.replaceState) window.history.replaceState(null, '', '/' + (old[1] || old[2] || '') + location.search + location.hash);

  // Where Process Review requests go. Change these if the contact details change.
  var PROJECTILE_EMAIL = 'projectilemodops@gmail.com';
  var PROJECTILE_WHATSAPP = '2349071696358';

      var menuBtn = document.getElementById('mobile-menu-btn');
      var mobileMenu = document.getElementById('mobile-menu');
      if (menuBtn && mobileMenu) {
        menuBtn.addEventListener('click', function () {
          var isHidden = mobileMenu.hasAttribute('hidden');
          if (isHidden) {
            mobileMenu.removeAttribute('hidden');
            menuBtn.setAttribute('aria-expanded', 'true');
          } else {
            mobileMenu.setAttribute('hidden', '');
            menuBtn.setAttribute('aria-expanded', 'false');
          }
        });
      }

      var form = document.getElementById('review-form');
      var confirmation = document.getElementById('review-confirmation');
      var confirmationText = document.getElementById('confirmation-text');
      var resetBtn = document.getElementById('reset-form-btn');

      // ---------- Ask Projectile ----------
      var MODULE_HINTS = [
        { name: 'Revenue', words: ['lead', 'sales', 'customer', 'client', 'follow', 'crm', 'order', 'pipeline', 'prospect', 'telesales', 'deal', 'buyer', 'complaint', 'support', 'ticket'] },
        { name: 'Control', words: ['approv', 'requisition', 'expense', 'spend', 'payment', 'finance', 'money', 'leak', 'fraud', 'cash', 'budget', 'procure', 'purchase', 'audit', 'stock', 'inventory', 'asset'] },
        { name: 'Reporting', words: ['report', 'dashboard', 'month end', 'month-end', 'numbers', 'visibility', 'single view', 'spreadsheet', 'excel', 'kpi', 'performance'] },
        { name: 'People', words: ['staff', 'employee', 'leave', 'attendance', 'hr', 'clock', 'payroll', 'team chat', 'onboard', 'hiring'] },
        { name: 'Front Door', words: ['login', 'sign-in', 'sign in', 'access', 'password', 'tools', "don't talk", 'scattered', 'different apps', 'departments'] },
        { name: 'Automation & AI', words: ['remind', 'alert', 'sms', 'whatsapp message', 'notify', 'automat', 'manual', 're-type', 'retype'] }
      ];

      function localSuggestion(text) {
        var t = text.toLowerCase();
        var scored = MODULE_HINTS.map(function (m) {
          var n = 0;
          m.words.forEach(function (w) { if (t.indexOf(w) !== -1) n++; });
          return { name: m.name, n: n };
        }).filter(function (m) { return m.n > 0; }).sort(function (x, y) { return y.n - x.n; });
        var small = /\b(salesperson|sales rep|freelance|just me|small sales team|small team|solo|myself)\b/.test(t);
        if (small && scored.length && scored[0].name === 'Revenue' && scored.length <= 2) {
          return {
            product: 'Mod Ops Lite', modules: [],
            summary: 'A ready-made sales system for your leads, follow-ups and commissions.',
            why: 'From what you described, the main need is keeping track of leads and following up on time. Mod Ops Lite covers that and can grow into a fuller system later.',
            first_step: 'In the Process Review we would look at where your leads come from and how you follow up today.'
          };
        }
        var mods = scored.slice(0, 3).map(function (m) { return m.name; });
        if (!mods.length) mods = ['Reporting'];
        return {
          product: 'Projectile Mod Ops', modules: mods,
          summary: 'A system built around how your team already works, starting with ' + mods.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.',
          why: 'We would start with the area you said hurts most and build on the routines that already work for you, then add other parts when you are ready.',
          first_step: 'In the Process Review we would map how this work moves today, step by step, before anything is built.'
        };
      }

      var lastSuggestion = null;
      var askBtn = document.getElementById('ask-projectile-btn');
      var askLabel = document.getElementById('ask-projectile-label');
      var needInput = document.getElementById('need-description');
      var resultBox = document.getElementById('ask-projectile-result');
      var errorBox = document.getElementById('ask-projectile-error');

      function selectedHurts() {
        return Array.prototype.map.call(document.querySelectorAll('input[name="hurts"]:checked'), function (c) { return c.value; });
      }

      function showSuggestion(rec) {
        lastSuggestion = rec;
        document.getElementById('ai-product').textContent = rec.product;
        var modBox = document.getElementById('ai-modules');
        modBox.textContent = '';
        (rec.modules || []).forEach(function (m) {
          var chip = document.createElement('span');
          chip.className = 'inline-flex px-2.5 py-1 rounded-full bg-projectile-teal text-on-projectile-teal font-label text-label-md';
          chip.textContent = m;
          modBox.appendChild(chip);
        });
        modBox.hidden = !(rec.modules && rec.modules.length);
        document.getElementById('ai-summary').textContent = rec.summary || '';
        document.getElementById('ai-why').textContent = rec.why || '';
        var first = document.getElementById('ai-first-step');
        first.textContent = rec.first_step ? 'First step: ' + rec.first_step : '';
        first.hidden = !rec.first_step;
        resultBox.hidden = false;
        unlockSubmit();
      }

      function askProjectile() {
        var text = needInput ? needInput.value.trim() : '';
        var hurts = selectedHurts();
        errorBox.hidden = true;
        if (text.length < 15) {
          errorBox.textContent = 'Tell us a little more about how the work happens today, then press Ask Projectile.';
          errorBox.hidden = false;
          if (needInput) needInput.focus();
          return;
        }
        askBtn.disabled = true;
        askLabel.textContent = 'Thinking...';
        var companyEl = document.getElementById('company-name');
        var controller = window.AbortController ? new AbortController() : null;
        var timer = setTimeout(function () { if (controller) controller.abort(); }, 30000);
        var fullText = text + (hurts.length ? '\nAreas ticked: ' + hurts.join('; ') : '');
        fetch('/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ description: text, hurts: hurts, company: companyEl ? companyEl.value.trim() : '' }),
          signal: controller ? controller.signal : undefined
        }).then(function (res) {
          return res.json().then(function (data) { return { status: res.status, data: data }; });
        }).then(function (r) {
          if (r.data && r.data.ok && r.data.recommendation) {
            showSuggestion(r.data.recommendation);
          } else if (r.status === 429) {
            errorBox.textContent = r.data.error;
            errorBox.hidden = false;
          } else {
            showSuggestion(localSuggestion(fullText));
          }
        }).catch(function () {
          showSuggestion(localSuggestion(fullText));
        }).then(function () {
          clearTimeout(timer);
          askBtn.disabled = false;
          askLabel.textContent = 'Ask Projectile again';
        });
      }

      if (askBtn && needInput && resultBox) askBtn.addEventListener('click', askProjectile);

      // ---------- Multi-select: processes hurting ----------
      var ddToggle = document.getElementById('hurts-toggle');
      var ddPanel = document.getElementById('hurts-panel');
      var ddSummary = document.getElementById('hurts-summary');
      var ddChips = document.getElementById('hurts-chips');
      var ddCount = document.getElementById('hurts-count');

      function setPanel(open) {
        if (!ddPanel) return;
        ddPanel.hidden = !open;
        ddToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
          var first = ddPanel.querySelector('input');
          if (first) first.focus();
        }
      }

      function refreshHurts() {
        var picked = selectedHurts();
        if (ddSummary) {
          ddSummary.textContent = picked.length ? picked.length + ' selected' : 'Select all that apply';
          ddSummary.className = 'truncate ' + (picked.length ? 'text-light-on-surface' : 'text-light-on-surface-variant');
        }
        if (ddCount) ddCount.textContent = picked.length ? picked.length + ' selected' : 'None selected';
        if (ddChips) {
          ddChips.textContent = '';
          picked.forEach(function (h) {
            var chip = document.createElement('span');
            chip.className = 'inline-flex px-2.5 py-1 rounded-full bg-projectile-teal/10 text-projectile-teal font-body text-body-sm';
            chip.textContent = h;
            ddChips.appendChild(chip);
          });
        }
      }

      if (ddToggle && ddPanel) {
        ddToggle.addEventListener('click', function () { setPanel(ddPanel.hidden); });
        document.getElementById('hurts-done').addEventListener('click', function () { setPanel(false); ddToggle.focus(); });
        ddPanel.addEventListener('change', refreshHurts);
        document.addEventListener('click', function (e) {
          if (!ddPanel.hidden && !document.getElementById('hurts-dropdown').contains(e.target)) setPanel(false);
        });
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && !ddPanel.hidden) { setPanel(false); ddToggle.focus(); }
        });
      }

      // ---------- Preferred date: weekdays only, from tomorrow ----------
      var dateInput = document.getElementById('preferred-date');
      var dateHint = document.getElementById('date-hint');
      function isoDate(d) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      }
      if (dateInput) {
        var min = new Date(); min.setDate(min.getDate() + 1);
        while (min.getDay() === 0 || min.getDay() === 6) min.setDate(min.getDate() + 1);
        var max = new Date(); max.setDate(max.getDate() + 90);
        dateInput.min = isoDate(min);
        dateInput.max = isoDate(max);
        dateInput.addEventListener('change', function () {
          var v = dateInput.value;
          var day = v ? new Date(v + 'T12:00:00').getDay() : 1;
          var bad = day === 0 || day === 6;
          dateInput.setCustomValidity(bad ? 'Please choose a weekday (Monday to Friday).' : '');
          if (dateHint) {
            dateHint.textContent = bad ? 'That date is a weekend. Please choose Monday to Friday.' : 'Monday to Friday, Lagos time. A principal will confirm the slot with you.';
            dateHint.className = dateHint.className.replace(/text-\S+$/, '') + (bad ? 'text-projectile-coral' : 'text-light-on-surface-variant');
          }
          if (bad) dateInput.reportValidity();
        });
      }

      // ---------- Submit: only after Ask Projectile ----------
      var submitBtn = document.getElementById('submit-btn');
      var submitHint = document.getElementById('submit-hint');
      var submitLabel = document.getElementById('submit-label');
      var submitError = document.getElementById('submit-error');
      function unlockSubmit() {
        if (submitBtn) submitBtn.disabled = false;
        if (submitHint) submitHint.hidden = true;
      }
      function lockSubmit() {
        if (submitBtn) submitBtn.disabled = true;
        if (submitHint) submitHint.hidden = false;
      }

      var FIELD_NAMES = {
        name: 'your name', company: 'company name', email: 'work email', whatsapp: 'WhatsApp number',
        preferred_date: 'preferred date (a weekday after today)', preferred_time: 'preferred time'
      };

      function bookingMessage(d) {
        var msg = 'Process Review request\n\nName: ' + d.name + '\nCompany: ' + d.company +
          '\nWork email: ' + d.email + '\nWhatsApp: ' + d.whatsapp +
          '\nPreferred time: ' + d.preferred_date + ' at ' + d.preferred_time + ' (Lagos time)' +
          '\n\nProcesses hurting right now: ' + (d.pain_points.length ? d.pain_points.join('; ') : 'Not specified') +
          '\n\nTheir need: ' + (d.need || 'Not described');
        if (d.suggested_system) {
          msg += '\n\nAsk Projectile suggested: ' + d.suggested_system +
            (d.suggested_modules.length ? ' (' + d.suggested_modules.join(', ') + ')' : '') + '\n' + d.suggestion_summary;
        }
        return msg;
      }

      if (form && confirmation) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          if (!lastSuggestion) { lockSubmit(); return; }
          if (!form.reportValidity()) return;
          var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
          var data = {
            source: 'form',
            name: val('founder-name'), company: val('company-name'),
            email: val('work-email'), whatsapp: val('whatsapp-number'),
            preferred_date: val('preferred-date'), preferred_time: val('preferred-time'),
            pain_points: selectedHurts(), need: val('need-description'),
            suggested_system: lastSuggestion.product, suggested_modules: lastSuggestion.modules || [],
            suggestion_summary: lastSuggestion.summary || ''
          };
          var message = bookingMessage(data);
          var waLink = document.getElementById('whatsapp-link');
          if (waLink) waLink.href = 'https://wa.me/' + PROJECTILE_WHATSAPP + '?text=' + encodeURIComponent(message);
          if (submitError) submitError.hidden = true;
          submitBtn.disabled = true;
          if (submitLabel) submitLabel.textContent = 'Booking...';

          function done(text) {
            if (confirmationText) confirmationText.textContent = text;
            form.setAttribute('hidden', '');
            confirmation.removeAttribute('hidden');
            confirmation.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          function fallback(reason) {
            // Booking could not be saved. Keep the form so the visitor can try again, and offer WhatsApp.
            var wa = 'https://wa.me/' + PROJECTILE_WHATSAPP + '?text=' + encodeURIComponent(message);
            submitError.textContent = '';
            submitError.appendChild(document.createTextNode('We could not save your booking just now. Please press Book a Process Review again in a moment, or '));
            var a = document.createElement('a');
            a.href = wa; a.target = '_blank'; a.rel = 'noopener';
            a.className = 'underline font-semibold';
            a.textContent = 'send it to us on WhatsApp';
            submitError.appendChild(a);
            submitError.appendChild(document.createTextNode('.'));
            submitError.hidden = false;
            if (reason && window.console) console.warn('Booking failed:', reason);
          }

          fetch('/api/book', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
          }).then(function (res) {
            return res.json().then(function (body) { return { status: res.status, body: body }; }, function () { return { status: res.status, body: {} }; });
          }).then(function (r) {
            if (r.body && r.body.ok) {
              done('Thank you, ' + data.name + '. Your request is in (reference ' + r.body.reference + '). We have sent a confirmation to ' +
                r.body.email + '. A principal will confirm ' + r.body.slot_label + ' with you within one business day.');
            } else if (r.status === 400 && r.body && r.body.fields) {
              submitError.textContent = 'Please check: ' + r.body.fields.map(function (f) { return FIELD_NAMES[f] || f; }).join(', ') + '.';
              submitError.hidden = false;
            } else if (r.status === 429 && r.body && r.body.error) {
              submitError.textContent = r.body.error;
              submitError.hidden = false;
            } else {
              fallback(r.body && r.body.reason);
            }
          }).catch(function () { fallback('network'); }).then(function () {
            submitBtn.disabled = false;
            if (submitLabel) submitLabel.textContent = 'Book a Process Review';
          });
        });
      }

      if (resetBtn && form && confirmation) {
        resetBtn.addEventListener('click', function () {
          form.reset();
          lastSuggestion = null;
          if (resultBox) resultBox.hidden = true;
          if (askLabel) askLabel.textContent = 'Ask Projectile';
          lockSubmit();
          refreshHurts();
          confirmation.setAttribute('hidden', '');
          form.removeAttribute('hidden');
        });
      }

      var cases = {
        group: {
          headline: 'From scattered spreadsheets to <span class="text-projectile-coral">one unified platform.</span>',
          summary: 'How a growing Nigerian multi-sector group chose custom modular operations over a rigid foreign ERP—uniting Front Desk, Customer Service, Leads, and Finance under one client-owned sign-in.',
          m1Val: '1', m1Lbl: 'Shared staff sign-in',
          m2Val: '4', m2Lbl: 'Divisions connected',
          m3Val: '₦0', m3Lbl: 'Annual per-seat fees',
          contextTitle: 'The starting point: data in a dozen places, and a fork in the road.',
          before: ['Separate sheets and tools per team, with each department holding its own version of the numbers.',
            'Approvals happening inside WhatsApp threads, easy to miss, hard to audit, and slow for leadership.',
            'A proposed off-the-shelf foreign ERP priced in dollars that would have forced teams to abandon working workflows.'],
          after: ['Mapped each department\'s real everyday process first, keeping what already drove revenue.',
            'Moved business rules and uneditable audit trails into a central database with automated permission tests.',
            'Delivered one connected, mobile-first platform handed over to the client with full documentation.'],
          showModules: true,
          contextBody: 'The organisation had grown across multiple teams and subsidiaries, each running its own spreadsheets, chats, and standalone tools. Leadership needed live figures and clear approval chains—without forcing profitable teams into a foreign template.'
        },
        holding: {
          headline: 'Directing sales operations for a <span class="text-projectile-coral">growing holding company.</span>',
          summary: 'Aligning brand, marketing, and sales operations for an external client—directing the CRM and web build around how their sales team already closes deals.',
          m1Val: '1', m1Lbl: 'Unified sales pipeline',
          m2Val: '100%', m2Lbl: 'Client-owned system',
          m3Val: '₦0', m3Lbl: 'Licence lock-in',
          contextTitle: 'The starting point: disconnected marketing leads and manual follow-ups.',
          before: ['Enquiries from campaigns, referrals and the CEO\'s podcast landed in different places.',
            'Follow-ups depended on individual sales reps remembering to call back.',
            'Leadership had no single view of leads, conversions and campaign spend.'],
          after: ['Mapped how the sales team already qualified and closed enquiries.',
            'Directed a CRM built around that workflow, with a named owner for every lead.',
            'Aligned brand, marketing and sales reporting so leadership sees one pipeline.'],
          showModules: false,
          contextBody: 'Inbound interest from digital campaigns and direct referrals was landing in separate sheets with no unified tracking between marketing, sales reps, and leadership.'
        },
        lite: {
          headline: 'Replacing WhatsApp lead chaos with <span class="text-projectile-coral">a ready-made sales system.</span>',
          summary: 'Mod Ops Lite gives small sales teams a sales system they can use from day one: pipeline stages, CSV import from ads and WhatsApp, follow-up reminders, and commission tracking.',
          m1Val: '1 Day', m1Lbl: 'Staff onboarding time',
          m2Val: '3', m2Lbl: 'Core sales workflows',
          m3Val: '100%', m3Lbl: 'Mobile-ready tracking',
          contextTitle: 'The starting point: leads lost in chat threads and forgotten callbacks.',
          before: ['Leads arrived from ads and WhatsApp and lived in chat threads.',
            'Follow-ups were remembered, not scheduled, so warm leads went cold.',
            'Commissions were worked out by hand at the end of the month.'],
          after: ['Pipeline stages that match how the team already sells, from first contact to closed deal.',
            'CSV import from ads and WhatsApp, plus follow-up reminders.',
            'Commission tracking that each salesperson can check for themselves.'],
          showModules: false,
          contextBody: 'Lean sales teams do not need a heavy enterprise suite. They need a fast, structured place to import leads, set follow-up reminders, and track commissions.'
        }
      };

      var tabs = document.querySelectorAll('.case-tab');
      var headlineEl = document.getElementById('case-headline');
      var summaryEl = document.getElementById('case-summary');
      var m1Val = document.getElementById('metric-1-val');
      var m1Lbl = document.getElementById('metric-1-label');
      var m2Val = document.getElementById('metric-2-val');
      var m2Lbl = document.getElementById('metric-2-label');
      var m3Val = document.getElementById('metric-3-val');
      var m3Lbl = document.getElementById('metric-3-label');
      var ctxTitle = document.getElementById('context-title');
      var ctxBody = document.getElementById('context-body');
      var beforeList = document.getElementById('before-list');
      var afterList = document.getElementById('after-list');
      var modulesSection = document.getElementById('modules-section');

      function renderList(el, items, icon, iconClass, textClass) {
        if (!el || !items) return;
        el.innerHTML = '';
        items.forEach(function (text) {
          var li = document.createElement('li');
          li.className = 'flex items-start gap-gutter-sm';
          var ic = document.createElement('span');
          ic.className = 'material-symbols-outlined ' + iconClass + ' text-body-lg shrink-0 mt-0.5';
          ic.setAttribute('aria-hidden', 'true');
          ic.textContent = icon;
          var tx = document.createElement('span');
          tx.className = 'font-body text-body-md ' + textClass;
          tx.textContent = text;
          li.appendChild(ic);
          li.appendChild(tx);
          el.appendChild(li);
        });
      }

      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var key = tab.getAttribute('data-case-tab');
          var data = cases[key];
          if (!data) return;

          tabs.forEach(function (t) {
            t.setAttribute('aria-selected', 'false');
            t.classList.remove('bg-projectile-coral', 'text-on-projectile-coral');
            t.classList.add('bg-primary-20', 'text-primary-90');
          });
          tab.setAttribute('aria-selected', 'true');
          tab.classList.remove('bg-primary-20', 'text-primary-90');
          tab.classList.add('bg-projectile-coral', 'text-on-projectile-coral');

          if (headlineEl) headlineEl.innerHTML = data.headline;
          if (summaryEl) summaryEl.textContent = data.summary;
          if (m1Val) m1Val.textContent = data.m1Val;
          if (m1Lbl) m1Lbl.textContent = data.m1Lbl;
          if (m2Val) m2Val.textContent = data.m2Val;
          if (m2Lbl) m2Lbl.textContent = data.m2Lbl;
          if (m3Val) m3Val.textContent = data.m3Val;
          if (m3Lbl) m3Lbl.textContent = data.m3Lbl;
          if (ctxTitle) ctxTitle.textContent = data.contextTitle;
          if (ctxBody) ctxBody.textContent = data.contextBody;
          renderList(beforeList, data.before, 'remove', 'text-light-on-surface-variant', 'text-light-on-surface-variant');
          renderList(afterList, data.after, 'check_circle', 'text-light-primary', 'text-light-on-primary-container');
          if (modulesSection) {
            if (data.showModules) modulesSection.removeAttribute('hidden');
            else modulesSection.setAttribute('hidden', '');
          }
        });
      });
})();

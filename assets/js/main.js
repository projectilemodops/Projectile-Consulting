(function () {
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

      if (form && confirmation) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var nameInput = document.getElementById('founder-name');
          var companyInput = document.getElementById('company-name');
          var nameVal = nameInput ? nameInput.value.trim() : '';
          var companyVal = companyInput ? companyInput.value.trim() : '';
          var contactInput = document.getElementById('work-email');
          var painInput = document.getElementById('pain-point');
          var contactVal = contactInput ? contactInput.value.trim() : '';
          var painVal = painInput ? painInput.options[painInput.selectedIndex].text : '';
          var message = 'Process Review request\n\nName: ' + nameVal + '\nCompany: ' + companyVal +
            '\nContact: ' + contactVal + '\nProcess that hurts most: ' + painVal;
          var waLink = document.getElementById('whatsapp-link');
          if (waLink) waLink.href = 'https://wa.me/' + PROJECTILE_WHATSAPP + '?text=' + encodeURIComponent(message);
          window.location.href = 'mailto:' + PROJECTILE_EMAIL + '?subject=' +
            encodeURIComponent('Process Review request: ' + companyVal) + '&body=' + encodeURIComponent(message);
          if (confirmationText && nameVal && companyVal) {
            confirmationText.textContent =
              'Thank you, ' + nameVal + '. Your email app should now open with your request for ' + companyVal +
              '. Press send and we will reach out within one business day. Prefer WhatsApp? Use the button below.';
          }
          form.setAttribute('hidden', '');
          confirmation.removeAttribute('hidden');
        });
      }

      if (resetBtn && form && confirmation) {
        resetBtn.addEventListener('click', function () {
          form.reset();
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
          m3Val: '₦0', m3Lbl: 'Dollar licence lock-in',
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
          headline: 'Replacing WhatsApp lead chaos with <span class="text-projectile-coral">Mod Ops Lite.</span>',
          summary: 'Giving independent real estate agents and small sales teams a day-one CRM with pipeline stages, CSV import from ads and WhatsApp, follow-up reminders, and commission tracking.',
          m1Val: '1 Day', m1Lbl: 'Staff onboarding time',
          m2Val: '3', m2Lbl: 'Core sales workflows',
          m3Val: '100%', m3Lbl: 'Mobile-ready tracking',
          contextTitle: 'The starting point: leads lost in chat threads and forgotten callbacks.',
          before: ['Leads arrived from ads and WhatsApp and lived in chat threads.',
            'Follow-ups were remembered, not scheduled, so warm leads went cold.',
            'Commissions were worked out by hand at the end of the month.'],
          after: ['Pipeline stages that match how agents already sell, from first contact to closed deal.',
            'CSV import from ads and WhatsApp, plus follow-up reminders.',
            'Commission tracking that agents can check for themselves.'],
          showModules: false,
          contextBody: 'Independent agents and lean sales teams do not need a heavy enterprise suite—they need a fast, structured place to import leads, set follow-up reminders, and track commissions.'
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

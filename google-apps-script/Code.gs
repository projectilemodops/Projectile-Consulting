/**
 * Projectile Consulting: Process Review bookings
 *
 * Receives bookings from the website (/api/book), adds them to the "Bookings" tab
 * of this Google Sheet, emails the client a confirmation and notifies Projectile.
 *
 * Also keeps the Free Business Diagnosis (/api/diagnose): finished diagnoses go to the
 * "Diagnoses" tab and are emailed to the client and to Projectile, and the "Idea bank"
 * tab feeds Ask Projectile. Edits to the Idea bank reach the website within about 10 minutes.
 *
 * Setup (once):
 *   1. Run setup() from the editor and approve the permissions.
 *   2. Open View > Logs (or Execution log) and copy the BOOKING_SECRET it prints.
 *   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *   4. Copy the web app URL. Add BOOKING_WEBHOOK_URL (the URL) and BOOKING_SECRET
 *      to the environment variables on Vercel and Netlify, then redeploy both.
 */

var NOTIFY_EMAIL = 'projectilemodops@gmail.com';
var WHATSAPP = '+234 907 169 6358';
var SHEET_NAME = 'Bookings';
var STATUSES = ['New', 'Contacted', 'Scheduled', 'Completed', 'No-show', 'Not a fit'];
var HEADERS = [
  'Received (Lagos time)', 'Reference', 'Source', 'Name', 'Company', 'Work email', 'WhatsApp',
  'Preferred date', 'Preferred time', 'Preferred slot', 'Processes hurting', 'Their need',
  'Suggested system', 'Suggested modules', 'Suggestion summary', 'Status', 'Notes', 'Chat transcript'
];

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  }
  sheet.getRange(1, 1, 1, HEADERS.length)
    .setFontWeight('bold').setBackground('#0F5C5A').setFontColor('#FFFFFF').setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setColumnWidths(1, HEADERS.length, 160);
  sheet.setColumnWidth(12, 320);
  sheet.setColumnWidth(18, 420);
  var statusCol = HEADERS.indexOf('Status') + 1;
  sheet.getRange(2, statusCol, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build()
  );
  setupDiagnosis(ss);
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('BOOKING_SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    props.setProperty('BOOKING_SECRET', secret);
  }
  Logger.log('BOOKING_SECRET: ' + secret);
}

function doGet() {
  return jsonOut({ ok: true, service: 'Projectile bookings' });
}

function doPost(e) {
  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOut({ ok: false, error: 'bad_json' });
  }
  var secret = PropertiesService.getScriptProperties().getProperty('BOOKING_SECRET');
  if (!secret || data.secret !== secret) {
    return jsonOut({ ok: false, error: 'unauthorised' });
  }
  if (data.type === 'ideas') return jsonOut({ ok: true, ideas: readIdeas() });
  if (data.type === 'diagnosis') return saveDiagnosis(data);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) { setup(); sheet = ss.getSheetByName(SHEET_NAME); }
    var received = Utilities.formatDate(new Date(), 'Africa/Lagos', 'yyyy-MM-dd HH:mm');
    sheet.appendRow([
      received, data.reference, data.source, data.name, data.company, data.email, data.whatsapp,
      data.preferred_date, data.preferred_time, data.slot_label, (data.pain_points || []).join('; '),
      data.need, data.suggested_system, (data.suggested_modules || []).join(', '),
      data.suggestion_summary, 'New', '', data.transcript
    ].map(safeCell));
  } finally {
    lock.releaseLock();
  }

  try {
    sendClientEmail(data);
  } catch (err) {
    console.error('Client email failed: ' + err);
  }
  try {
    sendTeamEmail(data, SpreadsheetApp.getActiveSpreadsheet().getUrl());
  } catch (err) {
    console.error('Team email failed: ' + err);
  }
  return jsonOut({ ok: true, reference: data.reference });
}

function sendClientEmail(d) {
  var first = String(d.name || '').split(' ')[0] || 'there';
  var rows = [
    ['Reference', d.reference],
    ['Company', d.company],
    ['Preferred time', d.slot_label],
    ['Work email', d.email],
    ['WhatsApp', d.whatsapp]
  ];
  if (d.pain_points && d.pain_points.length) rows.push(['What is hurting', d.pain_points.join('; ')]);
  if (d.need) rows.push(['Your need', d.need]);
  if (d.suggested_system) {
    rows.push(['Suggested starting point', d.suggested_system +
      (d.suggested_modules && d.suggested_modules.length ? ' (' + d.suggested_modules.join(', ') + ')' : '')]);
  }

  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#202B2D">' +
    '<div style="background:#0F5C5A;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0">' +
    '<div style="font-size:18px;font-weight:bold;letter-spacing:.5px">PROJECTILE CONSULTING</div>' +
    '<div style="font-size:13px;opacity:.85">Business systems built around the way you work</div></div>' +
    '<div style="background:#F4F6F5;padding:24px;border-radius:0 0 12px 12px">' +
    '<p>Hi ' + esc(first) + ',</p>' +
    '<p>Thanks for booking a Process Review with us. Here is what we have:</p>' +
    table(rows) +
    '<p>A principal will confirm the time with you on WhatsApp or by email within one business day. ' +
    'The review takes about 45 minutes. We will walk through how the work happens today, and you will leave with a first-module plan, a timeline and a naira cost.</p>' +
    '<p>Need to change something? Reply to this email or message us on WhatsApp at ' + esc(WHATSAPP) + '.</p>' +
    '<p style="margin-top:24px">The Projectile Consulting team</p>' +
    '<p style="font-size:12px;color:#53616A">Understand. Structure. Build. Advance.</p>' +
    '</div></div>';

  var text = 'Hi ' + first + ',\n\nThanks for booking a Process Review with Projectile Consulting.\n\n' +
    rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') +
    '\n\nA principal will confirm the time with you on WhatsApp or by email within one business day.' +
    '\nNeed to change something? Reply to this email or message us on WhatsApp at ' + WHATSAPP + '.\n\nThe Projectile Consulting team';

  MailApp.sendEmail({
    to: d.email,
    subject: 'Your Process Review request (' + d.reference + ')',
    body: text,
    htmlBody: html,
    name: 'Projectile Consulting',
    replyTo: NOTIFY_EMAIL
  });
}

function sendTeamEmail(d, sheetUrl) {
  var digits = String(d.whatsapp || '').replace(/\D/g, '');
  if (digits.charAt(0) === '0') digits = '234' + digits.slice(1);
  var rows = [
    ['Reference', d.reference], ['Source', d.source], ['Name', d.name], ['Company', d.company],
    ['Work email', d.email], ['WhatsApp', d.whatsapp], ['Preferred slot', d.slot_label],
    ['Processes hurting', (d.pain_points || []).join('; ')], ['Their need', d.need],
    ['Suggested system', d.suggested_system + ((d.suggested_modules || []).length ? ' (' + d.suggested_modules.join(', ') + ')' : '')],
    ['Suggestion summary', d.suggestion_summary]
  ];
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#202B2D">' +
    '<p><strong>New Process Review booking</strong></p>' + table(rows) +
    '<p><a href="https://wa.me/' + digits + '">Message on WhatsApp</a> &nbsp;|&nbsp; <a href="' + sheetUrl + '">Open the bookings sheet</a></p>' +
    (d.transcript ? '<p><strong>Chat transcript</strong></p><pre style="white-space:pre-wrap;font-family:inherit;background:#F4F6F5;padding:12px;border-radius:8px">' + esc(d.transcript) + '</pre>' : '') +
    '</div>';
  MailApp.sendEmail({
    to: NOTIFY_EMAIL,
    subject: 'New booking: ' + d.company + ' (' + d.slot_label + ')',
    body: rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\nSheet: ' + sheetUrl +
      (d.transcript ? '\n\nChat transcript:\n' + d.transcript : ''),
    htmlBody: html,
    name: 'Projectile website',
    replyTo: d.email
  });
}

function table(rows) {
  return '<table style="border-collapse:collapse;width:100%;margin:12px 0;background:#fff;border-radius:8px">' +
    rows.filter(function (r) { return r[1]; }).map(function (r) {
      return '<tr><td style="padding:8px 12px;border-bottom:1px solid #EBF1EF;color:#53616A;width:38%;vertical-align:top">' + esc(r[0]) +
        '</td><td style="padding:8px 12px;border-bottom:1px solid #EBF1EF">' + esc(r[1]) + '</td></tr>';
    }).join('') + '</table>';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Stops a value that starts with = + - or @ being read as a formula.
function safeCell(v) {
  var s = v == null ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Free Business Diagnosis ----------

var DIAG_SHEET = 'Diagnoses';
var DIAG_HEADERS = ['Received (Lagos time)', 'Reference', 'Name', 'Business', 'Email', 'WhatsApp', 'Diagnosis',
  'What brings in the money', 'How a sale moves', 'What to protect', 'Where it slows down', 'What the numbers say',
  'Where money may be slipping', 'This week', 'Suggested modules', 'Status', 'Notes', 'Full report'];
var IDEA_SHEET = 'Idea bank';
var IDEA_HEADERS = ['Use it? (Yes / No)', 'Title', 'The idea, in your own words', 'Use it when they mention...', 'Where it came from (private)'];

function setupDiagnosis(ss) {
  var d = ss.getSheetByName(DIAG_SHEET) || ss.insertSheet(DIAG_SHEET);
  if (d.getLastRow() === 0) d.appendRow(DIAG_HEADERS);
  styleHeader(d, DIAG_HEADERS.length);
  d.getRange(2, DIAG_HEADERS.indexOf('Status') + 1, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());

  var b = ss.getSheetByName(IDEA_SHEET) || ss.insertSheet(IDEA_SHEET);
  if (b.getLastRow() === 0) {
    b.appendRow(IDEA_HEADERS);
    b.appendRow(['No', 'Example: answer fast', 'People who ask to buy cool off quickly. Decide who replies, and how soon, before spending on more adverts.',
      'enquiry, message, comment, reply, WhatsApp', 'Example row. Change it or delete it.']);
  }
  styleHeader(b, IDEA_HEADERS.length);
  b.setColumnWidth(3, 460); b.setColumnWidth(4, 260);
  b.getRange(2, 1, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['Yes', 'No'], true).build());
}

function styleHeader(sheet, n) {
  sheet.getRange(1, 1, 1, n).setFontWeight('bold').setBackground('#0F5C5A').setFontColor('#FFFFFF').setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setColumnWidths(1, n, 170);
}

function readIdeas() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(IDEA_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues().filter(function (r) {
    return /^yes$/i.test(String(r[0]).trim()) && r[1] && r[2];
  }).slice(0, 300).map(function (r) {
    return { title: String(r[1]), idea: String(r[2]).slice(0, 600), use_when: String(r[3]) };
  });
}

function saveDiagnosis(d) {
  var c = d.contact, b = d.brief, r = d.report, a = d.answers || [];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (!ss.getSheetByName(DIAG_SHEET)) setupDiagnosis(ss);
    var sheet = ss.getSheetByName(DIAG_SHEET);
    // The same diagnosis sent twice is kept once.
    if (sheet.getLastRow() > 1) {
      var refs = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < refs.length; i++) if (refs[i][0] === d.reference) return jsonOut({ ok: true, reference: d.reference });
    }
    sheet.appendRow([
      Utilities.formatDate(new Date(), 'Africa/Lagos', 'yyyy-MM-dd HH:mm'), d.reference, c.name, c.company, c.email, c.whatsapp, b.headline
    ].concat(a.map(function (x) { return x.answer; })).concat([
      b.leak, b.this_week, r ? (r.modules || []).join(', ') : '', 'New', '', r ? reportText(r) : 'NOT WRITTEN: the AI was busy. Please follow up by hand.'
    ]).map(safeCell));
  } finally {
    lock.releaseLock();
  }
  try { emailDiagnosis(d); } catch (err) { console.error('Diagnosis email failed: ' + err); }
  try {
    MailApp.sendEmail({
      to: NOTIFY_EMAIL, replyTo: c.email, name: 'Projectile website',
      subject: 'New business diagnosis: ' + c.company,
      body: c.name + ', ' + c.company + '\nEmail: ' + c.email + '\nWhatsApp: ' + c.whatsapp + '\n\nDiagnosis: ' + b.headline +
        '\n\n' + a.map(function (x) { return x.label + ':\n' + x.answer; }).join('\n\n') +
        (r ? '\n\nThe report was emailed to them.' : '\n\nTHE FULL REPORT WAS NOT WRITTEN. They are expecting it from you.') +
        '\n\nSheet: ' + ss.getUrl()
    });
  } catch (err) { console.error('Team email failed: ' + err); }
  return jsonOut({ ok: true, reference: d.reference });
}

function reportText(r) {
  return 'HOW A SALE MOVES\n' + r.steps.map(function (s) { return s.step + ' (' + s.state + '): ' + s.note; }).join('\n') +
    '\n\nTHE PLAN\n' + r.plan.map(function (p) { return p.when + ': ' + p.action + '\nWhy: ' + p.why + '\nHow you will know: ' + p.measure; }).join('\n\n') +
    (r.check ? '\n\nWORTH CONFIRMING\n' + r.check : '') + (r.fit ? '\n\nWHERE A SYSTEM COULD HELP\n' + r.fit : '');
}

function emailDiagnosis(d) {
  var c = d.contact, b = d.brief, r = d.report;
  var first = String(c.name).split(' ')[0];
  var head = function (t) { return '<h3 style="color:#0F5C5A;margin:24px 0 6px;font-size:16px">' + esc(t) + '</h3>'; };
  var para = function (t) { return '<p style="margin:0 0 8px">' + esc(t) + '</p>'; };
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#202B2D;line-height:1.55">' +
    '<div style="background:#0F5C5A;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0"><strong>PROJECTILE CONSULTING</strong><br>Business diagnosis for ' + esc(c.company) + '</div>' +
    '<div style="background:#F4F6F5;padding:24px;border-radius:0 0 12px 12px">' +
    para('Hi ' + first + ',') + '<p style="font-size:19px;font-weight:bold">' + esc(b.headline) + '</p>' +
    head('What makes you money') + para(b.money) + (b.keep ? head('What to protect') + para(b.keep) : '') +
    head('Where money may be slipping') + para(b.leak) +
    (b.calc ? para(b.calc.figure + ' (' + b.calc.sum + '): ' + b.calc.meaning) : '') +
    (r ? head('How your sale moves') + r.steps.map(function (s) { return para(s.step + ' (' + s.state + '). ' + s.note); }).join('') +
      r.plan.map(function (p) { return head(p.when) + para(p.action) + (p.why ? para('Why: ' + p.why) : '') + (p.measure ? para('How you will know: ' + p.measure) : ''); }).join('') +
      (r.check ? head('Worth confirming') + para(r.check) : '') + (r.fit ? head('Where a system could help') + para(r.fit) : '')
      : para('Your full report is not ready yet. Someone from our team will send it to you.')) +
    '<p style="margin-top:24px">This is a first diagnosis, prepared by our AI assistant from what you told us. For the next step, book a free 45-minute Process Review with a principal: <a href="https://www.projectileconsulting.ng/book-a-review.html">projectileconsulting.ng</a></p>' +
    para('The Projectile Consulting team') + '</div></div>';
  MailApp.sendEmail({
    to: c.email, replyTo: NOTIFY_EMAIL, name: 'Projectile Consulting',
    subject: 'Your business diagnosis (' + d.reference + ')', htmlBody: html,
    body: 'Hi ' + first + ',\n\n' + b.headline + '\n\n' + b.leak + '\n\n' + (r ? reportText(r) : 'Your full report is not ready yet. Someone from our team will send it to you.')
  });
}

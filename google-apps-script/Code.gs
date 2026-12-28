/**
 * Projectile Consulting: Process Review bookings
 *
 * Receives bookings from the website (/api/book), adds them to the "Bookings" tab
 * of this Google Sheet, emails the client a confirmation and notifies Projectile.
 *
 * Also keeps the Free Business Diagnosis (/api/diagnose): everyone who gets a preliminary
 * report goes to the "Diagnoses" tab and is emailed a copy, whether or not they book. If they
 * book later, the same row is updated, and the "Idea bank"
 * tab holds what Ask Projectile has been taught. Manage it from the website admin.
 *
 * Setup (once):
 *   1. Run setup() from the editor and approve the permissions.
 *   2. Open View > Logs (or Execution log) and copy the BOOKING_SECRET it prints.
 *   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *   4. Copy the web app URL. Add BOOKING_WEBHOOK_URL (the URL) and BOOKING_SECRET
 *      to the environment variables on Vercel and Netlify, then redeploy both.
 */

// Emails go out from HELLO once it is added in this Gmail account under
// Settings > Accounts and Import > Send mail as. Until then they go out from Gmail.
// Clients always reply to HELLO, and the team notice goes to both inboxes.
var HELLO = 'hello@projectileconsulting.ng';
var NOTIFY_EMAIL = HELLO + ',projectilemodops@gmail.com';
var VERSION = 3;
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
  return jsonOut({ ok: true, service: 'Projectile bookings', version: VERSION });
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
  if (data.type === 'lead') return saveLead(data);
  if (data.type) return ideaRequest(data);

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
    if (!markBooked(ss, data) && data.diagnosis) saveDiagnosis(ss, data, received);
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
  if (d.need && !d.diagnosis) rows.push(['Your need', d.need]);
  if (d.suggested_system && !d.diagnosis) {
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
    table(rows) + (d.diagnosis ? reportHtml(d.diagnosis.report) : '') +
    '<p>A principal will confirm the time with you on WhatsApp or by email within one business day. ' +
    (d.diagnosis ? 'The review is free and takes about 45 minutes.</p>' : 'The review takes about 45 minutes. We will walk through how the work happens today, and you will leave knowing what is holding the business back, and what working with us would cost.</p>') +
    '<p>Need to change something? Reply to this email or message us on WhatsApp at ' + esc(WHATSAPP) + '.</p>' +
    '<p style="margin-top:24px">The Projectile Consulting team</p>' +
    '<p style="font-size:12px;color:#53616A">Understand. Structure. Build. Advance.</p>' +
    '</div></div>';

  var text = 'Hi ' + first + ',\n\nThanks for booking a Process Review with Projectile Consulting.\n\n' +
    rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') +
    (d.diagnosis ? '\n\nYOUR PRELIMINARY REPORT\n' + reportText(d.diagnosis.report) : '') +
    '\n\nA principal will confirm the time with you on WhatsApp or by email within one business day.' +
    '\nNeed to change something? Reply to this email or message us on WhatsApp at ' + WHATSAPP + '.\n\nThe Projectile Consulting team';

  send({
    to: d.email,
    subject: 'Your Process Review request (' + d.reference + ')',
    body: text,
    htmlBody: html,
    name: 'Projectile Consulting',
    replyTo: HELLO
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
    (d.diagnosis ? '<p><strong>Preliminary report</strong> (check this at the review; the full report comes once they take us on)</p><pre style="white-space:pre-wrap;font-family:inherit;background:#F4F6F5;padding:12px;border-radius:8px">' +
      esc(teamReport(d.diagnosis)) + '</pre>' : '') +
    (d.transcript ? '<p><strong>Chat transcript</strong></p><pre style="white-space:pre-wrap;font-family:inherit;background:#F4F6F5;padding:12px;border-radius:8px">' + esc(d.transcript) + '</pre>' : '') +
    '</div>';
  send({
    to: NOTIFY_EMAIL,
    subject: 'New booking: ' + d.company + ' (' + d.slot_label + ')',
    body: rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\nSheet: ' + sheetUrl +
      (d.transcript ? '\n\nChat transcript:\n' + d.transcript : ''),
    htmlBody: html,
    name: 'Projectile website',
    replyTo: d.email
  });
}

function send(m) {
  var fromHello = false;
  try { fromHello = GmailApp.getAliases().indexOf(HELLO) !== -1; } catch (err) { console.error('Alias check failed: ' + err); }
  if (fromHello) {
    try {
      GmailApp.sendEmail(m.to, m.subject, m.body, { from: HELLO, htmlBody: m.htmlBody, name: m.name, replyTo: m.replyTo });
      return;
    } catch (err) {
      console.error('Could not send from ' + HELLO + ', using Gmail instead: ' + err);
    }
  }
  MailApp.sendEmail(m);
}

// Run this from the editor to check the emails. It sends one to you and says which address it used.
function testEmail() {
  var on = GmailApp.getAliases().indexOf(HELLO) !== -1;
  send({ to: NOTIFY_EMAIL, subject: 'Test from the Projectile website script', name: 'Projectile Consulting', replyTo: HELLO,
    body: 'This email works.', htmlBody: '<p>This email works.</p>' });
  Logger.log(on ? 'Sent using ' + HELLO : 'Sent from Gmail. ' + HELLO + ' is not set up under "Send mail as" yet.');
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
var DIAG_HEADERS = ['Received (Lagos time)', 'Reference', 'Name', 'Business', 'Email', 'WhatsApp', 'Review slot', 'Diagnosis',
  'What brings in the money', 'How a sale moves', 'What to protect', 'Where it slows down', 'What the numbers say',
  'Preliminary report', 'To confirm at the review', 'Suggested modules', 'Full report status', 'Notes'];
var REPORT_STATUSES = ['Review first', 'On retainer', 'Writing', 'Sent', 'Not going ahead'];
var IDEA_SHEET = 'Idea bank';
var IDEA_HEADERS = ['Status', 'Title', 'The idea', 'Use it when they mention', 'Where it came from', 'Added (Lagos time)', 'ID'];
var IDEA_STATUSES = ['In use', 'Off', 'Waiting'];

function setupDiagnosis(ss) {
  var d = ss.getSheetByName(DIAG_SHEET) || ss.insertSheet(DIAG_SHEET);
  if (d.getLastRow() === 0) d.appendRow(DIAG_HEADERS);
  styleHeader(d, DIAG_HEADERS.length);
  d.getRange(2, DIAG_HEADERS.indexOf('Full report status') + 1, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(REPORT_STATUSES, true).build());
  d.setColumnWidth(DIAG_HEADERS.indexOf('Preliminary report') + 1, 460);

  var b = ss.getSheetByName(IDEA_SHEET) || ss.insertSheet(IDEA_SHEET);
  if (b.getLastRow() === 0) b.appendRow(IDEA_HEADERS);
  styleHeader(b, IDEA_HEADERS.length);
  b.setColumnWidth(3, 460); b.setColumnWidth(4, 260);
  b.getRange(2, 1, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(IDEA_STATUSES, true).build());
}

function styleHeader(sheet, n) {
  sheet.getRange(1, 1, 1, n).setFontWeight('bold').setBackground('#0F5C5A').setFontColor('#FFFFFF').setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setColumnWidths(1, n, 170);
}

function ideaSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(IDEA_SHEET)) setupDiagnosis(ss);
  return ss.getSheetByName(IDEA_SHEET);
}

function readIdeas(sheet) {
  if (sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, IDEA_HEADERS.length).getValues().map(function (r, i) {
    return { row: i + 2, status: String(r[0]), title: String(r[1]), idea: String(r[2]), use_when: String(r[3]), source: String(r[4]), added: String(r[5]), id: String(r[6]) };
  }).filter(function (i) { return i.title && i.idea; });
}

function ideaRequest(d) {
  var sheet = ideaSheet();
  if (d.type === 'ideas') return jsonOut({ ok: true, ideas: readIdeas(sheet).filter(function (i) { return i.status === 'In use'; }).slice(0, 300) });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var all = readIdeas(sheet);
    if (d.type === 'ideas_all') {
      // A row typed straight into the sheet has no ID yet. Give it one so the admin can edit it.
      all.forEach(function (i) { if (!i.id) { i.id = Utilities.getUuid(); sheet.getRange(i.row, 7).setValue(i.id); } });
      return jsonOut({ ok: true, ideas: all.reverse() });
    }
    if (d.type === 'idea_delete') {
      all.forEach(function (i) { if (i.id === d.id) sheet.deleteRow(i.row); });
      return jsonOut({ ok: true });
    }
    if (d.type === 'idea_save' || d.type === 'learn') {
      var n = d.idea, learned = d.type === 'learn';
      if (learned) {
        var same = all.some(function (i) { return i.title.toLowerCase() === String(n.title).toLowerCase(); });
        var waiting = all.filter(function (i) { return i.status === 'Waiting'; }).length;
        if (same || waiting >= 100) return jsonOut({ ok: true, skipped: true });
      }
      var old = !learned && n.id ? all.filter(function (i) { return i.id === n.id; })[0] : null;
      var id = old ? old.id : Utilities.getUuid();
      var row = [learned ? 'Waiting' : n.status, n.title, n.idea, n.use_when, learned ? 'Learned from a visitor' : n.source || 'Added in the admin',
        old ? old.added : Utilities.formatDate(new Date(), 'Africa/Lagos', 'yyyy-MM-dd HH:mm'), id].map(safeCell);
      if (old) sheet.getRange(old.row, 1, 1, row.length).setValues([row]);
      else sheet.appendRow(row);
      return jsonOut({ ok: true, id: id });
    }
  } finally {
    lock.releaseLock();
  }
  return jsonOut({ ok: false, error: 'bad_type' });
}

var NOT_BOOKED = 'Not booked yet';

// Someone finished the diagnosis. Files them once, emails them the report and tells the team.
function saveLead(d) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (!ss.getSheetByName(DIAG_SHEET)) setupDiagnosis(ss);
    var sheet = ss.getSheetByName(DIAG_SHEET);
    if (sheet.getLastRow() > 1) {
      var refs = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < refs.length; i++) if (String(refs[i][0]) === d.reference) return jsonOut({ ok: true, reference: d.reference });
    }
    d.slot_label = NOT_BOOKED;
    saveDiagnosis(ss, d, Utilities.formatDate(new Date(), 'Africa/Lagos', 'yyyy-MM-dd HH:mm'));
  } finally {
    lock.releaseLock();
  }
  var r = d.diagnosis.report;
  var first = String(d.name).split(' ')[0];
  var link = 'https://projectileconsulting.ng/book-a-review';
  try {
    send({
      to: d.email, replyTo: HELLO, name: 'Projectile Consulting', subject: 'Your business report from Projectile',
      body: 'Hi ' + first + ',\n\nHere is the preliminary report you asked for.\n\n' + reportText(r) + '\n\nTo go through it with a principal, book a free 45-minute review: ' + link +
        '\n\nWe may write to you again about this report. If you would rather we did not, reply "stop". If you did not ask for this, please ignore it.\n\nThe Projectile Consulting team',
      htmlBody: '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#202B2D;line-height:1.5">' +
        '<div style="background:#0F5C5A;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0;font-size:18px;font-weight:bold">PROJECTILE CONSULTING</div>' +
        '<div style="background:#F4F6F5;padding:24px;border-radius:0 0 12px 12px"><p>Hi ' + esc(first) + ',</p><p>Here is the preliminary report you asked for.</p>' + reportHtml(r) +
        '<p style="margin:24px 0"><a href="' + link + '" style="background:#FF6B4A;color:#202B2D;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Book a free review</a></p>' +
        '<p>The Projectile Consulting team</p><p style="font-size:12px;color:#53616A">We may write to you again about this report. If you would rather we did not, reply "stop". If you did not ask for this, please ignore it.</p></div></div>'
    });
  } catch (err) { console.error('Report email failed: ' + err); }
  try {
    send({
      to: HELLO, replyTo: d.email, name: 'Projectile website', subject: 'New diagnosis, not booked yet: ' + (d.company || d.name),
      body: d.name + (d.company ? ', ' + d.company : '') + '\nEmail: ' + d.email + (d.whatsapp ? '\nWhatsApp: ' + d.whatsapp : '') + '\n\nThey have their report by email. Reply to this message to follow up.\n\n' + teamReport(d.diagnosis) + '\n\nSheet: ' + ss.getUrl(),
      htmlBody: '<div style="font-family:Arial,Helvetica,sans-serif;color:#202B2D"><p><strong>Finished the diagnosis, not booked yet</strong></p>' +
        table([['Name', d.name], ['Business', d.company], ['Email', d.email], ['WhatsApp', d.whatsapp]]) + '<p>They have their report by email. Reply to this message to follow up.</p>' +
        '<pre style="white-space:pre-wrap;font-family:inherit;background:#F4F6F5;padding:12px;border-radius:8px">' + esc(teamReport(d.diagnosis)) + '</pre><p><a href="' + ss.getUrl() + '">Open the sheet</a></p></div>'
    });
  } catch (err) { console.error('Team email failed: ' + err); }
  return jsonOut({ ok: true, reference: d.reference });
}

// When someone who took the diagnosis books, their row gets the slot. Matches on the
// diagnosis reference, or on the email address if they booked from another page.
function markBooked(ss, d) {
  var sheet = ss.getSheetByName(DIAG_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return false;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    var sameRef = d.lead_reference && String(rows[i][1]) === d.lead_reference;
    var sameEmail = !d.lead_reference && String(rows[i][4]).toLowerCase() === String(d.email).toLowerCase();
    if ((sameRef || sameEmail) && String(rows[i][6]) === NOT_BOOKED) {
      sheet.getRange(i + 2, 2, 1, 6).setValues([[d.reference, d.name, d.company, d.email, d.whatsapp, d.slot_label].map(safeCell)]);
      return true;
    }
  }
  return false;
}

function teamReport(g) {
  return reportText(g.report) + '\n\nTO CONFIRM AT THE REVIEW\n' + (g.report.confirm || []).join('\n') + '\n\nTHEIR ANSWERS\n' +
    g.answers.map(function (x) { return x.label + ': ' + x.answer; }).join('\n');
}

function saveDiagnosis(ss, d, received) {
  if (!ss.getSheetByName(DIAG_SHEET)) setupDiagnosis(ss);
  var r = d.diagnosis.report;
  ss.getSheetByName(DIAG_SHEET).appendRow([
    received, d.reference, d.name, d.company, d.email, d.whatsapp, d.slot_label, r.headline
  ].concat(d.diagnosis.answers.map(function (x) { return x.answer; })).concat([
    reportText(r), (r.confirm || []).join('\n'), (r.modules || []).join(', '), 'Review first', ''
  ]).map(safeCell));
}

// The preliminary report as [heading, [lines]], for the emails and the sheet.
function reportParts(r) {
  var proof = function (x) { return x.said ? ' (You said: "' + x.said + '")' : ''; };
  return [
    ['What makes you money', [r.money]],
    ['What is working', r.working.map(function (w) { return w.point + proof(w); })],
    ['Where it is going wrong', r.wrong.map(function (w) { return (w.said ? '' : 'Worth checking: ') + w.point + (w.effect ? ' ' + w.effect : '') + proof(w); })],
    ['What your figures show', r.calc ? [r.calc.figure + ' (' + r.calc.sum + '): ' + r.calc.meaning] : []],
    ['What is missing', r.lacking || []],
    ['What a system could look like', [r.system]]
  ].filter(function (p) { return p[1].length; });
}
function reportText(r) {
  return r.headline + '\n\n' + reportParts(r).map(function (p) { return p[0].toUpperCase() + '\n' + p[1].join('\n'); }).join('\n\n');
}
function reportHtml(r) {
  return '<h3 style="margin:24px 0 6px">Your preliminary report</h3><p style="font-size:18px;font-weight:bold;margin:0 0 8px">' + esc(r.headline) + '</p>' +
    reportParts(r).map(function (p) {
      return '<p style="color:#0F5C5A;font-weight:bold;margin:16px 0 4px">' + esc(p[0]) + '</p>' + p[1].map(function (t) { return '<p style="margin:0 0 6px">' + esc(t) + '</p>'; }).join('');
    }).join('') +
    '<p style="margin-top:16px">Our AI assistant prepared this from what you told us. At the free review, a principal will check it with you. The full report comes after that, once you take us on: we study the business in more depth and set out all our findings and the system we propose.</p>';
}

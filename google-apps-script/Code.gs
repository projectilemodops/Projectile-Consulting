/**
 * Projectile Consulting: Process Review bookings
 *
 * Receives bookings from the website (/api/book), adds them to the "Bookings" tab
 * of this Google Sheet, emails the client a confirmation and notifies Projectile.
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

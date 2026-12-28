// The idea bank: short thinking tools Ask Projectile uses while it diagnoses a business.
// These starters are always available. More are added in the "Idea bank" tab of the
// bookings Google Sheet, with no redeploy (see google-apps-script/Code.gs).
export const STARTER_IDEAS = [
  { core: true, title: 'Start from the money', use_when: 'every business', idea: 'Find the product, customer type or channel that already brings in most of the money. Protect it first. Judge every problem by how much it slows or leaks that money.' },
  { core: true, title: 'One bottleneck at a time', use_when: 'every business', idea: 'Work moves only as fast as its slowest step. Find where work piles up and waits. Improving any other step first changes very little.' },
  { title: 'Enquiries that go cold', use_when: 'lead leads enquiry enquiries message messages comment comments dm whatsapp instagram follow follow-up reply respond customers sales prospect', idea: 'Count enquiries, replies and sales separately. When many people ask and few buy, check reply speed and follow-up before spending more on adverts.' },
  { title: 'Every handover is a risk', use_when: 'staff team department approval pass forward retype excel spreadsheet notebook accountant manager handover paper', idea: 'Each time work passes from one person or tool to another, it can wait, change or get lost. Count the handovers in one job and ask which ones add nothing.' },
  { title: 'One owner for each step', use_when: 'forget forgot forgotten nobody staff delegate remind reminder chase supervise team responsible', idea: 'A step that belongs to everybody gets forgotten. Each step needs one named person and a clear sign that it is finished.' },
  { title: 'The owner as the bottleneck', use_when: 'myself i alone everything me owner approve decide busy tired travel', idea: 'If work stops when the owner is unavailable, separate decisions only the owner can make from those a simple written rule could settle.' },
  { title: 'Cash that arrives late', use_when: 'pay payment paid credit debt owe owing invoice deposit balance cash transfer collect receivable', idea: 'A sale is complete when the money lands. Compare the day the work is done with the day it is paid for. Deposits, prompt invoices and a weekly list of who owes shorten that gap.' },
  { title: 'Customers who come back', use_when: 'repeat return returning loyal referral refer again regular customers client old', idea: 'Selling again to a happy customer usually takes less effort than finding a new one. Check whether anyone contacts past buyers on purpose.' },
  { title: 'Promise and delivery', use_when: 'delivery deliver dispatch late delay delayed wait waiting time complaint complain rider shipping logistics refund', idea: 'Many complaints start with a promise that nobody checked. Split the delivery time into its parts, find the longest wait, and tell the customer early when a date moves.' },
  { title: 'Demand or capacity', use_when: 'capacity order orders production overwhelmed booked slots workers many more grow growth scale turn away', idea: 'Decide which one is short: customers, or the ability to serve them. More marketing hurts a business that is already behind on orders.' },
  { title: 'Profit by product', use_when: 'price pricing cost costs margin profit expense expenses material supplier stock inventory discount', idea: 'The best seller is not always the best earner. Compare what each main product leaves behind after its direct costs before deciding what to push.' },
  { title: 'Stock that ties up money', use_when: 'stock inventory shelf expired expiry warehouse goods missing reorder shop store pharmacy', idea: 'Unsold stock is cash sitting on a shelf, and missing stock is a lost sale. Track the few items that make most of the money before trying to track everything.' },
  { title: 'Trust before payment', use_when: 'fake scam impersonate impersonator trust fraud account online tiktok page verify', idea: 'Buyers hesitate when they cannot tell the real business from a copy. One official place to pay and one clear way to verify it protects sales.' },
  { title: 'Measure before changing', use_when: 'report reports record records data number track tracking know guess month end', idea: 'Write down the starting figure before changing anything. Without it, nobody can tell whether the change worked.' },
];

const words = (s) => new Set(String(s || '').toLowerCase().match(/[a-z][a-z-]{1,}/g) || []);

// Picks the core ideas plus the ones whose "use when" words appear in what the visitor said.
export function pickIdeas(visitorText, bank = [], limit = 6) {
  const said = words(visitorText);
  const scored = [];
  for (const [i, idea] of [...bank, ...STARTER_IDEAS].entries()) {
    const own = i < bank.length;
    const cues = words(`${idea.use_when} ${idea.title}`);
    const always = idea.core || /^\s*(always|every business)\s*$/i.test(idea.use_when || '');
    let hits = 0;
    for (const w of cues) if (said.has(w)) hits++;
    if (!hits && !always) continue;
    // Projectile's own ideas win ties against the starters.
    scored.push({ idea, score: hits + (always ? 100 : 0) + (own ? 1.5 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.idea);
}

export function ideasPrompt(ideas) {
  if (!ideas.length) return '';
  return `Thinking tools from Projectile's idea bank. Apply the ones that fit, silently. Never name the tool, a book, an author or a framework to the visitor.\n${ideas.map((i) => `- ${i.title}: ${i.idea}`).join('\n')}`;
}

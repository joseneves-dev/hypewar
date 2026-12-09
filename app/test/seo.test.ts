import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleSummary } from '../src/hypewar/battleSummary';
import { battleAbout, battleJsonLd, battleSeoDescription, battleSeoTitle, jsonLdHtml } from '../src/hypewar/seo';

const base: BattleSummary = {
  id: '42', title: 'Ibai vs AuronPlay', question: '', a: { login: 'ibai', displayName: 'Ibai' }, b: { login: 'auronplay', displayName: 'AuronPlay' },
  peak: true, goLive: false, liveNow: false, scoreA: 52000, scoreB: 61000, unit: 'peak viewers', state: 'live', winner: null,
  startsAt: new Date('2026-12-10T18:00:00Z'), endsAt: new Date('2026-12-10T22:00:00Z'), names: [],
};
const BETTING = /\b(bet|bets|betting|wager|odds|gambl\w*|payout)\b/i;
const PLATFORM = /twitch|youtube|kick/i;

test('seo: head-to-head titles lead with "A vs B", the way people search', () => {
  assert.equal(battleSeoTitle(base), 'Ibai vs AuronPlay: who gets more live viewers?');
  assert.equal(battleSeoTitle({ ...base, peak: false }), 'Ibai vs AuronPlay: who gets more followers?');
});

test('seo: live description invites, settled one gives the result with the winner first', () => {
  const live = battleSeoDescription(base);
  assert.match(live, /^Ibai vs AuronPlay creator battle\. Who gets the higher peak of live viewers, Ibai or AuronPlay, by 10 Dec 2026, 22:00 UTC\?/);
  assert.match(live, /Free to play with test tokens, no real money\.$/);
  const done = battleSeoDescription({ ...base, state: 'settled', winner: 'AuronPlay' });
  assert.match(done, /AuronPlay won with the higher peak of live viewers \(61,000 to 52,000\)\./);
});

test('seo: over/under, go-live and group battles get their own wording', () => {
  const ou = { ...base, b: null, line: 50000, scoreB: null };
  assert.equal(battleSeoTitle(ou), 'Ibai: over or under 50,000 live viewers?');
  assert.match(battleSeoDescription({ ...ou, state: 'settled', winner: 'Over' }), /Ibai finished over the line of 50,000 with 52,000\./);
  assert.equal(battleSeoTitle({ ...base, b: null, goLive: true }), 'Will Ibai go live by 10 Dec 2026?');
  const grp = { ...base, b: null, groupOf: 3, names: ['Ibai', 'AuronPlay', 'TheGrefg'] };
  assert.equal(battleSeoTitle(grp), 'Ibai vs AuronPlay vs TheGrefg: will Ibai peak highest?');
});

test('seo: copy stays platform-neutral and free of betting words', () => {
  const variants: BattleSummary[] = [
    base, { ...base, state: 'settled', winner: 'Ibai' }, { ...base, state: 'upcoming' }, { ...base, state: 'settling' },
    { ...base, b: null, line: 1000, scoreB: null }, { ...base, b: null, goLive: true, state: 'settled', winner: 'Went live' },
    { ...base, b: null, groupOf: 3, names: ['Ibai', 'AuronPlay', 'TheGrefg'] },
  ];
  for (const s of variants) {
    const text = [battleSeoTitle(s), battleSeoDescription(s), ...battleAbout(s)].join(' ');
    assert.doesNotMatch(text, BETTING, text);
    assert.doesNotMatch(text, PLATFORM, text);
  }
});

test('seo: structured data names both creators and is safe to inline in HTML', () => {
  const ld = battleJsonLd({ ...base, a: { login: 'x', displayName: '</script><b>' } }, '/battles/tw-42') as { '@graph': { about?: { name: string }[] }[] };
  assert.deepEqual(ld['@graph'][0].about?.map((p) => p.name), ['</script><b>', 'AuronPlay']);
  assert.ok(!jsonLdHtml(ld).includes('</script>'));
});

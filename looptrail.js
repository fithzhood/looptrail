'use strict';
/* Looptrail — Goalpost 4: roguelike progression */

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = arr => arr[rand(0, arr.length - 1)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand(0, i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const mod = (n, m) => ((n % m) + m) % m;

// ---------- content ----------
const ARTIFACTS = {
  satchel:   { name: 'Deep Satchel',       desc: '+1 max hand size.', shopOnly: true },
  quill:     { name: 'Oaken Quill',        desc: 'Draw an extra card each turn (up to your hand limit).', shopOnly: true },
  bond:      { name: "Merchant's Bond",    desc: 'A heavy strongbox: −1 max hand size while you carry it. The merchant buys it back at TRIPLE price when you complete the board.', shopOnly: true, refund3x: true },
  clover:    { name: 'Lucky Clover',       desc: '+1 coin whenever you gain coins (+2 while overcharged). Gains a charge on every quest you complete.', charges: 3 },
  idol:      { name: 'Green Idol',         desc: 'Never spends charges — it gains one on every completed lap, and each lap pays three coins for every charge it holds.', charges: 0, noBurn: true },
  hourglass: { name: 'Patient Hourglass',  desc: '+2 turn limit on every board.' },
  charm:     { name: 'Thief Charm',        desc: 'Thieves take only half as much when they spring on you. Cornering one feeds it a charge.', charges: 3 },
  ring:      { name: 'Bargain Ring',       desc: 'Merchant prices reduced by 2 (min 1).' },
  seal:      { name: 'Quest Seal',         desc: '+3 coins from every quest reward.' },
  compass:   { name: 'Old Compass',        desc: 'Gust tiles no longer restrict your direction.', charges: 3 },
  bell:      { name: 'Warning Bell',       desc: 'Hidden thief traps are revealed to you.', charges: 3 },
  map:       { name: "Cartographer's Map",  desc: '+1 coin whenever you step on a tile you have already visited (+2 while overcharged).', charges: 3 },
  warden:    { name: 'Warden Sigil',       desc: 'While it holds, no other artifact spends charges — only the sigil itself.', charges: 3 },
  coffer:    { name: "Smuggler's Coffer",  desc: 'On board completion you may keep a purchase instead of refunding it. Each item kept spends a charge.', charges: 3 },
  anchor:    { name: 'Iron Anchor',        desc: 'Slides and ferries become optional — you choose whether to be carried.' },
  resin:     { name: 'Amber Resin',        desc: 'Glass cards shatter only 5% of the time instead of 25%.' },
  /*[via]*/
  // hidden-mode exclusives — they shape the animation system, nothing else
  egg_hourglass: { name: 'Hourglass of Indulgence',  desc: 'Every animation lasts 3 seconds longer.', egg: true },
  egg_bell:      { name: "Siren's Bell",             desc: 'Meeting any NPC plays a bonus animation.', egg: true },
  egg_prism:     { name: 'Echo Prism',               desc: 'Animations may echo: 25% chance a second one of the same length follows.', egg: true },
  egg_chain:     { name: 'Gilded Chain',             desc: 'Coin losses play animations half again as long.', egg: true },
  egg_die:       { name: 'Velvet Die',               desc: 'Every animation gains 0–4 bonus seconds, rolled each time.', egg: true },
  egg_reel:      { name: 'Gathering Reel',           desc: 'Gains 3 charges at the end of every board and never spends them. Each board it plays an animation as long as its charge count.', egg: true, charges: 0, keepsCharges: true },
  /*[fine]*/
};

// artifacts that can hold charges; charge 0 is still a valid charge pool
const holdsCharges = id => ARTIFACTS[id].charges != null;
// stocked past its starting charge, a relic works harder
const overcharged = id => hasArt(id) && (S.artCharges[id] || 0) > ARTIFACTS[id].charges;

// feed a charge to a relic that thrives on a particular deed
function feedCharge(id) {
  if (!hasArt(id) || !holdsCharges(id)) return;
  S.artCharges[id] = (S.artCharges[id] || 0) + 1;
  floatText(S.pos, `${icon(id, 'inline')}+`, 'good');
}

function addCharges(n) {
  const touched = S.artifacts.filter(holdsCharges);
  touched.forEach(id => { S.artCharges[id] = (S.artCharges[id] || 0) + n; });
  return touched.length;
  return touched.length;
}

function gainArtifact(id) {
  S.artifacts.push(id);
  if (holdsCharges(id)) S.artCharges[id] = ARTIFACTS[id].charges;
}

function artifactPool(src) {
  // src: 'tile' | 'shop' | 'reward'
  return Object.keys(ARTIFACTS).filter(id => {
    if (hasArt(id)) return false;
    const a = ARTIFACTS[id];
    if (a.egg && !EGG.active) return false; /*[riga]*/
    if (a.shopOnly && src !== 'shop') return false;
    // charge-limited relics are handed back at board end, so the merchant
    // would only be renting them out for a single board — not worth the price
    if (src === 'shop' && holdsCharges(id)) return false;
    return true;
  });
}

const SPECIALS = {
  echo:   { value: 0, name: 'Echo',      desc: 'Stay in place and trigger this tile again.' },
  charge: { value: 6, name: 'Charge',    desc: 'Move 6 tiles — clockwise only, unless the wind says otherwise.', dir: 1 },
  cycle:  { value: 1, name: 'Cycle',     desc: 'Draw a card and discard a card, then move 1.' },
  sneak:  { value: 2, name: 'Soft Step', desc: 'Move 2 without triggering the tile you land on.' },
  stride: { value: 3, name: 'Stride',    desc: 'Move 3, then draw a card.', shopOnly: true },
  // glass cards are powerful but fragile: each use may shatter them for good
  leap:     { value: 3, name: 'Leap',      desc: 'Move 1, 2 or 3 — your choice, either way.', glass: true },
  longecho: { value: 0, name: 'Long Echo', desc: 'Stay put and trigger this tile twice more.', glass: true },
  shortcut: { value: 0, name: 'Shortcut',  desc: 'Travel straight to the nearest coin tile, either way.', glass: true },
  pace:     { value: 0, name: "Merchant's Pace", desc: 'Moves as far as the current turn number.' },
  gambit:   { value: 0, name: 'Gambit', desc: 'While it sits in your hand every coin you gain or lose is doubled. Playing it stays put and leaves the tile alone — which is how you put the stakes back down.' },
};

// the gambit doubles the purse's swings for as long as you refuse to spend it
const stakes = () => S && S.hand.some(c => c.spec === 'gambit') ? 2 : 1;

// Merchant's Pace grows with the board clock; everything else is fixed
const cardValue = c => c.spec === 'pace' ? Math.max(1, S.turn) : c.value;
const isGlass = c => !!(c.glass || (c.spec && SPECIALS[c.spec].glass));
// a special's built-in one-way rule lives on the card, so a gust can overwrite it
function makeSpecial(id) {
  const c = { value: SPECIALS[id].value, spec: id };
  if (SPECIALS[id].dir) c.dir = SPECIALS[id].dir;
  return c;
}
const cardName = c => c.spec ? SPECIALS[c.spec].name : `${c.value}`;
const glassOdds = () => hasArt('resin') ? 0.05 : 0.25;

// ---------- the cast ----------
// Everyone on the trail is a drawn figure on a 100x120 sheet, feet at y=112,
// facing right. Limbs carry class names so the stylesheet can make them walk.
// tic-ok-file: T25 — the emoji in this file never reach the screen: dress() swaps them for drawings
const INK = '#3b2415';
const SKIN = '#f3c9a0';

// a limb is one stroke laid over a thicker dark one, which gives it an outline
const limb = (d, col, w = 8) =>
  `<path d="${d}" fill="none" stroke-width="${w + 5}"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
const hand = (x, y, col = SKIN) => `<circle cx="${x}" cy="${y}" r="5" fill="${col}"/>`;
const leg = (side, x, cloth, boot) =>
  `<g class="leg-${side}"><path d="M${x} 88h11v17h-11z" fill="${cloth}"/>` +
  `<path d="M${x - 1} 101h12q8 2 8 11h-20z" fill="${boot}"/></g>`;
const eyes = (x, y, gap = 13, r = 2.7) =>
  `<g class="eyes" stroke="none" fill="${INK}"><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.35}"/><ellipse cx="${x + gap}" cy="${y}" rx="${r}" ry="${r * 1.35}"/>` +
  `<circle cx="${x + .9}" cy="${y - 1.3}" r=".95" fill="#fff"/><circle cx="${x + gap + .9}" cy="${y - 1.3}" r=".95" fill="#fff"/></g>`;
const blush = (x, y, gap = 23) =>
  `<g stroke="none" fill="#e8836a" opacity=".5"><ellipse cx="${x}" cy="${y}" rx="3.6" ry="2.3"/><ellipse cx="${x + gap}" cy="${y}" rx="3.6" ry="2.3"/></g>`;
const line = (d, w = 2.2, col = INK) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
const tone = (d, o = .18, col = '#2a1030') => `<path d="${d}" fill="${col}" stroke="none" opacity="${o}"/>`;
const head = (col = SKIN) =>
  `<circle cx="50" cy="42" r="21" fill="${col}"/>` + tone('M31 34a21 21 0 0 0 22 29a21 21 0 0 1-22-29z', .13);

const CAST = {
  // the traveller: whoever is holding the cards
  player: () => `
    <g class="boat"><path d="M4 96h92q-6 21-22 21H26Q10 117 4 96z" fill="#9a6634"/>${line('M10 104h80', 2)}</g>
    ${leg('b', 34, '#5a4632', '#5e3a1e')}${leg('f', 52, '#6b543c', '#74492a')}
    <g class="torso">
      <rect x="15" y="60" width="27" height="33" rx="8" fill="#a06a34"/>${line('M16 74h22', 2)}
      <rect x="12" y="50" width="32" height="13" rx="6.5" fill="#6f9a6a"/><circle cx="18.5" cy="56.5" r="3.4" fill="#dfe6b8" stroke-width="2"/>
      <path d="M36 63q14-6 28 0l7 31q-21 8-42 0z" fill="#d24a35"/>
      ${tone('M36 63q4-2 8-3-6 18-3 37-6-1-12-3z')}
      <path d="M31.5 83q19 6 37 0l1.6 6.5q-20 6-40 0z" fill="#5e3a1e" stroke-width="2"/><rect x="47" y="84" width="8" height="7" rx="1.5" fill="#f1c84b" stroke-width="2"/>
      <g class="arm-b">${limb('M37 69q-7 8-6 17', '#b23c2a')}${hand(31, 87)}</g>
      <path d="M35 61q15 9 30 0l2 7q-17 9-34 0z" fill="#f1c84b"/>
      <g class="head">
        <path d="M29 42q-3 16 8 21l-2-20z" fill="#7a4526"/>
        ${head()}${blush(42, 50)}${eyes(48, 43)}
        ${line('M50 53q5 4 9 0', 2.2)}
        <path d="M30 34q3 10 14 3 14 2 27-3l-1-7H31z" fill="#7a4526"/>
        <path d="M17 32q33-10 67-1 3 5-3 6-31-7-61 1-6-1-3-6z" fill="#3f7d52"/>
        <path d="M31 29q0-22 21-23 17 1 18 22-19-4-39 1z" fill="#4c9462"/>
        ${tone('M31 29q0-22 21-23-13 6-11 21z')}
        <path d="M31 24q20-6 39-1v5q-19-4-39 1z" fill="#f1c84b" stroke-width="2"/>
        <path d="M34 24Q20 14 23 1q14 5 15 21z" fill="#fff3da"/>${line('M35 22Q30 12 26 6', 1.6)}
      </g>
      <g class="arm-f"><path d="M82 34v77" stroke-width="8.5" fill="none"/><path d="M82 35v75" stroke="#b98345" stroke-width="4" fill="none"/>
        ${limb('M65 69q9 9 16 8', '#d24a35')}${hand(82, 76)}</g>
    </g>`,

  merchant: () => `
    ${leg('b', 33, '#4a3a6a', '#7a4a22')}${leg('f', 54, '#55447a', '#8f5a2c')}
    <g class="torso">
      <rect x="6" y="38" width="33" height="50" rx="8" fill="#a8713a"/>${line('M7 62h26M22 40v46', 2)}
      <rect x="1" y="26" width="38" height="14" rx="7" fill="#c84f42"/><circle cx="8" cy="33" r="3.6" fill="#f7dfa8" stroke-width="2"/>
      <path d="M32 62q18-7 36 0 18 18 8 35-27 9-54 0-9-18 10-35z" fill="#8252a8"/>
      ${tone('M32 62q5-2 9-3-17 18-9 41l-10-3q-9-18 10-35z')}
      <path d="M44 60h17q9 18 3 40-12 2-24 0-4-22 4-40z" fill="#f6e3b4"/>
      <path d="M21 82q30 10 58 0l0 8q-29 10-57 0z" fill="#e9b83a"/>
      <g class="arm-b">${limb('M34 70q-9 7-9 15', '#6d4390', 9)}${hand(26, 87)}</g>
      <g class="head">
        ${head('#eebc92')}${blush(41, 50, 25)}${eyes(47, 41, 14)}
        <path d="M54 46q6-1 6 4t-7 3" fill="#eebc92" stroke-width="2"/>
        <path d="M55 53q-9-4-16 3-3 2-6 0 4 9 14 6 5-1 8-4 3 3 8 4 10 2 14-6-4 2-6 0-7-7-16-3z" fill="#4a2a18" stroke-width="2"/>
        <path d="M28 44q-3-9 0-15l6 3-2 12z" fill="#4a2a18" stroke-width="2"/>
        <path d="M24 30Q10 26 13 14 24-1 52 5q25 5 25 24-26-10-53 1z" fill="#8252a8"/>
        ${tone('M24 30Q10 26 13 14 20 5 32 4 22 14 34 27z', .25)}
        <path d="M24 34q26-12 54-1l0-8q-28-11-55 1z" fill="#e9b83a"/>
        <path d="M17 13Q4 10 3 1q14-2 21 8z" fill="#4aa7a0"/>${line('M18 11Q12 6 8 4', 1.6)}
      </g>
      <g class="arm-f">${limb('M69 70q11 5 14-6', '#8252a8', 9)}${hand(84, 62, '#eebc92')}
        <circle class="coin" cx="86" cy="49" r="9.5" fill="#ffd34d"/><circle cx="86" cy="49" r="5.5" fill="none" stroke="#b9831b" stroke-width="2"/></g>
    </g>`,

  thief: () => `
    ${leg('b', 35, '#2f3540', '#22262e')}${leg('f', 52, '#3a414e', '#2a2f39')}
    <g class="torso">
      <g class="sack"><path d="M27 48q-22 6-25 28 1 20 21 19 20-1 19-22-3-15-15-25z" fill="#cda56a"/>${tone('M20 52q-16 8-18 25 1 19 20 18-16-12-2-43z', .2)}
        <path d="M22 50l3-10 9 3-3 9z" fill="#cda56a"/>${line('M20 51q7 3 13 1', 2.6, '#7a4a22')}
        <path d="M10 74l9-2 2 9-9 2z" fill="#b5894f" stroke-width="1.8"/>
        <g class="loot-peek"><circle cx="24" cy="39" r="6" fill="#ffd34d" stroke-width="2.2"/><circle cx="34" cy="37" r="6" fill="#ffd34d" stroke-width="2.2"/><circle cx="29" cy="32" r="6" fill="#ffe17d" stroke-width="2.2"/></g></g>
      <path d="M37 63q13-6 26 0l5 31q-18 7-36 0z" fill="#f1e6cf"/>
      <g stroke="none" fill="#3a414e"><path d="M35.5 68q15 5 29 0l.8 6q-15 5-31 0z"/><path d="M34 80q16 5 32.5 0l1 6q-17 5-34.5 0z"/></g>
      <path d="M37 63q13-6 26 0l5 31q-18 7-36 0z" fill="none"/>
      <g class="arm-b">${limb('M39 69q-8 0-9-13', '#d8ccb2')}${hand(30, 54, '#2a2f39')}</g>
      <g class="head">
        ${head()}
        <path d="M28 40q14-7 43-3l1 10q-9 5-18 1-13 5-24 0z" fill="#22262e" stroke-width="2"/>
        <g class="eyes" stroke="none"><ellipse cx="46" cy="43" rx="5" ry="4" fill="#fff"/><ellipse cx="62" cy="42.5" rx="5" ry="4" fill="#fff"/><circle cx="48" cy="43.5" r="2.3" fill="${INK}"/><circle cx="64" cy="43" r="2.3" fill="${INK}"/></g>
        ${line('M47 56q9 4 14-3', 2.4)}
        <path d="M27 40Q22 10 51 8q25 1 22 29-9-9-23-8-16 0-23 11z" fill="#566270"/>
        ${tone('M27 40Q22 10 51 8q-20 9-16 24z', .25)}
        <path d="M27 38q-3 15 6 24l5-3q-8-9-7-24z" fill="#566270"/>
        <path d="M33 60q17 9 33 0l3 7q-19 9-39 0z" fill="#46505c"/>
      </g>
      <g class="arm-f">${limb('M63 69q11 5 15-3', '#f1e6cf')}${hand(80, 64, '#2a2f39')}</g>
    </g>`,

  assassin: () => `
    ${leg('b', 36, '#2a1016', '#17090c')}${leg('f', 52, '#33141b', '#1f0c10')}
    <g class="torso">
      <path class="cape" d="M36 58Q20 76 13 103l10-3 6 7 9-6 12 6 12-6 9 6 6-7 10 3Q80 76 64 58z" fill="#6e1220"/>
      ${tone('M36 58Q20 76 13 103l10-3 6 7Q30 78 44 58z', .3)}
      <path d="M38 62q12-5 24 0l5 30q-17 7-34 0z" fill="#2e1219"/>
      ${line('M38 66l26 22M62 66L36 88', 3, '#8d5a34')}
      <path d="M33 84q17 6 34 0l.8 6q-17 6-35 0z" fill="#8d5a34" stroke-width="2"/><circle cx="50" cy="89" r="4" fill="#d9c27a" stroke-width="2"/>
      <g class="arm-b"><path d="M20 73L6 58l1-5 6 1 13 14z" fill="#dfe6ea" stroke-width="2.2"/>${line('M17 77l10-10', 4.5)}${limb('M38 68q-8 11-15 7', '#6e1220')}${hand(24, 74, '#2a1016')}</g>
      <g class="head">
        <path d="M50 1Q24 13 25 44q1 16 13 22 13 5 26 0 11-7 11-23Q76 13 50 1z" fill="#a31d2e"/>
        ${tone('M50 1Q24 13 25 44q1 16 13 22-9-32 12-65z', .28)}
        <path d="M54 19q-19 5-18 25 2 14 18 16 16-2 17-16 0-20-17-25z" fill="#190a0e"/>
        <path d="M37 47q17 7 33 0-1 12-16 14-15-2-17-14z" fill="#5c0f1b" stroke-width="2"/>
        <g class="eyes" stroke="none" fill="#ffcf4a"><path d="M41 36l11 5q-3 4-7 2.5-4-1.5-4-7.5z"/><path d="M69 36l-11 5q3 4 7 2.5 4-1.5 4-7.5z"/></g>
      </g>
      <g class="arm-f"><path d="M82 70l13-17-1-5-6 2-11 16z" fill="#f2f6f8" stroke-width="2.2"/>${line('M75 65l10 8', 4.5)}${limb('M63 68q8 9 14 5', '#8a1828')}${hand(79, 70, '#2a1016')}</g>
    </g>`,

  grinder: () => `
    ${leg('b', 27, '#5c5040', '#3e2c1c')}${leg('f', 45, '#6a5d4b', '#4a3522')}
    <g class="torso">
      <path d="M27 63q18-8 36 0l8 32q-26 8-51 0z" fill="#d9ddd6"/>
      ${tone('M27 63q5-2 9-3-10 18-6 38l-10-3z', .2)}
      <path d="M33 66h25l7 32q-19 5-38 0z" fill="#9a5f30"/>${line('M34 82h26', 2)}
      <g class="arm-b">${limb('M27 70q-9 9-1 17', SKIN, 10)}${hand(28, 87)}</g>
      <g class="head" transform="translate(-6 0)">
        <circle cx="50" cy="38" r="21" fill="#efb98c"/>${tone('M31 30a21 21 0 0 0 22 29a21 21 0 0 1-22-29z', .13)}
        <path d="M27 38q-6-4-5 3t8 6z" fill="#efb98c" stroke-width="2.2"/>
        <path d="M29 42q-4 22 14 31 13 5 23-5 8-10 5-27-7 8-15 6-15 3-27-5z" fill="#d9772f"/>
        ${line('M42 60q5 6 12 6M58 58q4 0 6-4', 2, '#a24f18')}
        ${line('M48 53q6 3 11-1', 2.4)}
        ${eyes(48, 36, 14)}
        ${line('M42 29q5-4 10-1M58 28q5-3 9 1', 3.6, '#b85f22')}
        <path d="M57 38q7 0 6 5t-8 3" fill="#efb98c" stroke-width="2"/>
        <path d="M29 26q18-8 42 1l0 6q-22-8-42 0z" fill="#3f6f8f" stroke-width="2.2"/>
      </g>
      <path d="M62 112l10-26h12l10 26" fill="none" stroke-width="8"/><path d="M62 112l10-26h12l10 26" fill="none" stroke="#a8713a" stroke-width="3.6"/>
      <g class="wheel"><circle cx="78" cy="84" r="17" fill="#a9b0b4"/><circle cx="78" cy="84" r="11" fill="#c6ccce" stroke-width="1.8"/>${line('M78 69v5M78 94v5M63 84h5M88 84h5', 2.4)}<circle cx="78" cy="84" r="3.5" fill="#6b4a2a" stroke-width="2"/></g>
      <g class="arm-f"><path d="M74 66l21-14 2 5-20 13z" fill="#eef3f5" stroke-width="2.2"/>${limb('M60 70q5 5 11 0', '#efb98c', 10)}${hand(73, 68, '#efb98c')}</g>
      <g class="sparks" stroke="none" fill="#ffc93c"><path d="M88 62l3-6 1 6 6 1-6 3z"/><path d="M96 74l2-4 1 4 3 1-4 2z"/><circle cx="85" cy="58" r="1.7"/></g>
    </g>`,

  sage: () => `
    <g class="torso">
      <path d="M36 62q14-6 28 0 9 22 13 49-27 6-54 0 4-27 13-49z" fill="#3f6fae"/>
      ${tone('M36 62q4-2 8-3-10 24-9 54l-12-2q4-27 13-49z', .25)}
      <path d="M24 103q26 6 52 0l1 8q-27 6-54 0z" fill="#e9c65a" stroke-width="2.2"/>
      <g class="arm-b">${limb('M37 69q-10 8-10 19', '#355f96', 9)}${hand(27, 90)}</g>
      <g class="head">
        ${head()}
        <path d="M30 44q-1 31 17 46 5 3 8-1 17-14 17-44-6 8-14 5-17 3-28-6z" fill="#f7f4ea"/>
        ${line('M43 64q2 10 6 16M57 63q-1 8-3 13', 2, '#c9c2ac')}
        ${line('M49 58q5 3 9-1', 2.2)}
        ${eyes(47, 41)}${line('M41 34q5-4 10-1M58 33q5-3 9 1', 4, '#f7f4ea')}
        <path d="M22 34q29-12 57-1 2 5-3 5-26-8-51 1-5-1-3-5z" fill="#355f96"/>
        <path d="M31 31Q38 8 61 2q-3 7-1 11 5 8 9 17-19-5-38 1z" fill="#4a7fc4"/>
        <path d="M50 14l1.8 4 4.2.4-3.2 2.9 1 4.2-3.8-2.2-3.7 2.2 1-4.2-3.2-2.9 4.2-.4z" fill="#ffe08a" stroke="none"/>
      </g>
      <g class="arm-f">${limb('M64 69q8 9 13 6', '#3f6fae', 9)}
        <path d="M72 58h20v29H72z" fill="#fbf0cf"/>${line('M77 66h10M77 72h10M77 78h6', 2, '#a4823c')}<rect x="69" y="54" width="26" height="7" rx="3.5" fill="#e6cf97" stroke-width="2.2"/><rect x="69" y="84" width="26" height="7" rx="3.5" fill="#e6cf97" stroke-width="2.2"/>${hand(73, 74)}</g>
    </g>`,

  courier: () => `
    ${leg('b', 36, SKIN, '#7a4a22')}${leg('f', 52, SKIN, '#8f5a2c')}
    <g class="torso">
      <path d="M37 62q13-6 26 0l11 33q-24 9-48 0z" fill="#3c9a86"/>
      ${tone('M37 62q4-2 7-3-9 18-7 39l-11-3z', .22)}
      <path d="M44 60q6 6 13 0l2 6q-9 7-17 0z" fill="#fff6e0" stroke-width="2"/>
      ${line('M38 64l28 24', 5)}${line('M38 64l28 24', 2.4, '#b5763a')}
      <path d="M58 82h19v16H58z" fill="#b5763a"/><path d="M58 82h19l-9.5 9z" fill="#cf9150" stroke-width="2"/>
      <g class="arm-b">${limb('M38 68q-10 5-11 16', '#2f7e6d')}${hand(27, 86)}</g>
      <g class="head">
        <path d="M31 48q-13 3-11 16 1 10 8 13 5-12 9-22z" fill="#e0702c"/><path d="M69 48q12 3 10 15-1 9-7 12-5-10-9-20z" fill="#e0702c"/>
        <path d="M22 70l9 2M71 70l8-2" stroke="#ffe08a" stroke-width="4"/>
        ${head()}${blush(41, 51, 25)}${eyes(47, 44, 14, 3)}
        ${line('M50 53q5 5 9 0', 2.2)}
        <path d="M29 42q-1-22 23-22 21 1 20 21-6-3-9-9-14 6-34 10z" fill="#e0702c"/>
        <path d="M27 28q0-20 24-20 22 1 22 18-22-6-46 2z" fill="#2f7e6d"/>
        <path d="M60 25q17-2 22 6-11 3-21-1z" fill="#255f53"/>
        <circle cx="45" cy="18" r="4" fill="#ffd34d" stroke-width="2"/>
      </g>
      <g class="arm-f">${limb('M62 68q9 5 14-4', '#3c9a86')}
        <path d="M69 44h25v17H69z" fill="#fffaf0"/>${line('M69 45l12.5 9L94 45', 2)}<circle cx="81.5" cy="54" r="3" fill="#d8413f" stroke-width="1.5"/>${hand(77, 62)}</g>
    </g>`,

  friar: () => `
    <g class="torso">
      <path d="M34 63q16-7 32 0 13 24 10 47-26 7-52 0-3-23 10-47z" fill="#8a5c36"/>
      ${tone('M34 63q5-2 9-3-14 25-8 53l-11-3q-3-23 10-47z', .25)}
      <path d="M26 86q24 7 48 0l.8 5q-25 7-50 0z" fill="#f1e2bd" stroke-width="2"/>${line('M46 90v17M52 90v13', 3.6, '#f1e2bd')}
      <g class="arm-b">${limb('M35 70q-9 8-8 17', '#744b2a', 9)}${hand(28, 89)}</g>
      <path d="M29 62q21-9 42 0l-3 9q-18 7-36 0z" fill="#744b2a"/>
      <g class="head">
        ${head('#f0c096')}${blush(41, 51, 25)}${eyes(47, 43, 14, 2.6)}
        ${line('M48 53q7 6 13 0', 2.4)}
        <path d="M27 44q-3-20 11-26 5 5 17 4 9 0 13-3 8 9 5 22-4-2-6-9-8 3-19 2-9 0-12-1-1 9-9 11z" fill="#6b4426"/>
        <path d="M36 21q3-8 15-8 11 1 14 8-6 4-15 3-9 1-14-3z" fill="#f0c096" stroke-width="2.4"/>${line('M46 17q5-1 8 0', 2, '#fff')}
      </g>
      <g class="arm-f">${limb('M66 69q9 3 15-4', '#8a5c36', 9)}${hand(82, 62, '#f0c096')}
        <circle class="glow" cx="83" cy="82" r="17" fill="#ffd34d" stroke="none" opacity=".35"/>
        ${line('M83 62v8', 2.6)}<path d="M75 72h16l2 20H73z" fill="#fff0a8"/><path class="flame" d="M83 76q6 6 0 13-6-7 0-13z" fill="#f0802c" stroke="none"/><path d="M73 72q10-8 20 0z" fill="#5c6a70" stroke-width="2.2"/><path d="M72 91h22v4H72z" fill="#5c6a70" stroke-width="2.2"/></g>
    </g>`,

  guard: () => `
    ${leg('b', 34, '#8b979d', '#59646a')}${leg('f', 53, '#a3afb5', '#6b777d')}
    <g class="torso">
      <path d="M35 62q15-6 30 0l6 33q-21 7-42 0z" fill="#a3afb5"/>
      <path d="M38 63q12-5 24 0l4 34q-16 5-32 0z" fill="#d9a62e"/><path d="M50 60.5q6 0 12 2.5l4 34q-8 2.5-16 2.5z" fill="#2f5f9a"/>
      ${tone('M38 63q3-1 6-2-7 18-4 38l-6-2z', .2)}
      <path d="M31 84q19 6 38 0l1 6q-20 6-40 0z" fill="#5e3a1e" stroke-width="2"/>
      <g class="arm-b">${limb('M37 69q-9 7-8 17', '#8b979d', 9)}${hand(29, 88, '#6b777d')}</g>
      <g class="head">
        ${head('#e9b48a')}${eyes(48, 43)}
        <path d="M55 50q-8-3-14 3 7 6 14 2 7 4 14-2-6-6-14-3z" fill="#5a3218" stroke-width="2"/>${line('M51 59h7', 2.2)}
        <path d="M27 42Q25 11 51 10q24 1 22 30l-5 0-2-7q-16-4-31 1l-2 14-5 0z" fill="#b9c4c9"/>
        ${tone('M27 42Q25 11 51 10q-17 6-16 24l-2 14z', .22)}
        <path d="M53 33l3-1 1 13-4 0z" fill="#b9c4c9" stroke-width="2"/>
        <path d="M48 11q-8-9-18-5 0 8 12 9 14 3 20-4-6-4-14 0z" fill="#c8423a"/>
      </g>
      <g class="arm-f"><path d="M82 22v89" stroke-width="8" fill="none"/><path d="M82 23v87" stroke="#a8713a" stroke-width="3.6" fill="none"/><path d="M82 2l8 15-8 9-8-9z" fill="#eef3f5"/>
        ${limb('M64 69q9 9 16 8', '#a3afb5', 9)}${hand(82, 76, '#6b777d')}</g>
    </g>`,

  broker: () => `
    ${leg('b', 38, '#39424a', '#1f2327')}${leg('f', 52, '#454f58', '#2a2f34')}
    <g class="torso">
      <path class="cape" d="M38 74Q24 92 22 107l17-6 9-17z" fill="#1d4a4a"/>
      <path d="M38 62q12-5 24 0l6 32q-18 6-36 0z" fill="#2a6a68"/>
      ${tone('M38 62q3-1 6-2-7 16-5 36l-7-2z', .25)}
      <path d="M47 61q5 3 10 0l3 22-8 7-8-7z" fill="#f3ead2" stroke-width="2"/><path d="M52 64l-5-4v8zM52 64l5-4v8z" fill="#c8423a" stroke-width="1.8"/>
      <circle cx="52" cy="76" r="1.5" fill="${INK}" stroke="none"/><circle cx="52" cy="83" r="1.5" fill="${INK}" stroke="none"/>
      <g class="arm-b">${limb('M39 68q-11 6-6 17', '#1d4a4a')}${hand(34, 86, '#f3ead2')}</g>
      <g class="head">
        ${head('#e8d0b0')}
        ${line('M41 35l9 2M59 37l9-3', 2.8)}
        ${eyes(47, 43, 15, 2.4)}<circle cx="62" cy="43" r="7" fill="#dff3f5" fill-opacity=".35" stroke="#c99a28" stroke-width="2.6"/>${line('M68 47q4 8 0 14', 1.6, '#c99a28')}
        ${line('M55 52q-6 4-11 0-2-1-3-3M55 52q5 4 10 1 3-2 3-4', 2.6)}${line('M52 58q4 1 7-1', 2)}
        <path d="M24 29q27-9 54-1 2 6-4 6-24-7-46 1-6 0-4-6z" fill="#20282d"/>
        <path d="M34 27L32 5q19-5 38 0l-2 21q-17-4-34 1z" fill="#2f3a41"/><path d="M33.5 19q18-4 36-1l-1 8q-17-4-34 1z" fill="#c99a28" stroke-width="2"/>
      </g>
      <g class="arm-f">${limb('M62 68q8 11 16 8', '#2a6a68')}
        <g class="glass"><path d="M75 52h18q0 11-7 15 7 4 7 15H75q0-11 7-15-7-4-7-15z" fill="#e4f5f6"/><path d="M78.5 58h11q-1 4-5.5 7-4.5-3-5.5-7zM77.5 80q2-6 6.5-7 4.5 1 6.5 7z" fill="#e9b83a" stroke="none"/><path d="M72 48h24v5H72zM72 81h24v5H72z" fill="#a8713a" stroke-width="2.2"/></g>${hand(77, 74, '#f3ead2')}</g>
    </g>`,

  leech: () => `
    <g class="torso">
      <path d="M14 108q-6-14 8-20 4-26 28-28 26-2 32 22 10 8 6 22-1 6-8 7H22q-6 0-8-3z" fill="#7d4fa6"/>
      ${tone('M14 108q-6-14 8-20 4-22 22-27-16 22-8 50H22q-6 0-8-3z', .28)}
      ${line('M29 86q6 4 5 12M24 96q5 3 4 9M76 86q-3 4-2 11', 2.2, '#52307a')}
      <ellipse cx="54" cy="94" rx="19" ry="12" fill="#3a1230"/>
      <path d="M38 88l5 8 4-10zM50 83l4 9 4-9zM62 86l4 10 5-8zM44 105l4-7 4 8zM57 106l4-8 4 7z" fill="#fff6e0" stroke-width="1.6"/>
      <g class="eyes"><circle cx="42" cy="70" r="8" fill="#ffe08a"/><circle cx="64" cy="69" r="9.5" fill="#ffe08a"/><ellipse cx="44" cy="71" rx="2" ry="4.6" fill="${INK}" stroke="none"/><ellipse cx="67" cy="70" rx="2.3" ry="5.6" fill="${INK}" stroke="none"/></g>
      ${line('M34 62l-7-11M74 60l7-12', 3.4)}<circle cx="26" cy="49" r="4" fill="#c98af0"/><circle cx="82" cy="46" r="4" fill="#c98af0"/>
    </g>`,
};

//[metti] const drawn = name => CAST[name]();
let ladies = false; /*[riga]*/
const drawn = name => (ladies && LADIES[name] || CAST[name])(); /*[riga]*/

// the whole figure, standing on its own shadow
const figure = (name, cls) =>
  `<svg class="fig f-${name}${cls ? ' ' + cls : ''}" viewBox="0 0 100 120" aria-hidden="true">` +
  `<ellipse class="ground" cx="50" cy="112" rx="31" ry="6" fill="#2a1a08" opacity=".28"/>` +
  `<g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${drawn(name)}</g></svg>`;
//[metti] const bust = name => name === 'leech' ? '4 36 92 80' : '6 -5 88 88';
const bust = name => name === 'leech' && !ladies ? '4 36 92 80' : '6 -5 88 88'; /*[riga]*/
// head and shoulders in a medallion, for panels and notices
const portrait = name =>
  `<span class="portrait p-${name}"><svg viewBox="${bust(name)}" aria-hidden="true">` +
  `<g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${drawn(name)}</g></svg></span>`;

// ---------- the things ----------
// Same pen as the cast, on a 64x64 sheet: tiles, relics, cards and coins.
const GOLD = '#ffd34d';
const paper = (x, y, r = 0, col = '#fff6e0') =>
  `<rect x="${x}" y="${y}" width="24" height="34" rx="4" fill="${col}" transform="rotate(${r} ${x + 12} ${y + 17})"/>`;
const hourglass = (sand, frame) =>
  `<path d="M18 12h28q0 13-10 20 10 7 10 20H18q0-13 10-20-10-7-10-20z" fill="#e4f5f6"/><path d="M24 21h16q-2 6-8 9-6-3-8-9zM22 51q2-9 10-12 8 3 10 12z" fill="${sand}" stroke="none"/><path d="M13 6h38v8H13zM13 50h38v8H13z" fill="${frame}"/>`;
const bellShape = (col, dark) =>
  `<circle cx="32" cy="52" r="6" fill="${dark}"/><path d="M32 8q17 2 17 24 0 10 6 17H9q6-7 6-17Q15 10 32 8z" fill="${col}"/><path d="M22 20q-3 6-3 15" fill="none" stroke="#fff" stroke-width="3" opacity=".7"/><circle cx="32" cy="8" r="4" fill="${dark}"/>`;
const swirl = `<path d="M8 22h30q9 0 9-8 0-7-7-7-6 0-6 5M6 33h42q10 0 10 9 0 8-8 8-7 0-7-6M12 44h16q7 0 7 7 0 6-6 6-5 0-5-4"`;

const THINGS = {
  // tiles
  start: `<path d="M14 6v52" stroke-width="7" fill="none"/><path d="M14 7v50" stroke="#b98345" stroke-width="3" fill="none"/><path d="M16 9q12-6 20 0t20 0v26q-12 6-20 0t-20 0z" fill="#d24a35"/><path d="M36 15l2.6 5.4 6 .8-4.4 4 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.4-4 6-.8z" fill="${GOLD}" stroke="none"/>`,
  artifact: `<path d="M8 30q0-18 24-18t24 18z" fill="#c07a3a"/><path d="M8 30h48v24H8z" fill="#a5622b"/><path d="M8 30h48" fill="none"/><path d="M16 15v39M48 15v39" stroke="#e9b83a" stroke-width="4" fill="none"/><path d="M25 25h14v14q-7 6-14 0z" fill="${GOLD}"/><circle cx="32" cy="32" r="2.5" fill="${INK}" stroke="none"/>`,
  draw: paper(12, 16, -14, '#cfe3c0') + paper(24, 14, 10) + `<path d="M37 22v16M29 30h16" stroke="#3c8a4e" stroke-width="5" fill="none" transform="rotate(10 37 30)"/>`,
  discard: paper(20, 10, 8) + `<path d="M10 54L44 26M22 58L30 20" stroke-width="8" fill="none"/><path d="M12 52L44 26M23 55L30 21" stroke="#dfe6ea" stroke-width="3.6" fill="none"/><circle cx="11" cy="50" r="6" fill="none" stroke-width="8"/><circle cx="11" cy="50" r="6" fill="none" stroke="#d24a35" stroke-width="3.5"/><circle cx="24" cy="56" r="5" fill="none" stroke-width="8"/><circle cx="24" cy="56" r="5" fill="none" stroke="#d24a35" stroke-width="3.5"/>`,
  slide: `<path d="M6 22h26V9l26 23-26 23V42H6z" fill="#5fb0d8"/><path d="M12 28h20" stroke="#fff" stroke-width="3" opacity=".8" fill="none"/>`,
  gust: `${swirl} fill="none" stroke-width="9"/>${swirl} fill="none" stroke="#bfe3f2" stroke-width="4"/>`,
  quest: `<path d="M32 5l8 17 19 2.5-14 13 3.6 18.5L32 47l-16.6 9L19 37.5 5 24.5 24 22z" fill="${GOLD}"/>`,
  trap: `<path d="M6 40q0-24 26-24t26 24l-6 0-4-8-5 7-5-8-6 8-6-8-5 8-5-7-4 8z" fill="#a9b4b9"/><path d="M6 42q0 16 26 16t26-16l-6 0-4 6-5-6-5 7-6-7-6 7-5-7-5 6-4-6z" fill="#87939a"/><circle cx="32" cy="41" r="4" fill="#d24a35" stroke-width="2"/>`,
  ferry: `<path d="M31 6v36" fill="none" stroke-width="5"/><path d="M35 8q18 12 18 29H35z" fill="#fff6e0"/><path d="M27 14Q12 24 11 37h16z" fill="#d24a35"/><path d="M5 42h54q-4 14-14 14H19Q9 56 5 42z" fill="#a5622b"/>`,
  boon: `<path d="M12 57q-2-46 20-50 22 4 20 50z" fill="#aeb8ae"/><path d="M8 57h48" fill="none"/><circle cx="32" cy="30" r="12" fill="#fff6e0"/><path d="M32 23v7l5 4" fill="none"/><path d="M14 50q8-8 14 3M42 54q4-7 8-4" stroke="#5f9a4e" stroke-width="4" fill="none"/>`,
  haste: hourglass('#e9b83a', '#a8713a'),
  leech: `<path d="M32 4v56M4 32h56M12 12l40 40M52 12L12 52" stroke="#e6d9f2" stroke-width="2.5" fill="none"/><path d="M32 14q6 8 13 5 0 8 7 13-7 5-7 13-8-3-13 5-5-8-13-5 0-8-7-13 7-5 7-13 8 3 13-5z" fill="none" stroke="#e6d9f2" stroke-width="2.5"/>`,
  // counters and marks
  coin: `<circle cx="32" cy="32" r="25" fill="${GOLD}"/><circle cx="32" cy="32" r="16" fill="#f0b429" stroke="#b9831b"/><path d="M32 23l2.7 5.6 6 .8-4.4 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.4-4.2 6-.8z" fill="#fff0b0" stroke="none"/>`,
  purse: `<path d="M22 20Q4 34 9 50q6 9 23 9t23-9q5-16-13-30z" fill="#b5763a"/><path d="M20 8q6 5 12 0 6 5 12 0l-3 12H23z" fill="#b5763a"/><path d="M20 21h24" stroke="${GOLD}" stroke-width="5" fill="none"/><circle cx="32" cy="41" r="8" fill="${GOLD}"/>`,
  lost: `<path d="M22 18Q4 32 9 48q6 9 23 9t23-9q5-16-13-30z" fill="#8d6a4c"/><path d="M20 6q6 5 12 0 6 5 12 0l-3 12H23z" fill="#8d6a4c"/><path d="M20 19h24" stroke="#d24a35" stroke-width="5" fill="none"/><path d="M22 40h20" stroke="#fff6e0" stroke-width="6" fill="none"/>`,
  flag: `<path d="M16 6v52" stroke-width="7" fill="none"/><path d="M16 7v50" stroke="#b98345" stroke-width="3" fill="none"/><path d="M18 9l36 12-36 13z" fill="#d24a35"/>`,
  finish: `<path d="M12 6v52" stroke-width="7" fill="none"/><path d="M12 7v50" stroke="#b98345" stroke-width="3" fill="none"/><path d="M14 9h42v28H14z" fill="#fff"/><path d="M14 9h14v9H14zM42 9h14v9H42zM28 18h14v10H28zM14 28h14v9H14zM42 28h14v9H42z" fill="${INK}" stroke="none"/>`,
  flame: `<path d="M34 4q4 12 13 20 11 12 6 24-5 11-21 11T11 48Q6 36 17 27q2 6 6 7Q22 14 34 4z" fill="#f0802c"/><path d="M33 32q10 9 8 17-2 6-9 6t-9-6q-1-6 4-10 3 3 4 2 0-5 2-9z" fill="${GOLD}" stroke="none"/>`,
  basket: `<path d="M16 28Q18 6 32 6t16 22" fill="none" stroke-width="7"/><path d="M16 28Q18 6 32 6t16 22" fill="none" stroke="#c98d4a" stroke-width="2.5"/><circle cx="25" cy="26" r="7" fill="${GOLD}"/><circle cx="39" cy="26" r="7" fill="${GOLD}"/><path d="M7 28h50l-6 28H13z" fill="#c98d4a"/><path d="M11 40h42M24 30l3 25M40 30l-3 25" stroke-width="2" fill="none"/>`,
  dove: `<path d="M8 20q14 0 20 8Q30 8 46 6q-1 10-4 16 8-4 13 1l6 3-7 3q-2 20-22 22l-14 7 3-12Q8 40 8 20z" fill="#fff"/><circle cx="50" cy="25" r="2" fill="${INK}" stroke="none"/>`,
  skull: `<path d="M32 6q24 1 24 24 0 10-8 14v11H16V44q-8-4-8-14Q8 7 32 6z" fill="#fff6e0"/><circle cx="22" cy="31" r="6" fill="${INK}"/><circle cx="42" cy="31" r="6" fill="${INK}"/><path d="M32 38l-3 6h6zM27 55v-6M37 55v-6" fill="${INK}" stroke-width="2.5"/>`,
  pit: `<ellipse cx="32" cy="36" rx="27" ry="18" fill="#9a7a52"/><ellipse cx="32" cy="38" rx="20" ry="11" fill="#2a1a10"/>`,
  clock: `<circle cx="32" cy="36" r="22" fill="#fff6e0"/><path d="M26 6h12v7H26z" fill="#d24a35"/><path d="M32 23v13l9 6" fill="none" stroke-width="4"/>`,
  rock: `<path d="M10 55q-6-14 6-26Q24 8 38 10q18 6 18 30 2 10-2 15z" fill="#98a09c"/><path d="M22 36q6-12 14-13" stroke="#dfe5e0" stroke-width="4" fill="none"/>`,
  shatter: `<path d="M32 4l6 14 14-8-5 15 13 5-13 7 6 15-15-6-6 14-6-14-15 7 6-16-13-7 14-5-6-15 14 8z" fill="#cdeef8"/><path d="M32 18v14l12 6M32 32L20 40" fill="none" stroke-width="2.5"/>`,
  loop: `<path d="M50 32a18 18 0 1 1-6-13" fill="none" stroke-width="12"/><path d="M50 32a18 18 0 1 1-6-13" fill="none" stroke="#5fae6b" stroke-width="6"/><path d="M36 22h20V4z" fill="#5fae6b"/>`,
  cw: `<path d="M50 34a18 18 0 1 1-7-14" fill="none" stroke-width="14"/><path d="M34 24h23V2z" fill="#5fae6b"/><path d="M50 34a18 18 0 1 1-7-14" fill="none" stroke="#5fae6b" stroke-width="8"/>`,
  ccw: `<g transform="matrix(-1 0 0 1 64 0)"><path d="M50 34a18 18 0 1 1-7-14" fill="none" stroke-width="14"/><path d="M34 24h23V2z" fill="#e0573f"/><path d="M50 34a18 18 0 1 1-7-14" fill="none" stroke="#e0573f" stroke-width="8"/></g>`,
  wheel: `<circle cx="32" cy="32" r="25" fill="#a9b0b4"/><circle cx="32" cy="32" r="16" fill="#c6ccce" stroke-width="2"/><path d="M32 9v7M32 48v7M9 32h7M48 32h7" fill="none"/><circle cx="32" cy="32" r="5" fill="#8a5c36"/>`,
  trophy: `<path d="M16 14Q4 12 6 22t13 12M48 14q12-2 10 8T45 34" fill="none" stroke-width="5"/><path d="M15 7h34q1 28-12 33v8h8v9H19v-9h8v-8Q14 35 15 7z" fill="${GOLD}"/><path d="M22 14q0 10 4 16" stroke="#fff" stroke-width="3" opacity=".8" fill="none"/>`,
  target: `<circle cx="32" cy="32" r="25" fill="#d24a35"/><circle cx="32" cy="32" r="16" fill="#fff6e0" stroke-width="2"/><circle cx="32" cy="32" r="7" fill="#d24a35" stroke-width="2"/>`,
  deck: paper(12, 16, -12, '#c8553f') + paper(24, 14, 8, '#fff6e0') + `<path d="M36 23l6 9-6 9-6-9z" fill="#4a7fc4" stroke-width="2" transform="rotate(8 36 32)"/>`,
  dagger: `<path d="M50 6l8 0 0 8-28 30-10-10z" fill="#dfe6ea"/><path d="M14 30l20 20" fill="none" stroke-width="8"/><path d="M20 42L8 56" fill="none" stroke-width="10"/><path d="M20 42L9 55" fill="none" stroke="#a31d2e" stroke-width="4.5"/>`,
  house: `<path d="M12 30h40v27H12z" fill="#fff0cf"/><path d="M4 33L32 7l28 26z" fill="#d24a35"/><path d="M26 57V41h12v16z" fill="#a5622b"/>`,
  // relics
  satchel: `<path d="M18 24V14q14-12 28 0v10" fill="none" stroke-width="5"/><rect x="8" y="20" width="48" height="38" rx="9" fill="#b5763a"/><path d="M8 26q0-6 9-6h30q9 0 9 6-4 16-24 16T8 26z" fill="#d1924f"/><rect x="26" y="36" width="12" height="12" rx="3" fill="${GOLD}"/>`,
  quill: `<path d="M56 5Q24 6 18 40l5 5Q54 44 56 5z" fill="#6fae8c"/><path d="M46 16Q26 28 9 58" fill="none" stroke-width="4"/><path d="M34 14l2 12M46 30l-13 2" stroke-width="2" fill="none"/>`,
  bond: `<path d="M8 22h48v32H8z" fill="#7d8b93"/><path d="M12 10h40l4 12H8z" fill="#a3b0b7"/><circle cx="32" cy="38" r="10" fill="${GOLD}"/><path d="M32 31v14M25 38h14" fill="none" stroke-width="2.5"/><path d="M14 54v4M50 54v4" stroke-width="6" fill="none"/>`,
  clover: `<path d="M33 36q2 14 12 22" fill="none" stroke-width="5"/><path d="M32 33Q10 34 9 22q1-9 10-8 0-9 8-9 10 2 5 28zM32 33Q28 9 38 6q9-1 8 8 9 0 9 8 0 12-23 11zM32 33q20-2 22 9-1 9-9 8-10 0-13-17zM32 33q3 21-9 22-8-1-7-8-8-1-7-8 3-8 23-6z" fill="#57b05f"/>`,
  idol: `<path d="M16 20Q16 5 32 5t16 15l3 24-7 15H20l-7-15z" fill="#58a777"/><path d="M18 24h28" fill="none" stroke-width="5"/><path d="M29 24h6l3 16H26z" fill="#7cc797"/><path d="M20 30h5M39 30h5" stroke="${GOLD}" stroke-width="4" fill="none"/><path d="M24 48h16" fill="none" stroke-width="4"/>`,
  hourglass: hourglass('#5fb0d8', '#6d8a4a'),
  charm: `<circle cx="32" cy="32" r="26" fill="#2f6fb5"/><circle cx="32" cy="32" r="17" fill="#fff" stroke-width="2"/><circle cx="32" cy="32" r="10" fill="#7cc4ea" stroke-width="2"/><circle cx="32" cy="32" r="5" fill="${INK}" stroke="none"/>`,
  ring: `<circle cx="32" cy="40" r="16" fill="none" stroke-width="12"/><circle cx="32" cy="40" r="16" fill="none" stroke="${GOLD}" stroke-width="6"/><path d="M22 6h20l7 9-17 15L15 15z" fill="#7fe0e8"/><path d="M15 15h34M27 15l5 14 5-14" stroke-width="2" fill="none"/>`,
  seal: `<path d="M14 10h36v44H14z" fill="#fff0cf"/><path d="M9 5h46v9H9zM9 50h46v9H9z" fill="#e6cf97"/><path d="M21 22h22M21 29h14" stroke-width="2.5" stroke="#a4823c" fill="none"/><circle cx="40" cy="40" r="8" fill="#d24a35"/>`,
  compass: `<circle cx="32" cy="36" r="23" fill="#d9a62e"/><circle cx="32" cy="36" r="16" fill="#fff6e0" stroke-width="2"/><path d="M27 4h10v9H27z" fill="#d9a62e"/><path d="M42 25l-6 15-4-4z" fill="#d24a35" stroke-width="2"/><path d="M22 47l6-15 8 8z" fill="#4a7fc4" stroke-width="2"/>`,
  bell: bellShape('#f0b429', '#a5622b'),
  map: `<path d="M6 14l17-7 18 7 17-7v43l-17 7-18-7-17 7z" fill="#f5e2b0"/><path d="M23 7v43M41 14v43" stroke-width="2" fill="none"/><path d="M12 42q6-14 14-10t13-9" stroke="#3c8a4e" stroke-dasharray="4 5" fill="none"/><path d="M44 22l8 8M52 22l-8 8" stroke="#d24a35" stroke-width="4" fill="none"/>`,
  warden: `<path d="M32 5q12 7 24 7 1 34-24 47Q7 46 8 12q12 0 24-7z" fill="#4a7fc4"/><path d="M32 5v54Q7 46 8 12q12 0 24-7z" fill="#7da7dc" stroke="none"/><path d="M32 5q12 7 24 7 1 34-24 47Q7 46 8 12q12 0 24-7z" fill="none"/><path d="M32 18l4 8 9 1-6 6 1 9-8-4-8 4 1-9-6-6 9-1z" fill="${GOLD}" stroke-width="2"/>`,
  coffer: `<path d="M23 18V9h18v9" fill="none" stroke-width="5"/><rect x="6" y="18" width="52" height="38" rx="6" fill="#8a4f6a"/><path d="M17 18v38M47 18v38" stroke="#d9a62e" stroke-width="5" fill="none"/><circle cx="32" cy="37" r="6" fill="${GOLD}"/>`,
  anchor: `<circle cx="32" cy="12" r="6" fill="none" stroke-width="9"/><path d="M32 18v36M20 26h24M8 36q2 20 24 20t24-20" fill="none" stroke-width="10"/><circle cx="32" cy="12" r="6" fill="none" stroke="#8fa0a8" stroke-width="4"/><path d="M32 18v36M20 26h24M8 36q2 20 24 20t24-20" fill="none" stroke="#8fa0a8" stroke-width="4.6"/>`,
  resin: `<path d="M12 22h40q7 16 0 34H12q-7-18 0-34z" fill="#f0a02c"/><path d="M14 10h36v12H14z" fill="#fff0cf"/><path d="M14 22q5 16 10 4 5 14 11 2 6 10 15-6z" fill="#ffd27a" stroke-width="2"/>`,
  // special cards
  echo: `<circle cx="32" cy="32" r="8" fill="#7f62c4"/><path d="M19 19a18 18 0 0 0 0 26M45 19a18 18 0 0 1 0 26" fill="none" stroke="#7f62c4" stroke-width="5"/>`,
  longecho: `<circle cx="32" cy="32" r="7" fill="#2f8fae"/><path d="M21 21a15 15 0 0 0 0 22M43 21a15 15 0 0 1 0 22M12 13a27 27 0 0 0 0 38M52 13a27 27 0 0 1 0 38" fill="none" stroke="#2f8fae" stroke-width="5"/>`,
  charge: `<path d="M12 40Q10 14 34 12l4-7 5 8q14 6 15 26-8 6-14-2-4 8-2 21H16q2-10-4-18z" fill="#a5622b"/><path d="M34 12Q18 16 15 40" stroke="#5e3a1e" stroke-width="6" fill="none"/><circle cx="43" cy="24" r="2.5" fill="${INK}" stroke="none"/>`,
  cycle: `<path d="M10 28q4-18 22-18 12 0 18 9M54 36q-4 18-22 18-12 0-18-9" fill="none" stroke-width="10"/><path d="M10 28q4-18 22-18 12 0 18 9M54 36q-4 18-22 18-12 0-18-9" fill="none" stroke="#e08a2c" stroke-width="4.6"/><path d="M42 24h15V9zM22 40H7v15z" fill="#e08a2c"/>`,
  sneak: `<path d="M46 6Q14 14 9 58q26-2 36-22z" fill="#c9d6e6"/><path d="M42 12Q24 28 13 53M24 30l-1 10M32 22l10 4" fill="none" stroke-width="2.5"/>`,
  stride: `<path d="M22 6h18v28q18 2 18 14v8H12V44q10-6 10-38z" fill="#a5622b"/><path d="M12 50h46v8H12z" fill="#5e3a1e"/><path d="M22 14h18" stroke="${GOLD}" stroke-width="5" fill="none"/>`,
  leap: `<path d="M8 52Q2 38 14 34q4-14 20-14l3-8q6-4 10 1 14 4 11 16-6 8-16 8 2 8 10 13l0 4H40l-8-8-2 8H12z" fill="#57b05f"/><circle cx="44" cy="17" r="4" fill="#fff" stroke-width="2"/>`,
  shortcut: `<path d="M30 6v52" stroke-width="8" fill="none"/><path d="M30 7v50" stroke="#b98345" stroke-width="3.5" fill="none"/><path d="M10 12h36l10 8-10 8H10z" fill="${GOLD}"/><path d="M50 34H20l-8 7 8 7h30z" fill="#fff0cf"/>`,
  pace: `<path d="M8 20q-3-11 8-10 8 2 8 14t-3 14H11zM11 43h10q1 9-5 9t-5-9z" fill="#8252a8"/><path d="M55 14Q58 3 47 4q-8 2-8 14t3 14h10zM52 37H42q-1 9 5 9t5-9z" fill="#8252a8"/>`,
  gambit: `<rect x="7" y="22" width="32" height="32" rx="7" fill="#fff" transform="rotate(-12 23 38)"/><rect x="29" y="9" width="28" height="28" rx="6" fill="#d8518f" transform="rotate(14 43 23)"/><g stroke="none"><circle cx="16" cy="33" r="3" fill="${INK}"/><circle cx="23" cy="38" r="3" fill="${INK}"/><circle cx="30" cy="43" r="3" fill="${INK}"/><circle cx="38" cy="18" r="2.6" fill="#fff"/><circle cx="48" cy="28" r="2.6" fill="#fff"/></g>`,
  /*[via]*/
  egg_hourglass: hourglass('#d8518f', '#7a3496'),
  egg_bell: bellShape('#d8518f', '#7a3496'),
  egg_prism: `<circle cx="32" cy="28" r="22" fill="#a68be8"/><path d="M20 24q3-10 12-11" stroke="#fff" stroke-width="4" fill="none"/><path d="M14 46h36l5 12H9z" fill="#7a3496"/>`,
  egg_chain: `<g fill="none"><path d="M12 30a10 10 0 0 1 14-14l8 8M52 34a10 10 0 0 1-14 14l-8-8M22 22l20 20" stroke-width="11"/><path d="M12 30a10 10 0 0 1 14-14l8 8M52 34a10 10 0 0 1-14 14l-8-8M22 22l20 20" stroke="${GOLD}" stroke-width="5"/></g>`,
  egg_die: `<rect x="9" y="9" width="46" height="46" rx="10" fill="#a31d4e"/><g fill="#fff" stroke="none"><circle cx="21" cy="21" r="4.5"/><circle cx="43" cy="21" r="4.5"/><circle cx="32" cy="32" r="4.5"/><circle cx="21" cy="43" r="4.5"/><circle cx="43" cy="43" r="4.5"/></g>`,
  egg_reel: `<circle cx="30" cy="30" r="24" fill="#8b97a0"/><path d="M36 54h22" stroke-width="6" fill="none"/><g fill="#241430" stroke-width="2"><circle cx="30" cy="17" r="5"/><circle cx="30" cy="43" r="5"/><circle cx="17" cy="30" r="5"/><circle cx="43" cy="30" r="5"/><circle cx="30" cy="30" r="3"/></g>`,
  /*[fine]*/
};

const inkSvg = (box, cls, body) =>
  `<svg class="${cls}" viewBox="${box}" aria-hidden="true"><g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const icon = (name, cls) => THINGS[name] ? inkSvg('0 0 64 64', 'ico' + (cls ? ' ' + cls : ''), THINGS[name]) : '';
// a face small enough to sit in a line of text
const mini = name => inkSvg('24 2 56 62', 'ico inline', drawn(name));

/*[via]*/
// ---------- the other cast (hidden mode) ----------
// The same trades, all of them held by women. The traveller stays as drawn.
const LIP = '#c23f58';
const ladyFace = (x = 47, y = 43, skin = SKIN) => `
  ${head(skin)}${blush(x - 6, y + 8, 26)}${eyes(x, y, 14, 3)}
  ${line(`M${x - 3} ${y - 3}l-3.5-2.5M${x + 17} ${y - 3}l3.5-2.5`, 2.2)}
  ${line(`M${x - 3} ${y - 9}q3-2 6-.5M${x + 11} ${y - 9.5}q3-1.5 6 .5`, 1.8)}
  <path d="M${x + 3} ${y + 11}q4-2.5 8 0-4 5-8 0z" fill="${LIP}" stroke-width="1.4"/>`;
// hair falling behind the shoulders
const mane = (col, dark) =>
  `<path d="M28 38Q20 62 27 82q8 5 14-1h20q7 6 13 0 6-20-1-44z" fill="${col}"/>${line('M31 58q-2 12 1 20M70 58q2 11 0 20', 2, dark)}`;

const LADIES = {
  merchant: () => `
    <g class="torso">
      <rect x="6" y="40" width="33" height="48" rx="8" fill="#a8713a"/>${line('M7 62h26M22 42v44', 2)}
      <rect x="1" y="28" width="38" height="14" rx="7" fill="#c84f42"/><circle cx="8" cy="35" r="3.6" fill="#f7dfa8" stroke-width="2"/>
      ${mane('#8a4a26', '#5e2f16')}
      <path d="M38 62q12-5 24 0l4 20 12 28q-28 6-56 0l12-28z" fill="#8252a8"/>${tone('M38 62q3-1 6-2-6 20-8 51l-14-1 12-28z', .22)}
      <path d="M25 103q26 5 50 0l3 7q-28 6-56 0z" fill="#e9b83a" stroke-width="2"/>
      <path d="M42 61q8 5 16 0l2 20q-10 3-20 0z" fill="#f6e3b4" stroke-width="2"/>
      <path d="M34 80q16 5 32 0l2 7q-18 6-36 0z" fill="#e9b83a" stroke-width="2.4"/>
      <g class="arm-b">${limb('M39 68q-10 6-9 17', '#6d4390')}${hand(30, 87)}</g>
      <g class="head">${ladyFace()}
        <path d="M29 44q-2-14 6-18l30 1q8 4 6 18-5-3-8-11-14 6-24 0-3 7-10 10z" fill="#8a4a26"/>
        <path d="M24 30Q10 26 13 14 24-1 52 5q25 5 25 24-26-10-53 1z" fill="#8252a8"/>${tone('M24 30Q10 26 13 14 20 5 32 4 22 14 34 27z', .25)}
        <path d="M24 34q26-12 54-1l0-8q-28-11-55 1z" fill="#e9b83a"/><path d="M17 13Q4 10 3 1q14-2 21 8z" fill="#4aa7a0"/>
      </g>
      <g class="arm-f">${limb('M62 68q12 6 17-6', '#8252a8')}${hand(80, 61)}<circle class="coin" cx="84" cy="48" r="9.5" fill="${GOLD}"/><circle cx="84" cy="48" r="5.5" fill="none" stroke="#b9831b" stroke-width="2"/></g>
    </g>`,

  thief: () => `
    ${leg('b', 36, '#2f3540', '#22262e')}${leg('f', 52, '#3a414e', '#2a2f39')}
    <g class="torso">
      <g class="sack"><path d="M27 52q-22 6-25 26 1 19 21 18 20-1 19-21-3-14-15-23z" fill="#cda56a"/>${tone('M20 56q-16 8-18 23 1 18 20 17-16-11-2-40z', .2)}
        <path d="M22 54l3-10 9 3-3 9z" fill="#cda56a"/>${line('M20 55q7 3 13 1', 2.6, '#7a4a22')}
        <g class="loot-peek"><circle cx="22" cy="43" r="6" fill="${GOLD}" stroke-width="2.2"/><circle cx="32" cy="41" r="6" fill="${GOLD}" stroke-width="2.2"/></g></g>
      <path d="M68 30q22 2 20 26-1 16-12 22 0-14-4-22-6-10-6-20z" fill="#2b2630"/>${line('M76 38q6 12 3 26', 2, '#5a5266')}
      <path d="M38 62q12-5 24 0l4 32q-16 6-32 0z" fill="#f1e6cf"/>
      <g stroke="none" fill="#3a414e"><path d="M36.7 68q14 5 26.5 0l.7 6q-14 5-28 0z"/><path d="M35.5 80q15 5 29.5 0l.8 6q-15 5-31 0z"/></g>
      <path d="M38 62q12-5 24 0l4 32q-16 6-32 0z" fill="none"/>
      <path d="M36 60q14 8 28 0l2 7q-16 8-32 0z" fill="#d24a35"/>
      <g class="arm-b">${limb('M40 69q-8 0-10-10', '#d8ccb2')}${hand(29, 59, '#2a2f39')}</g>
      <g class="head">
        <path d="M29 40q-3 16 5 22l5-10z" fill="#2b2630"/>${ladyFace(47, 43)}
        <path d="M29 38q14-7 43-3l0 13q-9 5-18 1-13 5-24 0z" fill="#22262e" stroke-width="2"/>
        <g class="eyes" stroke="none"><ellipse cx="47" cy="43" rx="5" ry="4.2" fill="#fff"/><ellipse cx="62" cy="42.5" rx="5" ry="4.2" fill="#fff"/><circle cx="48.5" cy="43.5" r="2.5" fill="${INK}"/><circle cx="63.5" cy="43" r="2.5" fill="${INK}"/></g>
        ${line('M42 40l-4-3M67 39l4-3', 2.2, '#fff')}
        <path d="M27 41Q22 12 50 11q26 1 22 28-6-4-10-13-14 4-22 2-4 9-13 13z" fill="#2b2630"/>${line('M38 18q8-4 17-2', 2.4, '#5a5266')}
        <path d="M66 26q8-3 10 5-5 5-10 2z" fill="#d24a35" stroke-width="2.2"/>
      </g>
      <g class="arm-f">${limb('M62 69q11 5 15-4', '#f1e6cf')}${hand(79, 63, '#2a2f39')}</g>
    </g>`,

  assassin: () => `
    ${leg('b', 36, '#2a1016', '#17090c')}${leg('f', 52, '#33141b', '#1f0c10')}
    <g class="torso">
      <path class="cape" d="M37 58Q22 76 15 103l10-3 6 7 8-6 11 6 11-6 8 6 6-7 10 3Q78 76 63 58z" fill="#6e1220"/>${tone('M37 58Q22 76 15 103l10-3 6 7Q31 78 44 58z', .3)}
      <path d="M39 62q11-5 22 0l5 30q-16 6-32 0z" fill="#2e1219"/>${line('M39 66l24 22M61 66L37 88', 3, '#8d5a34')}
      <path d="M34 84q16 6 32 0l.8 6q-16 6-33 0z" fill="#8d5a34" stroke-width="2"/><circle cx="50" cy="89" r="4" fill="#d9c27a" stroke-width="2"/>
      <g class="arm-b"><path d="M20 73L6 58l1-5 6 1 13 14z" fill="#dfe6ea" stroke-width="2.2"/>${line('M17 77l10-10', 4.5)}${limb('M39 68q-8 11-15 7', '#6e1220')}${hand(24, 74, '#2a1016')}</g>
      <g class="head">
        <path d="M50 1Q24 13 25 44q1 16 13 22 13 5 26 0 11-7 11-23Q76 13 50 1z" fill="#a31d2e"/>${tone('M50 1Q24 13 25 44q1 16 13 22-9-32 12-65z', .28)}
        <path d="M54 17q-20 5-19 27 2 14 18 16 16-2 17-16 0-22-16-27z" fill="${SKIN}"/>
        ${eyes(46, 42, 14, 3)}${line('M43 39l-3-2.5M63 39l3-2.5M43 34l7 2M57 36l7-2', 2.2)}
        <path d="M54 17q-20 5-19 27 5-4 7-13 7 1 12-6 5 7 10 6 2 8 6 13 0-22-16-27z" fill="#e9e4ea"/>
        <path d="M37 48q16 6 32 0-1 12-16 14-14-2-16-14z" fill="#5c0f1b" stroke-width="2"/>
        <path d="M36 54q-6 12 0 25 6-4 6-18zM69 54q7 12 1 25-6-4-6-18z" fill="#e9e4ea" stroke-width="2.4"/>
      </g>
      <g class="arm-f"><path d="M82 70l13-17-1-5-6 2-11 16z" fill="#f2f6f8" stroke-width="2.2"/>${line('M75 65l10 8', 4.5)}${limb('M62 68q9 9 15 5', '#8a1828')}${hand(79, 70, '#2a1016')}</g>
    </g>`,

  grinder: () => `
    ${leg('b', 29, '#3f5f78', '#3e2c1c')}${leg('f', 45, '#4a6d88', '#4a3522')}
    <g class="torso">
      <path d="M32 63q12-6 25 0l7 32q-20 7-39 0z" fill="#f3ead2"/>
      <path d="M35 66h20l7 31q-17 5-34 0z" fill="#9a5f30"/>${line('M33 82h23', 2)}
      <g class="arm-b">${limb('M32 69q-9 8-4 17', SKIN)}${hand(29, 87)}</g>
      <g class="head" transform="translate(-6 0)">
        <circle cx="38" cy="12" r="10" fill="#d9632f"/>${line('M33 9q5-4 10 0', 2, '#a24018')}
        ${ladyFace(48, 42)}
        <path d="M28 46Q22 14 50 14q26 1 22 32-6-6-8-14-14 4-26 0-2 9-10 14z" fill="#d9632f"/>
        <path d="M28 46q-2 10 3 16 5-4 3-15zM72 46q3 9-1 15-5-4-4-14z" fill="#d9632f" stroke-width="2.2"/>
        <path d="M28 30q22-9 44 1l0 6q-22-9-44 0z" fill="#3f6f8f" stroke-width="2.2"/>
      </g>
      <path d="M62 112l10-26h12l10 26" fill="none" stroke-width="8"/><path d="M62 112l10-26h12l10 26" fill="none" stroke="#a8713a" stroke-width="3.6"/>
      <g class="wheel"><circle cx="78" cy="84" r="17" fill="#a9b0b4"/><circle cx="78" cy="84" r="11" fill="#c6ccce" stroke-width="1.8"/>${line('M78 69v5M78 94v5M63 84h5M88 84h5', 2.4)}<circle cx="78" cy="84" r="3.5" fill="#6b4a2a" stroke-width="2"/></g>
      <g class="arm-f"><path d="M74 66l21-14 2 5-20 13z" fill="#eef3f5" stroke-width="2.2"/>${limb('M56 69q8 6 15 0', SKIN)}${hand(73, 68)}</g>
      <g class="sparks" stroke="none" fill="#ffc93c"><path d="M88 62l3-6 1 6 6 1-6 3z"/><path d="M96 74l2-4 1 4 3 1-4 2z"/><circle cx="85" cy="58" r="1.7"/></g>
    </g>`,

  sage: () => `
    <g class="torso">
      ${mane('#dcd6ea', '#a79dc0')}
      <path d="M38 62q12-5 24 0l4 20 11 29q-27 6-54 0l11-29z" fill="#3f6fae"/>${tone('M38 62q3-1 6-2-7 22-8 53l-13-2 11-29z', .25)}
      <path d="M26 103q25 6 49 0l2 8q-27 6-54 0z" fill="#e9c65a" stroke-width="2.2"/>
      <path d="M34 81q16 5 32 0l1 5q-17 5-34 0z" fill="#e9c65a" stroke-width="2"/>
      <g class="arm-b">${limb('M39 68q-11 8-11 20', '#355f96')}${hand(28, 90)}</g>
      <g class="head">${ladyFace()}
        <path d="M29 46q-2-12 4-17h35q6 5 4 17-6-4-9-11-14 4-24 0-3 8-10 11z" fill="#dcd6ea"/>
        <path d="M22 34q29-12 57-1 2 5-3 5-26-8-51 1-5-1-3-5z" fill="#355f96"/>
        <path d="M31 31Q38 8 61 2q-3 7-1 11 5 8 9 17-19-5-38 1z" fill="#4a7fc4"/>
        <path d="M50 14l1.8 4 4.2.4-3.2 2.9 1 4.2-3.8-2.2-3.7 2.2 1-4.2-3.2-2.9 4.2-.4z" fill="#ffe08a" stroke="none"/>
      </g>
      <g class="arm-f">${limb('M62 68q9 10 15 7', '#3f6fae')}
        <path d="M72 58h20v29H72z" fill="#fbf0cf"/>${line('M77 66h10M77 72h10M77 78h6', 2, '#a4823c')}<rect x="69" y="54" width="26" height="7" rx="3.5" fill="#e6cf97" stroke-width="2.2"/><rect x="69" y="84" width="26" height="7" rx="3.5" fill="#e6cf97" stroke-width="2.2"/>${hand(73, 74)}</g>
    </g>`,

  courier: () => `
    ${leg('b', 36, '#4a5a6a', '#7a4a22')}${leg('f', 52, '#56687a', '#8f5a2c')}
    <g class="torso">
      ${mane('#f0c25a', '#b98a2c')}
      <path d="M38 62q12-5 24 0l7 32q-19 7-38 0z" fill="#3c9a86"/>${tone('M38 62q3-1 6-2-8 17-6 36l-7-2z', .22)}
      <path d="M44 60q6 6 13 0l2 6q-9 7-17 0z" fill="#fff6e0" stroke-width="2"/>
      ${line('M39 64l27 24', 5)}${line('M39 64l27 24', 2.4, '#b5763a')}
      <path d="M58 82h19v16H58z" fill="#b5763a"/><path d="M58 82h19l-9.5 9z" fill="#cf9150" stroke-width="2"/>
      <g class="arm-b">${limb('M39 68q-10 5-11 16', '#2f7e6d')}${hand(28, 86)}</g>
      <g class="head">${ladyFace()}
        <path d="M29 46q-2-24 22-25 23 1 21 25-6-4-9-14-13 6-23 3-3 7-11 11z" fill="#f0c25a"/>
        <path d="M27 28q0-20 24-20 22 1 22 18-22-6-46 2z" fill="#2f7e6d"/><path d="M60 25q17-2 22 6-11 3-21-1z" fill="#255f53"/><circle cx="45" cy="18" r="4" fill="${GOLD}" stroke-width="2"/>
      </g>
      <g class="arm-f">${limb('M62 68q9 5 14-4', '#3c9a86')}<path d="M69 44h25v17H69z" fill="#fffaf0"/>${line('M69 45l12.5 9L94 45', 2)}<circle cx="81.5" cy="54" r="3" fill="#d8413f" stroke-width="1.5"/>${hand(77, 62)}</g>
    </g>`,

  friar: () => `
    <g class="torso">
      <path d="M36 63q14-6 28 0l3 19 10 28q-27 7-54 0l10-28z" fill="#8a5c36"/>${tone('M36 63q4-2 7-3-9 24-8 53l-12-3 10-28z', .25)}
      <path d="M32 83q17 6 35 0l1 5q-18 6-37 0z" fill="#f1e2bd" stroke-width="2"/>${line('M46 88v16M52 88v12', 3.6, '#f1e2bd')}
      <g class="arm-b">${limb('M37 69q-10 8-9 18', '#744b2a')}${hand(28, 89)}</g>
      <g class="head">
        <path d="M50 8Q23 12 24 44q2 18 14 23 13 5 26 0 12-6 12-23Q77 12 50 8z" fill="#744b2a"/>
        ${ladyFace(47, 44)}
        <path d="M31 50q-3-24 20-26 21 2 19 25-6-4-9-13-10 6-22 5-2 6-8 9z" fill="#5a2f1a"/>
        <path d="M50 8Q23 12 24 44q2 14 9 20-4-14-3-20 2-20 21-22 18 2 20 22 0 10-3 19 8-6 8-19Q77 12 50 8z" fill="#8a5c36"/>
      </g>
      <g class="arm-f">${limb('M63 69q11 3 18-4', '#8a5c36')}${hand(82, 62)}
        <circle class="glow" cx="83" cy="82" r="17" fill="${GOLD}" stroke="none" opacity=".35"/>
        ${line('M83 62v8', 2.6)}<path d="M75 72h16l2 20H73z" fill="#fff0a8"/><path class="flame" d="M83 76q6 6 0 13-6-7 0-13z" fill="#f0802c" stroke="none"/><path d="M73 72q10-8 20 0z" fill="#5c6a70" stroke-width="2.2"/><path d="M72 91h22v4H72z" fill="#5c6a70" stroke-width="2.2"/></g>
    </g>`,

  guard: () => `
    ${leg('b', 35, '#8b979d', '#59646a')}${leg('f', 52, '#a3afb5', '#6b777d')}
    <g class="torso">
      <path d="M37 62q13-6 26 0l6 32q-19 7-38 0z" fill="#a3afb5"/>
      <path d="M40 63q10-5 21 0l4 34q-15 5-29 0z" fill="#d9a62e"/><path d="M50 60.5q5 0 11 2.5l4 34q-7 2.5-15 2.5z" fill="#2f5f9a"/>
      <path d="M32 83q18 6 36 0l1 6q-19 6-38 0z" fill="#5e3a1e" stroke-width="2"/>
      <g class="arm-b">${limb('M39 69q-10 7-9 17', '#8b979d')}${hand(30, 88, '#6b777d')}</g>
      <g class="head">${ladyFace(47, 44)}
        <path d="M30 40q3-8 10-10h23q8 3 9 11-6-3-10-7-11 4-21 0-4 5-11 6z" fill="#f0d27a" stroke-width="2.4"/>
        <path d="M31 46q-8 6-7 18 1 14 6 20 7-4 6-18-1-10-5-20z" fill="#f0d27a"/>${line('M25 60l9 3M26 69l9 2M27 77l7 1', 2, '#b98a2c')}<path d="M27 80h8v5h-8z" fill="#c8423a" stroke-width="2"/>
        <path d="M26 41Q24 11 51 10q25 1 23 31l-6 0-1-9q-17-5-33 0l-2 11-6 0z" fill="#b9c4c9"/>${tone('M26 41Q24 11 51 10q-17 6-17 22l-2 11z', .22)}
        <path d="M48 11q-8-9-18-5 0 8 12 9 14 3 20-4-6-4-14 0z" fill="#c8423a"/>
      </g>
      <g class="arm-f"><path d="M82 22v89" stroke-width="8" fill="none"/><path d="M82 23v87" stroke="#a8713a" stroke-width="3.6" fill="none"/><path d="M82 2l8 15-8 9-8-9z" fill="#eef3f5"/>${limb('M62 69q10 9 18 8', '#a3afb5')}${hand(82, 76, '#6b777d')}</g>
    </g>`,

  broker: () => `
    ${leg('b', 38, '#39424a', '#1f2327')}${leg('f', 52, '#454f58', '#2a2f34')}
    <g class="torso">
      <path class="cape" d="M38 74Q24 92 22 107l17-6 9-17z" fill="#1d4a4a"/>
      <path d="M38 62q12-5 24 0l6 32q-18 6-36 0z" fill="#2a6a68"/>${tone('M38 62q3-1 6-2-7 16-5 36l-7-2z', .25)}
      <path d="M47 61q5 3 10 0l3 22-8 7-8-7z" fill="#f3ead2" stroke-width="2"/><path d="M52 64l-6-4v9zM52 64l6-4v9z" fill="#c8423a" stroke-width="1.8"/>
      <circle cx="52" cy="77" r="1.5" fill="${INK}" stroke="none"/><circle cx="52" cy="83" r="1.5" fill="${INK}" stroke="none"/>
      <g class="arm-b">${limb('M39 68q-11 6-6 17', '#1d4a4a')}${hand(34, 86, '#f3ead2')}</g>
      <g class="head">
        <path d="M28 34q-6 20 2 30 8 3 12-2h20q5 4 10 1 7-12 2-30z" fill="#3a2a3e"/>
        ${ladyFace(47, 43)}<circle cx="61" cy="43" r="7.5" fill="#dff3f5" fill-opacity=".3" stroke="#c99a28" stroke-width="2.6"/>${line('M67 48q5 8 1 14', 1.6, '#c99a28')}
        <path d="M29 52q-3-14 3-22h38q5 8 3 21-7-6-8-16-12 4-27 0-1 10-9 17z" fill="#3a2a3e"/>
        <path d="M24 29q27-9 54-1 2 6-4 6-24-7-46 1-6 0-4-6z" fill="#20282d"/><path d="M34 27L32 5q19-5 38 0l-2 21q-17-4-34 1z" fill="#2f3a41"/><path d="M33.5 19q18-4 36-1l-1 8q-17-4-34 1z" fill="#c99a28" stroke-width="2"/>
      </g>
      <g class="arm-f">${limb('M62 68q8 11 16 8', '#2a6a68')}
        <g class="glass"><path d="M75 52h18q0 11-7 15 7 4 7 15H75q0-11 7-15-7-4-7-15z" fill="#e4f5f6"/><path d="M78.5 58h11q-1 4-5.5 7-4.5-3-5.5-7zM77.5 80q2-6 6.5-7 4.5 1 6.5 7z" fill="#e9b83a" stroke="none"/><path d="M72 48h24v5H72zM72 81h24v5H72z" fill="#a8713a" stroke-width="2.2"/></g>${hand(77, 74, '#f3ead2')}</g>
    </g>`,

  // the nest's keeper: a vampire countess rather than a slug
  leech: () => `
    <g class="torso">
      <path class="cape" d="M34 58Q18 78 13 106q37 9 74 0-5-28-21-48z" fill="#3a1a52"/>
      <path d="M38 62q12-5 24 0l4 20 9 28q-25 5-50 0l9-28z" fill="#7d4fa6"/>${tone('M38 62q3-1 6-2-6 22-7 52l-12-2 9-28z', .25)}
      <path d="M34 81q16 5 32 0l1 5q-17 5-34 0z" fill="#d8518f" stroke-width="2"/>
      <path d="M35 64L22 44q-1 14 8 25zM65 64l13-20q1 14-8 25z" fill="#d8518f"/>
      <g class="arm-b">${limb('M39 68q-11 7-9 17', '#6a3f92')}${hand(30, 87, '#ead9ea')}</g>
      <g class="head">
        <path d="M29 36q-6 18 0 28l8-4h26l8 4q7-12 2-28z" fill="#4b2a6b"/>
        ${ladyFace(47, 43, '#ead9ea')}<path d="M51 55l1.5 4 1.5-3.5zM55 55.5l1.5 3.5 1.5-4z" fill="#fff" stroke-width=".9"/>
        <path d="M28 47q-4-31 23-33 26 1 22 33-7-8-8-17-8-1-14-7-5 7-13 8-2 10-10 16z" fill="#6a3f92"/>${line('M38 21q6-4 12-3', 2.2, '#a47fc4')}
        <path d="M44 14l3-8 4 5 4-5 3 8q-7 3-14 0z" fill="${GOLD}" stroke-width="2.2"/>
      </g>
      <g class="arm-f">${limb('M62 68q10 6 16-2', '#7d4fa6')}${hand(79, 64, '#ead9ea')}<path d="M74 45h12q0 10-5 12v6h-3v-6q-4-2-4-12z" fill="#d8415f" stroke-width="2.2"/></g>
    </g>`,
};
/*[fine]*/

// marks used inside messages, swapped for drawings wherever text reaches the screen
const MARKS = {
  '🪙': 'coin', '💸': 'lost', '🚩': 'flag', '🏁': 'finish', '🔆': 'flame', '🧺': 'basket', '🕊': 'dove',
  '💀': 'skull', '🕳': 'pit', '⏱': 'clock', '🪨': 'rock', '💥': 'shatter', '➰': 'loop', '🏆': 'trophy',
  '🎯': 'target', '🗡': 'dagger', '🃏': 'draw', '🂠': 'deck', '✂': 'discard', '➤': 'slide', '🌀': 'gust',
  '⛵': 'ferry', '⚠': 'trap', '🏺': 'artifact', '⌂': 'start', '★': 'quest', '⟳': 'echo', '♻': 'cycle',
  '🎲': 'gambit', '↻': 'cw', '↺': 'ccw', '🪶': 'quill', '🗿': 'idol', '🧭': 'compass', '⚓': 'anchor',
  '🧳': 'coffer', '🗺': 'map', '🛡': 'warden', '✧': 'sneak',
};
const FACES = { '🥷': 'thief', '🪓': 'grinder', '⌛': 'broker', '🕷': 'leech' };
const MARK_RE = new RegExp(`(${[...Object.keys(MARKS), ...Object.keys(FACES)].join('|')})\\uFE0F?`, 'gu');
// a card and its arrow never split across two lines
const dress = txt => String(txt).replace(/(\S+)\u00a0([↻↺][.,]?)/g, '<span class="nb">$1 $2</span>').replace(MARK_RE, (_, m) => FACES[m] ? mini(FACES[m]) : icon(MARKS[m], 'inline'));
const put = (id, txt) => { $(id).innerHTML = dress(txt); };
// a lone mark blown up for a notice; drawings pass through untouched
const bigMark = m => m.startsWith('<') ? m : icon(MARKS[m.replace(/\uFE0F/g, '')], 'big');

// whoever hands out quests on this tile: a different face for each giver
const GIVERS = ['sage', 'courier', 'friar', 'guard'];
const giverFace = i => portrait(S.board.tiles[i].look || 'sage');

// ---------- the land inside and around the loop ----------
function landscape() {
  const tree = (x, y, s = 1) =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-.7 0h1.4v3h-1.4z" fill="#8a6238"/><path d="M0-8Q4.5-7.5 4-3.5 5 .8 0 .8T-4-3.5Q-4.5-7.5 0-8z" fill="#7fae55"/><path d="M0-8Q-4.5-7.5-4-3.5-5 .8 0 .8-3-3 0-8z" fill="#6b9a48" stroke="none"/></g>`;
  const pine = (x, y, s = 1) =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-.7 0h1.4v3h-1.4z" fill="#8a6238"/><path d="M0-10L3-5.5H1.8L4.5 0h-9L-1.8-5.5H-3z" fill="#5d9160"/></g>`;
  const house = (x, y, s, roof) =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-4-4h8v7h-8z" fill="#f7e8c4"/><path d="M-5.5-3.5L0-8.5l5.5 5z" fill="${roof}"/><path d="M-1.2 3V-.5h2.4V3z" fill="#8a6238"/></g>`;
  const hill = (x, y, s) =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-10 0L-2-13 2-8 5-11 12 0z" fill="#a9b3a0"/><path d="M-2-13l2.5 3.2-2 1.5-1.5-1-2 1.6z" fill="#fff" stroke-width=".4"/></g>`;
  const tuft = (x, y) => `<path d="M${x} ${y}q-.3-1.5-1-2M${x} ${y}q0-1.6.2-2.4M${x} ${y}q.4-1.3 1.2-1.8" fill="none" stroke-width=".45"/>`;
  return `<svg id="land" viewBox="0 0 100 100" aria-hidden="true"><g stroke="#567a3c" stroke-width=".6" stroke-linejoin="round" stroke-linecap="round">
    ${hill(8, 9, .62)}${hill(14, 11, .45)}${pine(3, 14, .7)}${tree(91, 10, .8)}${tree(96, 14, .65)}${pine(87, 6, .6)}
    ${pine(5, 93, .8)}${pine(10, 97, .65)}${tree(3, 99, .6)}${house(93, 94, .7, '#c96a4a')}${tree(98, 98, .55)}${tree(87, 98, .5)}
    <circle cx="50" cy="50" r="42" fill="none" stroke="#a07a45" stroke-width="10.6"/>
    <circle cx="50" cy="50" r="42" fill="none" stroke="#e6cb8d" stroke-width="9.4"/>
    <circle cx="50" cy="50" r="42" fill="none" stroke="#c9a763" stroke-width=".7" stroke-dasharray="2.2 2.6"/>
    <circle cx="50" cy="50" r="37" fill="#b4d17c" stroke="none"/><path d="M14 58a37 37 0 0 0 72 0q-18-9-36-2t-36 2z" fill="#a7c76f" stroke="none"/>
    <path d="M27 69q5-6 13-4t11 3q3 6-6 8t-15 0-3-7z" fill="#8cc9dc" stroke="#4f8fa6"/><path d="M33 70h5M40 73h4" stroke="#fff" stroke-width=".6"/>
    ${house(62, 29, .9, '#c96a4a')}${house(70, 34, .75, '#5f8fae')}${house(55, 26, .65, '#d9a441')}
    ${tree(31, 33, .85)}${tree(37, 28, .7)}${tree(26, 40, .65)}${pine(68, 69, .85)}${pine(74, 64, .7)}${pine(62, 74, .7)}${tree(56, 77, .6)}
    ${tuft(45, 24)}${tuft(24, 52)}${tuft(76, 50)}${tuft(52, 70)}${tuft(72, 43)}${tuft(40, 80)}
  </g></svg>`;
}

// tiles that carry a glyph rather than a drawn number
const TILE_ICONS = ['start', 'artifact', 'draw', 'discard', 'slide', 'gust',
                    'quest', 'trap', 'ferry', 'boon', 'haste', 'leech'];
// tiles where somebody lives: the drawing underneath shows once they have gone
const DWELLERS = { quest: null, haste: 'broker', leech: 'leech' };

function startingDeck() {
  // 10 cards, randomized each run: 4 clockwise-only, 4 counterclockwise-only, 2 free
  const values = shuffle([1, 2, 2, 3, 3, 3, 3, 4, 4, 5]);
  return values.map((v, i) => {
    const c = { value: v };
    if (i < 4) c.dir = 1;
    else if (i < 8) c.dir = -1;
    return c;
  });
}

// ---------- save (rubber-band pacing) ----------
let saveData = {};
//[metti] try { saveData = JSON.parse(localStorage.getItem('looptrail-clear') || '{}'); } catch (e) {}
try { saveData = JSON.parse(localStorage.getItem('looptrail') || '{}'); } catch (e) {} /*[riga]*/
function saveBest(boardsCompleted) {
  saveData.best = Math.max(saveData.best || 0, boardsCompleted);
  //[metti] try { localStorage.setItem('looptrail-clear', JSON.stringify(saveData)); } catch (e) {}
  try { localStorage.setItem('looptrail', JSON.stringify(saveData)); } catch (e) {} /*[riga]*/
}

// ---------- state ----------
let S = null;

const hasArt = id => S.artifacts.includes(id);
const maxHand = () => 5 + (hasArt('satchel') ? 1 : 0) - (hasArt('bond') ? 1 : 0);
const turnLimit = () => S.board.turnLimit + (hasArt('hourglass') ? 2 : 0) + S.turnMod;
// a finished quest is worth a quarter of the clock the board started with
const questTurnBonus = () => Math.max(1, Math.round((S.board.turnLimit + (hasArt('hourglass') ? 2 : 0)) / 4));

// ---------- board generation ----------
function makeBoard(b) {
  // rubber-band: after a decent previous run, the first boards are brisk
  const easy = (saveData.best || 0) >= 3 && b <= 2;
  // sizes wander rather than climbing in lockstep — the average still grows
  const size = easy ? rand(12, 14)
                    : Math.max(12, Math.min(26, Math.round(14 + b * 0.8) + rand(-3, 3)));

  // objective — never the same type twice in a row
  const lastType = (S && S.board) ? S.board.objective.type : null;
  // nothing here may hinge on completing a lap — the lap dial is a compass, not a scoreboard
  const types = ['coins', 'arts', 'quests', 'survive', 'visit', 'home'];
  if (S && S.coins >= 10) types.push('spend'); // needs a purse worth halving
  if (S) types.push('precision');
  if (EGG.active && EGG.gifs.length) types.push('film'); /*[riga]*/
  const type = pick(types.filter(t => t !== lastType));

  let target, limit;
  switch (type) {
    case 'coins':   target = (S ? S.coins : 5) + (easy ? 7 : 9) + 2 * b; limit = 13 + Math.floor(b / 2); break;
    case 'arts':    target = b < 3 ? 1 : (b < 9 ? 2 : 3);      limit = 6 + target * 5; break;
    case 'quests':  target = b < 4 ? 1 : 2;                    limit = 6 + target * 7; break;
    case 'survive': target = 10 + b;                           limit = target + 2; break;
    case 'visit':   target = Math.min(size - 4, (easy ? 6 : 8) + b); limit = target + 5; break;
    case 'home':    target = b < 6 ? 2 : 3;                    limit = target * 5 + 2; break;
    case 'spend':   target = Math.round(S.coins / 2);          limit = 12 + Math.floor(b / 2); break;
    case 'precision': target = Math.max(3, S.coins + rand(4, 10)); limit = 14 + Math.floor(b / 2); break;
    case 'film':    target = 12 + 4 * b;                       limit = 14 + Math.floor(b / 2); break; /*[riga]*/
  }
  if (easy) limit += 2;
  const objective = { type, target };

  // tile bag: objective-critical tiles first, extras trimmed to fit
  const hell = type === 'survive'; // survival boards are meant to be brutal
  // coin values climb every board: 1-2 on board 1, 2-3 on board 2, and so on.
  // Boards that ask something of the purse get a wider spread so the target is reachable.
  const lo = Math.min(b, 14);
  const moneyBoard = type === 'coins' || type === 'spend' || type === 'precision';
  const coinAmt = () => moneyBoard ? rand(lo, lo + 3) : rand(lo, lo + 1);
  const lossAmt = () => moneyBoard ? rand(lo, lo + 2) : rand(lo, lo + 1);
  const crit = [], extra = [];
  const add = (list, tile, n) => { for (let i = 0; i < n; i++) list.push({ ...tile }); };
  const addEach = (list, make, n) => { for (let i = 0; i < n; i++) list.push(make()); };
  addEach(crit, () => ({ type: 'coin', amt: coinAmt() }), moneyBoard ? 5 : 2);
  if (moneyBoard) add(crit, { type: 'coin', amt: lo + 3 }, 1);
  add(crit, { type: 'artifact' }, type === 'arts' ? target + 1 : 1);
  add(crit, { type: 'draw' }, 1);
  // quest givers show up on most boards now, not just the ones that demand quests
  add(crit, { type: 'quest' }, type === 'quests' ? target + 1 : pick([0, 1, 1, 1, 2]));
  if (hell) {
    addEach(crit, () => ({ type: 'loss', amt: lossAmt() }), 3);
    add(crit, { type: 'loss', half: true }, 2);
    add(crit, { type: 'trap' }, 3 + (b > 5 ? 1 : 0));
  } else {
    addEach(extra, () => ({ type: 'loss', amt: lossAmt() }), 3 + Math.floor(b / 3));
    add(extra, { type: 'trap' }, 1 + (b > 5 ? 1 : 0));
  }
  add(extra, { type: 'tally' }, 1);
  add(extra, { type: 'leech' }, b > 2 ? 1 : 0);
  // tiles the objective cannot do without — laid down first so a small board
  // can never trim them away
  const must = [];
  if (type === 'precision') {
    add(must, { type: 'coin', amt: 1 }, 1);
    add(must, { type: 'loss', amt: 1 }, 1);
  }
  // spending down needs somewhere for the money to go: traps breed the thieves
  if (type === 'spend') add(must, { type: 'trap' }, 2);
  // time tiles: one grants turns, one sells them for coins
  add(crit, { type: 'boon', amt: 2 }, 1);
  add(extra, { type: 'boon', amt: 2 }, size > 18 ? 1 : 0);
  add(crit, { type: 'haste', amt: 2 }, 1);
  add(extra, { type: 'discard' }, 1);
  add(extra, { type: 'slide', amt: 2 }, 1 + (size > 18 ? 1 : 0));
  add(extra, { type: 'gust' }, 1 + (size > 20 ? 1 : 0));
  add(extra, { type: 'ferry' }, size > 16 ? 1 : 0);
  shuffle(extra);
  let bag = must.concat(crit, extra).slice(0, size - 1);
  while (bag.length < size - 1) bag.push({ type: 'blank' });
  shuffle(bag);
  const tiles = [{ type: 'start' }, ...bag];

  // boards that ask something of the purse always have somewhere to trade
  const needsShop = type === 'arts' || type === 'precision' || type === 'spend';
  const merchant = (needsShop || Math.random() < 0.6) ? { pos: rand(2, size - 2) } : null;
  // the whetstone shows up more often once the deck is getting bloated
  const deckSize = S ? S.draw.length + S.discard.length + S.hand.length : 10;
  const grinder = Math.random() < (deckSize > 13 ? 0.65 : 0.3) ? { pos: rand(2, size - 2) } : null;
  // surviving means outrunning something: the assassin only stalks these boards
  const assassin = hell ? { pos: Math.floor(size / 2) } : null;
  return { size, tiles, objective, turnLimit: limit, merchant, grinder, assassin, hardThief: hell };
}

function objectiveDesc() {
  const o = S.board.objective;
  switch (o.type) {
    case 'coins':   return `Build your purse up to ${o.target} coins.`;
    case 'arts':    return `Pick up ${o.target} artifact${o.target > 1 ? 's' : ''} on this board.`;
    case 'quests':  return `Complete ${o.target} quest${o.target > 1 ? 's' : ''}.`;
    case 'survive': return `Survive ${o.target} turns with an assassin 🗡️ on your heels.`;
    case 'visit':   return `Visit ${o.target} different tiles.`;
    case 'home':    return `Land on the start tile ⌂ ${o.target} times.`;
    case 'spend':   return `Spend your way down to ${o.target} coins.`;
    case 'precision': return `Finish holding exactly ${o.target} coins.`;
    case 'film':    return `Sit through ${o.target} seconds of animation on this board.`; /*[riga]*/
  }
}

function objProgress() {
  const o = S.board.objective;
  switch (o.type) {
    case 'coins':   return S.coins;
    case 'arts':    return S.boardArts;
    case 'quests':  return S.boardQuests;
    case 'survive': return S.turn;
    case 'visit':   return S.visited.size;
    case 'home':    return S.homeLands;
    case 'spend':   return S.coins;
    case 'precision': return S.coins;
    case 'film':    return S.boardGifSecs; /*[riga]*/
  }
}

// most objectives count up to their target; these two read the purse instead
function objectiveMet() {
  const o = S.board.objective;
  if (o.type === 'spend') return S.coins <= o.target;
  if (o.type === 'precision') return S.coins === o.target;
  return objProgress() >= o.target;
}

function objectiveStatus() {
  const o = S.board.objective;
  if (o.type === 'spend' || o.type === 'precision' || o.type === 'coins') return `now ${S.coins} 🪙`;
  if (o.type === 'film') return `${S.boardGifSecs}s / ${o.target}s`; /*[riga]*/
  return `${Math.min(objProgress(), o.target)}/${o.target}`;
}

// ---------- run / board lifecycle ----------
function startRun() {
  S = {
    boardIndex: 1,
    pos: 0,
    turn: 0,
    net: 0,
    lapsDone: 0,
    coins: 5,
    tally: 0,         // run-wide stake carried by every tally stone
    artifacts: [],
    artCharges: {},   // boards left for charge-limited artifacts
    questsDone: 0,
    draw: shuffle(startingDeck()),
    discard: [],
    hand: [],
    selected: null,
    busy: false,
    over: false,
    thieves: [],
    quest: null,
    questOffer: null,
    pendingDiscard: null,
    pendingGrind: false,
    purchases: [],
    boardCoins: 0,
    boardArts: 0,
    boardQuests: 0,
    homeLands: 0,
    turnMod: 0,       // turns gained/sold on this board
    echoAgain: 0,     // pending Long Echo re-triggers
    boardGifSecs: 0,  // animation seconds watched on this board /*[riga]*/
    visited: new Set([0]),
    msgs: [],
  };
  S.board = makeBoard(S.boardIndex);
  for (let i = 0; i < 2; i++) drawCard(true);
  $('menu').hidden = true;
  $('result').hidden = true;
  $('reward').hidden = true;
  $('game').hidden = false;
  buildBoardDOM();
  beginTurn(true);
}

function nextBoard() {
  S.boardIndex++;
  S.board = makeBoard(S.boardIndex);
  S.pos = 0;
  S.turn = 0;
  S.net = 0;
  S.lapsDone = 0;
  S.over = false;
  S.thieves = [];
  S.quest = null;
  S.pendingDiscard = null;
  S.pendingGrind = false;
  S.purchases = [];
  S.boardCoins = 0;
  S.boardArts = 0;
  S.boardQuests = 0;
  S.homeLands = 0;
  S.turnMod = 0;
  S.echoAgain = 0;
  S.boardGifSecs = 0; /*[riga]*/
  S.visited = new Set([0]);
  S.draw = shuffle(S.draw.concat(S.discard, S.hand));
  S.discard = [];
  S.hand = [];
  // the wind's grip lasts only as long as the board that blew it
  S.draw.forEach(c => {
    if (c.baseDir === undefined) return;
    if (c.baseDir === null) delete c.dir; else c.dir = c.baseDir;
    delete c.baseDir;
  });
  for (let i = 0; i < 2; i++) drawCard(true);
  $('result').hidden = true;
  $('reward').hidden = true;
  buildBoardDOM();
  beginTurn(true);
}

// ---------- messages ----------
function setMsg(txt) { S.msgs = [txt]; renderMsg(); }
function addMsg(txt) { S.msgs.push(txt); if (S.msgs.length > 4) S.msgs.shift(); renderMsg(); }
function renderMsg() { $('center-msg').innerHTML = S.msgs.map(m => `<div>${dress(m)}</div>`).join(''); }

// ---------- coins ----------
// Every coin movement is announced. Changes landing in the same tick — several
// merchant refunds, say — share a single window, and in hidden mode the
// animations only start once that window is dismissed.
let coinBatch = [];
let coinFlush = null;

function addCoins(n, why, isQuest) {
  if (n > 0 && hasArt('clover')) n += overcharged('clover') ? 2 : 1;
  if (n > 0 && isQuest && hasArt('seal')) n += 3;
  const mult = stakes();
  if (mult !== 1) { n *= mult; why = `${why} (doubled by the Gambit)`; }
  S.coins += n;
  if (n > 0) S.boardCoins += n;
  if (n < 0) breakVow();
  if (n !== 0) {
    coinBatch.push({ n, why: why || (n > 0 ? 'You gain coins' : 'You lose coins') });
    if (!coinFlush) coinFlush = setTimeout(flushCoinBatch, 0);
  }
  renderHUD();
  const el = $('hud-coins');
  el.classList.remove('coin-flash');
  void el.offsetWidth;
  el.classList.add('coin-flash');
  if (S.coins < 0) {
    runLost('Your coins dropped below zero — the debt collectors end your run.');
    return false;
  }
  return true;
}

// settle the tally right now rather than on the next tick, so the money window
// lands before whatever else is about to be announced
function flushCoinsNow() {
  if (coinFlush) { clearTimeout(coinFlush); coinFlush = null; }
  flushCoinBatch();
}

function flushCoinBatch() {
  coinFlush = null;
  const batch = coinBatch;
  coinBatch = [];
  if (!batch.length) return;
  const net = batch.reduce((s, e) => s + e.n, 0);
  const line = e => `${e.why} — ${e.n > 0 ? '+' : '−'}${Math.abs(e.n)} 🪙`;
  const body = batch.length === 1
    ? line(batch[0])
    : batch.map(line).join('\n') + `\n\nNet: ${net > 0 ? '+' : net < 0 ? '−' : ''}${Math.abs(net)} 🪙`;
  showNotice(net >= 0 ? '🪙' : '💸',
    net > 0 ? `You gained ${net} coins` : net < 0 ? `You lost ${Math.abs(net)} coins` : 'Coins changed hands',
    `${body}\n\nPurse: ${S.coins} 🪙`,
    //[metti] () => {});
    // one animation per listed change, once the player has read the tally [riga]
    () => batch.forEach(e => eggCoinGif(e.n))); /*[riga]*/
}

// ---------- deck ----------
function drawCard(silent) {
  if (S.hand.length >= maxHand()) {
    if (!silent) addMsg('Hand is full — no card drawn.');
    return null;
  }
  if (S.draw.length === 0) {
    if (S.discard.length === 0) return null;
    S.draw = shuffle(S.discard);
    S.discard = [];
    addMsg('Discard pile shuffled back into the deck.');
  }
  const c = S.draw.pop();
  S.hand.push(c);
  return c;
}

const cardLabel = c => {
  // cards whose reach is chosen or variable read better without a number
  const fixed = !(c.spec === 'leap' || c.spec === 'shortcut' || c.spec === 'echo' || c.spec === 'longecho');
  const base = c.spec
    ? `${SPECIALS[c.spec].name}${fixed ? ` (${cardValue(c)})` : ''}`
    : `${c.value}`;
  return c.dir ? `${base}\u00a0${c.dir === 1 ? '↻' : '↺'}` : base;
};

function beginTurn(first) {
  if (S.over) return;
  S.turn++;
  S.msgs = [];
  if (first) {
    setMsg(`<b>Board ${S.boardIndex}${S.boardIndex > 10 ? ' ∞' : ''}</b> — ${objectiveDesc()}`);
  }
  const c = drawCard(true);
  addMsg(c ? `Turn ${S.turn} — you drew a ${cardLabel(c)}.` : `Turn ${S.turn} — hand full, no draw.`);
  if (hasArt('quill')) {
    const extra = drawCard(true);
    if (extra) addMsg(`🪶 Quill draws an extra ${cardLabel(extra)}.`);
  }
  if (S.quest && S.quest.type === 'delivery') {
    if (S.turn > S.quest.deadline) {
      addMsg('🚩 Too late — the delivery quest failed.');
      S.quest = null;
    } else {
      addMsg(`🚩 Delivery: reach the flagged tile by turn ${S.quest.deadline}.`);
    }
  }
  if (S.quest && (S.quest.type === 'relay' || S.quest.type === 'rekindle')) {
    addMsg(`${S.quest.type === 'rekindle' ? '🔆 Flame' : '★ Relay'}: touch marked tile #${S.quest.next + 1} next.`);
  }
  if (S.quest && S.quest.type === 'vow') {
    // surviving past the deadline with the vow intact is the win
    if (S.turn > S.quest.deadline) completeQuest();
    else addMsg(`🕊️ Vow: hold on to your coins until turn ${S.quest.deadline}.`);
  }
  if (S.quest && S.quest.type === 'hunt') {
    if (S.turn > S.quest.deadline) {
      addMsg('🥷 The thief slipped away — the hunt is over.');
      S.quest = null;
    } else {
      addMsg(`🥷 Hunt: run down the thief by turn ${S.quest.deadline}.`);
    }
  }
  if (S.quest && S.quest.type === 'collection') {
    addMsg(`🧺 Collection: bring ${S.quest.due} coins back to the collector ★.`);
  }
  S.selected = null;
  renderAll();
}

// ---------- board DOM ----------
let tileEls = [];

function tileCenter(i) {
  const n = S.board.size;
  const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
  const r = 42;
  return { x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle) };
}

function tileSizePx() {
  const boardPx = $('board').clientWidth;
  const n = S.board.size;
  const circ = 2 * Math.PI * (boardPx * 0.42);
  return Math.max(30, Math.min(62, circ / n * (n > 19 ? 0.92 : 0.86)));
}

function buildBoardDOM() {
  const board = $('board');
  if (!$('land')) board.insertAdjacentHTML('afterbegin', landscape());
  board.querySelectorAll('.tile, #player-token, .npc').forEach(el => el.remove());
  tileEls = [];
  for (let i = 0; i < S.board.size; i++) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.dataset.i = i;
    el.addEventListener('click', () => onTileClick(i));
    board.appendChild(el);
    tileEls.push(el);
  }
  const token = document.createElement('div');
  token.id = 'player-token';
  token.innerHTML = figure('player');
  board.appendChild(token);
  if (S.board.merchant) addPerson('merchant', 'npc-merchant');
  if (S.board.grinder) addPerson('grinder', 'npc-grinder');
  if (S.board.assassin) addPerson('assassin', 'npc-assassin');
  thiefEls = new Map();
  dwellerEls = new Map();
  const looks = shuffle([...GIVERS]);
  S.board.tiles.filter(t => t.type === 'quest').forEach((t, k) => { t.look = looks[k % looks.length]; });
  layoutBoard();
  renderTiles();
}

// ---------- people on the board ----------
const STEP_MS = 210;          // one tile of an NPC's walk
let thiefEls = new Map();     // thief -> element
let dwellerEls = new Map();   // tile index -> element

function addPerson(name, id) {
  const el = document.createElement('div');
  el.className = `npc ${name}`;
  if (id) el.id = id;
  el.innerHTML = figure(name);
  $('board').appendChild(el);
  return el;
}

// who lives on a tile, if they are still there
function dwellerOf(t) {
  if (!(t.type in DWELLERS) || t.used || t.done) return null;
  return DWELLERS[t.type] || t.look;
}

// where feet go, in percent of the board: on the tile itself...
const tilePct = () => tileSizePx() / ($('board').clientWidth || 1) * 100;
function spotOn(i) {
  const { x, y } = tileCenter(i);
  return { x, y: y + tilePct() * .34 };
}
// ...or on the grass just inside it, shoulder to shoulder with whoever else is there
function spotBeside(i, k = 0, of = 1) {
  const { x, y } = tileCenter(i);
  const ux = (50 - x) / 42, uy = (50 - y) / 42;
  const t = tilePct();
  const side = (k - (of - 1) / 2) * t * .85;
  return { x: x + ux * t * .78 - uy * side, y: y + uy * t * .78 + ux * side + t * .5 };
}

// stand an element on a spot; nearer the viewer is drawn on top
function settle(el, { x, y }) {
  if (el._x !== undefined && Math.abs(x - el._x) > .5) el.classList.toggle('left', x < el._x);
  el._x = x;
  el.style.left = x + '%';
  el.style.top = y + '%';
  el.style.zIndex = 20 + Math.round(y) + (el.id === 'player-token' ? 1 : 0);
}

// walk an element round the loop to tile i, one tile at a time
function sendTo(el, i, spot) {
  el._spot = spot;
  if (el._at === undefined) {
    el._at = i;
    el.classList.toggle('left', spot.x > 55);
    settle(el, spot);
    return;
  }
  if (el._at === i) {
    if (!el._walk) settle(el, spot);
    return;
  }
  clearTimeout(el._walk);
  const n = S.board.size;
  let d = mod(i - el._at, n);
  if (d > n / 2) d -= n;
  let at = el._at;
  el._at = i;
  el.classList.add('walking');
  const step = () => {
    at = mod(at + Math.sign(d), n);
    settle(el, at === i ? el._spot : spotBeside(at));
    el._walk = setTimeout(at === i ? stop : step, STEP_MS);
  };
  const stop = () => { el._walk = null; el.classList.remove('walking'); settle(el, el._spot); };
  step();
}

function sendAway(el) {
  el.classList.add('gone');
  setTimeout(() => el.remove(), 350);
}

function layoutBoard() {
  const px = tileSizePx();
  $('board').style.setProperty('--tile-size', px + 'px');
  tileEls.forEach((el, i) => {
    const { x, y } = tileCenter(i);
    el.style.left = x + '%';
    el.style.top = y + '%';
  });
  positionToken();
  positionNPCs();
}

function positionToken() {
  settle($('player-token'), spotOn(S.pos));
}

function positionNPCs() {
  // thieves and dwellers come and go; keep one element for each
  for (const [th, el] of thiefEls) {
    if (!S.thieves.includes(th)) { thiefEls.delete(th); sendAway(el); }
  }
  for (const th of S.thieves) {
    if (!thiefEls.has(th)) {
      const el = addPerson('thief');
      el.insertAdjacentHTML('beforeend', '<span class="loot"></span>');
      thiefEls.set(th, el);
    }
    const el = thiefEls.get(th);
    el.classList.toggle('loaded', th.loot > 0);
    el.querySelector('.loot').textContent = th.loot || '';
  }
  S.board.tiles.forEach((t, i) => {
    const who = dwellerOf(t);
    const el = dwellerEls.get(i);
    if (who && !el) {
      const fresh = addPerson(who);
      fresh.classList.add('dweller');
      if (t.type === 'quest') fresh.insertAdjacentHTML('beforeend', '<span class="bubble"></span>');
      dwellerEls.set(i, fresh);
    } else if (!who && el) {
      dwellerEls.delete(i);
      sendAway(el);
    }
    if (who && t.type === 'quest') {
      const mine = S.quest && S.quest.giver === i;
      const b = dwellerEls.get(i).querySelector('.bubble');
      b.textContent = mine ? '…' : '!';
      b.hidden = !!S.quest && !mine;
    }
  });

  // everyone who shares a tile lines up beside it, and the tile wears their colour
  const COLOURS = { merchant: '#8252a8', grinder: '#3f6f8f', assassin: '#a31d2e', thief: '#22262e' };
  tileEls.forEach(el => el.style.removeProperty('--guest'));
  const claim = (i, who) => tileEls[i].style.setProperty('--guest', COLOURS[who]);
  const crowd = new Map();
  const join = (i, el) => { if (!crowd.has(i)) crowd.set(i, []); crowd.get(i).push(el); };
  dwellerEls.forEach((el, i) => {
    if (i === S.pos) join(i, el);
    else sendTo(el, i, spotOn(i));
  });
  for (const who of ['merchant', 'grinder', 'assassin']) {
    const el = $('npc-' + who);
    if (!el) continue;
    if (S.board[who]) { join(S.board[who].pos, el); claim(S.board[who].pos, who); }
    else { el.removeAttribute('id'); sendAway(el); }
  }
  thiefEls.forEach((el, th) => { join(th.pos, el); claim(th.pos, 'thief'); });
  crowd.forEach((els, i) => els.forEach((el, k) => sendTo(el, i, spotBeside(i, k, els.length))));
}

function renderTiles() {
  tileEls.forEach((el, i) => {
    const t = S.board.tiles[i];
    const hiddenTrap = t.type === 'trap' && !t.used;
    const sensed = hasArt('bell') || t.mapped;   // bell hears them, burnt map charts them
    const shownType = hiddenTrap && !sensed ? 'blank' : t.type;
    el.className = 'tile t-' + shownType + (t.used ? ' used' : '');
    if (hiddenTrap && sensed) el.classList.add('revealed');
    if (shownType === 'coin') {
      el.innerHTML = `<span class="coin-disc">${t.amt}</span>`;
    } else if (shownType === 'loss') {
      el.innerHTML = `<span class="loss-pit">${t.half ? '½' : '−' + t.amt}</span>`;
    } else if (shownType === 'tally') {
      el.innerHTML = `<span class="tally-stone">?${S.tally + 1}</span>`;
    } else {
      el.innerHTML = TILE_ICONS.includes(shownType) && !dwellerOf(t) ? icon(shownType) : '';
    }
    // visit objective: stamp the tiles you have already stepped on
    if (S.board.objective.type === 'visit' && S.visited.has(i)) {
      const v = document.createElement('div');
      v.className = 'v-badge';
      v.textContent = '✓';
      el.appendChild(v);
    }
    if (S.quest) {
      if (S.quest.type === 'relay' || S.quest.type === 'rekindle') {
        S.quest.targets.forEach((ti, k) => {
          if (ti === i && k >= S.quest.next) {
            el.classList.add('q-mark');
            const b = document.createElement('div');
            b.className = 'q-badge';
            b.textContent = k + 1;
            el.appendChild(b);
          }
        });
      } else if (S.quest.type === 'delivery' && S.quest.target === i) {
        el.classList.add('q-mark');
        const b = document.createElement('div');
        b.className = 'q-badge';
        b.innerHTML = icon('flag');
        el.appendChild(b);
      } else if (S.quest.type === 'collection' && S.quest.giver === i) {
        el.classList.add('q-mark');
        const b = document.createElement('div');
        b.className = 'q-badge';
        b.innerHTML = icon('basket');
        el.appendChild(b);
      }
    }
  });
}

window.addEventListener('resize', () => { if (S) layoutBoard(); });

// ---------- card selection & movement ----------
function reachableFrom(card) {
  const n = S.board.size;
  if (card.spec === 'echo' || card.spec === 'longecho' || card.spec === 'gambit') return [{ tile: S.pos, dir: 1, dist: 0 }];
  const opts = [];
  const push = (dist, dir) => {
    if (dist <= 0) return;
    if (card.dir && card.dir !== dir) return;         // one-way cards
    const tile = mod(S.pos + dist * dir, n);
    if (!opts.some(o => o.tile === tile)) opts.push({ tile, dir, dist });
  };
  if (card.spec === 'leap') {
    for (const d of [1, 2, 3]) { push(d, 1); push(d, -1); }
    return opts;
  }
  if (card.spec === 'shortcut') {
    for (const dir of [1, -1]) {
      for (let d = 1; d < n; d++) {
        if (S.board.tiles[mod(S.pos + d * dir, n)].type === 'coin') { push(d, dir); break; }
      }
    }
    return opts;
  }
  const v = cardValue(card);
  push(v, 1);
  push(v, -1);
  return opts;
}

function selectCard(idx) {
  if (S.busy || S.over) return;
  S.selected = (S.selected === idx) ? null : idx;
  renderAll();
}

function tileInfo(t) {
  if (t.type === 'trap' && !t.used && !hasArt('bell')) return ['', 'An empty tile. Nothing happens.']; // stays secret
  switch (t.type) {
    case 'start':    return ['⌂ Start', 'The start tile — landing here counts as a return home.'];
    case 'blank':    return ['', 'An empty tile. Nothing happens.'];
    case 'coin':     return ['🪙 Coins', `Gain ${t.amt} coins when you land here.`];
    case 'loss':     return t.half ? ['💀 Pit', 'Lose HALF of your coins when you land here.'] : ['🕳 Toll', `Lose ${t.amt} coins when you land here.`];
    case 'artifact': return ['🏺 Artifact', t.used ? 'Already looted.' : 'One-time artifact pickup.'];
    case 'draw':     return ['🃏 Draw', t.used ? 'Already used.' : 'Draw a card (one-time).'];
    case 'discard':  return ['✂️ Discard', t.used ? 'Already used.' : 'Discard a card of your choice (one-time).'];
    case 'slide':    return ['➤ Slide', `Slides you ${t.amt} tiles onward in your direction of travel.`];
    case 'gust':     return ['🌀 Gust', 'Bends every card in your hand to one direction. They stay bent for the rest of the board, even after they cycle back through your deck.'];
    case 'boon':     return ['⏱️ Waystone', t.used ? 'Already claimed.' : `Grants ${t.amt} extra turns to finish the board (one-time).`];
    case 'haste':    return ['⌛ Time Broker', t.used ? 'Already traded.' : `Sells ${t.amt} of your remaining turns and pays you coins equal to the current turn number (one-time).`];
    case 'quest':    return ['★ Quest', t.done ? 'Quest completed.' : 'A quest giver — land here to hear the offer.'];
    case 'ferry':    return ['⛵ Ferry', 'Carries you straight to the far side of the loop.'];
    case 'trap':     return ['⚠️ Trap', t.used ? 'A sprung thief trap.' : 'A hidden thief trap — land here and a thief robs you on the spot.'];
    case 'leech':    return ['🕷️ Leech Nest', t.used ? 'Already drained.' : 'Drains one charge from a relic you carry.'];
    case 'tally': {
      const stake = S.tally + 1;
      return ['🪨 Tally Stone', `The stake stands at ${stake} coin${stake === 1 ? '' : 's'}. Land here and the stone takes it — or, one time in four, pays it instead. The stake then rises, and every tally stone in the run shares it.`];
    }
  }
  return ['', ''];
}

function onTileClick(i) {
  if (S.busy || S.over || S.pendingDiscard || S.pendingGrind) return;
  if (S.selected !== null) {
    const card = S.hand[S.selected];
    const opt = reachableFrom(card).find(o => o.tile === i);
    if (opt) { playCard(S.selected, opt); return; }
  }
  const [name, desc] = tileInfo(S.board.tiles[i]);
  setMsg(name ? `<b>${name}</b> — ${desc}` : desc);
}

function playCard(handIdx, opt) {
  const card = S.hand.splice(handIdx, 1)[0];
  // glass cards may not survive being played
  const shattered = isGlass(card) && Math.random() < glassOdds();
  if (!shattered) S.discard.push(card);
  S.selected = null;
  S.busy = true;
  clearHighlights();
  renderHand();
  if (shattered) {
    // going out with a bang: the shards are worth the current board number
    const payout = S.boardIndex;
    let tale = `The glass gave way as you played it. That card is gone for the rest of the run, but the shards fetch ${payout} coins.`;
    if (card.spec === 'leap') {
      S.discard.push({ value: 1, shard: true });
      tale += ' One splinter stays usable as a Shard — a 1 that moves either way.';
    }
    showNotice('💥', `${cardName(card)} shattered`, tale);
    addCoins(payout, `You sell the shards of ${cardName(card)}`);
  }

  const exec = () => {
    if (card.spec === 'gambit') {
      setMsg('🎲 You lay the Gambit down. The stakes are back to normal.');
      renderAll();
      setTimeout(afterEffects, 400);   // stays put, and the tile is left alone
      return;
    }
    if (card.spec === 'echo' || card.spec === 'longecho') {
      const twice = card.spec === 'longecho';
      if (twice) S.echoAgain = 1;
      setMsg(twice ? '⟳ Long Echo — you stay put and the tile triggers twice more.'
                   : '⟳ Echo — you stay put and the tile triggers again.');
      renderAll();
      setTimeout(() => resolveLanding(1, 0, false), 400);
      return;
    }
    setMsg(`Moved ${opt.dist} ${opt.dir === 1 ? 'clockwise ↻' : 'counterclockwise ↺'}.`);
    animateToken(S.pos, opt.tile, opt.dir, () => {
      moveTo(opt.tile, opt.dist * opt.dir);
      if (card.spec === 'stride') {
        const c = drawCard();
        if (c) addMsg(`🃏 Stride draws you a ${cardLabel(c)}.`);
      }
      if (S.over) return;
      resolveLanding(opt.dir, 0, card.spec === 'sneak');
    });
  };

  if (card.spec === 'cycle') {
    const c = drawCard();
    if (S.hand.length) {
      addMsg(c ? `♻ Cycle draws a ${cardLabel(c)} — now discard a card.` : '♻ Cycle: nothing to draw — discard a card.');
      S.pendingDiscard = exec;
      renderAll();
      return;
    }
  }
  exec();
}

function moveTo(tile, netDelta) {
  const revisit = S.visited.has(tile);
  S.pos = tile;
  S.net += netDelta;
  S.visited.add(tile);
  if (tile === 0) S.homeLands++;
  updateLaps();
  positionToken();
  renderHUD();
  renderLapDial();
  if (revisit && hasArt('map') && netDelta !== 0) {
    const pay = overcharged('map') ? 2 : 1;
    floatText(tile, `+${pay} 🪙`, 'good');
    addCoins(pay, '🗺️ The map pays for familiar ground');
  }
}

// ---------- yes/no prompt ----------
let choiceCont = null;
function askChoice(title, text, yes, no, cont) {
  put('choice-title', title);
  put('choice-text', text);
  $('btn-choice-yes').textContent = yes;
  $('btn-choice-no').textContent = no;
  choiceCont = cont;
  $('choice').hidden = false;
}
function answerChoice(ok) {
  $('choice').hidden = true;
  const cont = choiceCont;
  choiceCont = null;
  if (cont) cont(ok);
}

// ---------- event notices (queued, dismissed by tapping) ----------
const NOTICES = { queue: [], showing: false, current: null };

function showNotice(icon, title, text, after) {
  NOTICES.queue.push({ icon, title, text, after });
  pumpNotice();
}

function pumpNotice() {
  if (NOTICES.showing || !NOTICES.queue.length) return;
  NOTICES.showing = true;
  const n = NOTICES.queue.shift();
  NOTICES.current = n;
  $('notice-icon').innerHTML = bigMark(n.icon);
  put('notice-title', n.title);
  put('notice-text', n.text);
  $('notice').hidden = false;
}

// stays up until the player taps it — never auto-dismissed
function closeNotice() {
  const n = NOTICES.current;
  NOTICES.current = null;
  $('notice').hidden = true;
  NOTICES.showing = false;
  if (n && n.after) n.after();
  setTimeout(pumpNotice, 200);
}

// floating effect text above a tile
function floatText(tile, txt, cls) {
  const { x, y } = tileCenter(tile);
  const el = document.createElement('div');
  el.className = 'float-txt' + (cls ? ' ' + cls : '');
  el.innerHTML = dress(txt);
  el.style.left = x + '%';
  el.style.top = y + '%';
  $('board').appendChild(el);
  setTimeout(() => el.remove(), 950);
}

// hop the token tile-by-tile from its current position to `to`, then call done()
function animateToken(from, to, dir, done) {
  const n = S.board.size;
  const path = [];
  let p = from;
  while (p !== to) { p = mod(p + dir, n); path.push(p); }
  if (!path.length) { done(); return; }
  const stepMs = path.length > 4 ? 140 : 170;
  const token = $('player-token');
  token.classList.add('walking');
  let i = 0;
  const tick = () => {
    settle(token, spotOn(path[i]));
    i++;
    if (i < path.length) setTimeout(tick, stepMs);
    else setTimeout(() => { token.classList.remove('walking', 'sailing'); done(); }, stepMs + 80);
  };
  tick();
}

// A lap closes when the signed distance travelled since the last one covers the
// whole loop, in either direction. The sign of S.net is the direction currently
// being ridden, so a backward move stretches the lap instead of shortening it.
function updateLaps() {
  const n = S.board.size;
  while (Math.abs(S.net) >= n) {
    S.net -= Math.sign(S.net) * n;
    S.lapsDone++;
    addMsg('➰ Lap complete!');
    floatText(S.pos, '➰', 'good');
    if (hasArt('idol')) {
      // the idol fattens on laps rather than burning down with the boards
      S.artCharges.idol = (S.artCharges.idol || 0) + 1;
      const pay = S.artCharges.idol * 3;
      addMsg(`🗿 The Green Idol pays you ${pay} coins.`);
      floatText(S.pos, '🗿+', 'good');
      if (!addCoins(pay, '🗿 The Green Idol blesses a completed lap')) return;
    }
  }
}

function renderLapDial() {
  const dial = $('lap-dial');
  if (!S.net) { dial.hidden = true; return; }
  const cw = S.net > 0;
  dial.hidden = false;
  dial.classList.toggle('ccw', !cw);
  $('lap-arrow').innerHTML = icon(cw ? 'cw' : 'ccw');
  $('lap-count').textContent = S.board.size - Math.abs(S.net);
}

// ---------- tile resolution ----------
function resolveLanding(dir, depth, sneak) {
  if (S.over) return;
  // quest progress counts EVERY landing, including intermediate ones (slide/ferry hops)
  checkQuestAt(S.pos);
  const t = S.board.tiles[S.pos];
  const done = () => afterEffects();

  if (sneak) {
    addMsg('✧ Soft Step — the tile does not trigger.');
    done();
    return;
  }

  switch (t.type) {
    case 'coin':
      addMsg(`🪙 +${t.amt} coins.`);
      floatText(S.pos, `+${t.amt} 🪙`, 'good');
      if (!addCoins(t.amt, 'A coin cache on the trail')) return;
      break;
    case 'loss': {
      const lost = t.half ? Math.ceil(Math.max(0, S.coins) / 2) : t.amt;
      addMsg(t.half ? `💀 The pit swallows half your coins (−${lost}).` : `🕳 You lose ${t.amt} coins.`);
      floatText(S.pos, `−${lost} 🪙`, 'bad');
      if (lost > 0 && !addCoins(-lost, t.half ? 'A pit swallows half your purse' : 'A toll on the road')) return;
      break;
    }
    case 'artifact':
      if (!t.used) {
        t.used = true;
        const unowned = artifactPool('tile');
        S.boardArts++;
        if (unowned.length) {
          const id = pick(unowned);
          gainArtifact(id);
          addMsg(`🏺 Found artifact: ${icon(id, 'inline')} ${ARTIFACTS[id].name}!`);
          floatText(S.pos, icon(id, 'inline'), 'good');
          showNotice(icon(id, 'big'), `Artifact found: ${ARTIFACTS[id].name}`, ARTIFACTS[id].desc);
        } else {
          addMsg('🏺 The urn holds 3 coins.');
          floatText(S.pos, '+3 🪙', 'good');
          if (!addCoins(3, 'An urn with nothing but coins in it')) return;
        }
      }
      break;
    case 'draw':
      if (!t.used) {
        if (S.hand.length >= maxHand()) {
          addMsg('🃏 Hand full — the tile keeps its card for later.');
        } else {
          t.used = true;
          const c = drawCard();
          addMsg(c ? `🃏 You draw a ${cardLabel(c)}.` : '🃏 Nothing to draw.');
        }
      }
      break;
    case 'discard':
      if (!t.used && S.hand.length > 0) {
        t.used = true;
        addMsg('✂️ Choose a card to discard.');
        S.pendingDiscard = done;
        renderAll();
        return; // resumes when the player taps a card
      }
      break;
    case 'slide':
      if (depth < 3) {
        const dest = mod(S.pos + t.amt * dir, S.board.size);
        const ride = () => {
          addMsg(`➤ The tile slides you ${t.amt} further.`);
          animateToken(S.pos, dest, dir, () => {
            moveTo(dest, t.amt * dir);
            if (S.over) return;
            renderAll();
            resolveLanding(dir, depth + 1, false);
          });
        };
        if (hasArt('anchor')) {
          askChoice('➤ Slide', `This tile would carry you ${t.amt} further ${dir === 1 ? 'clockwise' : 'counterclockwise'}. Your anchor lets you refuse.`,
            'Let it carry me', 'Drop anchor',
            ok => ok ? ride() : (addMsg('⚓ You drop anchor and stay put.'), done()));
          return;
        }
        ride();
        return;
      }
      break;
    case 'boon':
      if (!t.used) {
        t.used = true;
        S.turnMod += t.amt;
        addMsg(`⏱️ A waystone — the road grants you ${t.amt} more turns.`);
        floatText(S.pos, `+${t.amt} ⏱️`, 'good');
        renderHUD();
      }
      break;
    case 'haste':
      if (!t.used) {
        t.used = true;
        // never sell the last turn out from under the player
        const cost = Math.min(t.amt, Math.max(0, turnLimit() - S.turn - 1));
        const paid = S.turn;
        S.turnMod -= cost;
        addMsg(`⌛ The time broker takes ${cost} turn${cost === 1 ? '' : 's'} and pays ${paid} coins.`);
        floatText(S.pos, `+${paid} 🪙`, 'good');
        renderHUD();
        if (paid > 0 && !addCoins(paid, `The time broker buys ${cost} turn${cost === 1 ? '' : 's'}`)) return;
      }
      break;
    case 'tally': {
      // one running stake for the whole run, shared by every tally stone
      const stake = ++S.tally;
      const pays = Math.random() < 0.25;
      addMsg(pays ? `🪨 The tally stone pays out ${stake} coins!` : `🪨 The tally stone claims ${stake} coins.`);
      floatText(S.pos, `${pays ? '+' : '−'}${stake} 🪙`, pays ? 'good' : 'bad');
      renderTiles();
      if (!addCoins(pays ? stake : -stake, pays ? 'The tally stone pays out' : 'The tally stone claims its due')) return;
      break;
    }
    case 'leech':
      if (!t.used) {
        t.used = true;
        const fed = S.artifacts.filter(id => holdsCharges(id) && (S.artCharges[id] || 0) > 0);
        if (!fed.length) {
          addMsg('🕷️ The nest finds nothing to drain.');
        } else {
          const victim = pick(fed);
          S.artCharges[victim]--;
          addMsg(`🕷️ The nest drains a charge from ${ARTIFACTS[victim].name}.`);
          floatText(S.pos, `${icon(victim, 'inline')}−`, 'bad');
          if (S.artCharges[victim] <= 0) {
            S.artifacts = S.artifacts.filter(a => a !== victim);
            delete S.artCharges[victim];
            scatterAshes(victim);
          }
          renderAll();
        }
      }
      break;
    case 'gust':
      if (hasArt('compass')) {
        addMsg('🧭 Your compass steadies you against the gust.');
      } else {
        // the wind rewrites the cards you are holding instead of fencing you in,
        // so there is always somewhere to go
        const way = pick([1, -1]);
        S.hand.forEach(c => {
          if (c.baseDir === undefined) c.baseDir = c.dir === undefined ? null : c.dir;
          c.dir = way;
        });
        const arrow = way === 1 ? 'clockwise ↻' : 'counterclockwise ↺';
        addMsg(`🌀 A gust bends every card in your hand ${arrow}.`);
        showNotice('🌀', 'A gust rewrites your hand',
          `The cards you are holding are bent ${arrow} — and they stay that way for the rest of the board, even after they cycle back through your deck.`);
      }
      break;
    case 'trap':
      if (!t.used) {
        t.used = true;
        let amt = S.board.hardThief ? rand(6, 10) : rand(3, 6);
        if (hasArt('charm')) amt = Math.ceil(amt / 2);
        amt = Math.min(amt, Math.max(0, S.coins));   // it can empty your purse, never bury you
        // a fresh thief springs out right where you stand; any earlier ones stay out too
        S.thieves.push({ pos: S.pos, loot: amt, fresh: true });
        addMsg(amt ? `⚠️ A trap! A thief springs out and lifts ${amt} coins.`
                   : '⚠️ A trap! A thief springs out, finds your purse empty and stays put.');
        floatText(S.pos, amt ? `−${amt} 🪙` : '∅', 'bad');
        showNotice(portrait('thief'), amt ? 'A thief robs you' : 'Nothing to steal',
          'It is standing on your tile. From your next move on it will bolt two tiles each turn, always the way that puts the most ground between you — land exactly on it, before it runs, to take everything back.');
        eggBonusGif(); /*[riga]*/
        if (amt && !addCoins(-amt, 'A thief springs from a trap and robs you')) return;
      }
      break;
    case 'ferry': {
      if (depth < 3) {
        const dest = mod(S.pos + Math.floor(S.board.size / 2), S.board.size);
        const hop = Math.floor(S.board.size / 2);
        const sail = () => {
          addMsg('⛵ The ferry carries you to the far side of the loop.');
          $('player-token').classList.add('sailing');
          animateToken(S.pos, dest, dir, () => {
            // the crossing covers real ground, so it counts toward the lap
            moveTo(dest, hop * dir);
            if (S.over) return;
            renderAll();
            resolveLanding(dir, depth + 1, false);
          });
        };
        if (hasArt('anchor')) {
          askChoice('⛵ Ferry', 'The ferry would take you straight across the loop. Your anchor lets you wave it off.',
            'Board the ferry', 'Drop anchor',
            ok => ok ? sail() : (addMsg('⚓ You drop anchor and let the ferry go.'), done()));
          return;
        }
        sail();
        return;
      }
      break;
    }
    case 'quest':
      if (!t.done && !S.quest) {
        offerQuest(S.pos, done);
        return;
      }
      break;
  }
  done();
}

// the blade only has to touch you once — checked after your move and after its own
function assassinStrikes(when) {
  if (!S.board.assassin || S.board.assassin.pos !== S.pos) return false;
  S.busy = false;
  S.slain = when === 'assassin' ? 700 : 250;
  runLost(when === 'player'
    ? 'You walked straight onto the assassin\'s blade.'
    : 'The assassin ran you down and finished it.');
  return true;
}

function afterEffects() {
  if (S.over) return;
  if (assassinStrikes('player')) return;   // check one: where your move left you
  renderAll();
  if (S.echoAgain > 0) {   // Long Echo: hit the same tile again before the turn ends
    S.echoAgain--;
    setTimeout(() => resolveLanding(1, 0, false), 420);
    return;
  }
  // caught only if you end your move on it — and not on the turn it sprang out
  const caught = S.thieves.find(t => !t.fresh && t.pos === S.pos);
  if (caught) {
    if (!meetThief(caught)) return;
    if (S.over) return;
  }
  if (S.board.grinder && S.board.grinder.pos === S.pos && S.hand.length) {
    eggBonusGif(); /*[riga]*/
    openForge();
    return;
  }
  if (S.board.merchant && S.board.merchant.pos === S.pos) {
    openShop(() => finishTurn());
    return;
  }
  finishTurn();
}

function finishTurn() {
  if (S.over) return;
  moveNPCs();
  if (S.over) return;
  S.busy = false;
  if (!checkBoardEnd()) beginTurn();
}

// Landing on the thief before it runs gets the whole purse back.
// Returns false if the run ended.
function meetThief(thief) {
  const loot = thief.loot;
  eggBonusGif(); /*[riga]*/
  addMsg(loot ? `🥷 You corner the thief and take back your ${loot} coins!` : '🥷 You corner the thief and it slips away empty-handed.');
  floatText(S.pos, loot ? `+${loot} 🪙` : 'Caught', 'good');
  showNotice(portrait('thief'), 'Thief cornered', loot
    ? 'You catch it flat-footed and recover every coin it took.'
    : 'It had nothing on it, but at least it is gone.');
  S.thieves = S.thieves.filter(t => t !== thief);
  positionNPCs();
  if (hasArt('charm')) feedCharge('charm');
  if (loot && !addCoins(loot, 'You corner the thief and take your purse back')) return false;
  if (S.quest && S.quest.type === 'hunt' && S.turn <= S.quest.deadline) completeQuest();
  return true;
}

function moveNPCs() {
  const n = S.board.size;
  if (S.board.merchant) {
    S.board.merchant.pos = mod(S.board.merchant.pos + 1, n);
  }
  if (S.board.assassin) {
    // two tiles along the shorter way round, straight at you
    let d = mod(S.pos - S.board.assassin.pos, n);
    if (d > n / 2) d -= n;
    const step = Math.sign(d) * Math.min(Math.abs(d), 2);
    S.board.assassin.pos = mod(S.board.assassin.pos + step, n);
    positionNPCs();
    if (assassinStrikes('assassin')) return;   // check two: where its move left it
  }
  const gap = t => { const d = mod(t - S.pos, n); return Math.min(d, n - d); };
  for (const th of S.thieves) {
    if (th.fresh) {
      // the turn it appears it stays put, sharing your tile
      th.fresh = false;
      continue;
    }
    // two tiles whichever way opens the most ground between it and where you
    // now stand — and never onto your tile
    const cw = mod(th.pos + 2, n);
    const ccw = mod(th.pos - 2, n);
    if (cw === S.pos) th.pos = ccw;
    else if (ccw === S.pos) th.pos = cw;
    else th.pos = gap(cw) >= gap(ccw) ? cw : ccw;
  }
  positionNPCs();
}

// ---------- discard choice ----------
// ---------- the whetstone ----------
// only cards whose printed number actually drives the move can be filed up or down
const tunable = c => !c.spec || ['charge', 'cycle', 'sneak', 'stride'].includes(c.spec);

function forgeServices() {
  const b = S.boardIndex;
  return [
    { key: 'dust',   name: 'Grind to dust',  price: 4 + b,
      desc: 'Destroys the card outright. A leaner deck draws better.',
      ok: () => S.hand.length > 0 },
    { key: 'up',     name: 'Sharpen (+1)',   price: 5 + b,
      desc: 'Raises a card\'s number by one, for good.',
      ok: () => S.hand.some(tunable) },
    { key: 'down',   name: 'Dull (−1)',      price: 3 + b,
      desc: 'Lowers a card\'s number by one, for good.',
      ok: () => S.hand.some(c => tunable(c) && cardValue(c) > 1) },
    { key: 'glass',  name: 'Temper to glass', price: 6 + b,
      desc: 'Frees a card of any one-way binding, but every use may shatter it.',
      ok: () => S.hand.some(c => !isGlass(c)) },
    { key: 'anneal', name: 'Anneal the glass', price: 14 + b * 2,
      desc: 'Draws the brittleness out of a glass card and makes it ordinary again. Slow, delicate work.',
      ok: () => S.hand.some(isGlass) },
  ];
}

function openForge() {
  const wrap = $('forge-items');
  wrap.innerHTML = '';
  forgeServices().forEach(s => {
    const div = document.createElement('div');
    div.className = 'shop-item';
    div.innerHTML = `<div class="info"><div class="name">${s.name}</div><div class="desc">${s.desc}</div></div>`;
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.innerHTML = dress(`${s.price} 🪙`);
    if (S.coins < s.price || !s.ok()) btn.disabled = true;
    btn.addEventListener('click', () => {
      $('forge').hidden = true;
      S.grindMode = s.key;
      S.grindPrice = s.price;
      S.pendingGrind = true;
      addMsg(`🪓 ${s.name} — choose the card.`);
      renderAll();
    });
    div.appendChild(btn);
    wrap.appendChild(div);
  });
  $('forge').hidden = false;
}

function closeForge() {
  $('forge').hidden = true;
  finishTurn();
}

function onCardClick(idx) {
  if (S.pendingGrind) {
    const c = S.hand[idx];
    const was = cardLabel(c);
    const mode = S.grindMode;
    // the grinder refuses work it cannot do, and charges nothing for refusing
    if ((mode === 'up' || mode === 'down') && !tunable(c)) {
      addMsg('🪓 That card has no number to file. Pick another.');
      return;
    }
    if (mode === 'down' && cardValue(c) <= 1) {
      addMsg('🪓 It cannot go below one. Pick another.');
      return;
    }
    if (mode === 'anneal' && !isGlass(c)) {
      addMsg('🪓 That one is not glass. Pick another.');
      return;
    }
    if (mode === 'glass' && isGlass(c)) {
      addMsg('🪓 That one is already glass. Pick another.');
      return;
    }
    let title, tale;
    if (mode === 'glass') {
      c.glass = true;
      delete c.dir;                       // tempering burns the one-way binding away
      S.hand.splice(idx, 1);
      S.discard.push(c);
      title = `${was} tempered to glass`;
      tale = 'It now runs either way around the loop, but every use risks shattering it for good.';
    } else if (mode === 'anneal') {
      delete c.glass;
      delete c.shard;
      S.hand.splice(idx, 1);
      S.discard.push(c);
      title = `${was} annealed`;
      tale = 'The brittleness is drawn out of it. It will never shatter again.';
    } else if (mode === 'up' || mode === 'down') {
      c.value += mode === 'up' ? 1 : -1;
      title = `${was} filed to ${cardLabel(c)}`;
      tale = mode === 'up' ? 'A longer stride, for the rest of the run.' : 'A shorter stride, for the rest of the run.';
      renderHand();
    } else {
      S.hand.splice(idx, 1);              // destroyed, not discarded — gone for the run
      title = `${was} destroyed`;
      tale = 'The whetstone grinds it to dust. Your deck is one card leaner for the rest of the run.';
    }
    S.pendingGrind = false;
    S.board.grinder = null;               // its work done, the grinder packs up
    positionNPCs();
    showNotice(portrait('grinder'), title, tale);
    renderAll();
    if (!addCoins(-S.grindPrice, `The whetstone's fee for ${title.toLowerCase()}`)) return;
    finishTurn();
    return;
  }
  if (S.pendingDiscard) {
    const c = S.hand.splice(idx, 1)[0];
    S.discard.push(c);
    addMsg(`✂️ Discarded a ${cardLabel(c)}.`);
    const cont = S.pendingDiscard;
    S.pendingDiscard = null;
    renderAll();
    cont();
    return;
  }
  selectCard(idx);
}

// ---------- quests ----------
function offerQuest(giverTile, cont) {
  eggBonusGif(); /*[riga]*/
  const n = S.board.size;
  const bonus = 2 * (S.boardIndex - 1);
  const kinds = ['relay', 'delivery', 'vow'];
  if (artifactPool('reward').length && S.coins >= 6) kinds.push('collection');
  if (!S.board.hardThief || S.thieves.length) kinds.push('hunt');
  if (S.artifacts.some(holdsCharges)) kinds.push('rekindle');
  let q;
  switch (pick(kinds)) {
    case 'relay': {
      const count = rand(2, 3);
      const candidates = [];
      for (let i = 0; i < n; i++) {
        if (i !== giverTile && S.board.tiles[i].type !== 'quest') candidates.push(i);
      }
      shuffle(candidates);
      q = { type: 'relay', giver: giverTile, targets: candidates.slice(0, count), next: 0, reward: 4 + count * 2 + bonus };
      $('quest-text').textContent = `“Touch the ${count} marked tiles in order — I'll pay you ${q.reward} coins.”`;
      break;
    }
    case 'delivery': {
      const target = mod(giverTile + rand(5, n - 5), n);
      const turns = rand(3, 4);
      q = { type: 'delivery', giver: giverTile, target, deadline: S.turn + turns, reward: 7 + bonus };
      $('quest-text').textContent = `“Deliver this parcel to the flagged tile within ${turns} turns — ${q.reward} coins on delivery.”`;
      break;
    }
    case 'vow': {
      const turns = rand(3, 5);
      q = { type: 'vow', giver: giverTile, deadline: S.turn + turns, reward: 8 + bonus };
      $('quest-text').textContent = `“Walk ${turns} turns without losing a single coin to the road — tolls, pits, thieves. Spending at the merchant is fair game. ${q.reward} coins if you keep the vow.”`;
      break;
    }
    case 'collection': {
      const due = 5 + Math.floor(S.coins / 6) + S.boardIndex;
      q = { type: 'collection', giver: giverTile, due, reward: 0 };
      $('quest-text').textContent = `“Bring me ${due} coins — hand them over and I'll part with one of my relics instead of coin.”`;
      break;
    }
    case 'hunt': {
      const turns = rand(4, 6);
      q = { type: 'hunt', giver: giverTile, deadline: S.turn + turns, reward: 12 + bonus };
      $('quest-text').textContent = `“A thief prowls this loop. Run it down within ${turns} turns and ${q.reward} coins are yours.”`;
      break;
    }
    case 'rekindle': {
      const count = rand(2, 3);
      const candidates = [];
      for (let i = 0; i < n; i++) {
        if (i !== giverTile && S.board.tiles[i].type !== 'quest') candidates.push(i);
      }
      shuffle(candidates);
      q = { type: 'rekindle', giver: giverTile, targets: candidates.slice(0, count), next: 0, reward: 0 };
      $('quest-text').textContent = `“Carry my flame past the ${count} marked tiles and I'll rekindle every relic you hold — one charge apiece. No coin, just fire.”`;
      break;
    }
  }
  const gained = questTurnBonus();
  $('quest-text').textContent += `\n\nAny quest you finish also grants ${gained} extra turn${gained === 1 ? '' : 's'} on this board.`;
  $('quest-face').innerHTML = giverFace(giverTile);
  S.questOffer = { quest: q, cont };
  $('quest').hidden = false;
}

function acceptQuest() {
  S.quest = S.questOffer.quest;
  const cont = S.questOffer.cont;
  S.questOffer = null;
  $('quest').hidden = true;
  addMsg('★ Quest accepted!');
  // a hunt needs prey: if no thief is about, one is flushed out of hiding
  if (S.quest.type === 'hunt' && !S.thieves.length) {
    S.thieves.push({ pos: mod(S.pos + Math.floor(S.board.size / 2), S.board.size), loot: rand(3, 6), fresh: false });
    addMsg('🥷 A thief breaks cover across the loop, someone else\'s purse in hand.');
  }
  renderAll();
  cont();
}

function declineQuest() {
  const cont = S.questOffer.cont;
  S.questOffer = null;
  $('quest').hidden = true;
  cont();
}

function checkQuestAt(pos) {
  if (!S.quest) return;
  const q = S.quest;
  if (q.type === 'relay' || q.type === 'rekindle') {
    if (q.targets[q.next] === pos) {
      q.next++;
      if (q.next >= q.targets.length) completeQuest();
      else addMsg(`★ Marked tile touched — next is #${q.next + 1}.`);
    }
  } else if (q.type === 'delivery') {
    if (q.target === pos && S.turn <= q.deadline) completeQuest();
  } else if (q.type === 'collection') {
    if (pos === q.giver && S.coins >= q.due) completeQuest();
  }
}

// the pilgrim's vow breaks the moment coins are lost for any reason
function breakVow() {
  if (S.quest && S.quest.type === 'vow') {
    const face = giverFace(S.quest.giver);
    S.quest = null;
    addMsg('🕊️ A coin slips away — the vow is broken.');
    showNotice(face, 'Vow broken', 'You lost coins before the vow ran its course. The quest is off.');
  }
}

function completeQuest() {
  const q = S.quest;
  S.quest = null;
  S.questsDone++;
  S.boardQuests++;
  feedCharge('clover');
  const gt = S.board.tiles[q.giver];
  if (gt && gt.type === 'quest') { gt.done = true; gt.used = true; }
  renderTiles();

  // whatever else it pays, a finished quest always buys you time
  const gained = questTurnBonus();
  S.turnMod += gained;
  addMsg(`⏱️ The quest buys you ${gained} more turn${gained === 1 ? '' : 's'}.`);
  floatText(S.pos, `+${gained} ⏱️`, 'good');
  const timeLine = `\n\n⏱️ It also buys you ${gained} more turn${gained === 1 ? '' : 's'} on this board.`;
  renderHUD();

  if (q.type === 'rekindle') {
    // paid in charges rather than coin
    const touched = addCharges(1);
    addMsg(`★ The keeper rekindles ${touched} artifact${touched === 1 ? '' : 's'}.`);
    showNotice(giverFace(q.giver), 'Artifacts rekindled',
      (touched ? `Every relic you carry that holds charges gained one. (${touched} rekindled.)`
               : 'You carry nothing that holds a charge — the keeper shrugs and wishes you luck.') + timeLine);
    renderAll();
    return;
  }

  if (q.type === 'collection') {
    // paid in relics, not coin: the collector takes the purse and hands over an artifact
    const pool = artifactPool('reward');
    addMsg(`★ You hand over ${q.due} coins.`);
    floatText(S.pos, `−${q.due} 🪙`, 'bad');
    const traded = pool.length ? pick(pool) : null;
    addCoins(-q.due, traded ? `You hand the collector your coins for ${ARTIFACTS[traded].name}` : 'You hand the collector your coins');
    if (traded) {
      gainArtifact(traded);
      S.boardArts++;
      showNotice(icon(traded, 'big'), `Traded for ${ARTIFACTS[traded].name}`, ARTIFACTS[traded].desc + timeLine);
    } else {
      showNotice(giverFace(q.giver), 'Collection complete', 'The collector has nothing left worth trading, and returns half your coins.' + timeLine);
      addCoins(Math.floor(q.due / 2), 'The collector returns half, having nothing to trade');
    }
    if (S.coins < 0) { runLost('Your coins dropped below zero — the debt collectors end your run.'); return; }
    return;
  }

  addMsg(`★ Quest complete! +${q.reward} coins.`);
  floatText(S.pos, `+${q.reward} 🪙`, 'good');
  showNotice(giverFace(q.giver), 'Quest complete',
    `The quest giver settles up${hasArt('seal') ? ', with a bonus from the Quest Seal' : ''}.` + timeLine);
  addCoins(q.reward, 'A quest giver pays out', true);
}

// ---------- merchant shop ----------
let shopCont = null;

function shopStock() {
  if (!S.board.shopStock) {
    const stock = [];
    const markup = (S.boardIndex - 1) * 2;        // merchant prices climb with each board
    const smallMarkup = S.boardIndex - 1;
    const unowned = shuffle(artifactPool('shop').filter(id => id !== 'bond'));
    if (!hasArt('bond') && Math.random() < 0.45) {
      stock.push({ kind: 'artifact', id: 'bond', price: rand(7, 9) + markup });
    }
    if (unowned[0]) stock.push({ kind: 'artifact', id: unowned[0], price: rand(8, 10) + markup });
    if (unowned[1] && stock.length < 3 && Math.random() < 0.5) stock.push({ kind: 'artifact', id: unowned[1], price: rand(8, 10) + markup });
    // charges are worth stocking only if the player has something to pour them into
    if (S.artifacts.some(holdsCharges) && stock.length < 3 && Math.random() < 0.7) {
      stock.push({ kind: 'charge', price: rand(7, 9) + smallMarkup });
    }
    while (stock.length < 3) {
      if (Math.random() < 0.3) {
        stock.push({ kind: 'special', id: pick(Object.keys(SPECIALS)), price: rand(6, 8) + smallMarkup });
      } else {
        const v = pick([2, 3, 4]);
        stock.push({ kind: 'card', card: { value: v }, price: 3 + v + smallMarkup });
      }
    }
    S.board.shopStock = stock;
  }
  return S.board.shopStock;
}

function priceOf(item) {
  return hasArt('ring') ? Math.max(1, item.price - 2) : item.price;
}

function openShop(cont) {
  shopCont = cont;
  eggBonusGif(); /*[riga]*/
  renderShop();
  $('shop').hidden = false;
}

function renderShop() {
  const wrap = $('shop-items');
  wrap.innerHTML = '';
  shopStock().forEach((item, i) => {
    const div = document.createElement('div');
    div.className = 'shop-item' + (item.sold ? ' sold' : '');
    const p = priceOf(item);
    let name, desc;
    if (item.kind === 'artifact') {
      const a = ARTIFACTS[item.id];
      name = `${icon(item.id, 'inline')} ${a.name}`;
      desc = a.desc;
    } else if (item.kind === 'charge') {
      name = '🔆 Vial of Embers';
      desc = `+1 charge to every artifact you carry that holds them (${S.artifacts.filter(holdsCharges).length} right now). Permanent — not refunded at board end.`;
    } else if (item.kind === 'special') {
      const sp = SPECIALS[item.id];
      name = `${icon(item.id, 'inline')} ${sp.name} card`;
      desc = sp.desc + ' (this board only)';
    } else {
      name = `🂠 Movement card ${item.card.value}`;
      desc = `Adds a ${item.card.value} to your deck for this board.`;
    }
    div.innerHTML = `<div class="info"><div class="name">${dress(name)}</div><div class="desc">${desc}</div></div>`;
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.innerHTML = item.sold ? 'Sold' : dress(`${p} 🪙`);
    if (item.sold || S.coins < p) btn.disabled = true;
    btn.addEventListener('click', () => buyItem(i));
    div.appendChild(btn);
    wrap.appendChild(div);
  });
}

function buyItem(i) {
  const item = shopStock()[i];
  const p = priceOf(item);
  if (item.sold || S.coins < p) return;
  item.sold = true;
  let bought;
  if (item.kind === 'charge') {
    const touched = addCharges(1);   // no entry in purchases: embers are burned, not lent
    bought = 'a Vial of Embers';
    addMsg(`🔆 The embers recharge ${touched} artifact${touched === 1 ? '' : 's'}.`);
  } else if (item.kind === 'artifact') {
    gainArtifact(item.id);
    S.boardArts++;
    S.purchases.push({ kind: 'artifact', id: item.id, cost: p });
    bought = `${icon(item.id, 'inline')} ${ARTIFACTS[item.id].name}`;
    addMsg(`Bought ${bought} (refunded on board win).`);
  } else {
    const card = item.kind === 'special'
      ? makeSpecial(item.id)
      : item.card;
    S.purchases.push({ kind: 'card', card, cost: p });
    S.discard.push(card);
    bought = `a ${cardLabel(card)} card`;
    addMsg(`Bought ${bought} (refunded on board win).`);
  }
  addCoins(-p, `You buy ${bought} from the merchant`);
  renderShop();
  renderAll();
}

function closeShop() {
  $('shop').hidden = true;
  const cont = shopCont;
  shopCont = null;
  if (cont) cont();
}

function refundPurchases() {
  if (!S.purchases.length) return '';
  let total = 0;
  for (const pu of S.purchases) {
    const value = (pu.kind === 'artifact' && ARTIFACTS[pu.id].refund3x) ? pu.cost * 3 : pu.cost;
    total += value;
    let what;
    if (pu.kind === 'artifact') {
      what = `${icon(pu.id, 'inline')} ${ARTIFACTS[pu.id].name}`;
      S.artifacts = S.artifacts.filter(id => id !== pu.id);
      delete S.artCharges[pu.id];
    } else {
      what = `a ${cardLabel(pu.card)} card`;
      for (const pile of [S.draw, S.discard, S.hand]) {
        const k = pile.indexOf(pu.card);
        if (k >= 0) { pile.splice(k, 1); break; }
      }
    }
    // each item lands as its own line in the tally, and its own animation
    addCoins(value, `You return ${what} to the merchant${value > pu.cost ? ' at triple price' : ''}`);
  }
  S.purchases = [];
  return total;   // the coin tally announces the money; nobody else should
}

// ---------- objective / win / loss ----------
function checkBoardEnd() {
  if (objectiveMet()) { boardWon(); return true; }
  if (S.turn >= turnLimit()) {
    runLost(`You ran out of turns on board ${S.boardIndex}.`);
    return true;
  }
  return false;
}

// the coffer lets the player smuggle purchases past the merchant, one charge each
function settlePurchases(done) {
  const canSmuggle = hasArt('coffer') && (S.artCharges.coffer || 0) > 0;
  if (!canSmuggle || !S.purchases.length) { refundPurchases(); done(); return; }
  const queue = [...S.purchases];
  let kept = 0;
  const step = () => {
    if (!queue.length || (S.artCharges.coffer || 0) <= 0) {
      refundPurchases();
      if (kept) showNotice('🧳', 'Smuggled out', `You keep ${kept} purchase${kept === 1 ? '' : 's'} instead of returning ${kept === 1 ? 'it' : 'them'}.`);
      done();
      return;
    }
    const pu = queue.shift();
    const label = pu.kind === 'artifact'
      ? `${icon(pu.id, 'inline')} ${ARTIFACTS[pu.id].name}`
      : `a ${cardLabel(pu.card)} card`;
    askChoice('🧳 Smuggler\'s Coffer',
      `Keep ${label} for the rest of the run? It spends one coffer charge (${S.artCharges.coffer} left) and you give up the ${pu.cost}-coin refund.`,
      'Keep it', 'Take the refund',
      ok => {
        if (ok) {
          S.purchases = S.purchases.filter(p => p !== pu);
          S.artCharges.coffer--;
          kept++;
          if (S.artCharges.coffer <= 0) {
            S.artifacts = S.artifacts.filter(a => a !== 'coffer');
            delete S.artCharges.coffer;
            showNotice('🧳', 'Coffer worn out', 'The coffer splinters after its third smuggled prize. It is gone from your run.');
          }
        }
        step();
      });
  };
  step();
}

// a spent relic leaves something behind rather than just a refund
function scatterAshes(id) {
  const a = ARTIFACTS[id];
  let tale;
  switch (id) {
    case 'bell':
      S.discard.push({ value: 2 });
      tale = 'Its clapper cools into a movement card 2, which joins your deck.';
      break;
    case 'map':
      S.board.tiles.forEach(t => { if (t.type === 'trap') t.mapped = true; });
      tale = 'Its last ink bleeds across the parchment, marking every trap still hidden on this board.';
      break;
    case 'compass':
      S.turnMod += 2;
      tale = 'The needle spins itself out and buys you 2 extra turns.';
      break;
    case 'clover':
      addCoins(9, `${a.name} crumbles into coins`);
      tale = 'The withered leaves crumble into coins.';
      break;
    default:
      addCoins(5, `${a.name} is bought back as a spent husk`);
      tale = 'The spirits of the trail buy the husk back.';
  }
  showNotice(icon(id, 'big'), `${a.name} burned out`, tale);
}

// one charge spent per completed board, unless something shields them
function burnCharges() {
  const warded = hasArt('warden') && (S.artCharges.warden || 0) > 0;
  for (const id of [...S.artifacts]) {
    if (!holdsCharges(id)) continue;
    /*[via]*/
    if (ARTIFACTS[id].keepsCharges) {         // gathers charges instead of spending them
      S.artCharges[id] = (S.artCharges[id] || 0) + 3;
      if (EGG.active) eggEnqueue(S.artCharges[id], false);
      continue;
    }
    /*[fine]*/
    if (ARTIFACTS[id].noBurn) continue;       // fed by deeds, not drained by boards
    if (warded && id !== 'warden') continue;  // the sigil takes the toll for everyone
    S.artCharges[id] = (S.artCharges[id] || 1) - 1;
    if (S.artCharges[id] <= 0) {
      S.artifacts = S.artifacts.filter(a => a !== id);
      delete S.artCharges[id];
      scatterAshes(id);
    }
  }
  if (warded) showNotice('🛡️', 'The Warden Sigil holds', 'It bore this board\'s toll alone — your other relics kept their charges.');
}

function boardWon() {
  S.over = true;
  saveBest(S.boardIndex);
  const spare = Math.max(0, turnLimit() - S.turn);   // measured before ashes tinker with the clock
  settlePurchases(() => {
    burnCharges();
    // the time you did not need is paid out in coin
    if (spare) addCoins(spare, `You finish with ${spare} turn${spare === 1 ? '' : 's'} to spare`);
    renderAll();
    // the coin tally is the only place money is counted — show it, then the result
    flushCoinsNow();
    showNotice(portrait('player'), `Board ${S.boardIndex} complete`,
      `${objectiveDesc()} Done with ${spare} turn${spare === 1 ? '' : 's'} to spare.`);
    showReward(spare);
  });
}

function runLost(reason) {
  S.over = true;
  S.busy = false;
  saveBest(S.boardIndex - 1);
  $('shop').hidden = true;
  $('quest').hidden = true;
  renderAll();
  const verdict = () => showResult(
    'Run over',
    `${reason}\n\nBoards completed: ${S.boardIndex - 1}\nCoins: ${S.coins} · Artifacts: ${S.artifacts.length} · Quests: ${S.questsDone}\n\nThe run starts over from board 1.`,
    'New run',
    () => { $('result').hidden = true; startRun(); }
  );
  $('result-art').innerHTML = (S.slain ? figure('assassin') : '') + figure('player', 'fallen');
  if (S.slain) setTimeout(verdict, S.slain); else verdict();
}

let resultAction = null;
function showResult(title, text, btnLabel, action) {
  $('result-title').textContent = title;
  $('result-text').textContent = text;
  $('btn-result').textContent = btnLabel;
  resultAction = action;
  $('result').hidden = false;
}

// ---------- rewards ----------
function buildRewardOffers() {
  const offers = [];
  const unowned = shuffle(artifactPool('reward'));
  const specs = shuffle(Object.keys(SPECIALS).filter(id => !SPECIALS[id].shopOnly));
  if (unowned[0]) offers.push({ kind: 'artifact', id: unowned[0] });
  offers.push({ kind: 'special', id: specs[0] });
  if (unowned[1] && Math.random() < 0.5) offers.push({ kind: 'artifact', id: unowned[1] });
  else if (Math.random() < 0.6) offers.push({ kind: 'special', id: specs[1] });
  else offers.push({ kind: 'card', value: pick([4, 5]) });
  while (offers.length < 3) offers.push({ kind: 'card', value: pick([3, 4, 5]) });
  // the spoils are for sale, not for free
  const b = S.boardIndex;
  offers.forEach(o => {
    o.price = o.kind === 'artifact' ? rand(10, 14) + b * 2
            : o.kind === 'special'  ? rand(7, 10) + b
            :                         rand(4, 6) + Math.floor(b / 2);
  });
  return offers;
}

function showReward(spare) {
  const finished10 = S.boardIndex === 10;
  $('reward-title').textContent = finished10 ? 'Trail complete' : `Board ${S.boardIndex} complete`;
  $('reward-art').innerHTML = figure('player', 'cheer');
  $('reward-text').textContent =
    (finished10 ? 'You conquered all 10 boards — endless mode begins, and the trail only gets harder. ' : '') +
    `Done with ${spare} turn${spare === 1 ? '' : 's'} to spare.`;
  const wrap = $('reward-items');
  wrap.innerHTML = '';
  buildRewardOffers().forEach(offer => {
    const div = document.createElement('div');
    div.className = 'shop-item';
    let name, desc;
    if (offer.kind === 'artifact') {
      const a = ARTIFACTS[offer.id];
      name = `${icon(offer.id, 'inline')} ${a.name}`;
      desc = a.desc;
    } else if (offer.kind === 'special') {
      const sp = SPECIALS[offer.id];
      name = `${icon(offer.id, 'inline')} ${sp.name} card (${sp.value})`;
      desc = sp.desc;
    } else {
      name = `🂠 Movement card ${offer.value}`;
      desc = `A sturdy ${offer.value} for your deck.`;
    }
    div.innerHTML = `<div class="info"><div class="name">${dress(name)}</div><div class="desc">${desc}</div></div>`;
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.innerHTML = dress(`${offer.price} 🪙`);
    if (S.coins < offer.price) btn.disabled = true;
    btn.addEventListener('click', () => {
      if (offer.kind === 'artifact') gainArtifact(offer.id);
      else if (offer.kind === 'special') S.discard.push(makeSpecial(offer.id));
      else S.discard.push({ value: offer.value });
      const what = offer.kind === 'artifact' ? ARTIFACTS[offer.id].name
                 : offer.kind === 'special' ? SPECIALS[offer.id].name + ' card'
                 : `a ${offer.value} card`;
      addCoins(-offer.price, `You claim ${what} from the spoils`);
      nextBoard();
    });
    div.appendChild(btn);
    wrap.appendChild(div);
  });
  $('reward').hidden = false;
}

// ---------- rendering ----------
function clearHighlights() {
  tileEls.forEach(el => {
    el.classList.remove('reachable');
    el.querySelectorAll('.dir-badge').forEach(b => b.remove());
  });
}

function renderHighlights() {
  clearHighlights();
  if (S.selected === null || S.pendingDiscard || S.pendingGrind) return;
  const card = S.hand[S.selected];
  reachableFrom(card).forEach(o => {
    const el = tileEls[o.tile];
    el.classList.add('reachable');
    const b = document.createElement('div');
    b.className = 'dir-badge';
    b.innerHTML = icon(o.dir === 1 ? 'cw' : 'ccw');
    b.classList.toggle('ccw', o.dir !== 1);
    el.appendChild(b);
  });
}

function renderHand() {
  const hand = $('hand');
  hand.innerHTML = '';
  S.hand.forEach((c, i) => {
    const el = document.createElement('div');
    el.className = 'card'
      + (c.spec ? ' special' : '')
      + (isGlass(c) ? ' glass' : '')
      + (c.spec === 'gambit' ? ' gambit' : '')
      + (S.selected === i && !S.pendingDiscard ? ' selected' : '');
    el.classList.add(c.dir === 1 ? 'cw' : c.dir === -1 ? 'ccw' : 'free');
    // cards without a fixed distance show no number
    const open = ['leap', 'shortcut', 'gambit', 'echo', 'longecho'].includes(c.spec);
    const v = cardValue(c);
    const label = c.spec ? SPECIALS[c.spec].name : (c.shard ? 'Shard' : (c.glass ? 'Tempered' : ''));
    const turn = c.dir ? `<div class="cdir">${icon(c.dir === 1 ? 'cw' : 'ccw')}</div>`
                       : open ? '' : `<div class="cdir both">${icon('ccw')}${icon('cw')}</div>`;
    el.innerHTML = c.spec
      ? `${open ? '' : `<div class="corner">${v}</div>`}<div class="art">${icon(c.spec)}</div><div class="name">${label}</div>${turn}`
      : `<div class="val">${v}</div>${label ? `<div class="name">${label}</div>` : `<div class="steps">${'<i></i>'.repeat(Math.min(v, 7))}</div>`}${turn}`;
    el.addEventListener('click', () => onCardClick(i));
    hand.appendChild(el);
  });
  const sel = S.selected !== null ? S.hand[S.selected] : null;
  const grindHint = {
    dust: '🪓 Tap the card to destroy forever.',
    glass: '🪓 Tap the card to temper into glass.',
    anneal: '🪓 Tap the glass card to make it ordinary.',
    up: '🪓 Tap the card to raise its number.',
    down: '🪓 Tap the card to lower its number.',
  };
  put('hand-hint', S.pendingGrind
    ? grindHint[S.grindMode]
    : S.pendingDiscard
    ? '✂️ Tap a card to discard it.'
    : sel
      ? (sel.spec ? SPECIALS[sel.spec].desc + ' — tap a glowing tile.' : 'Tap a glowing tile to move there.')
      : 'Select a card to see where you can move.');
}

function renderArtifacts() {
  const shelf = $('artifact-shelf');
  shelf.innerHTML = '';
  S.artifacts.forEach(id => {
    const a = ARTIFACTS[id];
    const chip = document.createElement('div');
    chip.className = 'artifact-chip' + (S.purchases.some(p => p.kind === 'artifact' && p.id === id) ? ' bought' : '');
    const left = S.artCharges[id];
    chip.innerHTML = icon(id) + (left ? `<span class="charge">${left}</span>` : '');
    chip.addEventListener('click', () =>
      setMsg(`${icon(id, 'inline')} <b>${a.name}</b> — ${a.desc}${left ? ` <b>(${left} board${left > 1 ? 's' : ''} left)</b>` : ''}`));
    shelf.appendChild(chip);
  });
}

function renderHUD() {
  put('hud-board', `🚩 ${S.boardIndex}${S.boardIndex > 10 ? ' ∞' : ''}`);
  const left = turnLimit() - S.turn;
  put('hud-turns', `⏱️ ${S.turn}/${turnLimit()}`);
  $('hud-turns').style.setProperty('--spent', Math.min(1, S.turn / turnLimit()));
  $('hud-turns').classList.toggle('late', left <= 2);
  put('hud-coins', `🪙 ${S.coins}`);
  $('hud-deck').innerHTML = `${icon('deck', 'inline')} ${S.draw.length}<span class="spent-pile">${icon('deck', 'inline')} ${S.discard.length}</span>`;
  put('objective-bar', `🎯 ${objectiveDesc()} <b>${objectiveStatus()}</b>`);
}

function renderAll() {
  renderHUD();
  renderLapDial();
  renderTiles();
  renderHand();
  renderArtifacts();
  renderHighlights();
  positionNPCs();
  $('player-token').classList.toggle('ready', !S.busy && !S.over);
  document.body.classList.toggle('pick-hand', !!(S.pendingDiscard || S.pendingGrind));
}

// ---------- boot ----------
if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
  document.body.classList.add('capacitor');
}
// Android can enlarge every font in the app. Text that is read should follow;
// numbers painted on cards, tiles and the title must keep to their drawing.
function measureZoom() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px;line-height:1';
  probe.textContent = 'x';
  document.body.appendChild(probe);
  const zoom = probe.offsetHeight / 100 || 1;
  probe.remove();
  document.documentElement.style.setProperty('--zoom', zoom);
  document.documentElement.style.setProperty('--ease', Math.min(zoom, 1.1));
}
measureZoom();
function renderMenu() {
  $('menu-cast').innerHTML = ['courier', 'merchant', 'player', 'broker', 'thief'].map(n => figure(n)).join('');
  document.querySelectorAll('[data-face]').forEach(el => { el.innerHTML = portrait(el.dataset.face); });
  document.querySelectorAll('[data-ico]').forEach(el => { el.innerHTML = icon(el.dataset.ico); });
  const best = saveData.best || 0;
  const el = $('menu-best');
  if (best > 0) {
    el.textContent = `Furthest board completed: ${best}${best >= 3 ? ' — early boards will be brisk.' : ''}`;
    el.hidden = false;
  }
}
renderMenu();
$('btn-start').addEventListener('click', startRun);
$('btn-result').addEventListener('click', () => { if (resultAction) resultAction(); });
$('btn-shop-close').addEventListener('click', closeShop);
$('btn-forge-close').addEventListener('click', closeForge);
$('btn-reward-skip').addEventListener('click', nextBoard);
$('btn-quest-accept').addEventListener('click', acceptQuest);
$('btn-quest-decline').addEventListener('click', declineQuest);
$('notice').addEventListener('click', closeNotice);
$('btn-choice-yes').addEventListener('click', () => answerChoice(true));
$('btn-choice-no').addEventListener('click', () => answerChoice(false));

/*[via]*/
// ---------- hidden mode ----------
const EGG = {
  active: false,
  gifs: [],       // object URLs, memory only — discarded on page close
  order: [],      // shuffled deck of gif indices
  pos: 0,
  queue: [],      // pending animations {secs, isEcho}
  playing: false,
  totalSecs: 0,
  startTime: 0,
};

let jszipPromise = null;
function loadJSZip() {
  if (window.JSZip) return Promise.resolve();
  if (!jszipPromise) {
    jszipPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      s.onload = resolve;
      s.onerror = () => { jszipPromise = null; reject(new Error('JSZip load failed')); };
      document.head.appendChild(s);
    });
  }
  return jszipPromise;
}

// activation: triple-click the draw pile chip (no visual hint, no conflicting handler)
let eggClicks = 0, eggClickTimer = null;
$('hud-deck').addEventListener('click', () => {
  eggClicks++;
  clearTimeout(eggClickTimer);
  eggClickTimer = setTimeout(() => { eggClicks = 0; }, 600);
  if (eggClicks >= 3) { eggClicks = 0; $('egg-file').click(); }
});

$('egg-file').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) eggLoadZip(f);
  e.target.value = '';
});

function eggLoadUI(loaded, total, title) {
  if (title) $('egg-load-title').textContent = title;
  $('egg-progress-fill').style.width = total ? (loaded / total * 100) + '%' : '0%';
  $('egg-load-count').textContent = total ? `${loaded} / ${total}` : '';
}

// loads in the background: play continues, gifs become available as they arrive
async function eggLoadZip(file) {
  const bar = $('egg-loading');
  bar.hidden = false;              // immediate feedback, before any processing starts
  document.body.classList.add('gif-loading');
  eggActivate();                   // palette switches right away, during loading
  eggLoadUI(0, 0, 'Opening collection…');
  EGG.gifs.forEach(u => URL.revokeObjectURL(u));
  EGG.gifs = [];
  try {
    await loadJSZip();
    const zip = await JSZip.loadAsync(file);
    // shuffled so every load extracts in a different order
    const entries = shuffle(Object.values(zip.files).filter(f => !f.dir && /\.gif$/i.test(f.name)));
    if (!entries.length) {
      eggLoadUI(0, 0, 'No animations in that file.');
      setTimeout(() => { bar.hidden = true; document.body.classList.remove('gif-loading'); }, 2200);
      return;
    }
    eggLoadUI(0, entries.length, 'Loading');
    let loaded = 0;
    for (const entry of entries) {
      const blob = await entry.async('blob');
      EGG.gifs.push(URL.createObjectURL(new Blob([blob], { type: 'image/gif' })));
      loaded++;
      eggLoadUI(loaded, entries.length);
      await new Promise(r => setTimeout(r, 0)); // yield so the game stays responsive
    }
    eggLoadUI(EGG.gifs.length, EGG.gifs.length, `Ready — ${EGG.gifs.length} animations`);
    setTimeout(() => { bar.hidden = true; document.body.classList.remove('gif-loading'); }, 2200);
  } catch (err) {
    eggLoadUI(0, 0, 'Could not read that file.');
    setTimeout(() => { bar.hidden = true; document.body.classList.remove('gif-loading'); }, 2200);
  }
}

// everyone already on screen changes on the spot; the traveller has no other drawing
function redrawPeople() {
  renderMenu();
  document.querySelectorAll('.npc').forEach(el => {
    const name = Object.keys(LADIES).find(n => el.classList.contains(n));
    if (name) el.querySelector('.fig').outerHTML = figure(name);
  });
  if (S && S.questOffer) $('quest-face').innerHTML = giverFace(S.questOffer.quest.giver);
}

function eggActivate() {
  if (EGG.active) return;
  EGG.active = true;
  EGG.totalSecs = 0;
  EGG.startTime = Date.now();
  document.body.classList.add('egg');
  ladies = true;
  redrawPeople();
  $('btn-ilost').hidden = false;
}

// gif deck over whatever is loaded so far; reshuffles (and picks up new arrivals) when spent
function eggDrawGif() {
  if (EGG.pos >= EGG.order.length || EGG.order.length !== EGG.gifs.length) {
    EGG.order = shuffle(EGG.gifs.map((_, i) => i));
    EGG.pos = 0;
  }
  return EGG.gifs[EGG.order[EGG.pos++]];
}

// coin-change trigger: duration in seconds = |coin delta|, no minimum floor
function eggCoinGif(delta) {
  if (!EGG.active || !EGG.gifs.length || !delta) return; // nothing loaded yet → skip silently
  let secs = Math.abs(delta);
  if (delta < 0 && hasArt('egg_chain')) secs = Math.ceil(secs * 1.5);
  if (hasArt('egg_hourglass')) secs += 3;
  if (hasArt('egg_die')) secs += rand(0, 4);
  eggEnqueue(secs, false);
}

// NPC-encounter bonus animation (Siren's Bell)
function eggBonusGif() {
  if (!EGG.active || !EGG.gifs.length || !hasArt('egg_bell')) return;
  let secs = rand(4, 7);
  if (hasArt('egg_hourglass')) secs += 3;
  eggEnqueue(secs, false);
}

function eggEnqueue(secs, isEcho) {
  EGG.queue.push({ secs, isEcho });
  eggPlayNext();
}

function eggPlayNext() {
  if (EGG.playing || !EGG.queue.length) return;
  if (!EGG.gifs.length) { EGG.queue = []; return; } // still loading → skip, no fuss
  EGG.playing = true;
  const item = EGG.queue.shift();
  const wrap = $('egg-gif-img');
  wrap.innerHTML = '';
  const img = document.createElement('img');
  img.src = eggDrawGif();
  wrap.appendChild(img);
  $('egg-gif-secs').textContent = ''; // no countdown while it plays
  $('egg-gif').hidden = false;
  $('btn-ilost').hidden = true;
  EGG.totalSecs += item.secs;
  if (S) { S.boardGifSecs = (S.boardGifSecs || 0) + item.secs; renderHUD(); } /*[riga]*/
  const ms = item.secs * 1000;
  setTimeout(() => { $('egg-gif-secs').textContent = item.secs + 's'; }, Math.max(0, ms - 1500));
  setTimeout(() => {
    EGG.playing = false;
    if (!item.isEcho && hasArt('egg_prism') && Math.random() < 0.25) {
      EGG.queue.unshift({ secs: item.secs, isEcho: true });
    }
    if (EGG.queue.length) {
      eggPlayNext();
    } else {
      $('egg-gif').hidden = true;
      $('egg-gif-img').innerHTML = '';
      if (EGG.active) $('btn-ilost').hidden = false;
    }
  }, ms);
}

// "I lost" — personal session data, framed plainly
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

$('btn-ilost').addEventListener('click', () => {
  const cur = {
    boards: S ? S.boardIndex : 0,
    gif: Math.round(EGG.totalSecs),
    dur: Math.floor((Date.now() - EGG.startTime) / 1000),
  };
  const prev = saveData.alt || null;
  const bestLine = prev
    ? `Best so far — boards: ${prev.boards} · animation time: ${fmtTime(prev.gif)} · session: ${fmtTime(prev.dur)}`
    : 'This is your first recorded session.';
  $('egg-stats-text').innerHTML =
    `Boards reached: <b>${cur.boards}</b><br>` +
    `Animation time: <b>${fmtTime(cur.gif)}</b><br>` +
    `Session length: <b>${fmtTime(cur.dur)}</b><br><br>` +
    `<span class="small">${bestLine}</span>`;
  saveData.alt = {
    boards: Math.max(prev ? prev.boards : 0, cur.boards),
    gif: Math.max(prev ? prev.gif : 0, cur.gif),
    dur: Math.max(prev ? prev.dur : 0, cur.dur),
  };
  try { localStorage.setItem('looptrail', JSON.stringify(saveData)); } catch (e) {}
  $('egg-stats').hidden = false;
});

$('btn-egg-continue').addEventListener('click', () => { $('egg-stats').hidden = true; });
$('btn-egg-newrun').addEventListener('click', () => {
  $('egg-stats').hidden = true;
  EGG.totalSecs = 0;
  EGG.startTime = Date.now();
  startRun();
});
/*[fine]*/

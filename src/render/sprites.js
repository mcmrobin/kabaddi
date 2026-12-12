// Procedural pixel-art players: chubby village kabaddi lads in team banians and headbands.
// Every frame is a 12 x 15 character map, coloured per team and skin tone, cached on canvases.
import { TEAMS } from '../config.js';

export const SPR_W = 12, SPR_H = 15;

const HEAD = [
  '....hhhh....',
  '...hhhhhh...',
  'b.bbbbbbbb..',
  '.bssssssss..',
  '..ssssssess.',
  '..sssssMMss.',
  '...ssssss...',
];
const HEAD_CHANT = [
  '....hhhh....',
  '...hhhhhh...',
  'b.bbbbbbbb..',
  '.bssssssss..',
  '..ssssssess.',
  '..sssssMMss.',
  '...sssssos..',
];
const BODY = [
  '..cccccccc..',
  '.ccccccclcc.',
  '.cccccccccc.',
  '.CCCCCCCCCC.',
  '..pppppppp..',
];
const BODY_ARMS = [
  'k.cccccccc.k',
  'kccccccclcck',
  '.cccccccccc.',
  '.CCCCCCCCCC.',
  '..pppppppp..',
];
const LEGS = {
  idle: ['..kk....kk..', '..kk....kk..', '..ff....ff..'],
  a: ['..kk....kk..', '..kk....ff..', '..ff........'],
  b: ['..kk....kk..', '..ff....kk..', '........ff..'],
  sit: ['............', '..kkkkkkkk..', '........ff..'],
};

function frame(head, body, legs) { return [...head, ...body, ...legs]; }

const FRAMES = {
  idle: frame(HEAD, BODY, LEGS.idle),
  walkA: frame(HEAD, BODY, LEGS.a),
  walkB: frame(HEAD, BODY, LEGS.b),
  chantA: frame(HEAD_CHANT, BODY, LEGS.a),
  chantB: frame(HEAD, BODY, LEGS.b),
  chantI: frame(HEAD_CHANT, BODY, LEGS.idle),
  arms: frame(HEAD, BODY_ARMS, LEGS.idle),
  sit: ['............', '............', ...HEAD, ...BODY.slice(0, 3), ...LEGS.sit.slice(1)],
};

export const SKINS = [
  ['#c68642', '#9c6430'],
  ['#a0673a', '#7a4a26'],
  ['#8d5524', '#6a3e1a'],
];

const cache = new Map();

function palette(team, skin, mustache) {
  const T = TEAMS[team], [s, S] = SKINS[skin];
  return {
    h: '#17110d', b: T.band, s, S, e: '#0c0c0c', M: mustache ? '#17110d' : s, o: '#4a140c',
    c: T.color, C: T.dark, l: T.light, p: '#2a2440', k: s, f: '#2b1b12',
  };
}

function build(team, skin, mustache, name, flip) {
  const pal = palette(team, skin, mustache);
  const rows = FRAMES[name];
  const cv = document.createElement('canvas');
  cv.width = SPR_W; cv.height = SPR_H;
  const g = cv.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < SPR_W; x++) {
      const ch = row[x];
      if (ch === '.' || !pal[ch]) continue;
      g.fillStyle = pal[ch];
      g.fillRect(flip ? SPR_W - 1 - x : x, y, 1, 1);
    }
  });
  return cv;
}

/** Sprite canvas for one player look. flip=true faces left. */
export function sprite(team, skin, mustache, name, flip) {
  const key = `${team}|${skin}|${mustache ? 1 : 0}|${name}|${flip ? 1 : 0}`;
  let cv = cache.get(key);
  if (!cv) { cv = build(team, skin, mustache, name, flip); cache.set(key, cv); }
  return cv;
}

/** Stable per-player look (skin tone, moustache) from the player id. */
export function lookOf(id) {
  return { skin: (id * 5 + 1) % SKINS.length, mustache: [1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1][id % 14] === 1 };
}

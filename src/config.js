// Sadugudu · சடுகுடு — shared constants. Court units are metres; the renderer converts to pixels.

export const AUTHOR = { name: 'Robin', site: 'https://robinsons.page', linkedin: 'https://www.linkedin.com/in/chellakumar-mark-robinson-manonmani-09762722/' };
export const VERSION = '1.0.0';

export const VIEW_W = 384, VIEW_H = 216;
export const PPM = 16;                       // pixels per metre
// Pixel position of court point (0,0): the top-left corner of the inner 13 x 8 m field.
export const ORIGIN = { x: 88, y: 52 };

export const COURT = {
  L: 13,          // end line to end line
  W: 8,           // inner width (lobbies excluded)
  LOBBY: 1,       // lobby strip on both long sides
  MID: 6.5,       // midline
  BAULK: 3.75,    // baulk line, measured from the midline
  BONUS: 4.75,    // bonus line, measured from the midline
};

export const RULES = {
  perSide: 7,
  speed: 3.3,             // m/s
  botSpeed: [2.6, 3.0, 3.3],
  breath: 10,             // seconds of chanting a raider has in the opponents' half
  cantGrace: 0.35,        // seconds in the opponents' half without chanting before the cant is lost
  raidClock: 30,          // seconds per raid
  touchDist: 0.62,
  tackleDist: 0.95,
  holdToOut: 1.0,         // struggle meter: raider is out when it fills
  botGrip: [0.35, 0.45, 0.55], // chance a computer defender's grab holds
  escapeDist: 0.35,       // raider's hand reaches the midline from this far
  lungeTime: 0.28, lungeCooldown: 0.9,
  emptyForDoOrDie: 2,
  allOutBonus: 2,
};

export const TEAMS = [
  { name: 'THERKU THERU', ta: 'தெற்குத் தெரு', color: '#d8402f', dark: '#8a2418', light: '#ff8a66', band: '#ffe08a' },
  { name: 'VADAKKU THERU', ta: 'வடக்குத் தெரு', color: '#2f7ad8', dark: '#173f86', light: '#7fbcff', band: '#ffffff' },
];

export const BOT_NAMES = ['MANI', 'RAJA', 'PANDI', 'MURUGAN', 'SELVAM', 'KUTTY', 'KARUPPU',
  'SAMY', 'DURAI', 'VELU', 'MUTHU', 'SEKAR', 'GANESAN', 'AYYANAR'];

export const SAY = {
  raid: 'சடுகுடு!',
  touch: 'தொட்டாச்சு!',
  caught: 'பிடிச்சாச்சு!',
  out: 'அவுட்!',
  allOut: 'ஆல் அவுட்!',
  bonus: 'போனஸ்!',
  superTackle: 'சூப்பர் டேக்கிள்!',
  cant: 'மூச்சு விட்டாச்சு!',
  empty: 'வெறும் ரெய்டு',
  interval: 'இடைவேளை',
  win: 'வெற்றி!',
};

export const DIFFICULTY = ['EASY', 'NORMAL', 'HARD'];

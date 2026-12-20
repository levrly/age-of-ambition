/**
 * The canonical world of Age of Ambition (docs/map/world-map.md). Authored geography only: names, coastlines,
 * countries, the scenario region and its sites. It holds no live game state and no rules. Live state (who holds a
 * harbor, armies, stock) comes from the engine's Projection and is drawn on top.
 *
 * Coordinates are world units on a 4000 × 2400 sheet, x east, y south.
 */
import type { HarborId } from '../scenario/meridian-strait.v0_1.js';
import type { NationId } from '../engine/types.js';

export const WORLD_W = 4000;
export const WORLD_H = 2400;

export type Pt = [number, number];
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Continent {
  id: string;
  name: string;
  /** Coarse outline; the coastline is this, roughened and smoothed deterministically. */
  outline: Pt[];
  rough: number;
}

/**
 * Political sovereignty only. Diplomatic relationships, resources and frontier status are separate fields, so a
 * later rule system can change one without the others.
 */
export type Sovereignty = { kind: 'player'; nation: NationId } | { kind: 'independent' } | { kind: 'unclaimed' };

export interface Country {
  id: string;
  name: string;
  continent: string;
  sovereignty: Sovereignty;
  /** Frontier: land outside any state's settled administration. Not empty: `people` says who lives there. */
  frontier: boolean;
  /** Seat of government (capital star), and where province seeds gather. */
  center: Pt;
  spread: number;
  provinces: number;
  /** Authored province names (player homelands); others are numbered. */
  provinceNames?: string[];
  government?: string;
  people?: string;
  blurb: string;
}

export interface Region {
  id: 'MERIDIAN_STRAIT';
  name: string;
  bounds: Rect;
  blurb: string;
}

export interface Site {
  id: HarborId;
  name: string;
  kind: 'harbor';
  at: Pt;
  /** The island continent the site stands on. */
  island: string;
  /** Close-up framing for the site view. */
  bounds: Rect;
}

export const CONTINENTS: Continent[] = [
  {
    id: 'AURELIA',
    name: 'Aurelia',
    rough: 0.2,
    outline: [[900, 520], [1150, 310], [1500, 265], [1900, 235], [2300, 285], [2700, 330], [2910, 520], [2860, 760], [2660, 905], [2400, 960], [2280, 1050], [2120, 1035], [1950, 1060], [1780, 1030], [1600, 1065], [1430, 1000], [1200, 950], [1010, 800]],
  },
  {
    id: 'SUDRETH',
    name: 'Sudreth',
    rough: 0.2,
    outline: [[1150, 1310], [1420, 1260], [1600, 1235], [1780, 1265], [1960, 1230], [2150, 1255], [2320, 1240], [2560, 1250], [2800, 1360], [2860, 1600], [2660, 1800], [2360, 1880], [2010, 1820], [1700, 1900], [1400, 1800], [1200, 1650], [1080, 1460]],
  },
  {
    id: 'WESTMARK',
    name: 'Westmark',
    rough: 0.22,
    outline: [[210, 460], [450, 330], [700, 400], [770, 700], [700, 1010], [600, 1250], [380, 1310], [205, 1150], [150, 800]],
  },
  {
    id: 'MORROW',
    name: 'Morrow',
    rough: 0.22,
    outline: [[3100, 400], [3400, 285], [3750, 350], [3870, 650], [3800, 1000], [3600, 1200], [3300, 1150], [3080, 900], [3020, 650]],
  },
  {
    id: 'SOUTHERN_WILDS',
    name: 'The Southern Wilds',
    rough: 0.25,
    outline: [[300, 1600], [600, 1500], [950, 1560], [1050, 1800], [950, 2100], [650, 2250], [350, 2150], [230, 1900]],
  },
  {
    id: 'OPEN_FRONTIER',
    name: 'The Open Frontier',
    rough: 0.25,
    outline: [[2980, 1480], [3300, 1400], [3650, 1450], [3800, 1700], [3700, 2050], [3350, 2200], [3050, 2100], [2950, 1800]],
  },
  { id: 'FROSTMERE', name: 'Frostmere', rough: 0.3, outline: [[1750, 95], [2050, 60], [2450, 80], [2600, 140], [2300, 175], [1900, 170]] },
  { id: 'OUTER_ISLE_1', name: 'Outer Isles', rough: 0.3, outline: [[2900, 2150], [3000, 2120], [3040, 2210], [2950, 2260], [2880, 2220]] },
  { id: 'OUTER_ISLE_2', name: 'Outer Isles', rough: 0.3, outline: [[3150, 2270], [3260, 2250], [3290, 2320], [3190, 2350]] },
  // The two harbors of the current scenario: small islands in the Meridian Strait.
  { id: 'MARAVIA_ISLE', name: 'Maravia', rough: 0.18, outline: [[1676, 1118], [1712, 1100], [1758, 1108], [1774, 1140], [1752, 1172], [1708, 1180], [1680, 1160]] },
  { id: 'ESTORIA_ISLE', name: 'Estoria', rough: 0.18, outline: [[2046, 1126], [2082, 1110], [2120, 1120], [2128, 1152], [2100, 1178], [2062, 1176], [2044, 1152]] },
];

const player = (nation: NationId): Sovereignty => ({ kind: 'player', nation });
const independent: Sovereignty = { kind: 'independent' };
const unclaimed: Sovereignty = { kind: 'unclaimed' };

export const COUNTRIES: Country[] = [
  // ---- the four player nations: the shores of the Meridian Strait (same places as the scenario board)
  {
    id: 'IRON', name: 'Iron Republic', continent: 'AURELIA', sovereignty: player('IRON'), frontier: false,
    center: [1600, 930], spread: 130, provinces: 4, provinceNames: ['Ironmarch', 'Coldforge', 'Basalt Hills', 'Westquay'],
    blurb: 'Mines and furnaces on the north-west shore of the strait.',
  },
  {
    id: 'MERIDIAN', name: 'Meridian Commonwealth', continent: 'AURELIA', sovereignty: player('MERIDIAN'), frontier: false,
    center: [2110, 935], spread: 130, provinces: 4, provinceNames: ['Meridia', 'Glenwick', 'Harborfall', 'Saltmarsh'],
    blurb: 'Factories and shipyards on the north-east shore of the strait.',
  },
  {
    id: 'CONTINENTAL', name: 'Continental Union', continent: 'SUDRETH', sovereignty: player('CONTINENTAL'), frontier: false,
    center: [1610, 1380], spread: 130, provinces: 4, provinceNames: ['Greenhold', 'Varrow', 'Midfield', 'Southgate'],
    blurb: 'Farms and mines on the south-west shore of the strait.',
  },
  {
    id: 'AZHAR', name: 'Azhar Federation', continent: 'SUDRETH', sovereignty: player('AZHAR'), frontier: false,
    center: [2130, 1375], spread: 130, provinces: 4, provinceNames: ['Qasra', 'Dunefold', 'Amberreach', 'Sunport'],
    blurb: 'Oil wells and grain on the south-east shore of the strait.',
  },
  // ---- independent countries: sovereign states with their own interests (not in the current scenario's rules)
  { id: 'LORIAN', name: 'Lorian', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [1300, 470], spread: 150, provinces: 3, government: 'Elected council', blurb: 'River cities that live by inland trade.' },
  { id: 'VALEN', name: 'Valen Republic', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [1820, 430], spread: 170, provinces: 4, government: 'Republic', blurb: 'The oldest republic of Aurelia, wary of the strait powers.' },
  { id: 'HESPER', name: 'Hesper Union', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [2380, 450], spread: 170, provinces: 4, government: 'Federation of duchies', blurb: 'Highland duchies bound by a customs union.' },
  { id: 'NERIDIA', name: 'Neridia', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [2700, 690], spread: 130, provinces: 3, government: 'Monarchy', blurb: 'A coastal kingdom guarding the eastern capes.' },
  { id: 'CARROW', name: 'Carrow', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [1110, 720], spread: 120, provinces: 3, government: 'Monarchy', blurb: 'Timber and wool on the western shore.' },
  { id: 'BRENN', name: 'Brennmark', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [1600, 690], spread: 110, provinces: 2, government: 'Margraviate', blurb: 'A buffer state north of the Iron Republic.' },
  { id: 'CALDER', name: 'Calder', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [2110, 690], spread: 110, provinces: 2, government: 'Free city league', blurb: 'Market towns north of the Commonwealth.' },
  { id: 'OSTVALE', name: 'Ostvale', continent: 'AURELIA', sovereignty: independent, frontier: false, center: [2520, 880], spread: 100, provinces: 2, government: 'Principality', blurb: 'A small principality on the eastern approaches.' },
  { id: 'SABLE', name: 'Sable Coast', continent: 'SUDRETH', sovereignty: independent, frontier: false, center: [1260, 1460], spread: 130, provinces: 3, government: 'Merchant republic', blurb: 'Salt pans and a busy free port.' },
  { id: 'TALVAR', name: 'Talvar', continent: 'SUDRETH', sovereignty: independent, frontier: false, center: [1520, 1720], spread: 140, provinces: 3, government: 'Monarchy', blurb: 'Cattle country south of the Union.' },
  { id: 'PELAGOS', name: 'Pelagos', continent: 'SUDRETH', sovereignty: independent, frontier: false, center: [1950, 1700], spread: 150, provinces: 3, government: 'Theocracy', blurb: 'Temple cities on the southern plateau.' },
  { id: 'ORINTH', name: 'Orinth', continent: 'SUDRETH', sovereignty: independent, frontier: false, center: [2600, 1470], spread: 150, provinces: 4, government: 'Empire in decline', blurb: 'An old empire, still proud, still large.' },
  { id: 'ZAMIR', name: 'Zamir', continent: 'SUDRETH', sovereignty: independent, frontier: false, center: [2380, 1720], spread: 120, provinces: 2, government: 'Sultanate', blurb: 'Caravan towns at the edge of the desert.' },
  { id: 'ARDEN', name: 'Arden', continent: 'WESTMARK', sovereignty: independent, frontier: false, center: [430, 560], spread: 150, provinces: 3, government: 'Monarchy', blurb: 'A northern kingdom of forests and fjords.' },
  { id: 'HALVREN', name: 'Halvren', continent: 'WESTMARK', sovereignty: independent, frontier: false, center: [560, 860], spread: 130, provinces: 3, government: 'Republic', blurb: 'Shipbuilders on the Western Ocean.' },
  { id: 'CORVANE', name: 'Corvane', continent: 'WESTMARK', sovereignty: independent, frontier: false, center: [380, 1130], spread: 130, provinces: 3, government: 'Clan council', blurb: 'Hill clans who answer to no crown.' },
  { id: 'ILVANE', name: 'Ilvane', continent: 'MORROW', sovereignty: independent, frontier: false, center: [3330, 470], spread: 140, provinces: 3, government: 'Monarchy', blurb: 'A northern court famed for its scholars.' },
  { id: 'MORROW_U', name: 'Morrow Union', continent: 'MORROW', sovereignty: independent, frontier: false, center: [3640, 640], spread: 150, provinces: 4, government: 'Federation', blurb: 'Seven provinces with one fleet.' },
  { id: 'DUNHOLT', name: 'Dunholt', continent: 'MORROW', sovereignty: independent, frontier: false, center: [3240, 860], spread: 120, provinces: 2, government: 'Duchy', blurb: 'Coal and iron in the western hills.' },
  { id: 'SAREN', name: 'Saren', continent: 'MORROW', sovereignty: independent, frontier: false, center: [3600, 1030], spread: 120, provinces: 3, government: 'Republic', blurb: 'A southern republic of vineyards.' },
  { id: 'TALMAR', name: 'Talmar', continent: 'SOUTHERN_WILDS', sovereignty: independent, frontier: false, center: [760, 1640], spread: 110, provinces: 2, government: 'Chiefdom', blurb: 'The one settled realm of the Southern Wilds.' },
  { id: 'KESTREL', name: 'Kestrel', continent: 'OPEN_FRONTIER', sovereignty: independent, frontier: false, center: [3150, 1530], spread: 110, provinces: 2, government: 'Colony charter (self-governing)', blurb: 'A self-governing port on the frontier coast.' },
  // ---- frontiers: no state's administration. Inhabited unless said otherwise.
  { id: 'WILDS', name: 'Southern Wilds', continent: 'SOUTHERN_WILDS', sovereignty: unclaimed, frontier: true, center: [560, 1950], spread: 260, provinces: 6, people: 'Scattered herding peoples', blurb: 'Grasslands and mountains no state administers.' },
  { id: 'OPENLANDS', name: 'Open Frontier', continent: 'OPEN_FRONTIER', sovereignty: unclaimed, frontier: true, center: [3420, 1820], spread: 280, provinces: 6, people: 'River towns and forest peoples', blurb: 'Forest and river country beyond any border.' },
  { id: 'FROST', name: 'Frostmere', continent: 'FROSTMERE', sovereignty: unclaimed, frontier: true, center: [2150, 120], spread: 220, provinces: 3, people: 'Seasonal fishing camps', blurb: 'Ice-bound coasts, open only in summer.' },
  { id: 'ISLES_1', name: 'Outer Isles', continent: 'OUTER_ISLE_1', sovereignty: unclaimed, frontier: true, center: [2960, 2190], spread: 10, provinces: 1, people: 'Uninhabited', blurb: 'Bare islands on the southern route.' },
  { id: 'ISLES_2', name: 'Outer Isles', continent: 'OUTER_ISLE_2', sovereignty: unclaimed, frontier: true, center: [3220, 2300], spread: 10, provinces: 1, people: 'A lighthouse keeper', blurb: 'Bare islands on the southern route.' },
  // ---- the scenario harbors: independent ports (live control comes from the engine)
  { id: 'MARAVIA', name: 'Maravia', continent: 'MARAVIA_ISLE', sovereignty: independent, frontier: false, center: [1724, 1140], spread: 4, provinces: 1, government: 'Free port', blurb: 'A free port at the western mouth of the strait.' },
  { id: 'ESTORIA', name: 'Estoria', continent: 'ESTORIA_ISLE', sovereignty: independent, frontier: false, center: [2086, 1144], spread: 4, provinces: 1, government: 'Free port', blurb: 'A free port at the eastern mouth of the strait.' },
];

/** The current scenario, Meridian Strait, is this one small region of the world. */
export const REGION: Region = {
  id: 'MERIDIAN_STRAIT',
  name: 'Meridian Strait',
  bounds: { x: 1290, y: 760, w: 1320, h: 760 },
  blurb: 'Four nations around one strait and its two free harbors. The current five-round scenario is played here.',
};

export const SITES: Record<HarborId, Site> = {
  MARAVIA: { id: 'MARAVIA', name: 'Maravia', kind: 'harbor', at: [1724, 1140], island: 'MARAVIA_ISLE', bounds: { x: 1624, y: 1083, w: 200, h: 115 } },
  ESTORIA: { id: 'ESTORIA', name: 'Estoria', kind: 'harbor', at: [2086, 1144], island: 'ESTORIA_ISLE', bounds: { x: 1986, y: 1087, w: 200, h: 115 } },
};

export const SEAS: { name: string; at: Pt; size?: number }[] = [
  { name: 'Northreach Ocean', at: [600, 180] },
  { name: 'Frostwind Sea', at: [2900, 150] },
  { name: 'Western Ocean', at: [850, 1350] },
  { name: 'Cobalt Ocean', at: [2950, 1180] },
  { name: 'Great Equinox Ocean', at: [1800, 2150] },
  { name: 'Sunspire Ocean', at: [3850, 1300] },
  { name: 'Meridian Strait', at: [1900, 1150], size: 0.55 },
];

export const WORLD_RECT: Rect = { x: 0, y: 0, w: WORLD_W, h: WORLD_H };

/** Dominant landscape per country, for the map's terrain drawings only (no rule effect). */
export type Terrain = 'mountains' | 'forest' | 'fields' | 'dunes' | 'mixed' | 'tundra';
export const TERRAIN: Record<string, Terrain> = {
  IRON: 'mountains', MERIDIAN: 'mixed', CONTINENTAL: 'fields', AZHAR: 'dunes',
  LORIAN: 'forest', VALEN: 'fields', HESPER: 'mountains', NERIDIA: 'mixed', CARROW: 'forest', BRENN: 'mountains', CALDER: 'fields', OSTVALE: 'forest',
  SABLE: 'fields', TALVAR: 'fields', PELAGOS: 'dunes', ORINTH: 'dunes', ZAMIR: 'dunes',
  ARDEN: 'mountains', HALVREN: 'forest', CORVANE: 'mountains', ILVANE: 'forest', MORROW_U: 'mixed', DUNHOLT: 'mountains', SAREN: 'fields',
  TALMAR: 'fields', KESTREL: 'forest', WILDS: 'mixed', OPENLANDS: 'forest', FROST: 'tundra', ISLES_1: 'mixed', ISLES_2: 'mixed', MARAVIA: 'mixed', ESTORIA: 'mixed',
};

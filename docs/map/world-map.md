# The world map (canonical, December 20, 2026)

One map for every view. Data: `src/map/world.ts` (authored geography). Geometry: `src/map/geometry.ts`
(coastlines, provinces, borders, adjacency; deterministic). Navigation: `src/map/nav.ts`. Drawn by
`src/client/Atlas.tsx`. **No rule changes:** the map is visual. Live facts (harbor control, rights, armies, your
stock) come from the engine and are drawn on top. The five-round Meridian Strait scenario is unchanged.

## Choices

- **Where the scenario sits.** The Meridian Strait is one small region in the middle of the world, between two
  continents. Its geography matches the strait board: Iron Republic north-west, Meridian Commonwealth north-east,
  Continental Union south-west, Azhar Federation south-east, Maravia and Estoria as small free-port islands in the
  strait (Maravia west, Estoria east). The players hold under 15% of the land.
- **Why the four nations are neighbours** (not scattered as in the Manus atlas image): the scenario's trade,
  shipping and harbor rules need all four to share the two harbors. "Meridian Reach" in the images is this
  region; the game keeps the name Meridian Strait.
- **Continents.** Aurelia (north; Iron and Meridian on its south coast), Sudreth (south; Continental and Azhar on
  its north coast), Westmark (west), Morrow (east), plus frontier lands: the Southern Wilds, the Open Frontier,
  Frostmere and the Outer Isles.
- **Independent countries (24 plus the two free ports).** Lorian, Valen Republic, Hesper Union, Neridia, Carrow,
  Brennmark, Calder, Ostvale (Aurelia); Sable Coast, Talvar, Pelagos, Orinth, Zamir (Sudreth); Arden, Halvren,
  Corvane (Westmark); Ilvane, Morrow Union, Dunholt, Saren (Morrow); Talmar (Southern Wilds); Kestrel (Open
  Frontier). Each is sovereign with its own government; none is an empty slot.
- **Frontiers.** Land no state administers. Not empty: each lists who lives there. Hatched, with a dashed coast.
- **Separate fields.** Sovereignty (player, independent, unclaimed), frontier status, and (later) diplomatic
  relationships and resource sites are separate, so one rule system can change without the others.
- **Provinces** are generated from seeded points per country (Voronoi cells clipped to the coast), so they are the
  same every time. Player provinces have names; others are numbered. Adjacency is computed from shared land borders.

## Scales

World (countries, the scenario region) → Meridian Strait (provinces, home task groups, harbor medallions) →
a harbor close up (quays, lighthouse; the real harbor actions in the side panel). Breadcrumbs, a Back button and
Esc go up a level; the selection stays. Drag to pan, scroll to zoom, minimap to jump.

## Planned, not built

Diplomacy with independent countries, exploration and settlement of frontiers, movement across provinces,
technology, chapters and campaign recovery. The atlas labels these as planned; it has no buttons for them.

export const VEHICLES = [
  { id: 'm1a2-abrams', name: 'M1A2 Abrams', image: '/assets/vehicles/Abrams.png' },
  { id: 'leopard-2a7', name: 'Leopard 2A7', image: '/assets/vehicles/leo2a7.jpg' },
  { id: 't-90m', name: 'T-90M', image: '/assets/vehicles/t90.jpg' },
  { id: 'sherman', name: 'M4A3 105 HVSS Sherman', image: '/assets/vehicles/m4a3.webp' },
  { id: 'kingtiger', name: 'Panzerkampfwagen 5 Ausf B "königstiger"', image: '/assets/vehicles/kingtiger.jpg' },
  { id: 't34', name: 'T-34 85', image: '/assets/vehicles/t34.jpg' }
];

export const AMMO_TYPES = [
  { id: 'apfsds', name: 'APFSDS', image: '/assets/ammo/apfsds.png' },
  { id: 'heat-fs', name: 'HEAT-FS', image: '/assets/ammo/heatfs.jpg' },
  { id: 'hesh', name: 'HESH', image: '/assets/ammo/hesh.jpg' },
  { id: 'atgm', name: 'ATGM', image: '/assets/ammo/atgm.webp' },
   { id: 'apcbc', name: 'APCBC', image: '/assets/ammo/apcbc.jpg' },
  { id: 'tiny-tim', name: 'Tiny Tim', image: '/assets/ammo/tinytim.jpeg' }
];

export const MAPS = [
  { id: 'normandy', name: 'Normandy', image: '/assets/maps/template.png' },
  { id: 'kursk', name: 'Kursk', image: '/assets/maps/template 2.png' },
  // { id: 'fulda-gap', name: 'Fulda Gap', image: '/assets/maps/fulda-gap.jpg' },
  // { id: 'sinai', name: 'Sinai', image: '/assets/maps/sinai.jpg' }
];

// In public/data.js (voorbeeld voor modulaire kamers per map)
export const MAP_ROOMS = {
  normandy: [
    { id: 'beachhead', name: 'Beachhead', image: '/images/rooms/beachhead.png' },
    { id: 'bunker', name: 'Coastal Bunker', image: '/images/rooms/bunker.png' },
    { id: 'airfield', name: 'Airfield', image: '/images/rooms/airfield.png' },
  ],
  // Straks makkelijk uit te breiden:
  // ardennes: [ ... ],
};

export function getRoomCardsForMap(mapId, mapsList = MAPS) {
  const perMap = MAP_ROOMS?.[mapId];
  if (Array.isArray(perMap) && perMap.length > 0) {
    return perMap.map((r) => ({ ...r, category: 'Room' }));
  }

  // Fallback: gebruik de andere mappen als room-kaarten (of alle mappen als er maar 1 is)
  const others = mapsList.filter((m) => m.id !== mapId);
  const source = others.length > 0 ? others : mapsList;
  return source.map((m) => ({
    id: m.id,
    name: m.name,
    image: m.image,
    category: 'Room',
  }));
}
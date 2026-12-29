export const VEHICLES = [
  {
    id: "m1a2-abrams",
    name: "M1A2 Abrams",
    image: "/assets/vehicles/Abrams.png",
  },
  {
    id: "leopard-2a7",
    name: "Leopard 2A7",
    image: "/assets/vehicles/leo2a7.jpg",
  },
  { id: "t-90m", name: "T-90M", image: "/assets/vehicles/t90.jpg" },
  {
    id: "sherman",
    name: "M4A3 105 HVSS Sherman",
    image: "/assets/vehicles/m4a3.webp",
  },
  {
    id: "kingtiger",
    name: 'Panzerkampfwagen 5 Ausf B "königstiger"',
    image: "/assets/vehicles/kingtiger.jpg",
  },
  { id: "t34", name: "T-34 85", image: "/assets/vehicles/t34.jpg" },
];

export const AMMO_TYPES = [
  { id: "apfsds", name: "APFSDS", image: "/assets/ammo/apfsds.png" },
  { id: "heat-fs", name: "HEAT-FS", image: "/assets/ammo/heatfs.jpg" },
  { id: "hesh", name: "HESH", image: "/assets/ammo/hesh.jpg" },
  { id: "atgm", name: "ATGM", image: "/assets/ammo/atgm.webp" },
  { id: "apcbc", name: "APCBC", image: "/assets/ammo/apcbc.jpg" },
  { id: "tiny-tim", name: "Tiny Tim", image: "/assets/ammo/tinytim.jpeg" },
];

export const MAPS = [
  { id: "normandy", name: "Normandy", image: "/assets/maps/template.png" },
  { id: "kursk", name: "Kursk", image: "/assets/maps/template 2.png" },
  // { id: 'fulda-gap', name: 'Fulda Gap', image: '/assets/maps/fulda-gap.jpg' },
  // { id: 'sinai', name: 'Sinai', image: '/assets/maps/sinai.jpg' }
];

// Kamers per map. De volgorde telt: de eerste is Kamer 1 op het bord, enzovoort.
export const MAP_ROOMS = {
  normandy: [
    {
      id: "beachhead",
      name: "Beachhead",
      image: "/images/rooms/beachhead.png",
    }, // 1: linksboven
    { id: "bunker", name: "Coastal Bunker", image: "/images/rooms/bunker.png" }, // 2: middenboven
    { id: "airfield", name: "Airfield", image: "/images/rooms/airfield.png" }, // 3: rechtsboven
    { id: "church", name: "Village Church", image: "/images/rooms/church.png" }, // 4: rechts
    { id: "bridge", name: "Pegasus Bridge", image: "/images/rooms/bridge.png" }, // 5: links
    {
      id: "farmhouse",
      name: "Farmhouse",
      image: "/images/rooms/farmhouse.png",
    }, // 6: rechts, lager
    { id: "harbour", name: "Harbour", image: "/images/rooms/harbour.png" }, // 7: linksonder
    { id: "depot", name: "Supply Depot", image: "/images/rooms/depot.png" }, // 8: middenonder
    {
      id: "command-post",
      name: "Command Post",
      image: "/images/rooms/command-post.png",
    }, // 9: rechtsonder
  ],
  // Straks makkelijk uit te breiden:
  // ardennes: [ ... ],
};

export function getRoomCardsForMap(mapId, mapsList = MAPS) {
  const perMap = MAP_ROOMS?.[mapId];
  if (Array.isArray(perMap) && perMap.length > 0) {
    return perMap.map((r) => ({ ...r, category: "Room" }));
  }

  // Fallback: gebruik de andere mappen als room-kaarten (of alle mappen als er maar 1 is)
  const others = mapsList.filter((m) => m.id !== mapId);
  const source = others.length > 0 ? others : mapsList;
  return source.map((m) => ({
    id: m.id,
    name: m.name,
    image: m.image,
    category: "Room",
  }));
}

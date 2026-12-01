/**
 * Real destinations inside the curated regions. Names and coordinates are taken
 * from the OpenStreetMap gazetteer built by the pipeline (regions/<id>/gazetteer.json).
 */
export interface Destination {
  id: string;
  name: string;
  kind: string;
  regionId: string;
  city: string;
  lon: number;
  lat: number;
}

export const DESTINATIONS: Destination[] = [
  { id: "seattle-central-college", name: "Seattle Central College", kind: "College", regionId: "seattle-capitol-hill", city: "Seattle", lon: -122.32172, lat: 47.61616 },
  { id: "capitol-hill-library", name: "Capitol Hill Branch Library", kind: "Library", regionId: "seattle-capitol-hill", city: "Seattle", lon: -122.32233, lat: 47.62294 },
  { id: "swedish-first-hill", name: "Swedish First Hill Medical Center", kind: "Hospital", regionId: "seattle-capitol-hill", city: "Seattle", lon: -122.32226, lat: 47.60861 },
  { id: "mlk-library", name: "Martin Luther King Jr. Memorial Library", kind: "Library", regionId: "washington-dc-downtown", city: "Washington, DC", lon: -77.02477, lat: 38.89869 },
  { id: "metro-center", name: "Metro Center", kind: "Metro station", regionId: "washington-dc-downtown", city: "Washington, DC", lon: -77.02862, lat: 38.89834 },
  { id: "convention-center", name: "Walter E. Washington Convention Center", kind: "Convention centre", regionId: "washington-dc-downtown", city: "Washington, DC", lon: -77.02294, lat: 38.90514 },
  { id: "tenement-museum", name: "Lower East Side Tenement Museum", kind: "Museum", regionId: "nyc-lower-east-side", city: "New York", lon: -73.99003, lat: 40.71878 },
  { id: "chatham-square-library", name: "Chatham Square Library", kind: "Library", regionId: "nyc-lower-east-side", city: "New York", lon: -73.99631, lat: 40.7133 },
  { id: "columbus-park-nyc", name: "Columbus Park", kind: "Park", regionId: "nyc-lower-east-side", city: "New York", lon: -74.00005, lat: 40.71509 },
  { id: "rembrandthuis", name: "Rembrandthuis", kind: "Museum", regionId: "amsterdam-centrum", city: "Amsterdam", lon: 4.90125, lat: 52.36937 },
  { id: "nieuwmarkt-metro", name: "Nieuwmarkt metro station", kind: "Metro entrance", regionId: "amsterdam-centrum", city: "Amsterdam", lon: 4.90034, lat: 52.37053 },
  { id: "uva-library", name: "University of Amsterdam Library", kind: "Library", regionId: "amsterdam-centrum", city: "Amsterdam", lon: 4.89493, lat: 52.36827 },
];

export const destinationById = (id: string) => DESTINATIONS.find((d) => d.id === id);

/** Explorer link that opens the "last 300 metres" summary around a destination. */
export const destinationHref = (d: Destination) => `/explore?region=${d.regionId}&at=${d.lon.toFixed(5)},${d.lat.toFixed(5)}&r=300&dest=${d.id}`;

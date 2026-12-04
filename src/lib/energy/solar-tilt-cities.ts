export type TiltCityRegion = "us" | "americas" | "europe" | "mea" | "asia" | "oceania";

export interface TiltCity {
  id: string;
  name: string;
  /** Country, or the two-letter state code for US cities. */
  area: string;
  region: TiltCityRegion;
  /** Signed latitude in decimal degrees: positive = Northern Hemisphere, negative = Southern. */
  latitudeDeg: number;
  /** Two-letter US state (or DC) code, used to look up EIA rate & NREL sun-hour benchmarks. */
  stateCode?: string;
}

export const TILT_CITY_REGION_LABELS: Record<TiltCityRegion, string> = {
  us: "United States",
  americas: "Canada & Latin America",
  europe: "Europe",
  mea: "Middle East & Africa",
  asia: "Asia",
  oceania: "Australia & New Zealand",
};

function us(name: string, stateCode: string, latitudeDeg: number): TiltCity {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    id: `${slug}-${stateCode.toLowerCase()}`,
    name,
    area: stateCode,
    region: "us",
    latitudeDeg,
    stateCode,
  };
}

function intl(id: string, name: string, area: string, region: TiltCityRegion, latitudeDeg: number): TiltCity {
  return { id, name, area, region, latitudeDeg };
}

/**
 * Quick-select locations. Every US state plus DC has at least one city so a saved
 * home-profile state can always be mapped to a latitude. Latitudes are city-centre values.
 */
export const TILT_CITIES: readonly TiltCity[] = [
  // United States (alphabetical by city)
  us("Albuquerque", "NM", 35.08),
  us("Anchorage", "AK", 61.22),
  us("Atlanta", "GA", 33.75),
  us("Austin", "TX", 30.27),
  us("Baltimore", "MD", 39.29),
  us("Billings", "MT", 45.78),
  us("Birmingham", "AL", 33.52),
  us("Boise", "ID", 43.62),
  us("Boston", "MA", 42.36),
  us("Burlington", "VT", 44.48),
  us("Charleston", "SC", 32.78),
  us("Charleston", "WV", 38.35),
  us("Charlotte", "NC", 35.23),
  us("Cheyenne", "WY", 41.14),
  us("Chicago", "IL", 41.88),
  us("Columbus", "OH", 39.96),
  us("Dallas", "TX", 32.78),
  us("Denver", "CO", 39.74),
  us("Des Moines", "IA", 41.59),
  us("Detroit", "MI", 42.33),
  us("Fargo", "ND", 46.88),
  us("Hartford", "CT", 41.76),
  us("Honolulu", "HI", 21.31),
  us("Houston", "TX", 29.76),
  us("Indianapolis", "IN", 39.77),
  us("Jackson", "MS", 32.3),
  us("Jacksonville", "FL", 30.33),
  us("Kansas City", "MO", 39.1),
  us("Las Vegas", "NV", 36.17),
  us("Little Rock", "AR", 34.75),
  us("Los Angeles", "CA", 34.05),
  us("Louisville", "KY", 38.25),
  us("Manchester", "NH", 42.99),
  us("Miami", "FL", 25.76),
  us("Milwaukee", "WI", 43.04),
  us("Minneapolis", "MN", 44.98),
  us("Nashville", "TN", 36.16),
  us("New Orleans", "LA", 29.95),
  us("New York", "NY", 40.71),
  us("Newark", "NJ", 40.74),
  us("Oklahoma City", "OK", 35.47),
  us("Omaha", "NE", 41.26),
  us("Orlando", "FL", 28.54),
  us("Philadelphia", "PA", 39.95),
  us("Phoenix", "AZ", 33.45),
  us("Portland", "ME", 43.66),
  us("Portland", "OR", 45.52),
  us("Providence", "RI", 41.82),
  us("Sacramento", "CA", 38.58),
  us("Salt Lake City", "UT", 40.76),
  us("San Antonio", "TX", 29.42),
  us("San Diego", "CA", 32.72),
  us("San Francisco", "CA", 37.77),
  us("Seattle", "WA", 47.61),
  us("Sioux Falls", "SD", 43.55),
  us("St. Louis", "MO", 38.63),
  us("Tampa", "FL", 27.95),
  us("Virginia Beach", "VA", 36.85),
  us("Washington", "DC", 38.9),
  us("Wichita", "KS", 37.69),
  us("Wilmington", "DE", 39.74),

  // Canada & Latin America
  intl("bogota", "Bogotá", "Colombia", "americas", 4.71),
  intl("buenos-aires", "Buenos Aires", "Argentina", "americas", -34.6),
  intl("calgary", "Calgary", "Canada", "americas", 51.05),
  intl("lima", "Lima", "Peru", "americas", -12.05),
  intl("mexico-city", "Mexico City", "Mexico", "americas", 19.43),
  intl("montreal", "Montréal", "Canada", "americas", 45.5),
  intl("rio-de-janeiro", "Rio de Janeiro", "Brazil", "americas", -22.91),
  intl("santiago", "Santiago", "Chile", "americas", -33.45),
  intl("sao-paulo", "São Paulo", "Brazil", "americas", -23.55),
  intl("toronto", "Toronto", "Canada", "americas", 43.65),
  intl("vancouver", "Vancouver", "Canada", "americas", 49.28),

  // Europe
  intl("amsterdam", "Amsterdam", "Netherlands", "europe", 52.37),
  intl("athens", "Athens", "Greece", "europe", 37.98),
  intl("barcelona", "Barcelona", "Spain", "europe", 41.39),
  intl("berlin", "Berlin", "Germany", "europe", 52.52),
  intl("copenhagen", "Copenhagen", "Denmark", "europe", 55.68),
  intl("dublin", "Dublin", "Ireland", "europe", 53.35),
  intl("helsinki", "Helsinki", "Finland", "europe", 60.17),
  intl("istanbul", "Istanbul", "Türkiye", "europe", 41.01),
  intl("lisbon", "Lisbon", "Portugal", "europe", 38.72),
  intl("london", "London", "United Kingdom", "europe", 51.51),
  intl("madrid", "Madrid", "Spain", "europe", 40.42),
  intl("manchester-uk", "Manchester", "United Kingdom", "europe", 53.48),
  intl("munich", "Munich", "Germany", "europe", 48.14),
  intl("oslo", "Oslo", "Norway", "europe", 59.91),
  intl("paris", "Paris", "France", "europe", 48.86),
  intl("rome", "Rome", "Italy", "europe", 41.9),
  intl("stockholm", "Stockholm", "Sweden", "europe", 59.33),
  intl("vienna", "Vienna", "Austria", "europe", 48.21),
  intl("warsaw", "Warsaw", "Poland", "europe", 52.23),
  intl("zurich", "Zurich", "Switzerland", "europe", 47.38),

  // Middle East & Africa
  intl("cairo", "Cairo", "Egypt", "mea", 30.04),
  intl("cape-town", "Cape Town", "South Africa", "mea", -33.92),
  intl("dubai", "Dubai", "United Arab Emirates", "mea", 25.2),
  intl("johannesburg", "Johannesburg", "South Africa", "mea", -26.2),
  intl("lagos", "Lagos", "Nigeria", "mea", 6.52),
  intl("nairobi", "Nairobi", "Kenya", "mea", -1.29),
  intl("riyadh", "Riyadh", "Saudi Arabia", "mea", 24.71),
  intl("tel-aviv", "Tel Aviv", "Israel", "mea", 32.09),

  // Asia
  intl("bangkok", "Bangkok", "Thailand", "asia", 13.76),
  intl("beijing", "Beijing", "China", "asia", 39.9),
  intl("bengaluru", "Bengaluru", "India", "asia", 12.97),
  intl("delhi", "Delhi", "India", "asia", 28.61),
  intl("dhaka", "Dhaka", "Bangladesh", "asia", 23.81),
  intl("hong-kong", "Hong Kong", "China", "asia", 22.32),
  intl("jakarta", "Jakarta", "Indonesia", "asia", -6.21),
  intl("karachi", "Karachi", "Pakistan", "asia", 24.86),
  intl("manila", "Manila", "Philippines", "asia", 14.6),
  intl("mumbai", "Mumbai", "India", "asia", 19.08),
  intl("seoul", "Seoul", "South Korea", "asia", 37.57),
  intl("shanghai", "Shanghai", "China", "asia", 31.23),
  intl("singapore", "Singapore", "Singapore", "asia", 1.35),
  intl("tokyo", "Tokyo", "Japan", "asia", 35.68),

  // Australia & New Zealand
  intl("adelaide", "Adelaide", "Australia", "oceania", -34.93),
  intl("auckland", "Auckland", "New Zealand", "oceania", -36.85),
  intl("brisbane", "Brisbane", "Australia", "oceania", -27.47),
  intl("melbourne", "Melbourne", "Australia", "oceania", -37.81),
  intl("perth", "Perth", "Australia", "oceania", -31.95),
  intl("sydney", "Sydney", "Australia", "oceania", -33.87),
  intl("wellington", "Wellington", "New Zealand", "oceania", -41.29),
];

export const DEFAULT_TILT_CITY_ID = "los-angeles-ca";

const CITY_MAP = new Map<string, TiltCity>(TILT_CITIES.map((c) => [c.id, c]));

/** Most-populous preset city per state, used when only a home-profile state is known. */
const STATE_PRIMARY_CITY: Record<string, string> = {
  CA: "los-angeles-ca",
  FL: "miami-fl",
  MO: "kansas-city-mo",
  TX: "houston-tx",
};

export function findTiltCity(id: string | null | undefined): TiltCity | null {
  if (!id) return null;
  return CITY_MAP.get(id) ?? null;
}

export function findTiltCityForState(stateCode: string | null | undefined): TiltCity | null {
  if (!stateCode) return null;
  const code = stateCode.trim().toUpperCase();
  const primary = STATE_PRIMARY_CITY[code];
  if (primary) return CITY_MAP.get(primary) ?? null;
  return TILT_CITIES.find((c) => c.stateCode === code) ?? null;
}

export function formatLatitude(latitudeDeg: number, decimals = 2): string {
  const abs = Math.abs(latitudeDeg).toFixed(decimals);
  if (Number(abs) === 0) return `${abs}°`;
  return `${abs}° ${latitudeDeg >= 0 ? "N" : "S"}`;
}

export function tiltCityLabel(city: TiltCity): string {
  return `${city.name}, ${city.area}`;
}

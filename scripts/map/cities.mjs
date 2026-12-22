// Builds src/server/map-cities.json from the GeoNames cities in the `all-the-cities` package (CC BY 4.0 data): capitals and towns of
// 15,000 people or more, largest first per country, so the pin screen can open on a church's town without sending its address anywhere.
// Usage: node scripts/map/cities.mjs <path to all-the-cities/cities.pbf>
import { readFileSync, writeFileSync } from "node:fs";
import Pbf from "pbf";

const source = new Pbf(readFileSync(process.argv[2]));
const fields = { 2: ["name", "readString"], 3: ["country", "readString"], 7: ["feature", "readString"], 9: ["population", "readVarint"] };
const towns = [];
let lon = 0, lat = 0;
while (source.pos < source.length) {
  const town = source.readMessage((tag, out, pbf) => {
    if (fields[tag]) out[fields[tag][0]] = pbf[fields[tag][1]]();
    else if (tag === 10) { lon += pbf.readSVarint(); out.lon = lon / 1e5; }
    else if (tag === 11) { lat += pbf.readSVarint(); out.lat = lat / 1e5; }
  }, { population: 0 });
  if (town.feature === "PPLC" || (town.population >= 15_000 && town.feature?.startsWith("PPL"))) towns.push(town);
}
towns.sort((a, b) => b.population - a.population);
const countries = {};
for (const { country, name, lat: latitude, lon: longitude } of towns) (countries[country] ??= []).push([name, Math.round(latitude * 1e3) / 1e3, Math.round(longitude * 1e3) / 1e3]);
writeFileSync("src/server/map-cities.json", `${JSON.stringify(Object.fromEntries(Object.entries(countries).sort(([a], [b]) => a.localeCompare(b))))}\n`);
console.log(`${towns.length} towns in ${Object.keys(countries).length} countries`);

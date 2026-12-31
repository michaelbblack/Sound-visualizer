// 'About the numbers': what was reported, what is arithmetic on it, and what we assumed.
import { h } from './dom.js';

const L = (text, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const REP = 'Reported', SUM = 'Our arithmetic', OUR = 'Our assumption', MEA = 'Our measurement';

// [tag, text parts...]
const SECTIONS = () => [
  ['What this is', [
    [REP, 'The Line was announced as a city 170 km long, 500 m high and 200 m wide. ', L('Project profile', 'https://www.worldconstructionnetwork.com/projects/the-line-saudi-arabia/')],
    [REP, 'Construction was suspended in September 2025, and 2026 reporting puts any completion after 2030. ', L('Status summary', 'https://houseofsaud.com/neom-2026-the-line-saudi-arabia-status-update/')],
    [OUR, 'The massing, districts, planting, vehicles and set pieces are our own designs, shaped by the announced dimensions. Official renderings guided the light, the materials and the density; none is copied or shipped here. No studio designed what you see.'],
  ]],
  ['Length and modules', [
    [REP, '135 modules, each 800 m long. ', L('Ground Engineering', 'https://www.geplus.co.uk/news/neom-piling-progresses-on-the-lines-marina-20-03-2025/'), ' Another report says 140. ', L('Blooloop', 'https://blooloop.com/technology/news/saudi-arabia-neom-the-line-documentary-crown-prince-architects/')],
    [SUM, '135 x 800 m is 108 km, not 170. We found no source that explains the missing 62 km.'],
    [OUR, 'We fill the whole 170 km: 212 full modules and a part of one more.'],
    [REP, '80,000 residents per module and 9 million in total. ', L('ArchDaily', 'https://www.archdaily.com/1039911/the-line-at-a-crossroads-revisiting-neoms-vision-for-a-utopian-city')],
    [SUM, 'Those two disagree as well: 135 modules of 80,000 would be 10.8 million.'],
  ]],
  ['The ground is not flat', [
    [MEA, 'Along the alignment the real ground is under 100 m for the first 50 km, then climbs to a plateau at 1,050 to 1,300 m. We read this from ', L('Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'), ' along the cleared strip visible in ', L('Copernicus Sentinel-2', 'https://dataspace.copernicus.eu/'), ' images from 2025, accurate to a few hundred metres sideways.'],
    [OUR, 'The building here keeps one level datum from end to end. A real one would have to step, bend or tunnel. The map draws the difference.'],
  ]],
  ['Section', [
    [REP, 'Cores about every 140 m, and a 16 m deep deck every 100 m of height that acts as a new ground. ', L('Re-thinking the Future', 'https://www.re-thinkingthefuture.com/case-studies/a15621-the-line-saudi-arabia/')],
    [REP, 'Two blades of 60 m with an 80 m canyon between them. ', L('MEED', 'https://www.meed.com/neom-focuses-on-delivering-first-phase-of-the-line')],
    [OUR, 'We set the building faces 88 m apart and let the decks project to leave a 52 m open slot. Bridge spacing, storey heights and the size of the facade panels were not published, so they are ours.'],
  ]],
  ['170 km in 20 minutes', [
    [REP, 'End to end by high-speed rail in 20 minutes. ', L('Saudi Public Investment Fund', 'https://pif.gov.sa/en/news-and-insights/newswire/2022/saudi-arabias-neom-to-deliver-urban-community-of-the-future-at-the-line')],
    [SUM, 'That is an average of 510 km/h. With comfortable acceleration of 1 m/s\u00b2 and no stops at all, the train has to cruise at 591 km/h. The Haramain line runs at ', L('300 km/h', 'https://saudipedia.com/en/specifications-of-the-haramain-high-speed-train'), ' and Japan\u2019s unopened maglev at about ', L('505 km/h', 'https://www.gov-online.go.jp/eng/publicity/book/hlj/html/201704/201704_03_en.html'), '.'],
    [REP, 'An independent check finds the 20 minutes impossible with even one intermediate stop. ', L('Ibano', 'https://www.ibano.com/insights/neom-the-line-transport-engineering-check')],
    [REP, 'Stations were cut from 48 to 9. ', L('MEED', 'https://www.meed.com/neom-prioritises-rail-construction-work'), ' Another report says four. ', L('Matador', 'https://matadornetwork.com/read/neom-the-line/')],
    [SUM, 'Stopping at 9 stations takes about 46 minutes, even at 500 km/h between them. Stopping at all 49 takes over two hours.'],
    [OUR, 'So you will find separate express and local tunnels in the rock 48 m down, 49 stations of which 9 are express, and large lift halls above them.'],
  ]],
  ['Lifts and shuttles', [
    [REP, 'Transport nodes that move up and sideways instead of ordinary lifts. ', L('Gulf News', 'https://gulfnews.com/business/property/whats-it-like-to-live-inside-saudi-arabias-the-line-neom-chief-unveils-key-features-1.500050479')],
    [REP, 'The nearest real product is a ropeless lift designed for about 5 m/s, ', L('TK Elevator MULTI', 'https://www.tkelevator.com/uk-en/products/multi/'), '. As far as we know it has run in a test tower but not in regular service.'],
    [SUM, 'At 5 m/s the ride from the ground to the roof takes about 1 minute 45 seconds, without stops.'],
    [OUR, 'Our cabins are faster than that: 10 m/s up and 8 m/s sideways, in lanes inside the decks. Cabin sizes and a shuttle stop every 840 m are ours too.'],
  ]],
  ['Light', [
    [REP, 'The mirrored wall is vision glass: daylight comes in from the sides as well as the open roof. ', L('Interview, Designboom', 'https://www.designboom.com/architecture/neom-line-saudi-arabia-vertical-city-interview-tarek-qaddumi-08-11-2022/')],
    [SUM, 'At noon on the spring equinox direct sun reaches only about the top 95 m of the open slot. Around midsummer noon it can briefly reach the floor. Bridges and projections take more away.'],
    [OUR, 'Lamps run at midday below about 300 m, up to about 1,200 lux, enough to keep planting alive. The lux figures in the climate panel come from a simple clear-sky model, not a daylight study.'],
  ]],
  ['Wind', [
    [SUM, 'A gale of 30 m/s square to the wall pushes on each 800 m module with about 250 MN, the weight of some 25,000 tonnes. This uses standard formulas with a net pressure coefficient of 1.4.'],
    [OUR, 'We use a prevailing north-west wind and code-style gust and height profiles. Nobody has published wind-tunnel results we could check against.'],
    [REP, 'Planners said shade and natural ventilation would keep the city comfortable. ', L('Designboom', 'https://www.designboom.com/architecture/neom-line-saudi-arabia-vertical-city-interview-tarek-qaddumi-08-11-2022/'), ' The temperatures shown here are our estimate, not theirs.'],
  ]],
  ['Hidden Marina and the chandelier', [
    [REP, 'The first section, about 2.5 km long, around an inland harbour for very large cruise ships. ', L('Dezeen', 'https://www.dezeen.com/2025/02/17/hidden-marina-the-line-megacity/')],
    [REP, 'A 30-storey building was to hang upside down over it. Architects are reported to have warned that it could swing like a pendulum and fall. ', L('Heise', 'https://www.heise.de/en/news/Megaproject-The-Line-has-likely-failed-11074023.html')],
    [SUM, 'A stiff body 130 m tall hung from its top swings with a period of about 19 seconds.'],
    [OUR, 'Ours is called the Lantern, and it is our own design: 130 m tall, with more of its weight near the top, so it swings a little faster, about once in 17 seconds. The 400 m gateway height is read off renderings. We put the marina at the coast end; trade press numbers its modules 45 to 47.'],
  ]],
  ['Credits', [
    [null, 'People: ', L('Microsoft Rocketbox', 'https://github.com/microsoft/Microsoft-Rocketbox'), ', MIT licence, notice in assets/people.'],
    [null, 'Surfaces and foliage: ', L('ambientCG', 'https://ambientcg.com/'), ' and ', L('Poly Haven', 'https://polyhaven.com/'), ' (tree models by Rico Cilliers, Rob Tuytel, James Ray Cock and Jenelle van Heerden), CC0.'],
    [null, 'Engine: ', L('three.js', 'https://threejs.org/'), ', MIT licence. Typeface: ', L('Zain', 'https://github.com/googlefonts/zain'), ', SIL Open Font License.'],
    [null, 'Ground profile: contains modified Copernicus Sentinel data 2025, and Terrain Tiles hosted by AWS (', L('data credits', 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'), ').'],
  ]],
];
export function factsSheet() {
  return h('div', { class: 'facts' },
    h('p', { class: 'lead' }, 'Every figure here is one of three things: reported by someone else, arithmetic on what they reported, or our own assumption.'),
    h('p', { class: 'fine' }, 'We could read most of these reports only as search summaries, not in full. Follow the link before you quote one.'),
    SECTIONS().map(([title, rows]) => h('section', {}, h('h3', {}, title), h('dl', {}, rows.map(([tag, ...parts]) =>
      h('div', { class: tag ? '' : 'plain' }, tag && h('dt', { 'data-t': tag }, tag), h('dd', {}, ...parts)))))));
}

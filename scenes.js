// Every place in the site, as plain data.
//
// Positions and distances are in Blender's own metres: x and y along the ground, z up.
//
// camera  where the 360 picture was taken from, and the compass angle (degrees) at its centre
// start   where the visitor first looks: turn (right is positive) and tilt (up is positive)
// from    the way in: the parent scene, and where in it to look while zooming towards this one
// touch   things that glow gold, by their number in the scene's touch map (maps/NAME-touch.png)
//         note opens a card, go travels to another scene, times limits it to some times of day
// water   the number in the touch map that ripples
// says    cards that open by themselves, once each: hello on arriving, sunset and night when that
//         time of day is chosen; look turns the visitor towards what the card is about
// label   the name read out by screen readers
// mist    the colours of the cloud on the way in, light and shade

export const opening = {
  id: 'scifi',
  pictures: { day: 'scifi' },
  map: 'scifi',
  camera: { at: [-345, -300, 205], facing: 29.84 },
  prompt: { mouse: 'This is most people\u2019s view of the future. Click to see mine.', touch: 'This is most people\u2019s view of the future. Tap to see mine.' },
  reveals: 'london',
};

export const welcome = 'When most people imagine the future, they picture metal and technology everywhere. In mine, technology disappears. The world looks and feels more like nature and magic, closer to fantasy than science fiction.';

export const scenes = [
  {
    id: 'london',
    alt: 'London in the year 3000. The Thames winds past Big Ben and the Houses of Parliament, through a city of tall pale towers covered in trees and blossom.',
    pictures: { day: 'london-day', sunset: 'london-sunset', night: 'london-night' },
    map: 'london',
    camera: { at: [-345, -300, 205], facing: 29.84 },
    start: { turn: -4, tilt: -13 },
    from: { scene: 'orbit', turn: 9, tilt: -6 },
    says: { night: { text: 'London\u2019s population has stabilised at roughly 12 million people. AI and robots do most of the work and don\u2019t need the lights on, so there\u2019s far less light pollution and you can see the stars.', look: { tilt: 13 } } },
    water: 2,
    waterToo: 3,
    touch: {
      1: { note: 'Nuclear fusion provides most of the city\u2019s power, from a few plants hidden under the hills. Solar panels on the roofs and tides in the canals provide the rest. Nothing burns coal, oil or gas.' },
      2: { same: 1 },
      3: { go: 'canal' },
    },
  },
  {
    id: 'canal',
    alt: 'A bridge over a canal in London, with boats, people in long robes and curving towers hung with wisteria. St Paul\u2019s is in the distance.',
    pictures: { day: 'canal' },
    map: 'canal',
    camera: { at: [-0.5, -7.6, 5.75], facing: 88.73 },
    start: { turn: 0, tilt: 2 },
    from: { scene: 'london', turn: 16, tilt: -35 },
    water: 3,
    touch: {
      1: { go: 'home' },
      2: { go: 'hospital' },
      3: { note: 'Sea levels kept rising for centuries after we stopped warming the planet. London let the water in and built canals.' },
      4: { note: 'These trees have been genetically modified to flower all year round. Scientists had already done it with plum trees by 2012, but only inside a greenhouse.' },
      carriage: { note: 'Cars drive themselves and everyone shares them, so there\u2019s no traffic and no parking. Most of the old road space is now gardens.' },
    },
  },
  {
    id: 'home',
    alt: 'A round living room high in a garden tower. A tree grows inside, plants fall around the pointed windows, and a green fire burns under a copper hood.',
    pictures: { day: 'home-day', night: 'home-evening' },
    map: 'home',
    camera: { at: [-1.35, -1.55, 1.6], facing: 70.74 },
    start: { turn: 0, tilt: 0 },
    from: { scene: 'canal', turn: 28, tilt: 14 },
    touch: {
      1: { note: 'There\u2019s plenty of technology in this room, but you can\u2019t see it. There are no screens and nothing to switch on. The home notices what you need and does it before you ask, then stays out of your way.' },
      4: { note: 'Coloured flames are in fashion at the moment. The fire burns hydrogen, which gives off water vapour instead of smoke, and a little copper turns it green.' },
      5: { note: 'Every home uses biophilic design, which means it\u2019s built around plants, daylight and natural materials. People spent most of their history living outdoors, and we feel better when home looks a bit more like that.' },
      fireflies: { note: 'Small robots do the housework. They\u2019re designed to look like fireflies because it\u2019s beautiful, and because the light means they never startle anyone.' },
    },
  },
  {
    id: 'hospital',
    alt: 'A hospital that feels like a spa. Water falls from an open roof into a warm pool, surrounded by living walls and beds under curved wooden leaves.',
    pictures: { day: 'hospital' },
    map: 'hospital',
    camera: { at: [0.35, -4.15, 1.72], facing: 92.15 },
    start: { turn: 0, tilt: 3 },
    from: { scene: 'canal', turn: -50, tilt: 16 },
    water: 6,
    touch: {
      1: { note: 'Most people come here when nothing is wrong.' },
      3: { note: 'Dementia, heart disease, stroke and diabetes can all be prevented or cured, and cancer is caught when it\u2019s a few cells wide.' },
      5: { note: 'Every bed looks out on a garden, and every patient feels like they\u2019re at a health spa. We\u2019ve known since 1984 that a view of nature helps people heal.' },
      6: { same: 1 },
      7: { go: 'surgeons' },
    },
  },
  {
    id: 'surgeons',
    alt: 'The view from the surface of a leaf, where tiny gold surgeons walk past a daisy as tall as a house.',
    pictures: { day: 'surgeons' },
    oneSize: true,
    map: 'surgeons',
    camera: { at: [-0.004, -6.004, 0.979], facing: 84.09 },
    start: { turn: 10, tilt: -16 },
    from: { scene: 'hospital', turn: -167, tilt: -22 },
    touch: {
      surgeons: { note: 'Your surgeons are the size of a sesame seed. They never get tired or distracted, and they don\u2019t need an incision larger than a freckle.' },
    },
  },
  {
    id: 'orbit',
    alt: 'Earth from space, with dozens of garden rings turning slowly around it. The nearest is a wooden wheel with a glass roof and a garden running all the way round inside.',
    pictures: { day: 'orbit' },
    map: 'orbit',
    more: 'worlds',
    camera: { at: [0, -760, 250], facing: 90 },
    start: { turn: 0, tilt: -3 },
    from: { scene: 'mars', turn: 27.5, tilt: 23 },
    mist: { light: [0.20, 0.17, 0.24], shade: [0.03, 0.03, 0.07] },
    says: { hello: { text: 'It took centuries, but the climate settled. We stopped burning fuel, took the carbon back out of the air, and learned to live with higher seas.' } },
    touch: {
      1: { go: 'london' },
      2: { note: 'These pods are small villages. People first came to work in the hotels nearby, and some of them decided to stay.' },
      ring: { go: 'station' },
      rings: { note: 'There are hundreds of rings around Earth. They started as hotels, then the staff moved in, and now anyone can buy a home on one.' },
    },
  },
  {
    id: 'station',
    label: 'garden ring',
    alt: 'Inside a garden ring in space. The floor curves up ahead and behind, with a stream down the middle, terraces of arched rooms on both sides and woven rooms hanging from the glass roof.',
    pictures: { day: 'station' },
    map: 'station',
    more: 'worlds',
    camera: { at: [0, -2.6, 2.25], facing: 0 },
    start: { turn: 0, tilt: 9 },
    from: { scene: 'orbit', turn: -25, tilt: 6 },
    mist: { light: [0.96, 0.80, 0.60], shade: [0.42, 0.27, 0.17] },
    water: 5,
    touch: {
      1: { note: 'The buildings go all the way from the floor to the roof, so they hold the ring together. If something goes wrong, any section can be sealed off.' },
      2: { note: 'The hanging nests are the hotel\u2019s best rooms. You weigh a little less up there, so people say it\u2019s the best sleep of their lives.' },
      3: { note: 'Soil is heavy, so most plants up here hang, climb or grow in bowls. They clean the air and water too.' },
      4: { note: 'The ring turns nearly twice a minute, which presses you to the floor like gravity does. It gets weaker as you climb, and in the garden at the centre you float.' },
    },
  },
  {
    id: 'mars',
    alt: 'The plain of Mars under a dusty orange sky. Tall glass bells full of trees and slender towers stand on the red sand, joined by covered walkways.',
    pictures: { day: 'mars-day', sunset: 'mars-sunset', night: 'mars-night' },
    map: 'mars',
    more: 'worlds',
    camera: { at: [0, 0, 11.139], facing: 90 },
    ground: 'mars-ground',
    start: { turn: 4, tilt: 5 },
    earth: [62.5, 23],
    from: null,
    says: {
      hello: { text: 'People live on Mars too. A day here is about 40 minutes longer than on Earth, but a year lasts 687 days, so your birthday comes round about half as often.' },
      sunset: { text: 'Sunsets on Mars are blue. The dust that turns the sky orange all day lets blue light through around the sun.', look: { turn: 27, tilt: 7 } },
      night: { text: 'That bright blue star is Earth, with the Moon beside it. A message home takes between 3 and 22 minutes to arrive, so nobody makes phone calls.', look: { turn: 25, tilt: 18 } },
    },
    touch: {
      1: { note: 'The air outside is far too thin to breathe, and the average temperature is about \u221255\u00b0C. The glass holds in the air and the warmth.' },
      2: { go: 'dome' },
      3: { note: 'Every walkway has doors that can close. If something goes wrong in one bell, it\u2019s sealed off and everyone walks next door.' },
      4: { note: 'Mars had rivers and lakes more than 3 billion years ago. In 2024, a rover found spots like these on a rock in an old riverbed, and scientists said they could have been left by living things.' },
      5: { note: 'Mars has two small moons, and neither of them is round. This one, Phobos, goes round the planet three times a day.' },
      people: { note: 'On a summer afternoon the ground can reach 20\u00b0C, but the same night it can drop below \u221270\u00b0C. Suits stay by the door, because the dust is toxic.' },
      earth: { go: 'orbit' },
    },
  },
  {
    id: 'dome',
    label: 'largest bell',
    alt: 'Inside the largest glass bell on Mars. Terraces of red rock and gardens step down to a lake, with very tall, slender towers on an island in the middle.',
    pictures: { day: 'dome-day', sunset: 'dome-sunset', night: 'dome-night' },
    map: 'dome',
    more: 'worlds',
    camera: { at: [0, -135.45, 32.198], facing: 90 },
    ground: 'dome-ground',
    start: { turn: 0, tilt: -3 },
    from: { scene: 'mars', turn: -10, tilt: 9 },
    mist: { light: [0.93, 0.72, 0.52], shade: [0.55, 0.30, 0.18] },
    water: 4,
    touch: {
      1: { note: 'Everything on Mars is run from these towers: the air, the water, the power, and the doors between the bells.' },
      2: { note: 'Gravity on Mars is 38% of Earth\u2019s. Trees grow much taller, buildings can be far more slender, and everyone walks with a bounce.' },
      3: { note: 'Mars has no magnetic field to protect it from radiation, so the bedrooms are set deep into the rock.' },
      4: { note: 'The water comes from ice buried under the ground. Every drop is cleaned and used again.' },
      people: { note: 'For a long time, nobody knew what low gravity would do to children\u2019s bones. Families still spend part of every week in a spinning room that feels like Earth.' },
      flyers: { note: 'You weigh so little here that you can strap on a pair of wings and fly.' },
    },
  },
];

export const sceneById = id => (id === opening.id ? opening : scenes.find(s => s.id === id));
export const childrenOf = id => scenes.filter(s => s.from?.scene === id);
export const timesOf = scene => Object.keys(scene.pictures);
export const pictureFor = (scene, time) => scene.pictures[time] || scene.pictures.day;

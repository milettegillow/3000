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

export const opening = {
  id: 'scifi',
  pictures: { day: 'scifi' },
  map: 'scifi',
  camera: { at: [-345, -300, 205], facing: 29.84 },
  prompt: { mouse: 'This is most people\u2019s view of the future. Click to see mine.', touch: 'This is most people\u2019s view of the future. Tap to see mine.' },
  reveals: 'london',
};

export const welcome = 'When most people imagine the future, they picture metal and technology everywhere. In mine, technology disappears. The world looks and feels more like nature and magic, closer to fantasy than science fiction.';

export const nightNote = {
  scene: 'london',
  text: 'London\u2019s population has stabilised at roughly 12 million people. AI and robots do most of the work and don\u2019t need the lights on, so there\u2019s far less light pollution and you can see the stars.',
};

export const scenes = [
  {
    id: 'london',
    alt: 'London in the year 3000. The Thames winds past Big Ben and the Houses of Parliament, through a city of tall pale towers covered in trees and blossom.',
    pictures: { day: 'london-day', sunset: 'london-sunset', night: 'london-night' },
    map: 'london',
    camera: { at: [-345, -300, 205], facing: 29.84 },
    start: { turn: -4, tilt: -13 },
    from: null,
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
];

export const sceneById = id => (id === opening.id ? opening : scenes.find(s => s.id === id));
export const childrenOf = id => scenes.filter(s => s.from?.scene === id);
export const timesOf = scene => Object.keys(scene.pictures);
export const pictureFor = (scene, time) => scene.pictures[time] || scene.pictures.day;

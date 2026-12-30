// Every place in the site, as plain data.
//
// Positions and distances are in Blender's own metres: x and y along the ground, z up.
//
// camera  where the 360 picture was taken from, and the compass angle (degrees) at its centre
// start   where the visitor first looks: turn (right is positive) and tilt (up is positive)
// from    the way in: the parent scene, and where in it to fly to: a direction (turn and tilt),
//         how far away the thing is in metres, and the share of that left when this place takes
//         over. ways holds any other ways in, by scene. rest is where to look in the parent after zooming back out
// enter   where the flight comes in, in metres from the camera, and where it is looking then
// inside  an x in the corner leads back out
// signs   labels on the places you can go: where they are (turn and tilt)
// hints   said when a visitor pauses, if they haven't been to that place yet. {in}, {out} and
//         {click} become the right words for a mouse or a touch screen
// touch   things that glow gold, by their number in the scene's touch map (maps/NAME-touch.png)
//         note opens a card, go travels to another scene, times limits it to some times of day
// water   the number in the touch map that ripples
// says    cards that open by themselves, once each: hello on arriving, sunset and night when that
//         time of day is chosen; look turns the visitor towards what the card is about
// label   the name read out by screen readers

export const opening = {
  id: 'scifi',
  pictures: { day: 'scifi' },
  map: 'scifi',
  camera: { at: [-345, -300, 205], facing: 29.84 },
  prompt: { mouse: 'This is most people\u2019s view of the future. Click to see mine.', touch: 'This is most people\u2019s view of the future. Tap to see mine.' },
  reveals: 'london',
};

export const welcome = 'When most people imagine the future, they picture metal and technology everywhere. In mine, technology disappears. The world looks and feels more like nature and magic, closer to fantasy than science fiction.';

export const tapping = 'Tap anything that glows.';      // on touch screens, the first time something lights up
export const tutorial = 'Drag to look around. {in} to visit the city, or {outsmall} to see Earth and beyond.';

export const scenes = [
  {
    id: 'london',
    alt: 'London in the year 3000. The Thames winds past Big Ben and the Houses of Parliament, through a city of tall pale towers covered in trees and blossom.',
    pictures: { day: 'london-day', sunset: 'london-sunset', night: 'london-night' },
    map: 'london',
    camera: { at: [-345, -300, 205], facing: 29.84 },
    start: { turn: -4, tilt: -16 },
    from: { scene: 'orbit', turn: 10.75, tilt: -9.2, far: 1690, left: 0.05, rest: { turn: 3, tilt: -5 } },
    enter: { forward: -330, up: 560, tilt: -46 },
    signs: [{ text: 'Canal Street', go: 'canal', at: [2.5, -32], far: 330 }],
    hints: [{ unless: 'canal', text: '{in} to visit a street in London.' }, { unless: 'orbit', text: '{out} to see Earth from space.' }],
    says: { night: { text: 'London\u2019s population has stabilised at roughly 12 million people. AI and robots do most of the work and don\u2019t need the lights on, so there\u2019s far less light pollution and you can see the stars.', look: { tilt: 13 } } },
    water: 2,
    waterToo: 3,
    touch: {
      1: { note: 'Nuclear fusion provides most of the city\u2019s power, from a few plants hidden under the hills. Solar panels on the roofs and tides in the canals provide the rest. Nothing burns coal, oil or gas.' },
      2: { note: 'In 1957, parts of the Thames were declared biologically dead. By the 2020s there were seals living in it again. Now the water is clean enough that people swim across on their lunch break.' },
      3: { go: 'canal' },
      4: { note: 'London has always looked after its favourite landmarks, and it still does. Big Ben\u2019s tower is now more than 1,100 years old.' },
      5: { note: 'The Shard is nearly a thousand years old. Steel and glass count as heritage now, the way thatched cottages do today.' },
      boats: { note: 'Most deliveries come by water. The boats steer themselves and barely make a sound, so the loudest thing in the middle of London is the birdsong.' },
    },
  },
  {
    id: 'canal',
    alt: 'A bridge over a canal in London, with boats, people in long robes and curving towers hung with wisteria. St Paul\u2019s is in the distance.',
    pictures: { day: 'canal', sunset: 'canal-sunset', night: 'canal-night' },
    map: 'canal',
    camera: { at: [-0.5, -7.6, 5.75], facing: 88.73 },
    start: { turn: 0, tilt: 2 },
    from: { scene: 'london', turn: 2.5, tilt: -38.5, far: 330, left: 0.09, rest: { turn: -4, tilt: -17 } },
    enter: { forward: -1, up: 19, tilt: -22 },
    signs: [{ text: 'Home', go: 'home', at: [-33.3, 20.5], far: 30 }, { text: 'Hospital', go: 'hospital', at: [32.3, 9.5], far: 29 }],
    hints: [{ unless: 'hospital', text: '{click} the hospital to go inside.' }, { unless: 'home', text: '{click} the open window to go inside.' }, { unless: 'orbit', text: '{out} to see London from above, then Earth.' }],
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
    pictures: { day: 'home-day', sunset: 'home-sunset', night: 'home-evening' },
    inside: true,
    map: 'home',
    camera: { at: [-1.35, -1.55, 1.6], facing: 70.74 },
    start: { turn: 6, tilt: 0 },
    from: { scene: 'canal', turn: -33.3, tilt: 11.6, far: 30.4, left: 0.03, rest: { turn: -20, tilt: 6 } },
    enter: { turn: 95, from: [-6, 0], out: 5.2, tilt: 0 },
    hints: [{ unless: 'hospital', text: '{out} to go back to the street.' }],
    touch: {
      1: { note: 'There\u2019s plenty of technology in this room, but you can\u2019t see it. There are no screens and nothing to switch on. The home notices what you need and does it before you ask, then stays out of your way.' },
      4: { note: 'Coloured flames are in fashion at the moment. The fire burns hydrogen, which gives off water vapour instead of smoke, and a little copper turns it green.' },
      5: { note: 'Every home uses biophilic design, which means it\u2019s built around plants, daylight and natural materials. People spent most of their history living outdoors, and we feel better when home looks a bit more like that.' },
      broom: { note: 'A dishwasher could wash the plates, but you still had to load it, unload it and put everything away. That last little bit of every chore was the slow part, so now the house does it.' },
      book: { note: 'Everything in this home looks after itself. The broom comes out when the floor needs it, the teapot pours when your cup is empty, and books find their own way back to the shelf.' },
      pot: { same: 'book' },
      fireflies: { note: 'Small robots do the housework. They\u2019re designed to look like fireflies because it\u2019s beautiful, and because the light means they never startle anyone.' },
    },
  },
  {
    id: 'hospital',
    alt: 'A hospital that feels like a spa. Water falls from an open roof into a warm pool, surrounded by living walls and beds under curved wooden leaves.',
    pictures: { day: 'hospital', sunset: 'hospital-sunset', night: 'hospital-night' },
    inside: true,
    map: 'hospital',
    camera: { at: [0.35, -4.15, 1.72], facing: 92.15 },
    start: { turn: 0, tilt: 3 },
    from: { scene: 'canal', turn: 32.3, tilt: -2.4, far: 32, left: 0.03, rest: { turn: 20, tilt: 4 } },
    enter: { forward: -1.5, up: 0.25, tilt: 3 },
    signs: [{ text: 'Surgeons', go: 'surgeons', at: [-167, -10], far: 2 }],
    hints: [{ unless: 'surgeons', text: 'Drag to look behind you, and {click} the leaf to meet the surgeons.' }, { unless: 'home', text: '{out} to go back to the street.' }],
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
    pictures: { day: 'surgeons', sunset: 'surgeons-sunset', night: 'surgeons-night' },
    inside: true,
    oneSize: true,
    map: 'surgeons',
    camera: { at: [-0.008, -6.094, 1.024], facing: 90 },
    start: { turn: 0, tilt: -30 },
    from: { scene: 'hospital', turn: -167, tilt: -22, far: 2.03, left: 0.03, rest: { turn: -167, tilt: -12 } },
    enter: { forward: -0.10, up: 0.16, tilt: -36 },
    hints: [{ unless: 'home', text: '{out} to go back to the hospital.' }],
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
    from: { scene: 'space', turn: -19, tilt: 7 },
    behind: 'space',
    globe: [640, -1070, -3210, 1800],
    signs: [{ text: 'London', go: 'london', at: [10.75, -8], far: 1690 }, { text: 'Garden ring', go: 'station', at: [-38, 3], far: 780 }, { text: 'Floating garden', go: 'heart', at: [-25, 10.5], far: 780 }, { text: 'Mars', go: 'mars', at: [14, 20.2], far: 5000 }],
    hints: [{ unless: 'mars', text: '{out} to travel to Mars.' }, { unless: 'station', text: '{click} the nearest ring to go inside.' }, { unless: 'heart', text: '{click} the garden in the middle of the ring to go there.' }],
    says: { hello: { text: 'It took centuries, but the climate settled. We stopped burning fuel, took the carbon back out of the air, and learned to live with higher seas.' } },
    touch: {
      1: { go: 'london' },
      pods: { note: 'Each pod spins like a rolling pin, which presses everyone to the ground inside. The ground wraps all the way round, so you can look up and see your neighbours\u2019 rooftops.' },
      ring: { go: 'station' },
      hub: { go: 'heart' },
      mars: { go: 'mars' },
      rings: { note: 'There are hundreds of rings around Earth. Some are hotels and some are second homes.' },
    },
  },
  {
    id: 'station',
    label: 'garden ring',
    alt: 'Inside a garden ring in space. The floor curves up ahead and behind, with a stream down the middle, terraces of arched rooms on both sides and woven rooms hanging from the glass roof.',
    pictures: { day: 'station-day', sunset: 'station-sunset', night: 'station' },
    map: 'station',
    solid: true,
    more: 'worlds',
    camera: { at: [0, -2.6, 2.25], facing: 0 },
    start: { turn: 0, tilt: 9 },
    from: { scene: 'orbit', turn: -31.5, tilt: 14, far: 780, left: 0.2, rest: { turn: -8, tilt: 0 } },
    enter: { forward: 0, up: 15, tilt: -7 },
    signs: [{ text: 'Floating garden', go: 'heart', at: [0, 80] }],
    hints: [{ unless: 'heart', text: '{click} Floating garden to go up to the centre of the ring.' }, { unless: 'mars', text: '{out} twice to travel to Mars.' }],
    inside: true,
    says: { hello: { text: 'The sun rises every few hours up here, so the glass roof keeps its own time. It scatters the light into a blue sky by day, turns gold in the evening, then clears at night so you can see the stars.' } },
    water: 5,
    touch: {
      1: { note: 'The buildings go all the way from the floor to the roof, so they hold the ring together. If something goes wrong, any section can be sealed off.' },
      2: { note: 'The hanging nests are the hotel\u2019s best rooms. You weigh a little less up there, so people say it\u2019s the best sleep of their lives.' },
      3: { note: 'Soil is heavy, so most plants up here hang, climb or grow in bowls. They clean the air and water too.' },
      4: { go: 'heart' },
      5: { note: 'The ring turns nearly twice a minute, which presses everything to the floor like gravity does. That\u2019s what keeps the water in the stream.' },
    },
  },
  {
    id: 'heart',
    alt: 'A garden floating at the centre of the ring. Trees and wisteria grow outwards in every direction from mossy balls, with globes of water drifting between them and Earth beyond the glass.',
    pictures: { day: 'heart' },
    map: 'heart',
    more: 'worlds',
    camera: { at: [-1, -9.5, 25.5], facing: 88.84 },
    start: { turn: 10, tilt: 6 },
    ways: { orbit: { scene: 'orbit', turn: -25.4, tilt: 7, far: 765, left: 0.10, rest: { turn: -8, tilt: 0 } } },
    from: { scene: 'station', turn: 0, tilt: 84, far: 57.0, left: 0.05, rest: { turn: 0, tilt: 12 } },
    enter: { forward: -1.5, up: -7, tilt: 38 },
    inside: true,
    says: { hello: { text: 'The ring turns, but its centre barely moves, so nothing in here has any weight. The garden has no up or down, and the trees grow outwards in every direction.' } },
    touch: {
      1: { note: 'Water doesn\u2019t fall here. It pulls itself into balls that drift around the garden, and the plants drink from them as they pass.' },
      people: { note: 'You get lighter the whole way up from the ring. By the time you reach the garden, one push sends you gliding across it.' },
    },
  },
  {
    id: 'space',
    alt: 'Mars up close, a rusty orange world with white poles. Earth is a small blue ball in the distance.',
    pictures: { day: 'space' },
    oneSize: true,
    empty: true,
    map: 'space',
    camera: { at: [0, 0, 0], facing: 90 },
    start: { turn: 0, tilt: 0 },
    from: null,
    signs: [{ text: 'Mars', go: 'mars', at: [9, 16], far: 250 }, { text: 'Earth', go: 'orbit', at: [-20, 10.5], far: 400 }],
    hints: [{ unless: 'mars', text: '{in} to land on Mars.' }, { unless: 'orbit', text: '{click} Earth to go there.' }],
    touch: { globe: { go: 'mars' }, earth: { go: 'orbit' } },
  },
  {
    id: 'mars',
    alt: 'The plain of Mars under a dusty orange sky. Tall glass bells full of trees and slender towers stand on the red sand, joined by covered walkways.',
    pictures: { day: 'mars-day', sunset: 'mars-sunset', night: 'mars-night' },
    map: 'mars',
    more: 'worlds',
    camera: { at: [0, 0, 11.139], facing: 90 },
    ground: 'mars-ground',
    solid: true,
    start: { turn: 4, tilt: 5 },
    earth: [62.5, 23],
    from: { scene: 'space', turn: 9, tilt: -3, far: 174, left: 0.045 },
    enter: { forward: 0, up: 24, tilt: -20 },
    signs: [{ text: 'Largest bell', go: 'dome', at: [-10, 24], far: 220 }],
    hints: [{ unless: 'dome', text: '{click} the largest bell to go inside.' }],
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
    inside: true,
    says: { hello: { text: 'An orange sky all day would confuse everyone\u2019s body clock, so the glass corrects it. Inside, you get a blue sky by day and a golden sunset, just like at home.' } },
    start: { turn: 0, tilt: -3 },
    from: { scene: 'mars', turn: -10, tilt: 9, far: 195, left: 0.12, rest: { turn: -4, tilt: 6 } },
    enter: { forward: -17, up: 5, tilt: -6 },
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
export const childrenOf = id => scenes.filter(s => wayIn(s, id));
export const wayIn = (scene, id) => (scene.from?.scene === id ? scene.from : scene.ways?.[id]);
export const timesOf = scene => Object.keys(scene.pictures);
export const pictureFor = (scene, time) => scene.pictures[time] || scene.pictures.day;

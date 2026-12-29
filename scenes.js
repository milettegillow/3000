// The places in the site, as plain data.
//
// images  day is required, sunset and night are optional
// parent  the id of the scene you zoom in from, or null
// focus   the point in the parent picture to zoom towards,
//         as x and y fractions from the top left
//
// A scene may have several children. Scrolling in goes to the first one listed.

export const opening = { image: 'images/london-scifi.jpg', reveals: 'london' };

export const scenes = [
  {
    id: 'london',
    images: {
      day: 'images/london-day.jpg',
      sunset: 'images/london-sunset.jpg',
      night: 'images/london-night.jpg',
    },
    alt: 'London in the year 3000. The Thames winds past Big Ben and the Houses of Parliament, through a city of tall white towers covered in trees and blossom.',
    parent: null,
  },
  {
    id: 'canal',
    images: { day: 'images/canal.jpg' },
    alt: 'A canal street in London. Small boats drift along turquoise water between trees, wisteria and curving white buildings, with the dome of St Paul\u2019s in the distance.',
    parent: 'london',
    focus: { x: 0.53, y: 0.58 },
  },
];

export const sceneById = id => scenes.find(s => s.id === id);
export const childrenOf = id => scenes.filter(s => s.parent === id);
export const hasTimes = scene => Object.keys(scene.images).length > 1;
export const imageFor = (scene, time) => scene.images[time] || scene.images.day;

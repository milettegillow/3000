# The year 3000

My vision of the year 3000, from London to space and Mars, live at [3000.milettegillow.com](https://3000.milettegillow.com).

Plain HTML, CSS and JavaScript modules with no build step. To run it, serve this folder (`python3 -m http.server`) and open the address it prints.

Each place is a 360° picture rendered in Blender, with 3D models moving inside it.

- `scenes.js` holds every place and all the writing. Edit the notes here.
- `main.js` handles the visitor: the opening, looking around, zooming, the toggle and the notes.
- `stage.js` draws the pictures, the models, the burn and the mist.
- `actors.js` makes everything that moves.
- `pictures/` holds the 360° renders. `-large` versions load once you arrive somewhere.
- `maps/` records how far away everything in each picture is, and which parts can be touched.
- `models/` holds the people, boats, cars, fireflies and other moving things.
- `images/` holds the first flat renders. Two are still used: for the link preview, and for browsers without 3D.

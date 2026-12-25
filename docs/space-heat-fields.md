# Space, thermodynamics and fields: what they are worked out with

## Space (`js/space.js`)

- **Gravity** pulls between all stars, planets, moons and black holes (Newton's law, G = 6.6743·10⁻¹¹). Spacecraft, comets and dust feel it but pull on nothing.
  The method is Dormand and Prince's Runge–Kutta of the fifth order; its steps get shorter near a body. An ellipse keeps its size to one part in a million over 20 rounds.
- **Everything lies in one plane**, seen from above the north side of the orbits. Real orbits are tilted a little.
- **Bodies** have their real masses, mean radii and turning times (NASA's planetary fact sheets, rounded). One that starts "in orbit" goes round whatever rules where it is
  (the smallest sphere of influence), and round the middle of all that lies well inside its orbit.
- **Air** gets thinner exponentially (one scale height for each planet), so above some 100 km it is only roughly right.
- **Rockets** are made of parts with masses, thrusts and specific impulses like those of real ones, rounded; thrust and impulse go from the ground's to the vacuum's with the air's
  pressure. A tank holds what its size says; an engine made larger pushes with the square of its size. Left to themselves they go up and over through the air, then steer so that they reach their height just as they are fast enough.
- **Time** runs at most at 2 to 30 seconds a second while a rocket goes up, burns or lands, however fast the scene is set (Slow for launches and landings).
- **A separator's fairing** is only drawn: its weight counts as the separator's.
- **Stages** drop off with the speed they have, a push of 1 m/s between the two, and go on by themselves: they fall, burn up, or, with legs and fuel kept, land.
- **The air** pushes on what of the outline it meets, strip by strip across the way it flies (Newton's sine-squared law with the usual factor, larger near the speed of sound), so a
  pointed nose helps, a flat top costs, and what flies aslant is pushed aside and turned. Fins and grid fins add their lift. It is a picture in the plane: no thin wings, no stall.
- **Heat** when coming back follows Sutton and Graves (the root of the density over the radius, times the cube of the speed), for each part by how much of it is in the wind.
  Each kind bears so much heat for some seconds; then it is gone, and what hung on it comes loose. Only a heat shield, and only in front, bears a return from orbit.
- **Landing** ends when all is still and its weight lies between the points it stands on; else it tips over. The ground is smooth, with a friction of 0.75 (wheels 0.06).
- **Turning** is worked out: engines beside the middle of the weight, the air, wheels inside capsules and control modules, and steering jets. A rocket that flies itself points where it
  wants to, without this. The jets use no fuel, and the wheels never fill up.
- **Tanks** that touch are one. An engine burns from the ones it is fixed to; what is pumped from one to another moves the middle of the weight. The fuel's kind is the engine's.
- **Knocks**: each kind of part bears a landing speed (a leg 13 m/s, a tank 6). What hits harder breaks, above 45 m/s all of it. Crafts that meet push each other with a restitution of 0.12.
- **Docking** needs two ports face to face, nearer than 0.3 m, within 15° and slower than 1.6 m/s; from 1.6 m on they draw each other a little.
- **Meetings** are planned as a Hohmann transfer that arrives when the other one is there (both on nearly circular orbits), and then the difference of the speeds.
  From there the pilot goes on by itself until it is some 40 m beside the other one, just as fast.
- **An ion engine** is some ten thousand times stronger than real ones, and says so.
- **Cheats** (endless fuel, no air resistance, no heat, unbreakable) belong to the board and are kept in its file.
- **Holding a place** (L1 and the like) is a gentle control that pulls the craft back to its place between the two bodies; the push it takes can be measured. Its fuel isn't counted.
- **The Lagrange landscape** is the pull of both bodies together with the swing of turning along (the effective potential), for a round orbit. It has no hills to rest on: things stay
  near L4 and L5 because their way bends as they move (the Coriolis force).
- **Einstein's correction** is the first step from Newton's gravity to general relativity around a heavy body. It gives Mercury's 43 seconds of arc in a century. Very near a
  black hole it is only a hint of the truth, and speeds are not kept below that of light.
- **Dust** is up to 4000 grains with their own orbits (leapfrog). They don't pull or bump into each other.

## Thermodynamics (`js/thermo.js`)

- **Gases are ideal**, with a heat capacity that doesn't change with temperature. Real air at 1800 °C needs a third more heat, so real engines do worse than drawn here.
- **Pistons** move by the forces on them; what friction takes, warms the gas. Above 20 times real time they are taken as always in balance.
- **Valves** let gas through like a nozzle, at most as fast as sound, and it takes its heat along (enthalpy).
- **Engine cycles** are the textbook ones, with a quality for compressing and expanding, and a regenerator for Stirling's.
- **Molecules** are discs in a plane that bounce off each other exactly. Their speeds follow the two-dimensional form of Maxwell's curve. Their pressure is scaled so that 200 of
  them at 20 °C in half a metre by half a metre have the air's. They run slowed down, whatever the scene's speed.
- **Walls** are eight slices of each layer, which conduct and store heat; everything is solved together, implicitly, with a check of the accuracy.
- **Water** melts and boils at 0 and 100 °C with its real latent heats.

## Fields (`js/fields.js`, `js/fieldsolve.js`)

- **The board is a cut** through things that go on straight into it for the depth that is set (their ends are left out), or, "Round", through things turned about the line
  x = 0. Charges alone are points in space, worked out exactly.
- **Fields that stand still** are solved on a grid whose lines go through the edges of what is drawn and grow farther apart outward, to some three times the size of the scene, where the
  field is taken as zero. Coarse while you drag, finer when you let go. Capacitances and inductances are good to about 2 %; a field right at a sharp corner is not.
- **Iron** fills up along a simple curve up to the flux density that is set; it remembers nothing (no hysteresis).
- **Forces** come from the field around a part (Maxwell's stresses).
- **Particles** are followed with relativity (Boris's method). They don't push each other, and don't send out waves.
- **Waves** are Yee's scheme for an electric field that points out of the board, with absorbing edges. Antennas are therefore long wires, not short dipoles: their waves thin out as 1/√r.
  At least 7 grid cells to a wavelength; the app says so when a scene is too large for that.

# The light: what it is worked out with

What an optics scene can and can't do, and where its numbers come from. The code is `js/optics.js` (the light), `js/chem.js` (solutions),
`js/optparts.js` (the parts), `js/optview.js` and `js/microscope.js` (the instruments). `python tests/run.py optics` compares it with formulas,
and with the angles measured in a student lab on TGG and flint glass.

## How it works

- Rays are followed in all three dimensions through real surfaces (planes, spheres, paraboloids), by Snell's law, with Fresnel's amplitudes.
  The board shows those in its plane.
- Every ray carries its polarization (a Jones matrix) and its optical path. In crystals it splits into the ordinary and the extraordinary
  ray, each with its own index and direction.
- On a screen, what arrives over different paths from one source is added as waves, as far as the source's coherence length allows. So
  interferometers, resonators, films and crystals between polarizers need no formulas of their own.
- Laser beams are Gaussian beams near their waist; slits, holes and discs are worked out with Collins' diffraction integral.
- White light is 41 wavelengths and more; colors by the CIE 1931 curves (Wyman, Sloan and Shirley's sums of Gaussians, 2013). A lamp's own light counts as white, as it does to the eye.

## What it leaves out

- Scattering, stray light, heating, nonlinear optics, pulses. Lenses' rims don't diffract (the microscope is worked out by itself).
- A slit or a hole sees a beam as separable (its shape across times its shape up). Two openings one behind the other work; a round one behind a round one doesn't.
- Films, polarizers and wave plates act alike at every angle they are met at, but for a film's reflection.
- Samples under stress are formulas (beam theory, the disc's exact solution) or, for toughened glass, the ruler and the bottle blank, likely looking patterns.
- Far more interference fringes than a picture has points come out as false patterns.

## Where the numbers come from

| What | Source |
| --- | --- |
| N-BK7, F2, SF5, N-SF11, SF57 | Schott's Sellmeier coefficients |
| Fused silica, fluorite | Malitson, 1965 and 1963 |
| Water | Daimon and Masumura, 2007 (20 °C) |
| Diamond | Peter, 1923 |
| Acrylic glass, polystyrene | one-term Sellmeier fits to published indices |
| Calcite, quartz | Ghosh, 1999 |
| Lithium niobate | Zelmon, Small and Jundt, 1997; r13 = 9.6, r33 = 30.9 pm/V |
| KD*P, nitrobenzene | r63 = 26.4 pm/V; Kerr constant 4.4 pm/V² |
| TGG's Verdet constant | 4.45 · 10⁷ / (λ² − 258.2²) rad/(T·m), λ in nm: −133 at 632.8 nm (published: −131 to −134) |
| Glasses' Verdet constants | Becquerel's formula from the glass's dispersion, times 0.75 |
| Stress-optical constants of glass | 2.5 (soft), 3 (lead), 4 (hard), 3.8 (quartz) nm/(mm·MPa) |
| Magnet of the lab exercises | its table of field by current, at two gaps |
| Absorption bands, equilibria, sugar's inversion | rounded textbook values; the inversion's speed is approximate |
| Rotation of sugars | 66.5°, 52.7°, −92° for 1 g/mL and 1 dm at 589 nm |

The student lab's papers and reports are not in this repository: they are not ours to publish.

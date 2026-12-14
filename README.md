# BMW S 1000 RR

An independent motorcycle showcase built with React, Vite, GSAP and Three.js.

![S 1000 RR model page](./previews/desktop.jpg)

[Mobile preview](./previews/mobile.jpg) · [3D studio preview](./previews/studio.jpg)

## Run locally

From the directory containing package.json, use Node 24 and run

```sh
npm ci
npm run dev
```

To check and serve a production build, run

```sh
npm run lint
npm run build
npm run preview
```

Deploy the contents of `dist/` at the site root. Serve the models over HTTP with the rest of the static files.

## Experience

- The product page offers three paint previews, an image zoom, detailed feature photography, specifications and Indian-market prices. Book a test ride opens the BMW Motorrad India site.
- The page uses GSAP ScrollTrigger with native scrolling. Reduced motion disables the automatic reveals, image movement and camera transitions.
- The inline 3D studio loads the desktop or mobile GLB near the viewport and enables orbit, zoom, preset views and five illustrative finishes. Browsers without WebGL 2 receive the still gallery.
- The optional lap plays the hand-authored trace in `src/telemetry/lapTrace.ts`. Speed, gear, engine speed and bike motion are simulated.
- `src/App.tsx` contains the page, data and navigation. `src/Studio.tsx` loads the Three.js scene on demand. The previous seven-chapter reports and captures describe the earlier version.

## Sources and credits

[Model information](https://www.bmw-motorrad.in/en/models/sport/s1000rr.html) and [technical data](https://www.bmw-motorrad.in/en/models/sport/s1000rr/technicaldata.html) come from BMW Motorrad India. Prices come from the [BMW India price list](https://www.bmw-motorrad.in/content/dam/bmwmotorradnsc/marketIN/common/multiimages/new-updated-nov-pricelist.pdf) effective 26 November 2026. Update priceList and the overview price in src/App.tsx when the published prices change.

The gallery and detail artwork are AI-generated concept images. The studio uses the project's existing model, which differs from the artwork in bodywork and paint. Neither is a production configurator.

This project is an unofficial design study and is unaffiliated with BMW AG. BMW and S 1000 RR are trademarks of BMW AG.

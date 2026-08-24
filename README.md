# BMW S 1000 RR - 3D Web Experience

An immersive, high-performance 3D web experience showcasing the BMW S 1000 RR. Built with React, Three.js, React Three Fiber, and GSAP, this project delivers a cinematic scrolling journey through the motorcycle's design, specifications, and performance.

![BMW S 1000 RR Desktop Preview](./public/screenshot-desktop.png)

## Features

- **Cinematic 3D Rendering**: High-quality 3D models with advanced materials (paint, carbon fiber, metals) and lighting (HDR environment, soft shadows, rim lighting).
- **Scroll-Driven Animation**: Smooth, synchronized camera movements and UI reveals tied to the user's scroll position, powered by GSAP and Lenis.
- **Interactive Inspection Mode**: Users can freely rotate and inspect the motorcycle at any time.
- **Dynamic Telemetry HUD**: A reactive Heads-Up Display that simulates speed and gear changes as you explore the performance section.
- **Responsive Design**: Carefully crafted layouts that look stunning on both ultra-wide desktop monitors and narrow mobile screens.

## Technologies Used

- **React 19**: Modern UI component architecture.
- **Three.js & React Three Fiber**: Core 3D rendering engine and React reconciler for building 3D scenes.
- **Drei**: Useful helpers and abstractions for React Three Fiber.
- **GSAP & ScrollTrigger**: Industry-standard animation library for scroll-based choreography.
- **Lenis**: Smooth scrolling library for a premium feel.
- **Vite**: Next-generation frontend tooling for blazing fast development and builds.

## Getting Started

To run this project locally:

1. **Clone the repository:**
   ```bash
   git clone https://github.com/sanjai1322/S1000RRBike.git
   cd S1000RRBike
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```

4. **Build for production:**
   ```bash
   npm run build
   ```

## Design Notes

- **Lighting**: The scene uses a carefully tuned rig with key, fill, and rim lights to accentuate the motorcycle's curves and carbon fiber textures.
- **Materials**: Custom PBR materials ensure the paint looks deep and glossy, while the carbon fiber and metals react realistically to the environment.
- **Typography**: Uses modern, technical fonts to match the high-performance nature of the subject.

## Disclaimer

This is an unofficial design exercise and is not affiliated with or endorsed by BMW AG. "S 1000 RR" is a trademark of BMW AG.

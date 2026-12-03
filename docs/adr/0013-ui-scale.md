# 0013. One UI scale factor for everything sized in screen pixels

Status: Accepted, 2026-12-03

## Context

The map lives in world units (meters and tiles) and the camera works out its
zoom from the window, so the battlefield works on any screen. But some
things are sized in screen pixels: unit boxes, health and morale bars, click
areas, order lines, the zoom limit, pan speed and the whole control bar.
Those look tiny on large high-resolution displays and crowd small ones. A
game sold on PC has to look right from 1280 × 720 to 4K and ultrawide.

## Decision

One UI scale factor multiplies every screen-sized value, in the style of
Minecraft's GUI Scale setting:

- **Steps:** 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5 and 3.
- **Auto** (the default) picks the largest step at which a 1600 × 900
  reference layout fits the window, and changes as the window is resized.
- The player can pick a step instead. It's a preference, saved in the
  browser, not game data.
- The operating system's display scaling applies first (the browser works
  in CSS pixels), and this scale stacks on top.

What it scales:

- Map symbols: unit boxes, bars, selection frames, and the area that counts
  as clicking a unit.
- Overlays: order lines, the drag box, order pings.
- Camera: the zoom-in limit, the margin of map kept on screen, and arrow-key
  pan speed.
- The HUD: controls, legend, hints and banners, by scaling the page's root
  font size while the battle is open, since all HUD sizes are in rem.

## Consequences

- New screen-sized values must multiply by the UI scale. Values in world
  units (meters, tiles) never do.
- Testing covers at least 1280 × 720, 1920 × 1080, 2560 × 1440, 3840 × 2160
  and a 21:9 ultrawide.
- The map editor doesn't use the scale yet.

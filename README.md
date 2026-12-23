# Daedalus VR build

Step-by-step assembly of the **Daedalus streamlined humanoid** in virtual reality, for **Meta Quest** (Quest 2, 3, 3S, Pro) and any desktop browser.

**Open it:** https://rj2910.github.io/Daedalus-VR/ — in the Quest browser, press **Enter VR**.

It turns the 44 steps of the [Daedalus build guide](https://rj2910.github.io/Daedalus/build) into a 3D workshop you stand in:

- **The real CAD parts.** The robot is the Daedalus `humanoid_streamlined.glb`. Every one of its 203 parts goes in at its step, moving along the same direction the Daedalus fit check tested (`tools/assembly/steps.py`). Parts of the current step glow teal.
- **People doing the work.** Two technicians stand at the robot, walk to each job, reach for each part, carry it into place, and drive the screws with a hexagon key. Left and right twins are fitted at the same time, one per technician.
- **Every screw.** All 637 screws appear at their real holes, spin in, and are counted on the panel. Size, key and torque for each step are shown.
- **Feel it.** On Quest controllers you feel a knock when a part seats (stronger for heavy sub-assemblies), a tick for each screw, and a click on buttons.
- **Do it yourself.** Switch the mode, and the build stops at each part: grab it (trigger or grip), push it home. The controller hums louder as the part gets close to its place and knocks when it seats.
- **Close-up.** Brings the current work to chest height and magnifies it up to 3.5×, with the technicians shown as see-through hands, so small parts like the wrist and palm are clear.
- **Whole build or one step.** Play the full build end to end, jump by chapter (Legs, Hips, Waist, Torso, Arms, Hands, Head), or replay one step at 0.5×, 1× or 2×.

## Controls

| In VR (Quest) | |
|---|---|
| Trigger on a panel button | press it |
| Right thumbstick left/right | turn the robot |
| A / B (right) | next / previous step |
| X (left) | play / pause |
| Y (left) | close-up on/off |
| Thumbstick click | Watch / Do it yourself |
| Trigger or grip on the glowing part (Do it yourself) | grab and move it |

Hand tracking works too: pinch acts as the trigger.

On a computer: drag to orbit, scroll to zoom, ← → for steps, space to play, `c` for close-up. In Do it yourself mode, click the glowing part.

## How it's made

- Plain WebXR with [three.js](https://threejs.org) r188 (vendored in `vendor/three`, MIT licence). No build step: it's static files.
- `assets/steps.json` is generated from the Daedalus repo: the step text and screws from `portal/src/data/assembly.json`, the order of parts and their directions from `tools/assembly/steps.py` and `guide.py`, and screw positions from `tools/assembly/screws.json`.
- The technicians are drawn from simple shapes, with two-bone IK for arms and legs (`src/worker.js`).

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. To test on a Quest over your network, WebXR needs HTTPS: use the GitHub Pages link, or a tunnel.

## Limits, the same as the build guide's

No robot has been built from this guide yet. Fingers are shown in place only; cables, covers, battery straps and board screws are not drawn, so they are not in the steps. The finger idler pins and spools in the latest step list are not in the published 3D model yet, so they don't appear.

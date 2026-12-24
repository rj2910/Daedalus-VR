# Daedalus VR build

Step-by-step assembly of the **Daedalus streamlined humanoid** in virtual reality, for **Meta Quest** (Quest 2, 3, 3S, Pro) and any desktop browser.

**Open it:** https://rj2910.github.io/Daedalus-VR/ — in the Quest browser, press **Enter VR**.

It turns the build into a workshop you stand in, where two technicians, **Maya** and **Grace**, build the robot in front of you and talk you through every step.

Two robots:

- **Streamlined humanoid**: all 54 steps of the [Daedalus build guide](https://rj2910.github.io/Daedalus/build), including its Wiring chapter: 307 parts, 720 screws.
- **Tabletop arm**: 11 steps, 13 parts. *Draft order*: the arm has no official step guide yet, so the order is worked out from its parts and wiring list. The app says so on screen.

What you see:

- **A real workflow, nothing floating.** Sub-assemblies are built on the workbench (tall ones on the low table), held by adjustable stands. Parts are fetched on a parts trolley, picked up, carried by hand, and fitted. Finished sub-assemblies are carried to the robot, which hangs from a hoist (the humanoid) or sits on its own table (the arm).
- **The real CAD parts.** Each part goes in along the direction the Daedalus fit check tested. Parts of the current step glow teal.
- **Two people who move like people.** Rigged, animated technicians (walk, crouch, work at a table, talk, cheer), with arms reaching to the actual part, heads that turn to the work, blinking and lip-sync. They walk around the robot, the furniture and each other, and never through you.
- **Voice.** Every step is narrated by Maya and Grace, and every step ends with a short check. Voice can be turned off.
- **Every screw.** Screws appear at their real holes, spin in, and are counted. Size, key and torque are shown.
- **Quiet.** No background noise: just the voices, a soft knock when a part seats and a light tick for screws.
- **Feel it.** On Quest controllers you feel a knock when a part seats, a tick for each screw, and a click on buttons.
- **Do it yourself.** Switch the mode, and the build stops at each part: grab it, push it home. The controller hums louder as the part nears its place.
- **Close-up.** Brings the current work to chest height and magnifies it, for small parts like the wrist and palm.
- **Whole build or one step.** Play the whole build, jump by chapter, or replay one step at 0.5×, 1× or 2×.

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
- `assets/steps.json` is generated from the Daedalus repo: the step text and screws from `portal/src/data/assembly.json`, the order of parts and their directions from `tools/assembly/steps.py` and `guide.py`, and screw positions from `tools/assembly/screws.json`. After copying a new model, run `node tools/make_sizes.mjs` so the loading count knows its real size (GitHub Pages sends it compressed); the static check fails if you forget.
- `assets/arm/steps.json` is the draft step list for the Tabletop arm; its model is the Daedalus `arm.glb`.
- The technicians are [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars (MIT licence, see `assets/people/LICENSE-Rocketbox.md`), converted to glTF with their animations retargeted in Blender (`tools/convert_avatar.py`). Arm reach is two-bone IK on top of the animation (`src/avatar.js`).
- The voices are generated with [Kokoro TTS](https://github.com/hexgrad/kokoro) (Apache-2.0): voice `af_heart` for Maya and `bf_emma` for Grace.
- Every step's choreography is planned ahead: where each sub-assembly sits, who carries what, and walking routes around obstacles (`src/main.js`). `tools/qa-check.js` checks it: in the browser console, `(await import('./tools/qa-check.js')).run()` lists any place where the two technicians come closer than 0.5 m, move faster than a walk, or step into furniture or the viewer's space. It reports nothing for both robots.
- The whole download is about 30 MB (the two avatars are 13 MB of it).

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 (add `?kit=arm` for the Tabletop arm). To test on a Quest over your network, WebXR needs HTTPS: use the GitHub Pages link, or a tunnel.

## Headset test (emulated Quest 3)

`tools/xr-test.html` loads Meta's WebXR emulator, [IWER](https://github.com/meta-quest/immersive-web-emulation-runtime) 2.10.0 (MIT, vendored in `vendor/iwer/` with its checksum), as a Meta Quest 3 with both Touch Plus controllers, and only then loads the real app. The live `index.html` never loads it.

The walkthrough does the following for each robot:
- enters VR and turns the head;
- points the right controller at **Next ▶** and pulls the trigger through every step, then the left controller at **◀ Prev** all the way back;
- presses A and B;
- turns the robot with the right stick, then uses **Reset view** and close-up;
- exits VR.

At every step it checks that the text shown matches the step data, and for the humanoid it compares the text with the pinned Daedalus commit in `tools/run-xr-test.mjs`. It also fails on any console error.

```bash
node tools/check-xr-test.mjs        # static checks: the live page never loads IWER, vendored file matches its checksum
node tools/run-xr-test.mjs          # headless Chrome, both robots, ~7 min; report and headset screenshots in xr-test-output/
```

It needs Node 22+ and Chrome, and no npm packages. GitHub Actions runs it on every pull request, one job per robot in parallel (`.github/workflows/xr-test.yml`). By hand: open http://localhost:8000/tools/xr-test.html, then run `await __xrTest.run({ kit: 'humanoid' })` in the console.

The app has no teleport or free walking. You stand at the build, and the right stick turns the robot in front of you.

## Limits, the same as the build guide's

No robot has been built from this guide yet. Fingers are shown in place only; how they are held and driven is still being designed. Wiring follows the guide's Wiring chapter, one step per cable group: the 45 cable clips and the brake guard are drawn and go in place, but the cables and plugs themselves are not in the 3D model, so in those steps Maya and Grace work at the robot by hand while the narration says what to connect. Cable tension and slack are checked on the first robot. Belt tension and the tightening values still need checking on the bench: no maker publishes figures for these materials.

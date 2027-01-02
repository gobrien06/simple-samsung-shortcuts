# TV test checklist

Goal: decide whether the launcher is worth keeping. Takes about 20 minutes.
Always compare **direct** (input chosen with the Samsung remote) with **launcher** (opened from a tile).

## 0. Before installing
- [ ] Developer port (26101) accepts a connection
- [ ] Note which HDMI port each device uses: 1 ____ 2 ____ 3 ____ 4 ____
- [ ] Time direct startup with Anynet+ on: wake each device, count seconds until its picture appears
      Apple TV ____ Switch ____ Steam Deck ____

## 1. Must pass
Any failure here means the launcher should not show HDMI itself.

| Check | How | Direct | Launcher |
|---|---|---|---|
| Opens every device | Select each tile | | |
| Sound | Volume, and soundbar if you have one | | |
| Resolution and HDR | Open the TV's info banner or Game Bar and compare | | |
| Refresh rate | Same place, with the Steam Deck set above 60Hz if your dock allows it | | |
| Game Mode | Game Bar opens and shows the same mode | | |
| Input lag | Film controller and screen together in phone slow motion, 5 presses each | | |
| No stutter | 5 minutes of a fast game | | |

The Switch and Apple TV do not need 4K 120Hz. If you buy a PS5, repeat this section with it.

## 2. Remote and power
- [ ] Back returns to the launcher from every device
- [ ] The Samsung remote can still control the Apple TV while it is open (if you use it that way)
- [ ] Waking a console while the launcher is open does something sensible
- [ ] With the TV off, wake the Apple TV with its own remote: its picture appears and stays, without the launcher returning
      (if not, open General > Diagnostics and note "Last times hidden")
- [ ] TV off and on again: what appears first? ____________

## 3. Launcher itself
- [ ] Live preview appears, has rounded corners, and does not flicker
- [ ] Seconds until the preview appears: ____ (over 3: turn it off)
- [ ] Moving between tiles feels immediate
- [ ] With Glass look on, the tray and selected row are clear in Dark, Light and Black, including at sofa distance
- [ ] The thin glass preview frame does not cover the picture or create a visible gap; the Port Activity Monitor and rearranging still work
- [ ] Text is readable from the sofa
- [ ] Inputs > Port Activity Monitor: each port's picture and last verified status match the actual signal; turn an unselected device off and wait for the next sweep
- [ ] Remote navigation interrupts a sweep; opening a device or dimming the screen stops automatic switching. After a quiet period the monitor checks other inputs and returns to the selected port
- [ ] A sleeping console keeps its tile and shows No signal
- [ ] Unplugging and replugging a device is noticed within about 10 seconds
- [ ] Screen dims after 5 minutes, and one press wakes it

## Decision
- **Section 1 fails:** try switching the TV to its real input instead. If the TV does not allow that, stop here.
- **Section 1 passes, but direct startup is faster:** keep the launcher as an app; leave Home and startup alone.
- **Everything passes and it feels quicker:** consider the Home button and startup change,
  with the original values saved and a restore script written first.

To remove the launcher: delete it like any other app from the TV's Apps screen.

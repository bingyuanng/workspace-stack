---
name: animation
description: Use when designing, implementing, or reviewing web animations, transitions, gestures, UI polish, or responsive mobile-browser behavior.
---

# Animation and responsive UI

Start with the project's existing components, motion tokens, and browser targets.
Use `modern-web-guidance` for current platform guidance before changing web code.
Apply only the sections relevant to the task.

## Motion

- Identify the state change the motion should explain. Keep frequent actions
  immediate and avoid delaying input until an animation finishes.
- Prefer CSS transitions for simple state changes. Reuse the project's motion
  library for coordinated sequences or gesture physics when needed.
- Name the properties to animate. Prefer transforms and opacity when they convey
  the intended change without affecting layout.
- Handle interruptions. Reversing a transition should continue from the current
  position, and a stale completion callback must not undo a newer action.
- Respect `prefers-reduced-motion`. Remove nonessential movement and preserve
  state feedback. Make sure the interaction works without animation events.

## Gestures and mobile layouts

- Preserve native scrolling and zoom. Restrict custom gesture handling to the
  relevant surface and direction. Reset drag state on pointer cancellation.
- Provide a keyboard and tap alternative to dragging. Keep focus visible and
  prevent hidden controls from receiving focus.
- Check narrow widths, long labels, and text zoom. For fixed controls, account
  for safe areas, browser chrome, and the on-screen keyboard.

## Verification

Test rapid repeats, reversal, cancellation, and reduced motion where applicable.
For mobile changes, check both portrait and landscape. Report which checks ran
and distinguish emulation from testing on a device.

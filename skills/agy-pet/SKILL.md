---
name: agy-pet
description: Control and inspect the installed Agy Pet desktop companion (show/hide pet, open multi-project task board, trigger poses/celebrations, toggle hover/zero-gravity physics, or adjust pet scale). Activate when the user mentions the desktop pet, agy-pet, 桌面宠物, or wants to interact with their pet from chat.
---

# Agy Pet Control Skill

When the `agy-pet` plugin is enabled, its MCP server (`agy-pet_host`) automatically launches and supervises the transparent desktop pet companion on the user's desktop, and its lifecycle hooks automatically stream multi-project task progress and completion states.

## Controlling the Pet

Prefer calling the `agy_pet_control` MCP tool exposed by `agy-pet_host`:

- `action: "status"` — Read active pet daemon health and tracked project session statuses.
- `action: "show"` — Show or auto-launch the desktop pet window if hidden.
- `action: "hide"` — Temporarily hide the desktop pet window.
- `action: "panel"` — Open and focus the multi-project task completion board near the pet.
- `action: "play"` (with `pose`: `"idle" | "spin" | "thinking" | "working" | "done" | "error" | "sleep" | "drag"`) — Trigger a pose on the pet.
- `action: "reset_position"` — Return the pet to its default floating position on the primary display.
- `action: "set_scale"` (with `scale`: `0.75` to `1.6`) — Resize the desktop pet live.
- `action: "toggle_zero_gravity"` — Toggle between zero-gravity space bounce and classic gravity arc when thrown (note: normal drag-and-release always hovers in place at any screen height).
- `action: "set_auto_launch"` (with `autoLaunch`: `true | false`) — Enable or disable automatically opening Agy Pet whenever Antigravity starts.

To permanently enable or disable the entire bundle, share the Customizations page link `[Agy Pet](customization://agy-pet)`.

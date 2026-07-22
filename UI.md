# UI Specification

## Overall aesthetic

Dark background. Light nodes. Clean, minimal. No clutter. This is a tool for focused understanding — the UI should not compete with the graph for attention.

Think: dark canvas like Figma or Excalidraw, not a dashboard with sidebars and toolbars everywhere.

## Layout structure

```
┌─────────────────────────────────────────────────────────────┐
│  [Logo]   System > Auth > login_handler      [Search...]    │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│                                                             │
│                    GRAPH CANVAS                             │
│                  (takes full screen)                        │
│                                                             │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│  Layout: [Hierarchical] [Force]          Zoom: [ - ] [ + ]  │
└─────────────────────────────────────────────────────────────┘
```

The graph canvas is the entire screen. The top bar is minimal — breadcrumb and search only. The bottom bar is a thin control strip.

When a side panel opens (on leaf node click), it slides in from the right and takes up ~35% of the width. The graph canvas shrinks to accommodate — does not overlay.

## Node design

### System-level node
```
┌──────────────────────┐
│                      │
│       auth           │
│                      │
│  Handles user login, │
│  sessions, and       │
│  permissions         │
│                      │
└──────────────────────┘
```
Large card. Rounded corners. Subtle border. Node color tints the border and a thin left accent bar.

### Module-level node
```
┌────────────────────┐
│  login_handler.py  │
│  ─────────────────  │
│  Entry point for   │
│  all login flows   │
└────────────────────┘
```
Medium card. Same structure, smaller font.

### Function-level node
```
┌──────────────────────────────┐
│  def authenticate_user()     │
│  ──────────────────────────  │
│  Validates credentials and   │
│  returns a session token     │
└──────────────────────────────┘
```
Compact card. Monospace font for function name. Readable sans-serif for description.

## Edge design

Edges are curved arrows (bezier). Label sits at the midpoint of the edge, in a small pill-shaped tag.

```
  [TokenService] ──────────────────────────────> [SessionStore]
                       "passes the newly
                        created token for
                        persistent storage"
```

Edge labels are small and unobtrusive by default. On hover they expand if truncated.

## Hover tooltip

When hovering a node:
```
┌───────────────────────────────────────────────────────┐
│  authenticate_user(username: str, password: str)      │
│                                                       │
│  Validates the provided credentials against the DB.   │
│  Returns a signed JWT on success. Raises              │
│  AuthenticationError on failure.                      │
│                                                       │
│  Click to view source →                               │
└───────────────────────────────────────────────────────┘
```

## Side panel (source view)

```
┌────────────────────────────────────────┐
│  authenticate_user                  ✕  │
│  ─────────────────────────────────────  │
│  auth/handlers.py · line 42            │
│                                        │
│  PURPOSE                               │
│  Validates the provided credentials    │
│  against the DB. Returns a signed JWT  │
│  on success. Raises AuthenticationError│
│  on failure.                           │
│                                        │
│  SOURCE                                │
│  ┌────────────────────────────────┐    │
│  │ def authenticate_user(         │    │
│  │     username: str,             │    │
│  │     password: str              │    │
│  │ ) -> str:                      │    │
│  │     ...                        │    │
│  └────────────────────────────────┘    │
│                                        │
│  CALLS                                 │
│  → fetch_user()                        │
│  → verify_password()                   │
│  → create_session()                    │
│                                        │
│  CALLED BY                             │
│  ← login_endpoint()                    │
│  ← refresh_token_endpoint()            │
└────────────────────────────────────────┘
```

## Typography

- Node names: medium weight, clean sans-serif (Inter or similar)
- Descriptions: light weight, same family
- Function signatures: monospace (JetBrains Mono or similar)
- Source code: monospace, syntax highlighted (VS Code Dark+ theme or similar)

## Colors

- Canvas background: `#0d0d0d` (near black)
- Node background: `#1a1a2e` (very dark blue-gray)
- Node border: subtle, `#2a2a3e`
- Node accent (package color): 6–8 distinct colors, muted/desaturated so they don't overwhelm
- Edge: `#3a3a5c` default, `#7a7afc` on hover
- Text: `#e0e0e0` primary, `#888` secondary
- Side panel background: `#111118`

## Responsiveness

Designed for a 1440px wide desktop screen minimum. Does not need to work on mobile.

# UX Specification

## The mental model we are designing for

The user thinks of the codebase as a map. At high zoom, you see countries. Zoom in and you see cities. Zoom in more and you see streets. At every zoom level the map is complete and coherent — you are never looking at a partial or broken view.

This is the exact feeling we want.

## Navigation

### Zoom in
Click on any node to zoom into it. The canvas transitions to a new view showing that node's internal structure. The surrounding context fades away. You are now "inside" that component.

### Zoom out
A breadcrumb at the top of the screen shows where you are: `System > Auth > login_handler`. Clicking any crumb takes you back up to that level instantly.

A back button also works for stepping up one level at a time.

### Pan and drag
Within any level, nodes can be dragged. The layout is a starting point, not a cage. If you rearrange nodes to make more sense to you, that arrangement is saved for the session.

## What you see at each level

### At system level (top)
Large nodes, each representing a top-level package. Node label is the package name. Below the label, one line of description. Edges between packages with a short label explaining the connection.

### At module level (mid)
Nodes for files and classes. Slightly smaller. Same structure: name, one-line description. Edges for imports and significant calls between them.

### At function level (leaf)
Nodes for individual functions. Compact cards. Shows: function name, a 1–2 sentence purpose, and its signature. Edges show call relationships with LLM-generated edge labels.

## Interactions

- **Hover on a node** → shows a tooltip with the full LLM description (not just the truncated label)
- **Hover on an edge** → shows the full edge explanation
- **Click on a node** → if it has children (i.e. you can zoom in), zooms in. If it is a leaf function, opens a side panel with the full source code.
- **Click on empty canvas** → deselects everything
- **Search bar** → type a function or class name, the matching node highlights and the view jumps to the level where it lives

## Side panel (opens on leaf node click)

Shows:
- Function name and signature
- LLM-generated purpose (2–3 sentences)
- Full source code with syntax highlighting
- List of functions this one calls, and functions that call this one (with links to jump to them)

## Transitions

All zoom-in and zoom-out transitions are animated. The animation should feel like the camera is moving into or out of the graph — not like a page navigation. Smooth, ~300ms, easing curve.

## Layout

Default layout is hierarchical left-to-right (data flows from left to right in most systems). The user can switch to force-directed if they prefer organic clustering.

## Color

Nodes are color-coded by top-level package they belong to. The same color palette is consistent across all zoom levels — if "auth" is blue at the top, auth-related nodes are still blue when you drill in.

Edges are gray by default. On hover they highlight to show direction clearly.

## What the interface does NOT have (in v1)

- No chat box
- No search-and-explain
- No side-by-side code diff
- No timeline or git history view
- No settings panel beyond layout toggle

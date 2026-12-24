# Web Workspace Structure

This folder contains the React application code.

## Main subfolders

- `app/`: app shell, routes, and layout
- `components/`: reusable UI building blocks
- `features/`: feature-specific UI modules: `shell/` (chrome and navigation), `pages/`
  (one component per feature page plus the page registry), `hooks/` (the typed data
  hooks that own all runtime polling), and `widgets/` (the shared StatusStrip,
  EventFeed, and SnippetCard trio)
- `lib/`: browser-side helpers, API clients, and state utilities
- `styles/`: global styling tokens and layout rules

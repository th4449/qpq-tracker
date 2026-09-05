# Network Graph Components

D3.js force-directed graph components for the donor–recipient–outcome network.

Key constraints from docs/ENGINEERING.md:
- Must be Client Components (D3 uses requestAnimationFrame)
- Use canvas rendering, not SVG, for performance
- Handle progressive loading above ~2,000 visible nodes

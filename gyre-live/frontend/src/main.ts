// The first live page is intentionally only a scaffold. Sequence 2 owns the
// session HUD and sequence 3 owns the resolved Three.js scene.
const root = document.querySelector<HTMLDivElement>("#app");

if (root !== null) {
	root.textContent = "Gyre Live frontend scaffold";
}

import * as THREE from "three";

// The old Stage contains mirror, AO, bloom, depth-of-field, and film lighting
// passes. This lightweight stage owns only a renderer, a fixed presentation
// camera, and basic lights; camera controls belong to the later camera chunk.
export class Stage {
	readonly renderer: THREE.WebGLRenderer;
	readonly scene = new THREE.Scene();
	readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
	private readonly resizeObserver: ResizeObserver;
	private width = 0;
	private height = 0;

	constructor(readonly container: HTMLElement) {
		this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		this.renderer.outputColorSpace = THREE.SRGBColorSpace;
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.1;
		this.renderer.domElement.className = "live-scene__canvas";
		container.append(this.renderer.domElement);

		this.scene.background = new THREE.Color("#0b1118");
		const hemisphere = new THREE.HemisphereLight("#d9e7ff", "#1b2630", 2);
		const key = new THREE.DirectionalLight("#fff1d6", 3);
		key.position.set(8, 18, 10);
		const fill = new THREE.DirectionalLight("#8db7ff", 1);
		fill.position.set(-10, 8, -12);
		this.scene.add(hemisphere, key, fill);
		this.camera.position.set(14, 24, 28);
		this.camera.lookAt(0, 0, 0);
		this.resize();
		this.resizeObserver = new ResizeObserver(() => {
			this.resize();
			this.render();
		});
		this.resizeObserver.observe(container);
	}

	resize(): void {
		const width = Math.max(1, this.container.clientWidth);
		const height = Math.max(1, this.container.clientHeight);
		if (width === this.width && height === this.height) {
			return;
		}
		this.width = width;
		this.height = height;
		this.renderer.setSize(width, height, false);
		this.camera.aspect = width / height;
		this.camera.updateProjectionMatrix();
	}

	// Draw on demand from snapshot updates and resize events. There is no
	// requestAnimationFrame match loop and no wall-clock state in the scene.
	render(): void {
		this.resize();
		this.renderer.render(this.scene, this.camera);
	}

	dispose(): void {
		this.resizeObserver.disconnect();
		this.renderer.dispose();
	}
}

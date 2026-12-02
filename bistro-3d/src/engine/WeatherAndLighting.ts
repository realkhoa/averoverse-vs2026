import * as THREE from 'three';
import { getBoxGeom, NOOP_RAYCAST } from './ThreePool';

/**
 * @file bistro-3d/src/engine/WeatherAndLighting.ts
 * @brief Imperative Vanilla Three.js isometric lighting rig + InstancedMesh weather particles.
 */

const PARTICLE_COUNT = 70;

export class WeatherAndLighting {
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.PointLight;
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherMat: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly bgColor = new THREE.Color('#17202a');
  private readonly fog: THREE.Fog;
  private readonly seeds = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    x: ((i * 37) % 19) - 9.5,
    y: ((i * 53) % 10) + 0.5,
    z: ((i * 29) % 16) - 8,
    speed: 4.5 + (i % 5) * 0.9,
  }));

  private season: 'rainy' | 'dry' = 'rainy';
  private weatherEnabled = true;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    scene.background = this.bgColor;
    this.fog = new THREE.Fog('#17202a', 24, 52);
    scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight('#bae6fd', '#3b281d', 0.78);
    scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#e0f2fe', 1.05);
    this.dirLight.position.set(11, 16, 9);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 42;
    this.dirLight.shadow.camera.left = -11;
    this.dirLight.shadow.camera.right = 11;
    this.dirLight.shadow.camera.top = 11;
    this.dirLight.shadow.camera.bottom = -11;
    this.dirLight.shadow.bias = -0.0005;
    scene.add(this.dirLight);

    this.fillLight = new THREE.PointLight('#fde68a', 9, 18, 2);
    this.fillLight.position.set(0, 3.6, 0);
    scene.add(this.fillLight);

    this.weatherMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.38,
    });
    this.weatherMesh = new THREE.InstancedMesh(getBoxGeom(1, 1, 1), this.weatherMat, PARTICLE_COUNT);
    this.weatherMesh.raycast = NOOP_RAYCAST;
    this.weatherMesh.frustumCulled = false;
    scene.add(this.weatherMesh);
  }

  configure(opts: {
    season: 'rainy' | 'dry';
    isRushHour: boolean;
    shadowsEnabled: boolean;
    shadowMapSize: 512 | 1024 | 2048;
    weatherParticles: boolean;
  }): void {
    this.season = opts.season;
    this.weatherEnabled = opts.weatherParticles;
    this.weatherMesh.visible = opts.weatherParticles;

    const bgHex = opts.isRushHour ? '#291a14' : opts.season === 'rainy' ? '#17202a' : '#241e18';
    this.bgColor.set(bgHex);
    this.fog.color.set(bgHex);

    this.hemiLight.color.set(
      opts.isRushHour ? '#fed7aa' : opts.season === 'rainy' ? '#bae6fd' : '#fef3c7',
    );
    this.hemiLight.intensity = opts.isRushHour ? 0.95 : 0.78;

    this.dirLight.intensity = opts.isRushHour ? 1.55 : opts.season === 'rainy' ? 1.05 : 1.35;
    this.dirLight.color.set(
      opts.isRushHour ? '#fdba74' : opts.season === 'rainy' ? '#e0f2fe' : '#fffbeb',
    );
    this.dirLight.castShadow = opts.shadowsEnabled;

    if (
      this.dirLight.shadow.mapSize.x !== opts.shadowMapSize ||
      this.dirLight.shadow.mapSize.y !== opts.shadowMapSize
    ) {
      this.dirLight.shadow.mapSize.set(opts.shadowMapSize, opts.shadowMapSize);
      if (this.dirLight.shadow.map) {
        this.dirLight.shadow.map.dispose();
        (this.dirLight.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
      }
    }

    this.fillLight.intensity = opts.isRushHour ? 16 : 9;
    this.fillLight.color.set(opts.isRushHour ? '#fb923c' : '#fde68a');

    this.weatherMat.color.set(opts.season === 'rainy' ? '#7dd3fc' : '#facc15');
    this.weatherMat.opacity = opts.season === 'rainy' ? 0.38 : 0.45;
  }

  tick(elapsedSec: number, delta: number): void {
    if (!this.weatherEnabled) return;
    const isRain = this.season === 'rainy';
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const p = this.seeds[i];
      if (isRain) {
        p.y -= delta * p.speed * 2.1;
        if (p.y < 0) p.y = 9.5;
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(0, 0, -0.15);
        this.dummy.scale.set(0.025, 0.35, 0.025);
      } else {
        p.y -= delta * 0.45;
        if (p.y < 0.2) p.y = 8.5;
        this.dummy.position.set(
          p.x + Math.sin(elapsedSec + i) * 0.35,
          p.y,
          p.z + Math.cos(elapsedSec * 0.8 + i) * 0.25,
        );
        this.dummy.rotation.set(elapsedSec * 0.6 + i, elapsedSec * 0.4, 0.4);
        this.dummy.scale.set(0.09, 0.03, 0.09);
      }
      this.dummy.updateMatrix();
      this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.weatherMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.hemiLight, this.dirLight, this.fillLight, this.weatherMesh);
    this.dirLight.shadow.map?.dispose();
    this.weatherMat.dispose();
  }
}

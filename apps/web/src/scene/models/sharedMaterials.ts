/**
 * @file sharedMaterials.ts
 * @brief Centralized PBR material palette for procedural 3D models.
 * @details Reusable MeshStandardMaterial instances optimized for GPU memory sharing.
 * Adapted and extended from bistro3d (public/js/rendering/modelFactory.js) for AveroVerse.
 * @see file:///E:/sourcecode/bistro3d/public/js/rendering/modelFactory.js
 */

import * as THREE from 'three';

/**
 * @brief Shared PBR materials dictionary.
 * @details Reusable Three.js MeshStandardMaterial instances to minimize draw call overhead
 * and texture memory. Covers architectural, culinary, decorative, and agricultural palettes.
 */
export const SHARED_MATERIALS = {
  // Wood finishes
  woodDark: new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.75, name: 'woodDark' }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xc6945d, roughness: 0.7, name: 'woodLight' }),
  woodWeathered: new THREE.MeshStandardMaterial({
    color: 0x5a4a3a,
    roughness: 0.9,
    name: 'woodWeathered',
  }),

  // Textiles, leathers and fabrics
  clothWhite: new THREE.MeshStandardMaterial({
    color: 0xf7f3eb,
    roughness: 0.9,
    name: 'clothWhite',
  }),
  clothWine: new THREE.MeshStandardMaterial({
    color: 0x9b2226,
    roughness: 0.85,
    name: 'clothWine',
  }),
  velvetRed: new THREE.MeshStandardMaterial({
    color: 0xb52b3b,
    roughness: 0.78,
    name: 'velvetRed',
  }),
  creamLeather: new THREE.MeshStandardMaterial({
    color: 0xf4e8d1,
    roughness: 0.65,
    name: 'creamLeather',
  }),

  // Metals and trims
  royalGold: new THREE.MeshStandardMaterial({
    color: 0xf5b942,
    roughness: 0.25,
    metalness: 0.78,
    emissive: new THREE.Color(0x664100),
    emissiveIntensity: 0.22,
    name: 'royalGold',
  }),
  steel: new THREE.MeshStandardMaterial({
    color: 0xb8c2cc,
    roughness: 0.35,
    metalness: 0.55,
    name: 'steel',
  }),
  darkMetal: new THREE.MeshStandardMaterial({
    color: 0x2b303a,
    roughness: 0.5,
    metalness: 0.4,
    name: 'darkMetal',
  }),
  glassBlack: new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.2,
    metalness: 0.65,
    name: 'glassBlack',
  }),
  copper: new THREE.MeshStandardMaterial({
    color: 0xc87544,
    roughness: 0.35,
    metalness: 0.65,
    name: 'copper',
  }),
  brass: new THREE.MeshStandardMaterial({
    color: 0xd4a44a,
    roughness: 0.35,
    metalness: 0.65,
    name: 'brass',
  }),

  // Minerals, masonry and ceramics
  marble: new THREE.MeshStandardMaterial({ color: 0xeef1f5, roughness: 0.4, name: 'marble' }),
  potClay: new THREE.MeshStandardMaterial({ color: 0xc26d4a, roughness: 0.85, name: 'potClay' }),
  stoneMasonry: new THREE.MeshStandardMaterial({
    color: 0x757d87,
    roughness: 0.92,
    name: 'stoneMasonry',
  }),

  // Culinary and luminous glows
  flame: new THREE.MeshStandardMaterial({
    color: 0xff7b29,
    emissive: new THREE.Color(0xff5400),
    emissiveIntensity: 0.9,
    roughness: 0.4,
    name: 'flame',
  }),
  inductionBlue: new THREE.MeshStandardMaterial({
    color: 0x4ea8de,
    emissive: new THREE.Color(0x0096ff),
    emissiveIntensity: 0.95,
    roughness: 0.3,
    name: 'inductionBlue',
  }),
  warmerGlow: new THREE.MeshStandardMaterial({
    color: 0xffb703,
    emissive: new THREE.Color(0xff8800),
    emissiveIntensity: 0.8,
    roughness: 0.4,
    name: 'warmerGlow',
  }),
  crystalCyan: new THREE.MeshStandardMaterial({
    color: 0x80ffdb,
    emissive: new THREE.Color(0x2ec4b6),
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.2,
    name: 'crystalCyan',
  }),
  waterBlue: new THREE.MeshStandardMaterial({
    color: 0x4ea8de,
    emissive: new THREE.Color(0x1d4e89),
    emissiveIntensity: 0.35,
    roughness: 0.2,
    name: 'waterBlue',
  }),
  lampShade: new THREE.MeshStandardMaterial({
    color: 0xffe4a3,
    emissive: new THREE.Color(0xffb74d),
    emissiveIntensity: 0.55,
    roughness: 0.6,
    name: 'lampShade',
  }),
  skin: new THREE.MeshStandardMaterial({ color: 0xf3c6a5, roughness: 0.8, name: 'skin' }),
  foodWarm: new THREE.MeshStandardMaterial({ color: 0xffa63b, roughness: 0.5, name: 'foodWarm' }),
  steam: new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    roughness: 1,
    name: 'steam',
  }),

  // Foliage and flowers
  leafGreen: new THREE.MeshStandardMaterial({ color: 0x4ca662, roughness: 0.8, name: 'leafGreen' }),
  leafLight: new THREE.MeshStandardMaterial({ color: 0x64c27b, roughness: 0.8, name: 'leafLight' }),
  sakuraPink: new THREE.MeshStandardMaterial({
    color: 0xff9ebb,
    roughness: 0.8,
    name: 'sakuraPink',
  }),
  sakuraLight: new THREE.MeshStandardMaterial({
    color: 0xffccd9,
    roughness: 0.8,
    name: 'sakuraLight',
  }),

  // Extended Agricultural & Farm Palette
  soilDark: new THREE.MeshStandardMaterial({ color: 0x3d271d, roughness: 0.98, name: 'soilDark' }),
  soilWet: new THREE.MeshStandardMaterial({ color: 0x2b1c15, roughness: 0.85, name: 'soilWet' }),
  strawYellow: new THREE.MeshStandardMaterial({
    color: 0xd9b35b,
    roughness: 0.9,
    name: 'strawYellow',
  }),
  sproutGreen: new THREE.MeshStandardMaterial({
    color: 0x7ec850,
    roughness: 0.75,
    name: 'sproutGreen',
  }),
  stemGreen: new THREE.MeshStandardMaterial({ color: 0x438927, roughness: 0.8, name: 'stemGreen' }),

  // Crops & Produce
  tomatoRed: new THREE.MeshStandardMaterial({
    color: 0xd62828,
    roughness: 0.35,
    name: 'tomatoRed',
  }),
  carrotOrange: new THREE.MeshStandardMaterial({
    color: 0xf77f00,
    roughness: 0.45,
    name: 'carrotOrange',
  }),
  wheatGold: new THREE.MeshStandardMaterial({
    color: 0xe0a93b,
    roughness: 0.82,
    name: 'wheatGold',
  }),
  pumpkinOrange: new THREE.MeshStandardMaterial({
    color: 0xe85d04,
    roughness: 0.5,
    name: 'pumpkinOrange',
  }),
  berryPurple: new THREE.MeshStandardMaterial({
    color: 0x6a040f,
    roughness: 0.38,
    name: 'berryPurple',
  }),

  // Farmer Attire & Tools
  dungareesBlue: new THREE.MeshStandardMaterial({
    color: 0x2a5298,
    roughness: 0.82,
    name: 'dungareesBlue',
  }),
  strawHatYellow: new THREE.MeshStandardMaterial({
    color: 0xdfb15b,
    roughness: 0.88,
    name: 'strawHatYellow',
  }),
  ironTool: new THREE.MeshStandardMaterial({
    color: 0x555b6e,
    roughness: 0.4,
    metalness: 0.7,
    name: 'ironTool',
  }),
} as const;

/**
 * @brief Type key representing all available shared material names.
 */
export type SharedMaterialKey = keyof typeof SHARED_MATERIALS;

/**
 * @brief Retrieves a shared material by its key identifier.
 * @param key The material identifier.
 * @return The corresponding THREE.MeshStandardMaterial instance.
 */
export function getSharedMaterial(key: SharedMaterialKey): THREE.MeshStandardMaterial {
  return SHARED_MATERIALS[key];
}

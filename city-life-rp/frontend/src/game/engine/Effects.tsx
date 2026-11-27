import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { useSettings } from '../../stores/settingsStore';

/**
 * Post-processing chain: render -> bloom (optional) -> tone mapping output.
 * Without bloom we render straight to the canvas: the composer's extra full-screen
 * passes were costing more than the bloom effect itself on integrated GPUs.
 */
export function Effects() {
  const { gl, scene, camera, size } = useThree();
  const bloom = useSettings((s) => s.bloom);
  const exposure = useSettings((s) => (s.preset === 'low' ? 0.95 : 1.02));

  const composer = useMemo(() => {
    const instance = new EffectComposer(gl);
    instance.addPass(new RenderPass(scene, camera));
    return instance;
  }, [gl, scene, camera]);

  const bloomPass = useMemo(() => {
    // Half-resolution bloom: visually identical under motion, a quarter of the pixels.
    const pass = new UnrealBloomPass(new THREE.Vector2(Math.max(1, size.width * 0.5), Math.max(1, size.height * 0.5)), 0.42, 0.62, 0.86);
    pass.enabled = bloom;
    composer.addPass(pass);
    composer.addPass(new OutputPass());
    return pass;
  }, [composer, size.width, size.height, bloom]);

  useEffect(() => {
    bloomPass.enabled = bloom;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
    gl.outputColorSpace = THREE.SRGBColorSpace;
  }, [bloomPass, bloom, gl, exposure]);

  useEffect(() => {
    composer.setSize(size.width, size.height);
  }, [composer, size.width, size.height]);

  useFrame(() => {
    if (bloom) composer.render();
    else gl.render(scene, camera);
  }, 1);

  return null;
}

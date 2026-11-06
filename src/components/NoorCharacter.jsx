import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import "../noor-character.css";

const states = new Set(["idle", "listening", "thinking", "speaking"]);
const descriptions = {
  idle: "ready to practice",
  listening: "listening",
  thinking: "preparing a reply",
  speaking: "speaking",
};
const clamp = (value) =>
  Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

// The rig accepts vendor-neutral normalized facial targets. RMS-driven jaw motion
// is a baseline only: it does not claim to identify or synchronize phonemes.
export function NoorCharacter({
  state = "idle",
  audioLevelRef,
  visemeRef,
  className = "",
}) {
  const hostRef = useRef(null),
    inputs = useRef({ state, audioLevelRef, visemeRef }),
    wakeRef = useRef(null);
  const [renderMode, setRenderMode] = useState("loading");
  const currentState = states.has(state) ? state : "idle";
  useEffect(() => {
    inputs.current = { state: currentState, audioLevelRef, visemeRef };
    wakeRef.current?.();
  }, [currentState, audioLevelRef, visemeRef]);
  useEffect(() => {
    const host = hostRef.current;
    let renderer,
      scene,
      environmentTarget,
      environmentScene,
      pmrem,
      shadowTexture,
      resizeObserver,
      intersectionObserver;
    let resourcesDisposed = false;
    let disposed = false,
      inView = true,
      frameId = 0,
      previousFrame = 0,
      nextBlink = 2.8,
      blinkAt = -10;
    const startedAt = performance.now();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = { x: 0, y: 0 };
    const geometries = new Set(),
      materials = new Set();
    const clean = [];
    function stopFrame() {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
    }
    function disposeResources() {
      if (resourcesDisposed) return;
      resourcesDisposed = true;
      stopFrame();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      for (const remove of clean) remove();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      shadowTexture?.dispose();
      pmrem?.dispose();
      environmentTarget?.dispose();
      environmentScene?.traverse((object) => {
        object.geometry?.dispose();
        if (object.material)
          (Array.isArray(object.material)
            ? object.material
            : [object.material]
          ).forEach((material) => material.dispose());
      });
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer?.domElement.remove();
    }
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.95;
      const canvas = renderer.domElement;
      canvas.className = "noor-character__canvas";
      canvas.setAttribute("aria-hidden", "true");
      host.appendChild(canvas);
      scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-2, 2, 2.2, -2.2, 0.1, 30);
      camera.position.set(0.08, 2.15, 7);
      camera.lookAt(0, 1.72, 0);
      environmentScene = new RoomEnvironment();
      pmrem = new THREE.PMREMGenerator(renderer);
      environmentTarget = pmrem.fromScene(environmentScene, 0.04);
      pmrem.dispose();
      pmrem = null;
      scene.environment = environmentTarget.texture;
      scene.environmentIntensity = 0.45;
      scene.add(new THREE.HemisphereLight(0xfff5e2, 0x859d78, 1.4));
      const key = new THREE.DirectionalLight(0xffeed5, 2.0);
      key.position.set(-3, 5, 4);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xe4efff, 0.8);
      fill.position.set(4, 2, 4);
      scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffdc9e, 1.8);
      rim.position.set(2, 4, -3);
      scene.add(rim);
      function material(color, extras = {}) {
        const value = new THREE.MeshPhysicalMaterial({
          color,
          roughness: 0.74,
          metalness: 0,
          sheen: 0.26,
          sheenRoughness: 0.8,
          ...extras,
        });
        materials.add(value);
        return value;
      }
      const cream = material(0xf6e7c9),
        ivory = material(0xfff1d9),
        featherCream = material(0xead9b7);
      const sage = material(0x879d72),
        sageLight = material(0xa9ba8f),
        sageDark = material(0x617b53);
      const gold = material(0xe4ad50, {
        roughness: 0.36,
        metalness: 0.12,
        clearcoat: 0.5,
      });
      const rose = material(0xe6aa8e, { roughness: 0.85 }),
        mouth = material(0x48251e, { roughness: 0.8 });
      const tongueMaterial = material(0xe4a299, { roughness: 0.55 });
      const sclera = material(0xfff8ed, { roughness: 0.2, clearcoat: 0.6 });
      const irisMaterial = material(0x89562c, {
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      });
      const pupilMaterial = material(0x17140f, {
        roughness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
      });
      const highlightMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        toneMapped: false,
      });
      materials.add(highlightMaterial);
      const sphere = new THREE.SphereGeometry(1, 32, 24),
        featherSphere = new THREE.SphereGeometry(1, 16, 12);
      geometries.add(sphere);
      geometries.add(featherSphere);
      function ellipsoid(parent, mat, position, scale, feather = false) {
        const mesh = new THREE.Mesh(feather ? featherSphere : sphere, mat);
        mesh.position.set(...position);
        mesh.scale.set(...scale);
        parent.add(mesh);
        return mesh;
      }
      const bird = new THREE.Group();
      bird.rotation.y = -0.12;
      scene.add(bird);
      const torso = new THREE.Group();
      bird.add(torso);
      ellipsoid(torso, sage, [0, 1.21, 0], [0.81, 1.01, 0.62]);
      ellipsoid(torso, cream, [0, 1.17, 0.36], [0.69, 0.86, 0.34]);
      // Small overlapping solids give the body and wings real feather depth.
      for (let row = 0; row < 5; row++) {
        const y = 0.58 + row * 0.22,
          width = row === 0 ? 0.28 : row === 4 ? 0.38 : 0.52;
        for (let column = -2; column <= 2; column++) {
          const x = (column * width) / 2;
          const feather = ellipsoid(
            torso,
            (row + column) % 3 === 0 ? featherCream : cream,
            [x, y, 0.66 - Math.abs(x) * 0.25],
            [0.135, 0.2, 0.042],
            true,
          );
          feather.rotation.z = -x * 0.25;
        }
      }
      for (const side of [-1, 1]) {
        for (let index = 0; index < 3; index++) {
          const tail = ellipsoid(
            bird,
            index % 2 ? sageDark : sage,
            [side * (0.18 + index * 0.1), 0.56, -0.48],
            [0.15, 0.46, 0.1],
            true,
          );
          tail.rotation.x = -0.55;
          tail.rotation.z = side * (0.2 + index * 0.15);
        }
        ellipsoid(bird, gold, [side * 0.3, 0.29, 0.1], [0.065, 0.2, 0.065]);
        ellipsoid(bird, gold, [side * 0.3, 0.1, 0.18], [0.2, 0.085, 0.21]);
        for (let toe = -1; toe <= 1; toe++) {
          const foot = ellipsoid(
            bird,
            gold,
            [side * 0.3 + toe * 0.105, 0.075, 0.36 - Math.abs(toe) * 0.035],
            [0.057, 0.055, 0.19],
          );
          foot.rotation.y = toe * 0.22;
        }
      }
      function wing(side) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.66, 1.75, 0.12);
        bird.add(pivot);
        const cover = ellipsoid(
          pivot,
          sage,
          [side * 0.045, -0.3, 0],
          [0.29, 0.59, 0.29],
        );
        cover.rotation.z = side * 0.12;
        for (let index = 0; index < 5; index++) {
          const feather = ellipsoid(
            pivot,
            index % 2 ? sage : sageDark,
            [
              side * (0.07 + index * 0.044),
              -0.4 - index * 0.055,
              0.19 - index * 0.025,
            ],
            [0.12, 0.41, 0.085],
            true,
          );
          feather.rotation.z = side * (0.12 + index * 0.055);
        }
        for (let row = 0; row < 3; row++)
          for (let column = 0; column < 2; column++) {
            const feather = ellipsoid(
              pivot,
              (row + column) % 2 ? sageLight : sage,
              [side * (column * 0.16 - 0.055), -0.05 - row * 0.17, 0.25],
              [0.13, 0.23, 0.095],
              true,
            );
            feather.rotation.z = side * 0.2;
          }
        return pivot;
      }
      const leftWing = wing(-1),
        rightWing = wing(1);
      const head = new THREE.Group();
      head.position.set(0, 2.13, 0.1);
      bird.add(head);
      ellipsoid(head, sage, [0, 0.16, 0], [0.95, 0.86, 0.73]);
      ellipsoid(head, ivory, [0, 0.12, 0.52], [0.82, 0.68, 0.29]);
      const cheeks = [];
      for (const side of [-1, 1]) {
        ellipsoid(head, ivory, [side * 0.43, -0.08, 0.65], [0.4, 0.35, 0.16]);
        cheeks.push(
          ellipsoid(
            head,
            rose,
            [side * 0.56, -0.13, 0.78],
            [0.2, 0.095, 0.035],
          ),
        );
      }
      const eyeGroups = [],
        pupils = [],
        brows = [];
      for (const side of [-1, 1]) {
        const eye = new THREE.Group();
        eye.position.set(side * 0.375, 0.27, 0.8);
        head.add(eye);
        eyeGroups.push(eye);
        ellipsoid(eye, sclera, [0, 0, 0], [0.29, 0.32, 0.15]);
        const gaze = new THREE.Group();
        gaze.position.set(-side * 0.014, -0.012, 0);
        eye.add(gaze);
        pupils.push(gaze);
        ellipsoid(gaze, irisMaterial, [0, 0, 0.145], [0.205, 0.245, 0.045]);
        ellipsoid(
          gaze,
          pupilMaterial,
          [0, 0.004, 0.182],
          [0.142, 0.187, 0.026],
        );
        ellipsoid(
          gaze,
          highlightMaterial,
          [-0.055, 0.082, 0.209],
          [0.051, 0.059, 0.013],
        );
        ellipsoid(
          gaze,
          highlightMaterial,
          [0.066, -0.075, 0.209],
          [0.021, 0.025, 0.009],
        );
        const brow = new THREE.Group();
        brow.position.set(side * 0.375, 0.64, 0.76);
        head.add(brow);
        brows.push(brow);
        const arc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.22, -0.02, 0),
          new THREE.Vector3(0, 0.055, 0.025),
          new THREE.Vector3(0.22, 0, 0),
        ]);
        const geometry = new THREE.TubeGeometry(arc, 14, 0.025, 6, false);
        geometries.add(geometry);
        brow.add(new THREE.Mesh(geometry, sageDark));
      }
      for (let index = 0; index < 3; index++) {
        const plume = ellipsoid(
          head,
          index === 1 ? sageLight : sage,
          [(index - 1) * 0.17, 0.81 + (index === 1 ? 0.1 : 0), 0.09],
          [0.12, 0.29, 0.12],
          true,
        );
        plume.rotation.z = (index - 1) * -0.45;
      }
      const crescentGeometry = new THREE.TorusGeometry(
        0.13,
        0.031,
        8,
        36,
        Math.PI * 1.55,
      );
      geometries.add(crescentGeometry);
      const crescent = new THREE.Mesh(crescentGeometry, gold);
      crescent.position.set(0, 0.63, 0.735);
      crescent.rotation.z = 0.18;
      head.add(crescent);
      function billGeometry(lower = false) {
        const vertices = [],
          indices = [],
          rows = 10,
          segments = 16;
        for (let row = 0; row <= rows; row++) {
          const t = row / rows,
            width = 0.18 * Math.pow(1 - t, 0.7) + 0.012,
            height = (lower ? 0.065 : 0.12) * (1 - t) + 0.008;
          for (let segment = 0; segment <= segments; segment++) {
            const angle = (segment / segments) * Math.PI;
            vertices.push(
              Math.cos(angle) * width,
              Math.sin(angle) * height * (lower ? -1 : 1),
              t * (lower ? 0.25 : 0.29),
            );
          }
        }
        for (let row = 0; row < rows; row++)
          for (let segment = 0; segment < segments; segment++) {
            const a = row * (segments + 1) + segment,
              b = a + segments + 1;
            indices.push(a, b, a + 1, a + 1, b, b + 1);
          }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(vertices, 3),
        );
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        geometries.add(geometry);
        return geometry;
      }
      const beakMaterial = material(0xe7ae4e, {
        roughness: 0.35,
        metalness: 0.08,
        clearcoat: 0.65,
        side: THREE.DoubleSide,
      });
      const upperBeak = new THREE.Mesh(billGeometry(), beakMaterial);
      upperBeak.position.set(0, -0.065, 0.83);
      head.add(upperBeak);
      const jaw = new THREE.Group();
      jaw.position.set(0, -0.078, 0.83);
      head.add(jaw);
      jaw.add(new THREE.Mesh(billGeometry(true), beakMaterial));
      ellipsoid(jaw, tongueMaterial, [0, -0.015, 0.11], [0.1, 0.016, 0.095]);
      const mouthInterior = ellipsoid(
        head,
        mouth,
        [0, -0.084, 0.91],
        [0.155, 0.015, 0.1],
      );
      const magic = new THREE.Group();
      bird.add(magic);
      const magicMaterial = material(0xe4bd68, {
        emissive: 0xcda35d,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.8,
      });
      const sparkGeometry = new THREE.OctahedronGeometry(0.047, 0);
      geometries.add(sparkGeometry);
      for (const [x, y, scale] of [
        [1.15, 2.9, 1],
        [-1.12, 3.06, 0.65],
      ]) {
        const spark = new THREE.Mesh(sparkGeometry, magicMaterial);
        spark.position.set(x, y, 0.1);
        spark.scale.setScalar(scale);
        magic.add(spark);
      }
      const shadowCanvas = document.createElement("canvas");
      shadowCanvas.width = 64;
      shadowCanvas.height = 64;
      const shadowContext = shadowCanvas.getContext("2d");
      const gradient = shadowContext.createRadialGradient(
        32,
        32,
        2,
        32,
        32,
        31,
      );
      gradient.addColorStop(0, "rgba(65,77,44,0.23)");
      gradient.addColorStop(1, "rgba(65,77,44,0)");
      shadowContext.fillStyle = gradient;
      shadowContext.fillRect(0, 0, 64, 64);
      shadowTexture = new THREE.CanvasTexture(shadowCanvas);
      const shadowMaterial = new THREE.MeshBasicMaterial({
        map: shadowTexture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      materials.add(shadowMaterial);
      const shadowGeometry = new THREE.PlaneGeometry(2.15, 1.2);
      geometries.add(shadowGeometry);
      const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 0.005, 0.12);
      scene.add(shadow);
      let mouthOpen = 0;
      function allowed() {
        return !disposed && !document.hidden && inView;
      }
      function schedule() {
        if (allowed() && !frameId) frameId = requestAnimationFrame(frame);
      }
      function pose(current, target, speed, delta) {
        return motion.matches
          ? target
          : THREE.MathUtils.damp(current, target, speed, delta);
      }
      function frame(now) {
        frameId = 0;
        if (!allowed()) return;
        if (now - previousFrame < 1000 / 30) {
          schedule();
          return;
        }
        const delta = Math.min((now - (previousFrame || now - 33)) / 1000, 0.1);
        previousFrame = now;
        const t = (now - startedAt) / 1000,
          input = inputs.current,
          speaking = input.state === "speaking",
          listening = input.state === "listening",
          thinking = input.state === "thinking",
          reduced = motion.matches;
        const facial = speaking ? input.visemeRef?.current : null;
        const hasViseme = Number.isFinite(facial?.jawOpen);
        const hasAmplitude = Number.isFinite(input.audioLevelRef?.current);
        const targetMouth = speaking
          ? hasViseme
            ? clamp(facial.jawOpen)
            : hasAmplitude
              ? clamp(input.audioLevelRef.current)
              : 0.22 + Math.max(0, Math.sin(t * 13)) * 0.4
          : 0;
        mouthOpen = !speaking
          ? 0
          : THREE.MathUtils.damp(
              mouthOpen,
              targetMouth,
              targetMouth > mouthOpen ? 22 : 15,
              delta,
            );
        jaw.rotation.x = mouthOpen * 0.8;
        mouthInterior.scale.y = 0.015 + mouthOpen * 0.13;
        upperBeak.scale.x =
          1 +
          clamp(facial?.mouthSmile) * 0.1 -
          clamp(facial?.mouthFunnel) * 0.16;
        upperBeak.scale.z = 1 + clamp(facial?.mouthPucker) * 0.18;
        jaw.scale.x = upperBeak.scale.x;
        jaw.scale.z = upperBeak.scale.z;
        const breathe = reduced ? 0 : Math.sin(t * 2.15) * 0.009;
        torso.scale.y = 1 + breathe;
        torso.scale.x = 1 - breathe * 0.32;
        head.position.y = 2.13 + breathe * 0.3;
        head.rotation.z = pose(
          head.rotation.z,
          listening
            ? -0.13
            : thinking
              ? 0.11
              : reduced
                ? 0
                : Math.sin(t * 0.72) * 0.028,
          5,
          delta,
        );
        head.rotation.y = pose(
          head.rotation.y,
          pointer.x * 0.14 +
            (thinking
              ? -0.08
              : speaking && !reduced
                ? Math.sin(t * 1.5) * 0.045
                : 0),
          5,
          delta,
        );
        head.rotation.x = pose(
          head.rotation.x,
          listening ? 0.025 : thinking ? -0.05 : pointer.y * -0.035,
          5,
          delta,
        );
        leftWing.rotation.z = pose(
          leftWing.rotation.z,
          listening ? -2.55 : -0.07 - breathe * 2,
          4,
          delta,
        );
        rightWing.rotation.z = pose(
          rightWing.rotation.z,
          thinking
            ? -2.4
            : speaking
              ? 0.4 + (reduced ? 0 : Math.sin(t * 2.7) * 0.08)
              : 0.07 + breathe * 2,
          4,
          delta,
        );
        rightWing.rotation.y = pose(
          rightWing.rotation.y,
          thinking ? -0.55 : 0,
          4,
          delta,
        );
        if (!reduced && t >= nextBlink) {
          blinkAt = t;
          nextBlink = t + 3.5 + Math.random() * 3;
        }
        const blinkPhase = (t - blinkAt) / 0.17;
        const blink =
          !reduced && blinkPhase >= 0 && blinkPhase <= 1
            ? 1 - Math.sin(blinkPhase * Math.PI) * 0.94
            : 1;
        eyeGroups.forEach((eye) => {
          eye.scale.y = blink;
        });
        pupils.forEach((gaze, index) => {
          gaze.position.x = (index === 0 ? 0.014 : -0.014) + pointer.x * 0.03;
          gaze.position.y = -0.012 + (thinking ? 0.055 : pointer.y * 0.028);
        });
        brows.forEach((brow, index) => {
          brow.rotation.z = thinking ? (index === 0 ? -0.1 : 0.07) : 0;
          brow.position.y = 0.64 + (listening ? 0.025 : 0);
        });
        cheeks.forEach((cheek) => {
          cheek.scale.y = 0.095 + clamp(facial?.mouthSmile) * 0.015;
        });
        magic.visible = thinking;
        magic.children.forEach((spark, index) => {
          if (!reduced) {
            spark.rotation.y = t * 0.65;
            spark.rotation.z = t * 0.3;
            spark.position.y =
              (index === 0 ? 2.9 : 3.06) + Math.sin(t * 2 + index) * 0.04;
          }
        });
        canvas.dataset.sync = hasViseme
          ? "viseme-targets"
          : hasAmplitude
            ? "audio-amplitude"
            : "state-animation";
        renderer.render(scene, camera);
        if (!reduced || speaking) schedule();
      }
      function resize() {
        if (disposed) return;
        const { width, height } = host.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        const halfHeight = 2.18;
        camera.left = (-halfHeight * width) / height;
        camera.right = (halfHeight * width) / height;
        camera.top = halfHeight;
        camera.bottom = -halfHeight;
        camera.updateProjectionMatrix();
        schedule();
      }
      function visibility() {
        if (allowed()) {
          previousFrame = 0;
          schedule();
        } else stopFrame();
      }
      function move(event) {
        const rect = host.getBoundingClientRect();
        pointer.x = Math.max(
          -1,
          Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1),
        );
        pointer.y = -Math.max(
          -1,
          Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1),
        );
        schedule();
      }
      function leave() {
        pointer.x = 0;
        pointer.y = 0;
        schedule();
      }
      function contextLost(event) {
        event.preventDefault();
        if (disposed) return;
        disposed = true;
        wakeRef.current = null;
        disposeResources();
        setRenderMode("illustration");
      }
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerleave", leave);
      canvas.addEventListener("webglcontextlost", contextLost);
      document.addEventListener("visibilitychange", visibility);
      motion.addEventListener("change", visibility);
      clean.push(
        () => host.removeEventListener("pointermove", move),
        () => host.removeEventListener("pointerleave", leave),
        () => canvas.removeEventListener("webglcontextlost", contextLost),
        () => document.removeEventListener("visibilitychange", visibility),
        () => motion.removeEventListener("change", visibility),
      );
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
      if (typeof IntersectionObserver !== "undefined") {
        intersectionObserver = new IntersectionObserver(
          ([entry]) => {
            inView = entry.isIntersecting;
            visibility();
          },
          { threshold: 0 },
        );
        intersectionObserver.observe(host);
      }
      wakeRef.current = schedule;
      resize();
      setRenderMode("webgl");
    } catch {
      disposeResources();
      if (!disposed) setRenderMode("illustration");
    }
    return () => {
      disposed = true;
      wakeRef.current = null;
      disposeResources();
    };
  }, []);
  return (
    <div
      ref={hostRef}
      className={`noor-character ${className}`}
      data-state={currentState}
      data-renderer={renderMode}
      role="img"
      aria-label={`Noor, your ${renderMode === "illustration" ? "illustrated " : ""}Arabic companion, ${descriptions[currentState]}`}
    >
      <span className="noor-character__fallback" aria-hidden="true" />
      {renderMode === "illustration" && (
        <span className="noor-character__fallback-note" aria-hidden="true">
          3D unavailable · illustrated Noor
        </span>
      )}
    </div>
  );
}
export default NoorCharacter;

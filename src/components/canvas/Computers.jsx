import React, { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Preload, useGLTF } from "@react-three/drei";
import { VideoTexture } from "three";
import CanvasLoader from "../Loader";
import { useTouchLayout } from "./useTouchLayout.js";

const Computers = ({ isMobile }) => {
  const computer = useGLTF("/laptop_holoscreen/scene.gltf");
  const [videoTexture, setVideoTexture] = useState(null);

  useEffect(() => {
    const video = document.createElement("video");
    video.loop = true;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.src = "/assets/PERNappDemoBackend.mp4";

    const texture = new VideoTexture(video);
    let active = true;
    video
      .play()
      .then(() => {
        if (active) setVideoTexture(texture);
      })
      .catch(() => {
        // Autoplay may be blocked; keep rendering the underlying laptop.
      });

    return () => {
      active = false;
      texture.dispose();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, []);

  return (
    <mesh>
      <hemisphereLight intensity={2} groundColor="black" />
      <pointLight intensity={50} />
      <spotLight
        position={[-20, 50, 10]}
        angle={0.12}
        penumbra={1}
        intensity={1}
        castShadow
        shadow-mapSize={1024}
      />
      <primitive
        object={computer.scene}
        scale={isMobile ? 7 : 15}
        position={isMobile ? [0, -2.25, 0] : [0, -2.25, -1.5]}
        rotation={[0.5, 0, 0]}
      >
        {videoTexture && (
          <mesh
            name="Schermo"
            position={[0, 0.14, -0.112]}
            rotation={[-0.23, 0, 0]}
          >
            <planeGeometry args={[0.35, 0.21, 1]} />
            <meshStandardMaterial map={videoTexture} transparent />
          </mesh>
        )}
      </primitive>
    </mesh>
  );
};

const ComputersCanvas = () => {
  const [isMobile, setIsMobile] = useState(false);
  const touchLayout = useTouchLayout();

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 500px)");
    const updateLayout = () => setIsMobile(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener("change", updateLayout);
    return () => mediaQuery.removeEventListener("change", updateLayout);
  }, []);

  return (
    <Canvas
      frameloop="demand"
      shadows={!touchLayout}
      dpr={touchLayout ? 1 : [1, 2]}
      camera={{ position: [20, 3, 5], fov: 25 }}
      gl={{ preserveDrawingBuffer: !touchLayout }}
      style={touchLayout ? { pointerEvents: "none" } : undefined}
    >
      <Suspense fallback={<CanvasLoader />}>
        <OrbitControls
          autoRotate
          autoRotateSpeed={0.5}
          enableZoom={false}
          enableRotate={!touchLayout}
          enablePan={!touchLayout}
          maxPolarAngle={Math.PI / 2}
          minPolarAngle={Math.PI / 2}
        />
        <Computers isMobile={isMobile} />
      </Suspense>
      {!touchLayout && <Preload all />}
    </Canvas>
  );
};

export default ComputersCanvas;

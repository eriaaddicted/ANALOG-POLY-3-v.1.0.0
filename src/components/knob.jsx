import React, { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export default function Knob3D({ min, max, value, onChange, position, ...props }) {
  const knobRef = useRef();
  const [isDragging, setIsDragging] = useState(false);
  const startY = useRef(0);
  const startVal = useRef(0);

  const steps = 9; // Дискретные шаги
  const minA = -Math.PI * 0.68;
  const maxA = Math.PI * 0.68;
  const targetRot = minA + ((value - min) / (max - min)) * (maxA - minA);

  useFrame(() => {
    if (knobRef.current) {
      knobRef.current.rotation.z = THREE.MathUtils.lerp(knobRef.current.rotation.z, targetRot, 0.2);
    }
  });

  return (
    <group 
      position={position} 
      onPointerDown={(e) => {
        e.stopPropagation();
        e.target.setPointerCapture(e.pointerId);
        setIsDragging(true);
        startY.current = e.clientY;
        startVal.current = value;
      }} 
      onPointerMove={(e) => {
        if (!isDragging) return;
        e.stopPropagation();
        const delta = startY.current - e.clientY;
        let newValue = startVal.current + (delta / 250) * (max - min);
        
        const stepSize = (max - min) / steps;
        newValue = Math.round(newValue / stepSize) * stepSize;
        
        onChange(Math.max(min, Math.min(max, newValue)));
      }} 
      onPointerUp={(e) => {
        setIsDragging(false);
        e.target.releasePointerCapture(e.pointerId);
      }}
    >
      {/* Дефолтный цилиндрический кноб с указателем */}
      <group ref={knobRef}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.02, 6]} />
          <meshStandardMaterial color="#7e8388" roughness={0.5} metalness={0.2} />
        </mesh>
        {/* Зеленая линия-маркер на кнобе */}
        <mesh position={[0, 0.038, 0.021]}>
          <boxGeometry args={[0.01, 0.03, 0.002]} />
          <meshBasicMaterial color="#a3d2d8" />
        </mesh>
      </group>
    </group>
  );
}
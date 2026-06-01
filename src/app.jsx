import React, { useState, useRef, useEffect, useCallback, Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Center } from '@react-three/drei';
import Knob3D from './components/knob';
import './index.css';

const TickMarks = ({ position }) => (
  <group position={position}>
    {Array.from({ length: 11 }).map((_, i) => {
      const angle = Math.PI * 1.1 + -(i * Math.PI * 1.3) / 10;
      
      return (
        <mesh key={i} position={[Math.cos(angle) * 0.08, Math.sin(angle) * 0.08, 0.01]}>
          <boxGeometry args={[0.008, 0.01, 0]} />
          <meshBasicMaterial color="#979797" />
        </mesh>
      );
    })}
  </group>
);

export default function App() {
  // Настройки дефолтных значений кнобов из твоего шаблона
  const [freq, setFreq] = useState(110);
  const [lfoSpeed, setLfoSpeed] = useState(5);
  const [eqLow, setEqLow] = useState(0);
  const [eqHigh, setEqHigh] = useState(0);
  
  const [osc1Type, setOsc1Type] = useState('sine');
  const [osc2Type, setOsc2Type] = useState('triangle');
  const [osc3Type, setOsc3Type] = useState('square');
  
  // НОВЫЕ СОСТОЯНИЯ: Тумблеры питания для каждого осциллятора отдельно
  const [osc1Active, setOsc1Active] = useState(true);
  const [osc2Active, setOsc2Active] = useState(true);
  const [osc3Active, setOsc3Active] = useState(true);
  
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const audioCtx = useRef(null);
  const mainGain = useRef(null);
  
  // Персональные узлы громкости для мьюта каждого OSC
  const osc1Gain = useRef(null);
  const osc2Gain = useRef(null);
  const osc3Gain = useRef(null);
  
  const osc1 = useRef(null);
  const osc2 = useRef(null);
  const osc3 = useRef(null);
  const lowShelf = useRef(null);
  const highShelf = useRef(null);
  const analyser = useRef(null);
  const canvasRef = useRef(null);
  const mediaRecorder = useRef(null);
  const recordedChunks = useRef([]);

  const initAudio = useCallback(() => {
    if (audioCtx.current) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.current = ctx;

    lowShelf.current = ctx.createBiquadFilter();
    lowShelf.current.type = 'lowshelf';
    lowShelf.current.frequency.value = 200;

    highShelf.current = ctx.createBiquadFilter();
    highShelf.current.type = 'highshelf';
    highShelf.current.frequency.value = 2000;

    mainGain.current = ctx.createGain();
    mainGain.current.gain.setValueAtTime(0, ctx.currentTime);

    // Инициализируем раздельные Gain-узлы
    osc1Gain.current = ctx.createGain();
    osc2Gain.current = ctx.createGain();
    osc3Gain.current = ctx.createGain();

    analyser.current = ctx.createAnalyser();
    analyser.current.fftSize = 512;

    osc1.current = ctx.createOscillator();
    osc2.current = ctx.createOscillator();
    osc3.current = ctx.createOscillator();

    // Маршрутизация: OSC -> Свой Gain -> Эквалайзер
    osc1.current.connect(osc1Gain.current);
    osc2.current.connect(osc2Gain.current);
    osc3.current.connect(osc3Gain.current);
    
    osc1Gain.current.connect(lowShelf.current);
    osc2Gain.current.connect(lowShelf.current);
    osc3Gain.current.connect(lowShelf.current);
    
    lowShelf.current.connect(highShelf.current);
    highShelf.current.connect(mainGain.current);
    mainGain.current.connect(analyser.current);
    analyser.current.connect(ctx.destination);

    osc1.current.start();
    osc2.current.start();
    osc3.current.start();

    drawOscilloscope();
  }, []);

  const toggleRecord = useCallback(async () => {
    if (!audioCtx.current) initAudio();
    const ctx = audioCtx.current;
    if (ctx.state === 'suspended') await ctx.resume();

    if (!isRecording) {
      const dest = ctx.createMediaStreamDestination();
      mainGain.current.connect(dest);

      mediaRecorder.current = new MediaRecorder(dest.stream);
      recordedChunks.current = [];

      mediaRecorder.current.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunks.current.push(e.data);
      };

      mediaRecorder.current.onstop = () => {
        const blob = new Blob(recordedChunks.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `synth-recording-${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      };

      mediaRecorder.current.start();
      setIsRecording(true);
    } else {
      mediaRecorder.current.stop();
      setIsRecording(false);
    }
  }, [isRecording, initAudio]);

  const togglePlay = useCallback(() => {
    if (!audioCtx.current) initAudio();
    const ctx = audioCtx.current;
    if (ctx.state === 'suspended') ctx.resume();

    setIsPlaying(prev => {
      const next = !prev;
      mainGain.current.gain.setTargetAtTime(next ? 0.2 : 0, ctx.currentTime, 0.05);
      return next;
    });
  }, [initAudio]);

  useEffect(() => {
    const handleKey = (e) => { if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) togglePlay(); } };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [togglePlay]);

  useEffect(() => {
    if (osc1.current) osc1.current.type = osc1Type;
    if (osc2.current) osc2.current.type = osc2Type;
    if (osc3.current) osc3.current.type = osc3Type;
  }, [osc1Type, osc2Type, osc3Type]);

  // Эффект плавного включения/выключения громкости конкретного осциллятора
  useEffect(() => {
    if (!audioCtx.current) return;
    const time = audioCtx.current.currentTime;
    osc1Gain.current.gain.setTargetAtTime(osc1Active ? 1.0 : 0, time, 0.01);
    osc2Gain.current.gain.setTargetAtTime(osc2Active ? 1.0 : 0, time, 0.01);
    osc3Gain.current.gain.setTargetAtTime(osc3Active ? 1.0 : 0, time, 0.01);
  }, [osc1Active, osc2Active, osc3Active]);

  useEffect(() => {
    if (!audioCtx.current) return;
    const time = audioCtx.current.currentTime;
    lowShelf.current.gain.setTargetAtTime(eqLow, time, 0.01);
    highShelf.current.gain.setTargetAtTime(eqHigh, time, 0.01);
    osc1.current.frequency.setTargetAtTime(freq, time, 0.01);
    osc2.current.frequency.setTargetAtTime(freq * 1.005, time, 0.01);
    osc3.current.frequency.setTargetAtTime(freq * 0.995, time, 0.01);
  }, [freq, lfoSpeed, eqLow, eqHigh]);

  const drawOscilloscope = () => {
    if (!analyser.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const bufferLength = analyser.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const draw = () => {
      requestAnimationFrame(draw);
      analyser.current.getByteTimeDomainData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#93adc2';
      ctx.beginPath();
      const sliceWidth = canvas.width / bufferLength;
      for (let i = 0; i < bufferLength; i++) {
        const y = (dataArray[i] / 128.0) * (canvas.height / 2);
        i === 0 ? ctx.moveTo(0, y) : ctx.lineTo(i * sliceWidth, y);
      }
      ctx.stroke();
    };
    draw();
  };

  return (
    <div className="vst-screen">
      <button className={`rec-btn ${isRecording ? 'active' : ''}`} onClick={toggleRecord}>
        {isRecording ? 'STOP REC' : 'REC'}
      </button>

      <div className="vst-interface">
        <div className="header">
          <h1>ANALOG POLY-3</h1>
        </div>

        {/* Размеры холста увеличены для большего отображения волны */}
        <div className="display-frame">
          <canvas ref={canvasRef} width="580" height="140" />
        </div>

        <div className="osc-selectors">
          {[1, 2, 3].map((num) => {
            const types = ['sine', 'triangle', 'square'];
            const current = num === 1 ? osc1Type : num === 2 ? osc2Type : osc3Type;
            const setter = num === 1 ? setOsc1Type : num === 2 ? setOsc2Type : setOsc3Type;
            
            const isActive = num === 1 ? osc1Active : num === 2 ? osc2Active : osc3Active;
            const toggleActive = num === 1 ? setOsc1Active : num === 2 ? setOsc2Active : setOsc3Active;

            return (
              <div key={num} className={`osc-box ${!isActive ? 'disabled' : ''}`}>
                <div className="osc-header">
                  <span>OSC {num}</span>
                  {/* Кнопка-тумблер питания для каждого осциллятора */}
                  <button 
                    className={`power-toggle ${isActive ? 'on' : 'off'}`}
                    onClick={() => toggleActive(!isActive)}
                  >
                    {isActive ? 'ON' : 'OFF'}
                  </button>
                </div>
                
                <div className="wave-switch">
                  {types.map((type) => (
                    <button 
                      key={type}
                      className={current === type ? 'active' : ''}
                      disabled={!isActive}
                      onClick={() => setter(type)}
                    >
                      {type.charAt(0).toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="canvas-container">
        <Canvas camera={{ position: [0, -0.1, 1.2], fov: 45 }}>
          <ambientLight intensity={0.7} />
          <directionalLight position={[1, 3, 2]} intensity={1.0} />
          <Suspense fallback={null}>
            <group>
              {/* Твои исходные координаты позиционирования */}
              <TickMarks position={[-0.4, -0.05, 0.01]} />
              <Knob3D modelPath="/models/knob.glb" position={[-0.4, -0.05, 0.01]} min={50} max={440} value={freq} onChange={setFreq} />
              
              <TickMarks position={[-0.135, -0.05, 0.01]} />
              <Knob3D modelPath="/models/knob.glb" position={[-0.135, -0.05, 0.01]} min={0} max={20} value={lfoSpeed} onChange={setLfoSpeed} />
              
              <TickMarks position={[0.135, -0.05, 0.01]} />
              <Knob3D modelPath="/models/knob.glb" position={[0.135, -0.05, 0.01]} min={-15} max={15} value={eqLow} onChange={setEqLow} />
              
              <TickMarks position={[0.4, -0.05, 0.01]} />
              <Knob3D modelPath="/models/knob.glb" position={[0.4, -0.05, 0.01]} min={-15} max={15} value={eqHigh} onChange={setEqHigh} />
            </group>
          </Suspense>
        </Canvas>
      </div>
    </div>
  );
}
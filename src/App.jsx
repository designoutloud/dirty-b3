import React, { useState, useEffect, useRef } from 'react';
import * as Tone from 'tone';

export default function App() {
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false); 
  const [tempo, setTempo] = useState(115);
  const [currentKey, setCurrentKey] = useState('G');
  const [currentChordName, setCurrentChordName] = useState('G13');
  const [barCount, setBarCount] = useState(1);

  const canvasRef = useRef(null);
  const analyzerRef = useRef(null);
  const requestRef = useRef();
  const synths = useRef({});
  const particles = useRef([]);
  const colorHue = useRef(0);

  const progressions = {
    G: {
      I: { name: 'G13', notes: ["G2", "B3", "F3", "E4"] },
      IV: { name: 'C9', notes: ["C2", "E3", "Bb3", "D4"] },
      ii: { name: 'Am9', notes: ["A2", "C3", "G3", "B3"] },
      V: { name: 'D7alt', notes: ["D2", "Gb3", "C4", "Eb4"] }
    },
    Bb: {
      I: { name: 'Bb13', notes: ["Bb1", "D3", "Ab3", "G4"] },
      IV: { name: 'Eb9', notes: ["Eb2", "G3", "Db4", "F4"] },
      ii: { name: 'Cm9', notes: ["C2", "Eb3", "Bb3", "D4"] },
      V: { name: 'F7alt', notes: ["F2", "A3", "Eb4", "Gb4"] }
    },
    F: {
      I: { name: 'F13', notes: ["F2", "A3", "Eb3", "D4"] },
      IV: { name: 'Bb9', notes: ["Bb1", "D3", "Ab3", "C4"] },
      ii: { name: 'Gm9', notes: ["G2", "Bb2", "F3", "A3"] },
      V: { name: 'C7alt', notes: ["C2", "E3", "Bb3", "Db4"] }
    }
  };

  useEffect(() => {
    // 1. Audio Setup
    const reverb = new Tone.Reverb({ decay: 3, wet: 0.3 }).toDestination();
    const leslie = new Tone.Vibrato({ frequency: 6, depth: 0.4 }).connect(reverb);
    const drive = new Tone.Distortion(0.3).connect(leslie);

    synths.current.b3 = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fatcustom", partials: [1, 0.9, 0.7, 0.5, 0.3, 0.1], spread: 30, count: 3 },
      envelope: { attack: 0.05, decay: 0.2, sustain: 0.4, release: 1 }
    }).connect(drive);

    synths.current.bass = new Tone.MonoSynth({
      oscillator: { type: "triangle" },
      envelope: { attack: 0.02, decay: 0.2, sustain: 0.4, release: 0.2 },
      filterEnvelope: { attack: 0.02, baseFrequency: 60, octaves: 2.5 }
    }).toDestination();
    
    synths.current.drums = new Tone.Sampler({
      urls: { C1: "kick.mp3", D1: "snare.mp3", E1: "hihat.mp3" },
      baseUrl: "https://tonejs.github.io/audio/drum-samples/CR78/"
    }).toDestination();

    analyzerRef.current = new Tone.Analyser("fft", 64);
    Tone.getDestination().connect(analyzerRef.current);

    // Initialize Particles
    particles.current = Array.from({ length: 35 }, () => ({
      x: Math.random() * 800,
      y: Math.random() * 400,
      vx: (Math.random() - 0.5) * 1.5,
      vy: (Math.random() - 0.5) * 1.5,
      size: Math.random() * 25 + 15,
      offset: Math.random() * 100
    }));

    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  }, []);

  const get16BarChord = (bar, key) => progressions[key][(bar >= 9 && bar <= 10) ? 'IV' : (bar === 13) ? 'ii' : (bar === 14) ? 'V' : 'I'];

  const startMusic = async () => {
    await Tone.start();
    Tone.Transport.cancel();
    Tone.Transport.bpm.value = tempo;
    Tone.Transport.swing = 0.65;
    
    new Tone.Loop((time) => {
      const ticks = Tone.Transport.getTicksAtTime(time);
      const bar = (Math.floor(ticks / 768) % 16) + 1;
      const step = Math.floor(ticks / 48) % 16;
      const chord = get16BarChord(bar, currentKey);

      if (step === 0) {
        setBarCount(bar);
        setCurrentChordName(chord.name);
      }

      // KICK & LOOSE SNARE
      if (step === 0 || step === 10) synths.current.drums.triggerAttack("C1", time, 1.2);
      
      if (step === 4 || step === 12) {
        const lazy = Math.random() * 0.025; // Loose feel
        synths.current.drums.triggerAttack("D1", time + lazy, 0.9 + Math.random() * 0.2);
      } else if ([3, 7, 11, 15].includes(step) && Math.random() > 0.4) {
        synths.current.drums.triggerAttack("D1", time, 0.15); // Ghost notes
      }

      if (step % 2 !== 0) synths.current.drums.triggerAttack("E1", time, 0.5);

      // B3 & BASS
      if (step === 0) {
        synths.current.bass.triggerAttackRelease(chord.notes[0].replace(/[23]/, '1'), "8n", time, 1);
        synths.current.b3.triggerAttackRelease(chord.notes, "16n", time, 0.8);
      }
      if ([6, 14].includes(step) && Math.random() > 0.5) {
        synths.current.b3.triggerAttackRelease(chord.notes.slice(1), "32n", time, 0.4);
      }
    }, "16n").start(0);

    Tone.Transport.start();
    setIsPlaying(true);
    isPlayingRef.current = true;
  };

  const stopMusic = () => {
    Tone.Transport.stop();
    setIsPlaying(false);
    isPlayingRef.current = false;
  };

  const animate = () => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const fftData = analyzerRef.current ? analyzerRef.current.getValue() : new Float32Array(64).fill(-100);
    
    // 1. Reset composite and clear with trail
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(10, 10, 15, 0.15)'; // Trail darkness
    ctx.fillRect(0, 0, 800, 400);

    // 2. Cycle hue slower
    colorHue.current = (colorHue.current + 0.3) % 360;

    // 3. Draw Fluid Glows
    ctx.globalCompositeOperation = 'lighter'; // Additive but controlled

    particles.current.forEach((p, i) => {
      const rawFreq = fftData[i % 64];
      const amp = isPlayingRef.current ? Math.max(0, (rawFreq + 100) / 80) : 0.05;

      // Smooth Physics
      p.x += p.vx * (0.5 + amp * 3);
      p.y += p.vy * (0.5 + amp * 3);

      if (p.x < 0 || p.x > 800) p.vx *= -1;
      if (p.y < 0 || p.y > 400) p.vy *= -1;

      // Glow Math
      const size = p.size * (1 + amp * 2.5);
      const hue = (colorHue.current + (i * 12)) % 360;

      // Draw Gradient
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size);
      grad.addColorStop(0, `hsla(${hue}, 80%, 60%, ${0.2 * amp})`);
      grad.addColorStop(0.5, `hsla(${hue}, 70%, 40%, ${0.05 * amp})`);
      grad.addColorStop(1, `hsla(${hue}, 50%, 20%, 0)`);

      ctx.beginPath();
      ctx.fillStyle = grad;
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    });

    requestRef.current = requestAnimationFrame(animate);
  };

  return (
    <div className="flex flex-col items-center min-h-screen bg-stone-950 text-white font-sans overflow-y-auto">
      <div className="flex-grow min-h-[40px]"></div>

      <div className="w-full max-w-4xl px-6 flex flex-col">
        <div className="flex justify-between w-full mb-6 items-center">
          <div>
            <h1 className="text-4xl font-black text-amber-600 italic tracking-tighter uppercase leading-none">Dirty B3</h1>
            <p className="text-[10px] tracking-[0.6em] text-stone-600 uppercase font-black mt-1">16-Bar / 64-Beat Pocket</p>
          </div>
          <div className="flex flex-col items-end">
             <div className="text-4xl font-mono text-amber-500 font-black tracking-tighter bg-stone-900 px-4 py-1 rounded-xl border border-stone-800 min-w-[140px] text-center shadow-xl">
                {currentChordName}
             </div>
             <div className="text-[10px] text-stone-500 mt-2 font-bold uppercase tracking-[0.2em]">
                Bar <span className="text-amber-600 font-black">{barCount}</span> / 16
             </div>
          </div>
        </div>
        
        <div className="relative w-full aspect-video max-h-[45vh] mb-8">
          <canvas ref={canvasRef} width={800} height={400} className="w-full h-full rounded-[40px] border-4 border-stone-900 bg-black shadow-2xl" />
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 w-full bg-stone-900/90 p-8 rounded-[40px] border border-stone-800 shadow-2xl mb-12">
          
          <button 
            onClick={isPlaying ? stopMusic : startMusic} 
            className={`py-5 rounded-2xl font-black text-2xl transition-all shadow-xl active:scale-95 ${isPlaying ? 'bg-rose-900' : 'bg-amber-700 hover:bg-amber-600 shadow-[0_6px_0_rgb(120,53,15)]'}`}
          >
            {isPlaying ? 'END SESSION' : 'HIT THE ONE'}
          </button>

          <div className="flex flex-col justify-center space-y-6 px-2">
            <div>
                <label className="text-[10px] font-black text-amber-600 uppercase mb-2 block text-center tracking-widest">Speed: {tempo} BPM</label>
                <input 
                    type="range" min="80" max="160" value={tempo} 
                    onChange={(e) => {setTempo(e.target.value); Tone.Transport.bpm.value = e.target.value;}} 
                    className="w-full h-2 bg-black rounded-lg appearance-none cursor-pointer accent-amber-600" 
                />
            </div>
            
            <div className="flex bg-black p-1 rounded-xl border border-stone-800">
                {['G', 'Bb', 'F'].map(key => (
                    <button 
                        key={key}
                        onClick={() => setCurrentKey(key)}
                        className={`flex-1 py-2 rounded-lg font-black text-xs transition-all ${currentKey === key ? 'bg-amber-600 text-black' : 'text-stone-500 hover:text-white'}`}
                    >
                        {key}
                    </button>
                ))}
            </div>
          </div>

          <div className="flex flex-col justify-center text-right border-l border-stone-800 pl-8">
            <p className="text-[10px] font-black text-amber-600 mb-1 tracking-[0.2em]">● PLASMA SYNC ACTIVE</p>
            <p className="text-[10px] font-black text-stone-500 mb-4 tracking-[0.1em] uppercase leading-tight">Leslie Rotary: 6Hz<br/>Snare: Loose Backbeat</p>
            <p className="text-xs font-mono text-stone-400 italic bg-stone-950 p-2 rounded-lg border border-stone-800 uppercase tracking-tighter">Swing: 65%</p>
          </div>
        </div>
      </div>
    </div>
  );
}
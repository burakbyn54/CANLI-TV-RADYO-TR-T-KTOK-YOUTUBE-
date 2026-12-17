import React, { useEffect, useState } from 'react';
import { Radio, Tv, Youtube } from 'lucide-react';
import { TikTokIcon } from './TikTokIcon';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, 1750);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 2050);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    setFading(true);
    window.setTimeout(onComplete, 200);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Uygulama tanıtım ekranı"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] bg-[#07090e] text-white flex flex-col justify-between px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none cursor-pointer transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Studio Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center"
      >
        <div className="w-[36rem] h-[36rem] rounded-full bg-rose-600/[0.16] blur-[120px]" />
      </div>

      {/* Top Bar with subtle Skip */}
      <div className="relative z-10 flex items-center justify-between">
        <span className="text-xs font-extrabold tracking-widest text-stone-400">
          TV&amp;RADYO TR
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSkip();
          }}
          className="min-h-[44px] px-4 rounded-xl text-xs font-semibold text-stone-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
        >
          Geç
        </button>
      </div>

      {/* Center Broadcast Hero Intro */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-2xl mx-auto gap-6 animate-[fadeInUp_0.45s_cubic-bezier(0.16,1,0.3,1)_both]">
        <div className="flex items-center justify-center gap-4 text-rose-500">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-rose-400 shadow-lg">
            <Radio className="w-6 h-6" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-white shadow-lg">
            <Tv className="w-6 h-6" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-red-500 shadow-lg">
            <Youtube className="w-6 h-6" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-stone-100 shadow-lg">
            <TikTokIcon className="w-5 h-5" />
          </div>
        </div>

        <div className="w-14 h-1 rounded-full bg-rose-500" />

        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-white text-balance">
          CANLI RADYO TV YOUTUBE TİKTOK HEPSİ BİR ARADA
        </h1>

        {/* Smooth 2-second Progress Indicator */}
        <div className="w-52 h-1 rounded-full bg-white/10 overflow-hidden mt-1">
          <div className="h-full bg-gradient-to-r from-rose-500 to-rose-400 rounded-full origin-left animate-[splashProgress_1.85s_cubic-bezier(0.16,1,0.3,1)_forwards]" />
        </div>
      </div>

      {/* Bottom Copyright Notice */}
      <footer className="relative z-10 text-center pb-2">
        <p className="text-xs sm:text-sm font-bold tracking-wider text-stone-300">
          @2027 TELİF HAKKI BURAK BYN&apos;A AİTTİR
        </p>
      </footer>
    </div>
  );
};

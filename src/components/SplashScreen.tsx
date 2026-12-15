import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, 2250);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 2650);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    setFading(true);
    window.setTimeout(onComplete, 220);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Uygulama tanıtım ekranı"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] bg-[#07090e] text-white flex flex-col justify-between px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none cursor-pointer transition-opacity duration-400 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Studio Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center"
      >
        <div className="w-[34rem] h-[34rem] rounded-full bg-rose-600/[0.14] blur-[110px]" />
      </div>

      {/* Top Bar with subtle Skip */}
      <div className="relative z-10 flex items-center justify-end">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSkip();
          }}
          className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold text-stone-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
        >
          Geç
        </button>
      </div>

      {/* Center Typographic Broadcast Lockup */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-xl mx-auto gap-5 animate-[fadeInUp_0.5s_cubic-bezier(0.16,1,0.3,1)_both]">
        <div className="w-12 h-1 rounded-full bg-rose-500" />

        <div className="space-y-2.5">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-white text-balance">
            TÜRKİYEDEN CANLI TV CANLI RADYO
          </h1>
        </div>

        {/* Smooth Progress Indicator */}
        <div className="w-44 h-1 rounded-full bg-white/10 overflow-hidden mt-2">
          <div className="h-full bg-gradient-to-r from-rose-500 to-rose-400 rounded-full origin-left animate-[splashProgress_2.3s_cubic-bezier(0.16,1,0.3,1)_forwards]" />
        </div>
      </div>

      {/* Bottom Copyright Notice */}
      <footer className="relative z-10 text-center pb-2">
        <p className="text-xs sm:text-sm font-semibold tracking-wider text-stone-300">
          @2027 TELİF HAKKLARI BURAK BYN &apos;A AİTTİR
        </p>
      </footer>
    </div>
  );
};

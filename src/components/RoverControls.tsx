import React, { useEffect, useCallback } from 'react';
import { RoverDirection } from '../types';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Square, Gamepad2 } from 'lucide-react';

interface RoverControlsProps {
  currentCommand: RoverDirection;
  roverStatus: string;
  onSendCommand: (cmd: RoverDirection) => void;
}

export const RoverControls: React.FC<RoverControlsProps> = ({
  currentCommand,
  roverStatus,
  onSendCommand,
}) => {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Don't intercept if user is typing in an input field
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'w':
        case 'arrowup':
          e.preventDefault();
          onSendCommand('F');
          break;
        case 's':
        case 'arrowdown':
          // If 's' key: if pressed alone without shift, let's allow 's' for STOP or 's' for backward?
          // In rover commands: 'F'=Forward, 'B'=Backward, 'L'=Left, 'R'=Right, 'S'=Stop.
          // For WASD: W=Forward, S=Backward, A=Left, D=Right, Space=Stop.
          e.preventDefault();
          onSendCommand('B');
          break;
        case 'a':
        case 'arrowleft':
          e.preventDefault();
          onSendCommand('L');
          break;
        case 'd':
        case 'arrowright':
          e.preventDefault();
          onSendCommand('R');
          break;
        case ' ':
        case 'escape':
          e.preventDefault();
          onSendCommand('S');
          break;
      }
    },
    [onSendCommand]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  const isMoving = roverStatus !== 'STOPPED';

  return (
    <div id="rover-controls-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Gamepad2 className="w-5 h-5 text-indigo-400" />
          <h2 className="text-base font-semibold text-slate-100">Rover Motor Control (L298N)</h2>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
              isMoving
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse'
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${isMoving ? 'bg-emerald-400' : 'bg-slate-500'}`}
            ></span>
            {roverStatus}
          </span>
        </div>
      </div>

      {/* D-Pad Controls */}
      <div className="flex flex-col items-center justify-center my-2 select-none">
        <div className="grid grid-cols-3 gap-2 w-48">
          {/* Top Row: Forward */}
          <div className="col-start-2">
            <button
              id="rover-btn-forward"
              onClick={() => onSendCommand('F')}
              className={`w-full h-14 rounded-lg flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 ${
                currentCommand === 'F'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
            >
              <ArrowUp className="w-5 h-5 mb-0.5" />
              <span>FWD [W]</span>
            </button>
          </div>

          {/* Middle Row: Left, Stop, Right */}
          <div className="col-start-1">
            <button
              id="rover-btn-left"
              onClick={() => onSendCommand('L')}
              className={`w-full h-14 rounded-lg flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 ${
                currentCommand === 'L'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
            >
              <ArrowLeft className="w-5 h-5 mb-0.5" />
              <span>LEFT [A]</span>
            </button>
          </div>

          <div className="col-start-2">
            <button
              id="rover-btn-stop"
              onClick={() => onSendCommand('S')}
              className={`w-full h-14 rounded-lg flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 ${
                currentCommand === 'S'
                  ? 'bg-rose-600 text-white ring-2 ring-rose-400'
                  : 'bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60'
              }`}
            >
              <Square className="w-4 h-4 mb-0.5" />
              <span>STOP [Space]</span>
            </button>
          </div>

          <div className="col-start-3">
            <button
              id="rover-btn-right"
              onClick={() => onSendCommand('R')}
              className={`w-full h-14 rounded-lg flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 ${
                currentCommand === 'R'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
            >
              <ArrowRight className="w-5 h-5 mb-0.5" />
              <span>RIGHT [D]</span>
            </button>
          </div>

          {/* Bottom Row: Backward */}
          <div className="col-start-2">
            <button
              id="rover-btn-backward"
              onClick={() => onSendCommand('B')}
              className={`w-full h-14 rounded-lg flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 ${
                currentCommand === 'B'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
            >
              <ArrowDown className="w-5 h-5 mb-0.5" />
              <span>REV [S]</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-2 text-center text-[11px] text-slate-400 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
        <span>Keyboard: WASD / Arrow Keys</span>
        <span>Space: Emergency Stop</span>
      </div>
    </div>
  );
};

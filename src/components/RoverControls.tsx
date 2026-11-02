import React, { useEffect, useCallback, useState, useRef } from 'react';
import { RoverDirection } from '../types';
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Square,
  Gamepad2,
  Activity,
  Hand,
  Repeat,
  Volume2,
  Bell,
} from 'lucide-react';

interface RoverControlsProps {
  currentCommand: RoverDirection;
  roverStatus: string;
  onSendCommand: (cmd: RoverDirection) => void;
  lastCommandFeedback?: string;
}

export const RoverControls: React.FC<RoverControlsProps> = ({
  currentCommand,
  roverStatus,
  onSendCommand,
  lastCommandFeedback,
}) => {
  // Drive mode: 'hold' (move while held, stop on release) vs 'toggle' (move until Stop pressed)
  const [driveMode, setDriveMode] = useState<'hold' | 'toggle'>('hold');
  const [activeKey, setActiveKey] = useState<string | null>(null);

  // Heartbeat timer ref to prevent ESP32 COMMAND_TIMEOUT (1000ms in Rover_Main_Sketch2) from halting motors
  const heartbeatTimerRef = useRef<number | null>(null);
  const activeCommandRef = useRef<RoverDirection>('S');
  const driveModeRef = useRef<'hold' | 'toggle'>(driveMode);

  useEffect(() => {
    driveModeRef.current = driveMode;
  }, [driveMode]);

  const stopHeartbeat = useCallback(() => {
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const startHeartbeat = useCallback(
    (cmd: RoverDirection) => {
      stopHeartbeat();
      activeCommandRef.current = cmd;

      if (cmd === 'S') return;

      // Heartbeat pulse every 250ms keeps ESP32 COMMAND_TIMEOUT (1000ms) continuously satisfied
      heartbeatTimerRef.current = window.setInterval(() => {
        if (activeCommandRef.current !== 'S') {
          onSendCommand(activeCommandRef.current);
        } else {
          stopHeartbeat();
        }
      }, 250);
    },
    [onSendCommand, stopHeartbeat]
  );

  const triggerCommand = useCallback(
    (cmd: RoverDirection) => {
      activeCommandRef.current = cmd;
      onSendCommand(cmd);

      if (cmd === 'S') {
        stopHeartbeat();
        setActiveKey(null);
      } else {
        startHeartbeat(cmd);
      }
    },
    [onSendCommand, startHeartbeat, stopHeartbeat]
  );

  // Release command (used in hold mode)
  const releaseCommand = useCallback(
    (cmd?: RoverDirection) => {
      if (driveModeRef.current === 'hold') {
        if (!cmd || activeCommandRef.current === cmd) {
          triggerCommand('S');
          setActiveKey(null);
        }
      }
    },
    [triggerCommand]
  );

  // Keyboard handlers
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Don't intercept if user is typing in an input field
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      // Ignore OS key auto-repeat since we manage our own 250ms heartbeat
      if (e.repeat) return;

      const key = e.key.toLowerCase();

      switch (key) {
        case 'w':
        case 'arrowup':
          e.preventDefault();
          setActiveKey('F');
          triggerCommand('F');
          break;
        case 's':
        case 'arrowdown':
          e.preventDefault();
          setActiveKey('B');
          triggerCommand('B');
          break;
        case 'a':
        case 'arrowleft':
          e.preventDefault();
          setActiveKey('L');
          triggerCommand('L');
          break;
        case 'd':
        case 'arrowright':
          e.preventDefault();
          setActiveKey('R');
          triggerCommand('R');
          break;
        case ' ':
        case 'escape':
          e.preventDefault();
          setActiveKey('S');
          triggerCommand('S');
          break;
        case 'h':
          e.preventDefault();
          triggerCommand('H');
          break;
      }
    },
    [triggerCommand]
  );

  const handleKeyUp = useCallback(
    (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      const key = e.key.toLowerCase();
      let matchedCmd: RoverDirection | null = null;

      if (key === 'w' || key === 'arrowup') matchedCmd = 'F';
      else if (key === 's' || key === 'arrowdown') matchedCmd = 'B';
      else if (key === 'a' || key === 'arrowleft') matchedCmd = 'L';
      else if (key === 'd' || key === 'arrowright') matchedCmd = 'R';

      if (matchedCmd && activeCommandRef.current === matchedCmd) {
        releaseCommand(matchedCmd);
      }
    },
    [releaseCommand]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      stopHeartbeat();
    };
  }, [handleKeyDown, handleKeyUp, stopHeartbeat]);

  const isMoving = currentCommand !== 'S' || roverStatus !== 'STOPPED';

  return (
    <div
      id="rover-controls-card"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Gamepad2 className="w-5 h-5 text-indigo-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Rover Motor Control (L298N)
            </h2>
            <p className="text-[11px] text-slate-400">
              Dual DC H-Bridge via GPIO 27, 14, 26, 13
            </p>
          </div>
        </div>

        {/* Live Status Badge */}
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
              isMoving
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse'
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isMoving ? 'bg-emerald-400' : 'bg-slate-500'
              }`}
            ></span>
            {currentCommand !== 'S' ? `MOVING [${currentCommand}]` : roverStatus || 'STOPPED'}
          </span>
        </div>
      </div>

      {/* Control Mode Toggle */}
      <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800 rounded-lg p-2 mb-3">
        <span className="text-[11px] text-slate-400 font-medium">Control Mode:</span>
        <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setDriveMode('hold');
              if (activeCommandRef.current !== 'S') triggerCommand('S');
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
              driveMode === 'hold'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Rover moves while holding key/button; stops when released (Safe)"
          >
            <Hand className="w-3 h-3" />
            <span>Hold to Move</span>
          </button>
          <button
            type="button"
            onClick={() => setDriveMode('toggle')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
              driveMode === 'toggle'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Press once to move, press Stop or Space to halt (Continuous)"
          >
            <Repeat className="w-3 h-3" />
            <span>Toggle / Continuous</span>
          </button>
        </div>
      </div>

      {/* D-Pad Controls */}
      <div className="flex flex-col items-center justify-center my-1 select-none touch-none">
        <div className="grid grid-cols-3 gap-2.5 w-52 select-none touch-none">
          {/* Top Row: Forward */}
          <div className="col-start-2">
            <button
              id="rover-btn-forward"
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setActiveKey('F');
                triggerCommand('F');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                releaseCommand('F');
              }}
              onPointerLeave={() => releaseCommand('F')}
              className={`w-full h-14 rounded-xl flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer touch-none select-none ${
                currentCommand === 'F' || activeKey === 'F'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400 shadow-indigo-500/30'
                  : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700'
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
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setActiveKey('L');
                triggerCommand('L');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                releaseCommand('L');
              }}
              onPointerLeave={() => releaseCommand('L')}
              className={`w-full h-14 rounded-xl flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer touch-none select-none ${
                currentCommand === 'L' || activeKey === 'L'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400 shadow-indigo-500/30'
                  : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700'
              }`}
            >
              <ArrowLeft className="w-5 h-5 mb-0.5" />
              <span>LEFT [A]</span>
            </button>
          </div>

          <div className="col-start-2">
            <button
              id="rover-btn-stop"
              type="button"
              onClick={() => triggerCommand('S')}
              className={`w-full h-14 rounded-xl flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer touch-none select-none ${
                currentCommand === 'S'
                  ? 'bg-rose-600 text-white ring-2 ring-rose-400 shadow-rose-500/30'
                  : 'bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60'
              }`}
            >
              <Square className="w-4 h-4 mb-0.5 fill-current" />
              <span>STOP [Space]</span>
            </button>
          </div>

          <div className="col-start-3">
            <button
              id="rover-btn-right"
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setActiveKey('R');
                triggerCommand('R');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                releaseCommand('R');
              }}
              onPointerLeave={() => releaseCommand('R')}
              className={`w-full h-14 rounded-xl flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer touch-none select-none ${
                currentCommand === 'R' || activeKey === 'R'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400 shadow-indigo-500/30'
                  : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700'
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
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setActiveKey('B');
                triggerCommand('B');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                releaseCommand('B');
              }}
              onPointerLeave={() => releaseCommand('B')}
              className={`w-full h-14 rounded-xl flex flex-col items-center justify-center font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer touch-none select-none ${
                currentCommand === 'B' || activeKey === 'B'
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-400 shadow-indigo-500/30'
                  : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700'
              }`}
            >
              <ArrowDown className="w-5 h-5 mb-0.5" />
              <span>REV [S]</span>
            </button>
          </div>
        </div>

        {/* Vehicle Locator & Horn Button */}
        <div className="w-52 mt-3">
          <button
            id="rover-btn-horn"
            type="button"
            onClick={() => triggerCommand('H')}
            className="w-full py-2 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer shadow-sm shadow-amber-500/10"
            title="Sound vehicle horn / locator buzzer on GPIO 25 (Key: H)"
          >
            <Volume2 className="w-4 h-4 text-amber-400" />
            <span>SOUND HORN / LOCATOR [H]</span>
          </button>
        </div>
      </div>

      {/* Command Feedback and Safety Info */}
      <div className="mt-3 pt-2.5 border-t border-slate-800/80 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-indigo-400" />
            <span>Active Command:</span>
            <span className="font-mono font-bold text-white px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
              '{currentCommand}'
            </span>
          </span>
          <span className="text-slate-400">Heartbeat: 250ms pulse</span>
        </div>

        {lastCommandFeedback && (
          <div className="text-[10px] text-indigo-300 font-mono bg-indigo-950/40 border border-indigo-900/50 rounded px-2 py-1 truncate">
            {lastCommandFeedback}
          </div>
        )}

        {/* Buzzer Safety Features Indicator */}
        <div className="text-[10px] text-slate-400 bg-slate-950/60 border border-slate-800/80 rounded px-2.5 py-1 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-amber-300 font-medium">
            <Bell className="w-3 h-3 text-amber-400" />
            <span>Buzzer GPIO 25:</span>
          </span>
          <span className="text-slate-400 font-mono">Dead-Zone Alarm &amp; Reverse Beep</span>
        </div>

        <div className="text-center text-[10px] text-slate-400 flex items-center justify-between pt-0.5">
          <span>Keys: W, A, S, D, H</span>
          <span>Space: Emergency Halt</span>
        </div>
      </div>
    </div>
  );
};

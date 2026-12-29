import React from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { OwnerSignature } from '../types/fogLense';

interface SafetyModalProps {
  open: boolean;
  onClose: () => void;
  onAcknowledge?: () => void;
  acknowledgeLabel?: string;
  signature: OwnerSignature;
}

export const SafetyModal: React.FC<SafetyModalProps> = ({
  open,
  onClose,
  onAcknowledge,
  acknowledgeLabel = 'I Understand',
  signature,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#12161C] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/8">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            <h2
              id="safety-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Safety Notice
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close safety notice"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 py-5 space-y-3.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            <strong className="text-slate-900 dark:text-white">{signature.appName}</strong> is a
            free, open-source visual contrast aid running 100% locally via WebGL. It never uploads
            camera video to any server.
          </p>
          <p>
            This tool enhances details already captured by your camera sensor. It cannot see through
            impenetrable fog, thermal barriers, or obstacles outside optical range.
          </p>
          <p className="text-amber-700 dark:text-amber-200/90 font-medium">
            Never handle a device or watch a screen while driving. Always use as a passenger aid or
            while parked safely, and rely on proper fog lamps, low speed, and safe following
            distance.
          </p>
          <p className="text-xs text-slate-500 pt-1">
            Published by {signature.authorName}
            {signature.authorEmail.trim() ? ` · ${signature.authorEmail.trim()}` : ''}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-[#0E1217]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              if (onAcknowledge) {
                onAcknowledge();
              } else {
                onClose();
              }
            }}
            className="min-h-[44px] px-5 rounded-xl bg-amber-500 text-sm font-semibold text-[#090B0E] hover:bg-amber-400 transition-colors cursor-pointer"
          >
            {acknowledgeLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

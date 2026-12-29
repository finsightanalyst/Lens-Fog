import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Github,
  PackageCheck,
  X,
} from 'lucide-react';
import { OwnerSignature } from '../types/fogLense';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface OpenSourceModalProps {
  open: boolean;
  signature: OwnerSignature;
  onClose: () => void;
}

export const OpenSourceModal: React.FC<OpenSourceModalProps> = ({
  open,
  signature,
  onClose,
}) => {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (!open) return null;

  const htmlBuildCmd = `git clone ${signature.githubUrl || 'https://github.com/finsightanalyst/Lens-Fog'}.git && cd Lens-Fog && npm install && npm run build`;
  const apkBuildCmd = `npx cap add android && npx cap sync && cd android && ./gradlew assembleRelease`;

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedCmd(label);
      setTimeout(() => setCopiedCmd(null), 1800);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="opensource-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#12161C] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/8">
          <div className="flex items-center gap-2.5">
            <Github className="h-5 w-5 text-slate-900 dark:text-white" />
            <h2
              id="opensource-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              GitHub
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* Project card */}
          <div className="flex items-center gap-4 rounded-2xl bg-slate-50 dark:bg-[#0B0E12] p-4 border border-slate-200 dark:border-white/8">
            <img
              src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
              alt="Fog Lense icon"
              className="h-16 w-16 rounded-2xl border border-slate-200 dark:border-white/10 shrink-0 object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-slate-900 dark:text-white truncate">
                {signature.appName}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Free & Open Source · {signature.license} License · v{signature.version}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 truncate">
                {signature.copyright}
              </p>
            </div>
          </div>

          {/* Primary GitHub & Free APK links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={signature.apkReleaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-[#090B0E] hover:bg-amber-400 transition-colors"
            >
              <PackageCheck className="h-4 w-4" />
              Download .APK (Free)
            </a>

            <a
              href={signature.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 dark:bg-white/10 dark:text-white dark:hover:bg-white/15 px-4 text-sm font-semibold transition-colors"
            >
              <Github className="h-4 w-4" />
              View on GitHub
              <ExternalLink className="h-3.5 w-3.5 opacity-70" />
            </a>
          </div>

          {/* Optional web install */}
          {!isInstalled && (isInstallable || isIOS) && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E12] border border-slate-200 dark:border-white/8 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Use Offline as Web App
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isIOS
                    ? 'In Safari, tap Share → Add to Home Screen.'
                    : 'Install locally in one click for offline browser use.'}
                </p>
              </div>
              {isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-semibold text-[#090B0E] hover:bg-amber-400 transition-colors shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Install
                </button>
              )}
            </div>
          )}

          <div className="h-px bg-slate-200 dark:bg-white/8" />

          {/* Build instructions */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Build from source & host on GitHub
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Serve the built{' '}
              <span className="font-mono text-slate-900 dark:text-slate-200">dist/</span> HTML
              bundle with{' '}
              <strong className="text-slate-800 dark:text-slate-200">GitHub Pages</strong>, and
              attach the compiled{' '}
              <span className="font-mono text-slate-900 dark:text-slate-200">.apk</span> file to{' '}
              <strong className="text-slate-800 dark:text-slate-200">GitHub Releases</strong> for
              free direct download.
            </p>

            <div className="space-y-2.5">
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E12] border border-slate-200 dark:border-white/8 p-3">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    1. Build static HTML bundle
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('html', htmlBuildCmd)}
                    className="inline-flex items-center gap-1 text-xs text-amber-600 hover:text-amber-500 dark:text-amber-400 dark:hover:text-amber-300 cursor-pointer"
                  >
                    {copiedCmd === 'html' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCmd === 'html' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <code className="block text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all">
                  {htmlBuildCmd}
                </code>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E12] border border-slate-200 dark:border-white/8 p-3">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    2. Build .APK file for Releases
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('apk', apkBuildCmd)}
                    className="inline-flex items-center gap-1 text-xs text-amber-600 hover:text-amber-500 dark:text-amber-400 dark:hover:text-amber-300 cursor-pointer"
                  >
                    {copiedCmd === 'apk' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCmd === 'apk' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <code className="block text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all">
                  {apkBuildCmd}
                </code>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

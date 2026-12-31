import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Native Chromium / Android install prompt
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-amber-300/40 bg-amber-400/15 px-4 py-2 text-sm font-medium text-amber-100 transition-colors hover:bg-amber-400/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  // Guided install sheet for iOS Safari or Android browsers without deferred prompt
  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-400/30 bg-slate-900/60 px-4 py-2 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Install</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-guide-title"
          >
            <div className="w-full max-w-sm rounded-xl border border-slate-700/80 bg-[#0b162c] p-6 text-left shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <h3 id="install-guide-title" className="text-lg font-semibold text-amber-100">
                  {isIOS ? 'Install on iPhone / iPad' : 'Install on Android'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {isIOS ? (
                <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-200">
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-amber-200">1.</span>
                    <span>
                      Tap the <Share className="mx-0.5 inline h-3.5 w-3.5" aria-hidden="true" />{' '}
                      <strong>Share</strong> button in Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-amber-200">2.</span>
                    <span>
                      Choose <strong>Add to Home Screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-amber-200">3.</span>
                    <span>Launch Star Catcher from your home screen to play offline.</span>
                  </li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-200">
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-amber-200">1.</span>
                    <span>Open your browser menu (three dots in the top corner).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-amber-200">2.</span>
                    <span>
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-amber-200">3.</span>
                    <span>Open Star Catcher directly from your app drawer — works offline.</span>
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-6 min-h-11 w-full cursor-pointer rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

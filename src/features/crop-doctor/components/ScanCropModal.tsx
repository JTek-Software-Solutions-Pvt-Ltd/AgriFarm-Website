/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, Upload, Camera, ArrowRight } from 'lucide-react';
import { ActiveTab } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';

interface ScanCropModalProps {
  isOpen: boolean;
  onClose: () => void;
  setActiveTab?: (tab: ActiveTab) => void;
  onDiagnosed?: () => void;
}

export const ScanCropModal: React.FC<ScanCropModalProps> = ({
  isOpen,
  onClose,
  setActiveTab = () => {},
  onDiagnosed,
}) => {
  const { t } = useTranslation();
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzedResult, setAnalyzedResult] = useState<boolean>(false);
  const [selectedSampleName, setSelectedSampleName] = useState<string>('Rice Leaf Sample');

  if (!isOpen) return null;

  const handleSimulateScan = (name?: string) => {
    if (name) setSelectedSampleName(name);
    setAnalyzing(true);
    setAnalyzedResult(false);
    setTimeout(() => {
      setAnalyzing(false);
      setAnalyzedResult(true);
    }, 1000);
  };

  return (
    <div
      aria-modal="true"
      role="dialog"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#dce7de] overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Camera className="w-4 h-4 text-[#113e2e] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-bold font-serif text-base text-[#113e2e] leading-tight">
                {t('modals.scanTitle')}
              </h3>
              <p className="text-xs text-slate-500 truncate mt-0.5">{t('modals.scanSub')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {!analyzedResult ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => handleSimulateScan('Uploaded Leaf Photo')}
                className="w-full border border-dashed border-[#bcd3c3] hover:border-[#113e2e] rounded-2xl p-6 bg-[#f8faf7] hover:bg-[#f2f7f2] transition-colors cursor-pointer text-center"
              >
                <div className="w-11 h-11 rounded-xl bg-[#e5f1eb] text-[#113e2e] mx-auto flex items-center justify-center mb-2.5">
                  {analyzing ? (
                    <span className="w-5 h-5 border-2 border-[#113e2e] border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </div>
                <p className="font-semibold text-sm text-[#113e2e]">
                  {analyzing ? 'Analyzing leaf photo...' : t('doctor.uploadTitle')}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Clear daylight photo · Max 15MB
                </p>
              </button>

              <div>
                <span className="text-xs font-semibold text-slate-600 block mb-2">
                  {t('doctor.quickTests')}:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSimulateScan('Paddy Leaf - BLB')}
                    className="p-2.5 rounded-xl bg-[#f8faf7] hover:bg-[#edf5ee] border border-[#dce7de] text-left text-xs font-semibold text-[#113e2e] transition cursor-pointer"
                  >
                    Basmati Paddy (BLB)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateScan('Chilli Leaf Curl')}
                    className="p-2.5 rounded-xl bg-[#f8faf7] hover:bg-[#edf5ee] border border-[#dce7de] text-left text-xs font-semibold text-[#113e2e] transition cursor-pointer"
                  >
                    Chilli Leaf Curl
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateScan('Maize Fall Armyworm')}
                    className="p-2.5 rounded-xl bg-[#f8faf7] hover:bg-[#edf5ee] border border-[#dce7de] text-left text-xs font-semibold text-[#113e2e] transition cursor-pointer"
                  >
                    Maize Fall Armyworm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulateScan('Groundnut Tikka Spot')}
                    className="p-2.5 rounded-xl bg-[#f8faf7] hover:bg-[#edf5ee] border border-[#dce7de] text-left text-xs font-semibold text-[#113e2e] transition cursor-pointer"
                  >
                    Groundnut Tikka Spot
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-3">
                <div>
                  <span className="text-[11px] font-semibold text-[#175638]">
                    {selectedSampleName}
                  </span>
                  <h4 className="font-serif font-bold text-lg text-[#113e2e] mt-0.5">
                    Bacterial Leaf Blight (BLB)
                  </h4>
                  <p className="text-xs italic text-slate-500">Xanthomonas oryzae pv. oryzae</p>
                </div>

                <div className="pt-3 border-t border-slate-100 text-xs space-y-1">
                  <div className="font-semibold text-[#113e2e]">
                    {t('diseases.standardTreatment')}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Mix <strong>Copper Oxychloride 50% WP</strong> (2.5g/L) with{' '}
                    <strong>Streptocycline</strong> (1g per 10L water) and spray evenly on foliage.
                  </p>
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setAnalyzedResult(false)}
                  className="flex-1 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onDiagnosed) {
                      onDiagnosed();
                    } else {
                      setActiveTab('crop-doctor');
                      onClose();
                    }
                  }}
                  className="flex-1 py-2.5 text-xs font-semibold text-white bg-[#113e2e] hover:bg-[#0a291f] rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{t('doctor.dosageTitle')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

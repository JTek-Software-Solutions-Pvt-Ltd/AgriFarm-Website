/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, Send, Check } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser, selectIsAuthenticated } from '../../auth';
import { selectWeatherUi } from '../../weather';

interface ReportOutbreakModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReportOutbreakModal: React.FC<ReportOutbreakModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { location } = useAppSelector(selectWeatherUi);

  const defaultMandal = isAuthenticated && user?.location ? user.location : location.label;

  const [crop, setCrop] = useState('Rice / Paddy');
  const [symptoms, setSymptoms] = useState('');
  const [mandal, setMandal] = useState(defaultMandal);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMandal(defaultMandal);
    }
  }, [defaultMandal, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setTimeout(() => {
      setSubmitted(false);
      onClose();
    }, 1800);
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
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <h3 className="font-bold font-serif text-base text-[#113e2e]">
              {t('modals.reportTitle')}
            </h3>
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

        {submitted ? (
          <div className="p-8 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <Check className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-sm text-[#113e2e]">Outbreak Report Sent</h4>
            <p className="text-xs text-slate-600 max-w-xs mx-auto">
              Shared with the {mandal} extension team and nearby farmers.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
            <div>
              <label htmlFor="outbreak-crop" className="block font-semibold text-slate-700 mb-1.5">
                Affected Crop
              </label>
              <select
                id="outbreak-crop"
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900 cursor-pointer"
              >
                <option>Rice / Paddy</option>
                <option>Chilli</option>
                <option>Maize</option>
                <option>Groundnut</option>
                <option>Cotton</option>
              </select>
            </div>

            <div>
              <label htmlFor="outbreak-symptoms" className="block font-semibold text-slate-700 mb-1.5">
                Symptoms *
              </label>
              <textarea
                id="outbreak-symptoms"
                rows={3}
                required
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Describe leaf spots, yellowing, or pests seen..."
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="outbreak-location" className="block font-semibold text-slate-700 mb-1.5">
                Location
              </label>
              <input
                id="outbreak-location"
                type="text"
                value={mandal}
                onChange={(e) => setMandal(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900"
              />
            </div>

            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t('common.submit')}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

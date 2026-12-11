/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ActiveTab } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  fetchCropList,
  maskPhoneNumber,
  openAuthModal,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
} from '../../auth';
import { selectWeatherUi } from '../../weather';
import {
  formatFarmHoldingAcres,
  formatLiveClockTime,
  sanitizeFarmHoldingInput,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import kvkAgronomistPortrait from '../../../Assets/images/kvk_agronomist_portrait_1796817621568.jpg';

interface CropDoctorViewProps {
  onOpenScanModal: () => void;
  onOpenDostAi: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

interface SampleTest {
  id: string;
  name: string;
  pathogen: string;
  category: string;
  crop: string;
  location: string;
  confidence: number;
  severity: string;
  severityStage: string;
  affectedCanopy: string;
  incubation: string;
  chemicalRx: {
    title: string;
    description: string;
    tag: string;
  };
  organicRx: {
    title: string;
    description: string;
    tag: string;
  };
  image: string;
}

const SAMPLE_TESTS: SampleTest[] = [
  {
    id: 'paddy-blb',
    name: 'Paddy Bacterial Blight',
    pathogen: 'Xanthomonas oryzae',
    category: 'Bacterial Leaf Blight (BLB)',
    crop: 'Basmati Plot A',
    location: 'Basmati Plot A (East Quadrant)',
    confidence: 96.4,
    severity: 'Moderate',
    severityStage: 'Stage 2 (Moderate)',
    affectedCanopy: '18.5% leaf surface area',
    incubation: 'Active bacterial ooze',
    chemicalRx: {
      title: 'Copper Oxychloride + Streptocycline',
      description: 'Dissolve Copper Oxychloride 50% WP @ 2.5g/L together with Streptocycline (100 ppm, 1g per 10L water). Spray thoroughly over top foliage canopy.',
      tag: 'ICAR & ANGRAU Verified Standard',
    },
    organicRx: {
      title: 'Pseudomonas fluorescens 1.5% WP',
      description: 'Foliar spray with biological antagonist Pseudomonas fluorescens @ 10g/L or fresh fermented cow urine-neem leaf decoction (5% concentration) to colonize lesions.',
      tag: 'Organic Export Certified Safe',
    },
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAR5RlKFgl2A5FPxJ0jjsmtcIqtpXDmXl57U_TKWnEvfmGpFLh8HW7jECZYD13BHOLF6PZts8IJ6oY3Rfi7GZ_aP0je1UgVT0JmILgcqO1aEY5Ne9QGasrM8z44wuhf9CosX6XRks6dQ17yJGr0aVmB25wWuQXNznsy9AcsynvrGVZVmHHw58p0at3Yhefc9IF6nqXTk1D_KCZ-eQNJ7SRbkDIBB578xnEI4hXbPcu_HEhBfzeh_-rw',
  },
  {
    id: 'chilli-curl',
    name: 'Chilli Yellow Leaf Curl',
    pathogen: 'Begomovirus',
    category: 'Begomovirus • Whitefly vector',
    crop: 'Chilli Guntur S4',
    location: 'Chilli South Block (Plot B)',
    confidence: 94.8,
    severity: 'Severe',
    severityStage: 'Stage 3 (High)',
    affectedCanopy: '24.2% leaf surface area',
    incubation: 'Upward leaf curling & stunted internodes',
    chemicalRx: {
      title: 'Diafenthiuron 50% WP + Acetamiprid',
      description: 'Spray Diafenthiuron 50% WP @ 1.25g/L or Acetamiprid 20% SP @ 0.2g/L targeting underside foliage to eliminate whitefly vectors immediately.',
      tag: 'CIBRC Registered Protocol',
    },
    organicRx: {
      title: 'Neem Oil 10,000 PPM + Sticky Traps',
      description: 'Install 25 yellow sticky traps per acre. Spray cold-pressed Neem oil (10,000 ppm) @ 3ml/L emulsified with organic soap every 5 days.',
      tag: 'Residue-Free IPM Protocol',
    },
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuB08IB7OmaI6L57ddspEyKEA4RMWzRGIlvJtOcIIHKgpqunpnWohgWWLUdLSTv3ASXpIEmUY1JZClcx6WnNInFmX5ezvOYe42jFYNtIV7bYH7gvyia09Z-AWI2DrSu8ef5OLcZx__qhy3aqZT0AVhegznr6UhByl1TQuWFyy9-iGigUFC-7Ldkx2wlayD4z_yldejyrFdXh6o_cUJbCDLDNxg6vf0WiTm20o6HMKaZI7xcWvFevq90o',
  },
  {
    id: 'maize-armyworm',
    name: 'Maize Fall Armyworm',
    pathogen: 'Spodoptera frugiperda',
    category: 'Spodoptera frugiperda • High Voracity',
    crop: 'Maize Sweet Corn Parcel',
    location: 'North Quadrant Central Whorls',
    confidence: 98.1,
    severity: 'Severe',
    severityStage: 'Stage 3 (Urgent)',
    affectedCanopy: '31.0% leaf whorl damage',
    incubation: 'Instar larvae feeding in central whorl',
    chemicalRx: {
      title: 'Emamectin Benzoate 5% SG',
      description: 'Whorl application of Emamectin Benzoate 5% SG @ 0.4g/L or Chlorantraniliprole 18.5% SC @ 0.4ml/L with pencil-jet nozzle directed into funnel.',
      tag: 'DPPQS Standard Directive',
    },
    organicRx: {
      title: 'Bacillus thuringiensis (Bt) kurstaki',
      description: 'Apply Bt formulation @ 2g/L or Metarhizium rileyi entomopathogenic fungal spore suspension in early morning or evening hours.',
      tag: 'Bio-Safety Level 1',
    },
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAwR9hsWUjuZqgw2pxiCpO-9U_I0RPIZN-pOWAwcTvH5APdCrj5gT7yD6XssbgTp2DviKGnU2w3Ql_hpEShDiopJQ3iJlN8KRjAWO7-2lSnmR7kMFpcAu41HtIKiL5FNF1khLx-NxoGqXi9HTFJr2DRWEgoSesMW5KhcjMaIsjb1Pv_-sssSzJY7TQ-HIjc9XZrJSZd_xk5k8H8yBwj_y-DlMfuMws7DGOA-4hKf3cAzfyfPZ-_3Mby',
  },
  {
    id: 'groundnut-tikka',
    name: 'Groundnut Tikka Leaf Spot',
    pathogen: 'Cercospora arachidicola',
    category: 'Cercospora arachidicola • Fungal',
    crop: 'Groundnut Western Block',
    location: 'Groundnut Intercrop Row 8',
    confidence: 95.3,
    severity: 'Moderate',
    severityStage: 'Stage 2 (Moderate)',
    affectedCanopy: '14.8% leaf spot coverage',
    incubation: 'Circular necrotic spots with yellow halo',
    chemicalRx: {
      title: 'Hexaconazole 5% SC / Carbendazim',
      description: 'Foliar spray of Hexaconazole 5% SC @ 2ml/L or Carbendazim 12% + Mancozeb 63% WP (Saaf) @ 2g/L water on lower canopy.',
      tag: 'High Systemic Eradication',
    },
    organicRx: {
      title: 'Panchagavya 3% + Trichoderma',
      description: 'Apply fresh Panchagavya spray (30ml/L) blended with Trichoderma viride culture to suppress leaf foliar fungal mycelia.',
      tag: 'Natural Vedic Farming',
    },
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAtm9brD-2kG1R52anHVol_60En85afRlZt845bnF9sCoI8Oh4UUmiHYl8LhluwqmQzY1r6-d7fQzCtPoRSRE2oUnOouV9ZWgmTBCg_RPRTlMkpjC00HZJNzxcqwE9MMsAMX1cyNw9CnLJzc374Ibyk6m37ZqOXDGU9sc-eTqnrf6-na4frbAzlwQL_VPfjjUFObqaTHSZGglvWVd1GCfL1FPPGiT0eAdA7oj3x7PctgAPfwSHxeZp1',
  },
];

const STATE_KVK_NETWORKS: Array<{
  match: string[];
  university: string;
  extensionHead: string;
}> = [
  {
    match: ['andhra pradesh', 'ap'],
    university: 'ANGRAU Regional Pathology Desk',
    extensionHead: 'Dr. K. Lakshmi Narayana, Ph.D.',
  },
  {
    match: ['telangana', 'ts', 'tg'],
    university: 'PJTSAU Plant Health Clinic',
    extensionHead: 'Dr. S. Padmavathi, Ph.D.',
  },
  {
    match: ['karnataka', 'ka'],
    university: 'UAS Agronomy & Pathology Unit',
    extensionHead: 'Dr. R. Basavaraj, Ph.D.',
  },
  {
    match: ['tamil nadu', 'tn'],
    university: 'TNAU Crop Protection Desk',
    extensionHead: 'Dr. V. Meenakshi, Ph.D.',
  },
  {
    match: ['maharashtra', 'mh'],
    university: 'MPKV Krishi Vigyan Kendra',
    extensionHead: 'Dr. A. Deshmukh, Ph.D.',
  },
  {
    match: ['punjab', 'pb'],
    university: 'PAU Plant Clinic Extension',
    extensionHead: 'Dr. H. Gill, Ph.D.',
  },
];

export const CropDoctorView: React.FC<CropDoctorViewProps> = ({
  onOpenScanModal,
  onOpenDostAi,
  onNavigateTab,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { crops: cropOptions, cropsLoaded, cropsLoading, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const { location, current } = useAppSelector(selectWeatherUi);
  const now = useLiveNow();

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

  const activeState = useMemo(
    () => (location.state || user?.state || '').trim(),
    [location.state, user?.state]
  );

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  const selectedCase = SAMPLE_TESTS[0];
  const initialAcreage = useMemo(() => {
    const raw = user?.holding ? Number.parseFloat(String(user.holding)) : NaN;
    return Number.isFinite(raw) && raw > 0 ? Math.min(50, Math.max(0.5, raw)) : 4.5;
  }, [user?.holding]);
  const [acreage, setAcreage] = useState<number>(initialAcreage);
  const [acreageInput, setAcreageInput] = useState<string>(String(initialAcreage));
  const [consultModalOpen, setConsultModalOpen] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);

  useEffect(() => {
    if (user?.holding) {
      const parsed = Number.parseFloat(String(user.holding));
      if (Number.isFinite(parsed) && parsed > 0) {
        const clamped = Math.min(50, Math.max(0.5, parsed));
        setAcreage(clamped);
        setAcreageInput(String(clamped));
      }
    }
  }, [user?.holding]);

  const kvkSpecialist = useMemo(() => {
    const normalizedState = activeState.toLowerCase();
    const matchedNetwork = STATE_KVK_NETWORKS.find((entry) =>
      entry.match.some((token) => normalizedState.includes(token))
    );

    const registeredCrop = isAuthenticated && user?.primaryCrop ? user.primaryCrop.trim() : '';
    const directoryCropLabels = cropOptions.map((c) => c.label.trim()).filter(Boolean);
    const specializedList = Array.from(
      new Set(
        [registeredCrop, ...directoryCropLabels.slice(0, 3)].filter(Boolean)
      )
    ).slice(0, 3);

    const cropsSummary =
      specializedList.length > 0
        ? specializedList.join(', ')
        : cropsLoading
          ? 'synced regional crops'
          : 'regional field crops';

    const hour = now.getHours();
    const isDeskOpen = hour >= 9 && hour < 18;
    const dutyText = isDeskOpen
      ? `On-duty now until 6:00 PM IST (${formatLiveClockTime(now)}) for ${activeDistrict} video diagnostic calls.`
      : `Desk hours 9:00 AM – 6:00 PM IST · Next live slot opens at 9:00 AM IST (24×7 Kisan Helpline 1800-180-1551 active).`;

    const weatherSnippet = current
      ? ` Live ${activeDistrict} telemetry: ${Math.round(current.temperature_2m)}°C, ${current.relative_humidity_2m}% RH.`
      : '';

    return {
      name: matchedNetwork?.extensionHead || `KVK ${activeDistrict} Plant Pathology Desk`,
      roleLabel: `${matchedNetwork?.university || 'ICAR Plant Pathology'} · KVK ${activeDistrict}`,
      cropsSummary,
      isDeskOpen,
      dutyText: `Focused on ${cropsSummary} diagnostics. ${dutyText}${weatherSnippet}`,
      primaryCrop: registeredCrop || directoryCropLabels[0] || selectedCase.name,
    };
  }, [
    activeDistrict,
    activeState,
    cropOptions,
    cropsLoading,
    current,
    isAuthenticated,
    now,
    selectedCase.name,
    user?.primaryCrop,
  ]);

  // Calculate dynamic dosage requirements based on acreage
  const waterReq = Math.round(acreage * 200);
  const tanksReq = Math.round(waterReq / 20);
  const coReq = (acreage * 0.5).toFixed(2);
  const strepReq = Math.round(acreage * 20);
  const pouchesReq = Math.ceil(strepReq / 6);

  return (
    <div className="flex-1 flex flex-col gap-4">

      {/* Header & Meta */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-1">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{t('nav.workspace')}</span>
            <span>/</span>
            <span>{t('nav.cropDoctor')}</span>
            <span>/</span>
            <span className="text-[#113E2E] font-bold">{t('doctor.title')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#113E2E]">{t('doctor.title')}</h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-[#113E2E] text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#1B6F49] animate-pulse"></span>
              {t('doctor.badge')}
            </span>
          </div>
          <p className="text-sm text-slate-600 max-w-2xl">
            {t('doctor.subtitle')}
          </p>
        </div>

        {/* Quick Stat Pill Group */}
        <div className="flex items-center gap-2 self-start md:self-auto bg-[#E8EFE5] p-1.5 rounded-xl shadow-xs">
          <div className="px-3.5 py-1.5 rounded-lg bg-white shadow-xs text-left">
            <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Diagnostics Today</p>
            <p className="text-lg font-bold text-[#113E2E] tabular-nums">1,428 <span className="text-xs text-[#1B6F49] font-normal">healed</span></p>
          </div>
          <div className="px-3.5 py-1.5 rounded-lg bg-white shadow-xs text-left">
            <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Model Accuracy</p>
            <p className="text-lg font-bold text-[#113E2E] tabular-nums">98.2%</p>
          </div>
        </div>
      </div>

      {actionNotice && (
        <div
          role="status"
          className="px-4 py-3 rounded-2xl bg-[#edf6ef] border border-[#bcd8c4] text-xs text-[#113E2E] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-medium">
            <span className="material-symbols-outlined notranslate text-base text-emerald-700 select-none" translate="no" aria-hidden="true">check_circle</span>
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded-lg font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Regional Alert Banner (Spodoptera Outbreak Warning) */}
      <div className="p-4 rounded-xl bg-red-50 text-red-950 border border-red-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center text-red-600 shrink-0 shadow-xs">
            <span className="material-symbols-outlined notranslate text-[22px] select-none" translate="no" aria-hidden="true">warning</span>
          </div>
          <div>
            <p className="font-bold text-sm text-red-900">High Pest Alert: Spodoptera litura (Armyworm) detected in 25km radius</p>
            <p className="text-xs text-red-800/80">
              {activeDistrict} &amp; surrounding district mandals reporting early leaf perforations in Chilli &amp; Maize parcels.
            </p>
          </div>
        </div>
        <button
          onClick={() => onNavigateTab('diseases')}
          className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors whitespace-nowrap self-end md:self-auto shadow-xs"
        >
          View Prevention Protocol
        </button>
      </div>

      {/* Primary Scanner Area (Interactive Dropzone) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-12 bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-[#DFEBDE] flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100/90 text-[#113E2E] border border-emerald-300 mb-2 text-[11px] font-bold shadow-xs tracking-wider">
                  <span className="material-symbols-outlined notranslate text-[15px] animate-pulse text-[#1B6F49] select-none" translate="no" aria-hidden="true">electric_bolt</span>
                  <span>{t('doctor.badge')}</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3FB968] animate-pulse"></span>
                </div>
                <h2 className="text-xl sm:text-[22px] text-[#113E2E] font-bold">{t('doctor.uploadTitle')}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{t('doctor.uploadSub')}</p>
              </div>
              <span className="text-xs bg-slate-100 text-[#113E2E] font-bold px-3 py-1 rounded-full border border-emerald-200/60 shadow-xs">
                Max 15MB • JPG, PNG, WEBP
              </span>
            </div>

            {/* Dropzone Container */}
            <div
              onClick={onOpenScanModal}
              className="group relative rounded-2xl p-6 sm:p-8 text-center bg-gradient-to-br from-emerald-50 via-white to-emerald-50/70 border-2 border-dashed border-[#1B6F49] hover:border-[#113E2E] hover:shadow-md transition-all cursor-pointer shadow-xs relative overflow-hidden"
            >
              <div className="absolute -right-12 -top-12 w-36 h-36 bg-emerald-200/30 rounded-full blur-2xl pointer-events-none"></div>
              <div className="absolute -left-12 -bottom-12 w-36 h-36 bg-emerald-300/20 rounded-full blur-2xl pointer-events-none"></div>

              <div className="relative z-0 flex flex-col items-center justify-center gap-3.5">
                <div className="relative flex items-center justify-center">
                  <span className="absolute w-20 h-20 rounded-full bg-emerald-400/20 animate-ping"></span>
                  <div className="w-16 h-16 rounded-2xl bg-[#113E2E] group-hover:scale-110 transition-transform flex items-center justify-center text-white shadow-md ring-4 ring-emerald-600/30">
                    <span className="material-symbols-outlined notranslate text-[36px] text-[#90d6ab] select-none" translate="no" aria-hidden="true">photo_camera</span>
                  </div>
                </div>
                <div>
                  <p className="text-lg text-[#113E2E] font-bold">{t('doctor.dragDrop')}</p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto mt-1">
                    Our neural vision model segments lesions, calculates pathogen chlorosis, and cross-references ICAR databases.
                  </p>
                </div>
                <div className="pt-1">
                  <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] text-white text-sm font-semibold shadow-md transition-all group-hover:shadow-lg">
                    <span className="material-symbols-outlined notranslate text-[18px] text-emerald-300 select-none" translate="no" aria-hidden="true">upload_file</span>
                    <span>{t('doctor.browseFiles')}</span>
                  </span>
                </div>
                <div className="flex flex-wrap justify-center items-center gap-2 pt-2">
                  <span className="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full bg-white text-[#113E2E] border border-emerald-200/60 shadow-xs font-semibold">
                    <span className="material-symbols-outlined notranslate text-[14px] text-emerald-600 select-none" translate="no" aria-hidden="true">check_circle</span> Macro focus
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full bg-white text-[#113E2E] border border-emerald-200/60 shadow-xs font-semibold">
                    <span className="material-symbols-outlined notranslate text-[14px] text-emerald-600 select-none" translate="no" aria-hidden="true">check_circle</span> Good daylight
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full bg-white text-[#113E2E] border border-emerald-200/60 shadow-xs font-semibold">
                    <span className="material-symbols-outlined notranslate text-[14px] text-emerald-600 select-none" translate="no" aria-hidden="true">check_circle</span> Sharp margins
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Scan Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5">
            <button
              onClick={onOpenScanModal}
              className="flex items-center justify-center gap-2.5 p-3 rounded-xl bg-[#F8FAF7] text-slate-800 hover:bg-white hover:border-emerald-300 border border-[#D5E1D2] transition-all text-xs font-semibold shadow-xs group"
            >
              <span className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-[#113E2E] group-hover:scale-105 transition-transform">
                <span className="material-symbols-outlined notranslate text-[18px] select-none" translate="no" aria-hidden="true">videocam</span>
              </span>
              <span>{t('doctor.liveCamera')}</span>
            </button>
            <button
              onClick={onOpenDostAi}
              className="flex items-center justify-center gap-2.5 p-3 rounded-xl bg-[#F8FAF7] text-slate-800 hover:bg-white hover:border-emerald-300 border border-[#D5E1D2] transition-all text-xs font-semibold shadow-xs group"
            >
              <span className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-[#25D366] group-hover:scale-105 transition-transform">
                <span className="material-symbols-outlined notranslate text-[18px] select-none" translate="no" aria-hidden="true">chat</span>
              </span>
              <span>{t('doctor.whatsappBot')}</span>
            </button>
            <button
              onClick={onOpenScanModal}
              className="flex items-center justify-center gap-2.5 p-3 rounded-xl bg-[#F8FAF7] text-slate-800 hover:bg-white hover:border-emerald-300 border border-[#D5E1D2] transition-all text-xs font-semibold shadow-xs group"
            >
              <span className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center text-amber-800 group-hover:scale-105 transition-transform">
                <span className="material-symbols-outlined notranslate text-[18px] select-none" translate="no" aria-hidden="true">photo_library</span>
              </span>
              <span>{t('doctor.gallery')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Active Diagnostic Case Study: Pro Diagnosis Suite */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-[#DFEBDE]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 gap-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 pb-1">
              {isAuthenticated && user ? (
                <>
                  <span className="font-mono font-bold text-slate-700 tabular-nums">SCAN ID: #KD-88421</span>
                  <span>·</span>
                  <span>{selectedCase.location}</span>
                  <span>·</span>
                  <span className="notranslate" translate="no">
                    Captured Today, {formatLiveClockTime(new Date(now.getTime() - 45 * 60_000))}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono font-bold text-slate-700">SAMPLE DOSSIER</span>
                  <span>·</span>
                  <span>{activeDistrict} Regional Reference</span>
                  <span>·</span>
                  <span>{selectedCase.crop}</span>
                </>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-serif font-bold text-[#113E2E]">Diagnostic Evaluation &amp; Treatment Protocol</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                setActionNotice(
                  isAuthenticated
                    ? `Prescription for ${selectedCase.name} shared with Area Officer K. Prasad.`
                    : `Reference treatment protocol for ${selectedCase.name} prepared for sharing.`
                )
              }
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <span className="material-symbols-outlined notranslate text-[18px] select-none" translate="no" aria-hidden="true">share</span>
              <span>Share with Field Officer</span>
            </button>
            <button
              onClick={() =>
                setActionNotice(`Prescription PDF generated for ${selectedCase.name}. Ready for download.`)
              }
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <span className="material-symbols-outlined notranslate text-[18px] select-none" translate="no" aria-hidden="true">download</span>
              <span>Export Prescription (PDF)</span>
            </button>
          </div>
        </div>

        {/* Diagnostic Details Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4">
          {/* Visual Inspection Panel */}
          <div className="lg:col-span-4 flex flex-col gap-3.5">
            <div className="relative rounded-2xl overflow-hidden shadow-sm bg-slate-100 aspect-[4/3] ring-2 ring-emerald-600/30">
              <img className="w-full h-full object-cover" src={selectedCase.image} alt={selectedCase.name} />

              {/* Viewfinder reticle brackets */}
              <div className="absolute inset-3 pointer-events-none">
                <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-emerald-400"></div>
                <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-emerald-400"></div>
                <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-emerald-400"></div>
                <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-emerald-400"></div>
              </div>

              {/* Active Scan Pulsing Pill */}
              <div className="absolute top-3 left-3 flex flex-col gap-1.5 z-10">
                <div className="px-3 py-1 rounded-full bg-[#113E2E]/95 text-white text-xs backdrop-blur-xs flex items-center gap-2 shadow-md border border-emerald-400/40">
                  <span className="w-2 h-2 rounded-full bg-[#3FB968] animate-pulse"></span>
                  <span className="font-bold tracking-wide">Active Scan Analyzed</span>
                </div>
                <div className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm w-fit">
                  <span className="material-symbols-outlined notranslate text-[13px] select-none" translate="no" aria-hidden="true">auto_awesome</span>
                  <span>{selectedCase.confidence}% Match Confidence</span>
                </div>
              </div>

              {/* Severity Badge */}
              <div className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold shadow-md border border-amber-300 flex items-center gap-1.5 z-10">
                <span className="material-symbols-outlined notranslate text-[16px] select-none" translate="no" aria-hidden="true">warning</span>
                <span>Severity: {selectedCase.severityStage}</span>
              </div>
            </div>

            {/* Pathology Attributes */}
            <div className="bg-[#F8FAF7] border border-[#DFEBDE] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Identified Pathogen:</span>
                <span className="font-bold text-[#113E2E] italic">{selectedCase.pathogen}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Common Name:</span>
                <span className="font-bold text-slate-800">{selectedCase.name}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Affected Canopy:</span>
                <span className="font-bold text-slate-800">{selectedCase.affectedCanopy}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Incubation Stage:</span>
                <span className="font-bold text-amber-700">{selectedCase.incubation}</span>
              </div>
            </div>

            {/* Environmental Context Tile */}
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-[#113E2E] shrink-0">
                <span className="material-symbols-outlined notranslate text-[20px] select-none" translate="no" aria-hidden="true">air</span>
              </div>
              <div className="text-left">
                <p className="text-xs font-bold text-[#113E2E]">Current Weather Advisory ({activeDistrict})</p>
                <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                  {current
                    ? `Wind: ${current.wind_speed_10m} km/h • Humidity: ${current.relative_humidity_2m}% • ${
                        current.wind_speed_10m <= 14 && current.precipitation === 0
                          ? 'Ideal spray window.'
                          : 'Monitor drift / rain before spraying.'
                      }`
                    : `Syncing spray telemetry for ${location.label}...`}
                </p>
              </div>
            </div>
          </div>

          {/* Treatment & Prescription Panel */}
          <div className="lg:col-span-8 flex flex-col justify-between gap-4">
            <div>
              {/* Tabbed Prescription Modules */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mb-4">
                {/* Chemical Protocol Card */}
                <div className="p-5 rounded-2xl bg-[#F8FAF7] border border-[#DFEBDE] flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-xs font-bold text-[#113E2E]">
                        Standard Chemical Rx
                      </span>
                      <span className="text-xs font-bold text-amber-600">Fast Action (24-48h)</span>
                    </div>
                    <h3 className="font-bold text-base text-[#113E2E] pt-1">{selectedCase.chemicalRx.title}</h3>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                      {selectedCase.chemicalRx.description}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center gap-2 text-slate-600 text-xs">
                    <span className="material-symbols-outlined notranslate text-[16px] text-emerald-600 select-none" translate="no" aria-hidden="true">verified</span>
                    <span>{selectedCase.chemicalRx.tag}</span>
                  </div>
                </div>

                {/* Organic / Biological Control Card */}
                <div className="p-5 rounded-2xl bg-[#F8FAF7] border border-[#DFEBDE] flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-xs font-bold text-amber-900">
                        Eco Bio-Control Rx
                      </span>
                      <span className="text-xs font-bold text-[#1B6F49]">Zero-Chemical Residue</span>
                    </div>
                    <h3 className="font-bold text-base text-[#113E2E] pt-1">{selectedCase.organicRx.title}</h3>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                      {selectedCase.organicRx.description}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center gap-2 text-slate-600 text-xs">
                    <span className="material-symbols-outlined notranslate text-[16px] text-emerald-600 select-none" translate="no" aria-hidden="true">eco</span>
                    <span>{selectedCase.organicRx.tag}</span>
                  </div>
                </div>
              </div>

              {/* Dosage Calculator Tool */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-50/80 to-[#E8EFE5] border border-emerald-200/80 mb-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-emerald-200/50">
                  <div>
                    <h4 className="font-bold text-sm text-[#113E2E]">{t('doctor.dosageTitle')}</h4>
                    <p className="text-xs text-slate-600">{t('doctor.dosageSub')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">{t('doctor.fieldArea')}:</span>
                    <div className="flex items-center rounded-xl bg-white px-3 py-1.5 shadow-xs border border-emerald-200">
                      <input
                        className="w-16 text-base font-bold text-[#113E2E] bg-transparent outline-none text-right tabular-nums"
                        id="acreage-input"
                        type="text"
                        inputMode="decimal"
                        maxLength={5}
                        aria-label="Field area in acres"
                        value={acreageInput}
                        onChange={(e) => {
                          const sanitized = sanitizeFarmHoldingInput(e.target.value);
                          setAcreageInput(sanitized);
                          const parsed = Number.parseFloat(sanitized);
                          if (Number.isFinite(parsed) && parsed > 0) {
                            setAcreage(Math.min(50, Math.max(0.5, parsed)));
                          }
                        }}
                        onBlur={() => {
                          const parsed = Number.parseFloat(acreageInput);
                          const clamped = Number.isFinite(parsed) && parsed > 0
                            ? Math.min(50, Math.max(0.5, parsed))
                            : 0.5;
                          setAcreage(clamped);
                          setAcreageInput(String(clamped));
                        }}
                      />
                      <span className="text-xs font-semibold text-slate-500 pl-1.5">Acres</span>
                    </div>
                  </div>
                </div>

                {/* Calculated Metrics */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
                  <div className="p-3 rounded-xl bg-white text-center shadow-xs border border-[#DFEBDE]">
                    <p className="text-[11px] text-slate-500 font-medium">{t('doctor.totalWater')}</p>
                    <p className="text-lg font-bold text-[#113E2E] pt-0.5 tabular-nums">{waterReq} Liters</p>
                    <p className="text-[11px] text-slate-500">{tanksReq} knapsack tanks</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white text-center shadow-xs border border-[#DFEBDE]">
                    <p className="text-[11px] text-slate-500 font-medium">Copper Oxychloride</p>
                    <p className="text-lg font-bold text-[#113E2E] pt-0.5 tabular-nums">{coReq} kg</p>
                    <p className="text-[11px] text-slate-500">50% WP Powder</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white text-center shadow-xs border border-[#DFEBDE]">
                    <p className="text-[11px] text-slate-500 font-medium">Streptocycline</p>
                    <p className="text-lg font-bold text-[#113E2E] pt-0.5 tabular-nums">{strepReq} grams</p>
                    <p className="text-[11px] text-slate-500">{pouchesReq} pouches × 6g</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Call to Action Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => setConsultModalOpen(true)}
                className="flex-1 px-6 py-3.5 rounded-xl bg-[#113E2E] hover:bg-[#0d3328] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
              >
                <span className="material-symbols-outlined notranslate text-[#E5B54F] text-[20px] select-none" translate="no" aria-hidden="true">support_agent</span>
                <span>{t('doctor.consultBtn')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenDostAi}
                className="px-6 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#113E2E] text-sm font-bold flex items-center justify-center gap-2 transition-colors border border-slate-200 cursor-pointer"
              >
                <span className="material-symbols-outlined notranslate text-[20px] select-none" translate="no" aria-hidden="true">chat</span>
                <span>Ask Dost AI</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Agronomist & KVK Scientist Fast-Connect Dock */}
      <div className="p-4 sm:p-5 rounded-3xl bg-[#E8EFE5] border border-emerald-200/80 flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-full bg-[#113E2E] overflow-hidden shrink-0 shadow-sm ring-2 ring-emerald-600/30 flex items-center justify-center text-white font-bold text-sm">
            {!avatarFailed ? (
              <img
                className="w-full h-full object-cover"
                src={kvkAgronomistPortrait}
                alt={kvkSpecialist.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span>KVK</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-base text-[#113E2E]">{kvkSpecialist.name}</h3>
              <span className="text-xs font-semibold text-[#175638]">
                {kvkSpecialist.roleLabel}
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span
                className={`text-xs font-semibold ${
                  kvkSpecialist.isDeskOpen ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {kvkSpecialist.isDeskOpen ? 'Desk Open Now' : 'After-Hours Queue'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">{kvkSpecialist.dutyText}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setConsultModalOpen(true)}
            className="flex-1 md:flex-initial px-5 py-2.5 rounded-xl bg-[#113E2E] text-white hover:bg-[#0a291f] text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined notranslate text-[18px] text-[#E5B54F] select-none" translate="no" aria-hidden="true">video_call</span>
            <span>Request Instant 1-on-1 Call</span>
          </button>
          <button
            type="button"
            onClick={onOpenDostAi}
            className="flex-1 md:flex-initial px-5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#113E2E] text-xs font-bold flex items-center justify-center gap-2 border border-emerald-300 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined notranslate text-[18px] select-none" translate="no" aria-hidden="true">chat</span>
            <span>Ask Dost AI First</span>
          </button>
        </div>
      </div>

      {/* Consult Modal */}
      {consultModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined notranslate text-emerald-700 text-2xl select-none" translate="no" aria-hidden="true">support_agent</span>
                <h3 className="font-bold text-base text-[#113E2E]">KVK Agronomist Consultation</h3>
              </div>
              <button
                type="button"
                onClick={() => setConsultModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <span className="material-symbols-outlined notranslate select-none" translate="no" aria-hidden="true">close</span>
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-600">
              <p>
                Connecting you to <strong>{kvkSpecialist.name}</strong> ({kvkSpecialist.roleLabel}) for{' '}
                <strong>{kvkSpecialist.primaryCrop}</strong> ({formatFarmHoldingAcres(acreage)}).
              </p>
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 tabular-nums space-y-1">
                <p className="font-bold text-[#113E2E]">Live Desk Status &amp; Helpline:</p>
                <p>
                  Region: <strong>{location.label}</strong>
                </p>
                <p>
                  Desk Status:{' '}
                  <strong>
                    {kvkSpecialist.isDeskOpen
                      ? `Open Now (${formatLiveClockTime(now)})`
                      : `Callback at 9:00 AM IST (${formatLiveClockTime(now)})`}
                  </strong>
                </p>
                <p>
                  Toll-Free Kisan Call Centre: <strong>1800-180-1551</strong>
                </p>
              </div>
              {isAuthenticated && user ? (
                <p className="tabular-nums">
                  A video consultation request for <strong>{kvkSpecialist.primaryCrop}</strong> in{' '}
                  <strong>{activeDistrict}</strong> has been queued. Confirmation will be sent to{' '}
                  <strong>{maskPhoneNumber(user.phone)}</strong> shortly.
                </p>
              ) : (
                <p>
                  Sign in with your mobile number to attach your crop profile and receive an SMS link for a KVK pathologist video call.
                </p>
              )}
            </div>
            <div className="pt-2 flex justify-end gap-2">
              {isAuthenticated && user ? (
                <button
                  type="button"
                  onClick={() => {
                    setConsultModalOpen(false);
                    setActionNotice(
                      `Video consult queued with ${kvkSpecialist.roleLabel} for ${maskPhoneNumber(user.phone)}.`
                    );
                  }}
                  className="px-4 py-2 bg-[#113E2E] text-white rounded-xl font-bold text-xs hover:bg-[#0a291f] cursor-pointer"
                >
                  Confirm &amp; Await Call
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConsultModalOpen(false);
                    dispatch(openAuthModal());
                  }}
                  className="px-4 py-2 bg-[#113E2E] text-white rounded-xl font-bold text-xs hover:bg-[#0a291f] cursor-pointer"
                >
                  {t('auth.signIn')} with Mobile
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

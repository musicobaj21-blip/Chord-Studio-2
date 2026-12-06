import React, { useState } from "react";
import { Check, ShieldCheck, Unlock, X } from "lucide-react";
import type { CurrencyCode, UserAccessState } from "../types/music";

interface PricingModalProps {
  isOpen: boolean;
  currentAccess: UserAccessState;
  onClose: () => void;
  onSelectPlan: (plan: UserAccessState) => void;
}

interface PlanSpec {
  id: UserAccessState["planId"];
  title: string;
  durationLabel: string;
  highlight?: string;
  priceCLP: string;
  priceUSD: string;
  description: string;
  features: string[];
  featured?: boolean;
}

const PLANS: PlanSpec[] = [
  {
    id: "single",
    title: "Single",
    durationLabel: "1 Canción · Pago único",
    priceCLP: "$2.990 CLP",
    priceUSD: "US$3",
    description: "Ideal para sacar ese tema puntual que necesitas tocar hoy.",
    features: [
      "Desbloquea canción completa sin límite de 60s",
      "Descarga PDF Cancionero con diagramas de guitarra",
      "Descarga archivo MIDI (.mid) armónico",
      "48h de ajustes y transposición, sin vencimiento",
    ],
  },
  {
    id: "month_1",
    title: "Plan 1 Mes",
    durationLabel: "30 Días · Prepago",
    priceCLP: "$9.990 CLP",
    priceUSD: "US$9,90",
    description: "Para preparar repertorio de presentaciones o ensayos intensivos.",
    features: [
      "Canciones ilimitadas durante 30 días",
      "Guitarra, Piano, Capo Inteligente y Loop A–B",
      "Exportación PDF y MIDI en todas tus pistas",
      "Sin renovación automática ni cobros sorpresa",
    ],
  },
  {
    id: "month_3",
    title: "Plan 3 Meses",
    durationLabel: "90 Días · Ahorro 17%",
    highlight: "Más Elegido",
    priceCLP: "$24.990 CLP",
    priceUSD: "US$24,90",
    description: "El favorito de guitarristas, tecladistas y estudiantes de música.",
    features: [
      "Canciones ilimitadas durante 90 días",
      "Ahorro real del 17% frente al pase mensual",
      "Exportación ilimitada de PDF Cancionero y MIDI",
      "Sin suscripción ni renovación automática",
    ],
    featured: true,
  },
  {
    id: "annual",
    title: "Plan Anual",
    durationLabel: "365 Días · Máximo Ahorro",
    highlight: "Máximo Ahorro",
    priceCLP: "$69.990 CLP",
    priceUSD: "US$69,90",
    description: "Para profesores, escuelas, bandas y productores activos todo el año.",
    features: [
      "365 días de canciones ilimitadas en todo el estudio",
      "Exportación PDF Cancionero con diagramas de guitarra/piano",
      "Exportación MIDI armónico listo para tu DAW",
      "Pago único prepago sin renovación automática",
    ],
  },
];

export const PricingModal: React.FC<PricingModalProps> = ({
  isOpen,
  currentAccess,
  onClose,
  onSelectPlan,
}) => {
  const [currency, setCurrency] = useState<CurrencyCode>("CLP");

  if (!isOpen) return null;

  const activatePlan = (plan: PlanSpec) => {
    onSelectPlan({
      unlocked: true,
      planId: plan.id,
      planLabel: `${plan.title} (${plan.durationLabel.split("·")[0].trim()})`,
      previewLimitSec: Infinity,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-modal-title"
    >
      <div className="relative w-full max-w-5xl rounded-2xl bg-[#0D1017] border border-white/[0.1] p-6 sm:p-8 my-auto shadow-2xl">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar planes"
          className="absolute top-5 right-5 w-9 h-9 rounded-lg bg-[#141822] border border-white/[0.08] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="max-w-2xl">
          <div className="text-xs font-semibold text-[#FF6B1A] mb-1.5">
            Planes Prepago · Filosofía Rumie Pro Mastering
          </div>
          <h2
            id="pricing-modal-title"
            className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance"
          >
            Tu música, tus tiempos.
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-2 leading-relaxed">
            Saca tus canciones sin límites durante tu plan, sin renovaciones automáticas.
          </p>
        </div>

        {/* Currency Switcher (CLP default) */}
        <div className="flex flex-wrap items-center justify-between gap-4 mt-6 pb-5 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400 font-medium">Moneda:</span>
            <div className="inline-flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-1 text-xs">
              <button
                type="button"
                onClick={() => setCurrency("CLP")}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  currency === "CLP"
                    ? "bg-[#F25100] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                CLP ($)
              </button>
              <button
                type="button"
                onClick={() => setCurrency("USD")}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  currency === "USD"
                    ? "bg-[#F25100] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                USD (US$)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#10B981]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Sin tarjetas guardadas · Sin suscripciones ocultas</span>
          </div>
        </div>

        {/* 4 Prepaid Plan Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {PLANS.map((plan) => {
            const isActive = currentAccess.planId === plan.id && currentAccess.unlocked;
            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-xl p-5 border transition-colors ${
                  plan.featured
                    ? "bg-[#141822] border-[#F25100]/75 shadow-[0_0_28px_rgba(242,81,0,0.18)]"
                    : "bg-[#11151E] border-white/[0.08]"
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-bold text-white">{plan.title}</h3>
                    {plan.highlight && (
                      <span
                        className={`text-[11px] font-semibold ${
                          plan.featured ? "text-[#FF6B1A]" : "text-[#10B981]"
                        }`}
                      >
                        {plan.highlight}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{plan.durationLabel}</div>

                  <div className="mt-4 mb-3">
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-white tracking-tight">
                      {currency === "CLP" ? plan.priceCLP : plan.priceUSD}
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      {plan.description}
                    </p>
                  </div>

                  <ul className="space-y-2 mt-4 pt-4 border-t border-white/[0.06] text-xs text-slate-300">
                    {plan.features.map((feat, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => activatePlan(plan)}
                  className={`mt-6 w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-[#10B981] text-[#06070A]"
                      : plan.featured
                      ? "bg-[#F25100] hover:bg-[#FF6B1A] text-white shadow-[0_0_18px_rgba(242,81,0,0.35)]"
                      : "bg-[#1A202E] hover:bg-[#232B3D] text-white border border-white/[0.08]"
                  }`}
                >
                  {isActive ? "Plan Activo" : `Elegir ${plan.title}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Local Sandbox Unlock Footer for immediate PDF/MIDI & >60s testing */}
        <div className="mt-6 pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>
            Alianza Rumie Music Tools × Instituto de las Artes de Chile · También puedes usar{" "}
            <code className="font-mono text-slate-300">?admin=1</code> en la URL.
          </span>
          <button
            type="button"
            onClick={() => {
              onSelectPlan({
                unlocked: true,
                planId: "admin_test",
                planLabel: "Modo Prueba Local Desbloqueado",
                previewLimitSec: Infinity,
              });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141822] border border-[#10B981]/40 text-[#10B981] hover:bg-[#10B981]/15 font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Unlock className="w-3.5 h-3.5" />
            Simular Desbloqueo Local (Probar PDF y MIDI)
          </button>
        </div>
      </div>
    </div>
  );
};

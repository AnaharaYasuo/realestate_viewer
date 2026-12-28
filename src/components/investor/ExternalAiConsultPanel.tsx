'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import {
  EXTERNAL_AI_PROVIDERS,
  EXTERNAL_AI_TEMPLATES,
  buildCompactAiPrompt,
  buildExternalAiUrl,
  buildFullAiPrompt,
  type ExternalAiPropertyContext,
  type ExternalAiTemplateId,
} from '@/lib/domain/externalAiPrompt';

interface ExternalAiConsultPanelProps {
  context: ExternalAiPropertyContext;
  /** Visual accent aligned with EstateScope role hierarchy ('owner' = purple, 'public' = blue) */
  accent?: 'owner' | 'public';
  /** Compact density for narrower side panes */
  compact?: boolean;
}

export default function ExternalAiConsultPanel({
  context,
  accent = 'owner',
  compact = false,
}: Readonly<ExternalAiConsultPanelProps>) {
  const [templateId, setTemplateId] = useState<ExternalAiTemplateId>('overall');
  const [customNote, setCustomNote] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedFull, setCopiedFull] = useState(false);

  const activeTemplate = useMemo(
    () => EXTERNAL_AI_TEMPLATES.find((t) => t.id === templateId) ?? EXTERNAL_AI_TEMPLATES[0],
    [templateId]
  );

  const fullPrompt = useMemo(
    () => buildFullAiPrompt(context, templateId, customNote),
    [context, templateId, customNote]
  );

  const compactPrompt = useMemo(
    () => buildCompactAiPrompt(context, templateId, customNote),
    [context, templateId, customNote]
  );

  const providerLinks = useMemo(
    () =>
      EXTERNAL_AI_PROVIDERS.map((provider) => ({
        ...provider,
        href: buildExternalAiUrl(provider.id, compactPrompt),
        isRecommended: provider.recommendedFor === templateId,
      })),
    [compactPrompt, templateId]
  );

  const isOwnerAccent = accent === 'owner';
  const activeTabCls = isOwnerAccent
    ? 'bg-[#5109ad] border-[#5109ad] text-white'
    : 'bg-[#00428c] border-[#00428c] text-white';
  const badgeCls = isOwnerAccent
    ? 'bg-[#f1eafa] border-[#6f23d0] text-[#5109ad]'
    : 'bg-[#f0f9ff] border-[#00428c] text-[#00428c]';
  const recommendedBorderCls = isOwnerAccent
    ? 'border-2 border-[#5109ad]'
    : 'border-2 border-[#00428c]';
  const containerPaddingCls = compact ? 'p-3' : 'p-4';

  const copyFullPrompt = async (notice: string, markCopiedButton = false) => {
    try {
      await navigator.clipboard.writeText(fullPrompt);
      setStatusMessage(notice);
      if (markCopiedButton) {
        setCopiedFull(true);
        setTimeout(() => setCopiedFull(false), 2200);
      }
      setTimeout(() => {
        setStatusMessage((prev) => (prev === notice ? null : prev));
      }, 3500);
    } catch {
      // Ignore clipboard permission errors in restricted/headless contexts
    }
  };

  return (
    <section
      aria-label="外部AIで深掘り相談"
      className={`rounded-lg bg-white border border-[#7f7f7f] space-y-3 ${containerPaddingCls}`}
    >
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-0.5">
          <h3 className="text-[15px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5">
            <Sparkles
              className={`w-4 h-4 shrink-0 ${isOwnerAccent ? 'text-[#5109ad]' : 'text-[#00428c]'}`}
            />
            <span>外部AIでセカンドオピニオン相談</span>
          </h3>
          <p className="text-[12px] text-[#4d4d4d] leading-relaxed">
            観点を選んでAIを開くと要約プロンプトが自動入力され、詳細版もクリップボードに同時コピーされます。
          </p>
        </div>
        <span
          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold shrink-0 ${badgeCls}`}
        >
          プロンプト自動プリセット
        </span>
      </div>

      {/* 4 Consultation Template Switcher */}
      <div className="space-y-1.5">
        <div className="text-[12px] font-bold text-[#1a1a1a]">相談テンプレート（観点）</div>
        <div
          role="tablist"
          aria-label="相談テンプレート切替"
          className="flex flex-wrap gap-1.5"
        >
          {EXTERNAL_AI_TEMPLATES.map((tpl) => {
            const selected = tpl.id === templateId;
            return (
              <button
                key={tpl.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTemplateId(tpl.id)}
                className={`min-h-[44px] px-3 rounded-lg border text-[12px] font-bold cursor-pointer transition-colors ${
                  selected
                    ? activeTabCls
                    : 'bg-white border-[#7f7f7f] text-[#1a1a1a] hover:bg-[#f2f2f2]'
                }`}
              >
                {tpl.shortLabel}
              </button>
            );
          })}
        </div>
        <p className="text-[12px] text-[#4d4d4d] leading-relaxed">
          {activeTemplate.description}
        </p>
      </div>

      {/* 4 Preset-Capable External AI Launchers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {providerLinks.map((provider) => {
          const borderCls = provider.isRecommended ? recommendedBorderCls : 'border-[#4d4d4d]';
          return (
            <a
              key={provider.id}
              href={provider.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                void copyFullPrompt(
                  `${provider.name} を開きました（詳細版プロンプトもコピー済みです）`
                )
              }
              className={`min-h-[44px] px-3 py-2 rounded-lg border bg-white hover:bg-[#f2f2f2] inline-flex items-center justify-between gap-2 transition-colors ${borderCls}`}
            >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="es-link text-[13px] font-bold truncate">
                {provider.actionLabel}
              </span>
              {provider.isRecommended && (
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${badgeCls}`}
                >
                  おすすめ
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#4d4d4d] shrink-0">
              <span>{provider.badge}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#00118f]" />
            </span>
            </a>
          );
        })}
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg bg-[#e6f5ec] border border-[#1d8b56] px-3 py-2 text-[12px] font-bold text-[#115a36]"
        >
          {statusMessage}
        </div>
      )}

      {/* Preview / Custom Note & Full Copy Row */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          aria-expanded={showPreview}
          onClick={() => setShowPreview((v) => !v)}
          className="min-h-[44px] px-3 rounded-lg border border-[#7f7f7f] bg-[#f2f2f2] hover:bg-[#e6e6e6] text-[12px] font-bold text-[#1a1a1a] inline-flex items-center gap-1.5 cursor-pointer"
        >
          {showPreview ? (
            <ChevronUp className="w-4 h-4 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" />
          )}
          <span>プロンプト確認・追記</span>
        </button>

        <button
          type="button"
          onClick={() =>
            void copyFullPrompt('フル版プロンプトをクリップボードにコピーしました', true)
          }
          className={`flex-1 min-h-[44px] px-3 rounded-lg border bg-white hover:bg-[#f2f2f2] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            isOwnerAccent
              ? 'border-[#5109ad] text-[#5109ad]'
              : 'border-[#00428c] text-[#00428c]'
          }`}
        >
          {copiedFull ? (
            <>
              <Check className="w-4 h-4 text-[#115a36] shrink-0" />
              <span className="text-[#115a36]">フル版をコピーしました</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span>フル版プロンプトをコピー</span>
            </>
          )}
        </button>
      </div>

      {showPreview && (
        <div className="space-y-2.5 pt-2 border-t border-[#949494]">
          <div className="space-y-1">
            <label
              htmlFor={`external-ai-custom-note-${context.propertyName}`}
              className="block text-[12px] font-bold text-[#1a1a1a]"
            >
              追加で聞きたいポイント（任意・URLプリセットとフル版の両方に反映）
            </label>
            <input
              id={`external-ai-custom-note-${context.propertyName}`}
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="例: 築古RCの10年後出口と大規模修繕コストを厳しめに試算して"
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#4d4d4d] bg-white text-[14px] text-[#1a1a1a]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] text-[#4d4d4d]">
              <span className="font-bold text-[#1a1a1a]">
                自動生成プロンプト（フル版・コピー用）
              </span>
              <span className="es-numeric">{fullPrompt.length}文字</span>
            </div>
            <pre className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-3 text-[12px] text-[#1a1a1a] whitespace-pre-wrap break-words leading-relaxed max-h-[260px] overflow-y-auto font-sans">
              {fullPrompt}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}

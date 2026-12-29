'use client';

import { useMemo, useState } from 'react';
import {
  Camera,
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

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const result: string[] = [];
  for (const rawLine of text.split('\n')) {
    if (!rawLine) {
      result.push('');
      continue;
    }
    let current = '';
    for (const ch of rawLine) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        result.push(current);
        current = ch;
      } else {
        current = next;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

async function renderPromptCaptureBlob(
  headerTitle: string,
  templateLabel: string,
  promptText: string,
  accentHex: string
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const width = 920;
  const padX = 36;
  const headerH = 64;
  const lineHeight = 28;
  const fontBody = '500 18px "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';
  const fontHeader = '700 20px "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';
  const fontMeta = '600 14px "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;
  mCtx.font = fontBody;
  const lines = wrapCanvasText(mCtx, promptText, width - padX * 2);

  const bodyPadTop = 24;
  const footerH = 40;
  const height = headerH + bodyPadTop + lines.length * lineHeight + footerH + 20;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(dpr, dpr);

  // Card background & border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, width, headerH);

  // Header text
  ctx.fillStyle = '#ffffff';
  ctx.font = fontHeader;
  ctx.fillText(headerTitle, padX, 39);
  ctx.font = fontMeta;
  const badgeText = `観点: ${templateLabel}`;
  const badgeW = ctx.measureText(badgeText).width;
  ctx.fillText(badgeText, width - padX - badgeW, 38);

  // Body text
  ctx.fillStyle = '#1a1a1a';
  ctx.font = fontBody;
  let y = headerH + bodyPadTop + 18;
  for (const line of lines) {
    if (line.startsWith('URL: ')) {
      ctx.fillStyle = '#00118f';
    } else if (line.startsWith('物件: ') || line.startsWith('条件: ') || line.startsWith('査定: ')) {
      ctx.fillStyle = '#1a1a1a';
    } else {
      ctx.fillStyle = '#262626';
    }
    ctx.fillText(line, padX, y);
    y += lineHeight;
  }

  // Footer
  ctx.strokeStyle = '#d9d9d9';
  ctx.beginPath();
  ctx.moveTo(padX, height - footerH);
  ctx.lineTo(width - padX, height - footerH);
  ctx.stroke();
  ctx.fillStyle = '#666666';
  ctx.font = fontMeta;
  ctx.fillText(
    `EstateScope セカンドオピニオン用キャプチャ（${promptText.length}文字）`,
    padX,
    height - 15
  );

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const [copiedImage, setCopiedImage] = useState(false);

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
  const accentHex = isOwnerAccent ? '#5109ad' : '#00428c';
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
  const captureBtnIdleCls = isOwnerAccent
    ? 'bg-[#5109ad] border-[#5109ad] text-white hover:bg-[#3f0787]'
    : 'bg-[#00428c] border-[#00428c] text-white hover:bg-[#00316b]';
  const captureBtnCls = copiedImage
    ? 'bg-[#e6f5ec] border-[#1d8b56] text-[#115a36]'
    : captureBtnIdleCls;

  const flashStatus = (notice: string) => {
    setStatusMessage(notice);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === notice ? null : prev));
    }, 4000);
  };

  const copyFullPrompt = async (notice: string, markCopiedButton = false) => {
    try {
      await navigator.clipboard.writeText(fullPrompt);
      flashStatus(notice);
      if (markCopiedButton) {
        setCopiedFull(true);
        setTimeout(() => setCopiedFull(false), 2200);
      }
    } catch {
      // Ignore clipboard permission errors in restricted/headless contexts
    }
  };

  const copyPromptCapture = async () => {
    const blob = await renderPromptCaptureBlob(
      'EstateScope 物件ブリーフ',
      activeTemplate.shortLabel,
      fullPrompt,
      accentHex
    );
    if (!blob) return;

    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImage(true);
        setTimeout(() => setCopiedImage(false), 2500);
        flashStatus('プロンプト画像をコピーしました。AIの入力欄で Ctrl+V（⌘+V）して貼り付けできます。');
        return;
      }
    } catch {
      // Fallback to PNG download if clipboard image write is unsupported
    }
    downloadBlob(blob, 'estatescope-prompt-capture.png');
    flashStatus('プロンプト画像をPNG保存しました。AIの入力欄へドラッグ＆ドロップして添付できます。');
  };

  return (
    <section
      aria-label="外部AIで深掘り相談"
      className={`@container rounded-lg bg-white border border-[#7f7f7f] space-y-3 ${containerPaddingCls}`}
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
            AI起動でURL＋簡潔プロンプトを自動入力。画像キャプチャをコピーしてLLM入力欄へ直接貼付も可能です。
          </p>
        </div>
        <span
          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold shrink-0 ${badgeCls}`}
        >
          URL先頭・簡潔版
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
      <div className="grid grid-cols-1 @xs:grid-cols-2 gap-2">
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
                  `${provider.name} を開きました（プロンプトもコピー済みです）`
                )
              }
              className={`min-h-[44px] w-full px-3 py-2 rounded-lg border bg-white hover:bg-[#f2f2f2] flex flex-col justify-center gap-1 transition-colors ${borderCls}`}
            >
              <span className="flex items-center justify-between gap-2 w-full min-w-0">
                <span className="inline-flex items-center flex-wrap gap-1.5 min-w-0">
                  <span className="es-link text-[13px] font-bold leading-snug">
                    {provider.name}
                  </span>
                  {provider.isRecommended && (
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold leading-none whitespace-nowrap shrink-0 ${badgeCls}`}
                    >
                      おすすめ
                    </span>
                  )}
                </span>
                <ExternalLink
                  className="w-3.5 h-3.5 text-[#00118f] shrink-0"
                  aria-hidden="true"
                />
              </span>
              <span className="text-[11px] text-[#4d4d4d] leading-snug">
                {provider.badge}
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

      {/* Preview / Text Copy / Image Capture Copy Row */}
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
          <span>確認・追記</span>
        </button>

        <button
          type="button"
          onClick={() =>
            void copyFullPrompt('プロンプト（テキスト）をコピーしました', true)
          }
          className={`flex-1 min-w-[130px] min-h-[44px] px-3 rounded-lg border bg-white hover:bg-[#f2f2f2] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            isOwnerAccent
              ? 'border-[#5109ad] text-[#5109ad]'
              : 'border-[#00428c] text-[#00428c]'
          }`}
        >
          {copiedFull ? (
            <>
              <Check className="w-4 h-4 text-[#115a36] shrink-0" />
              <span className="text-[#115a36]">コピー済み</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span>テキストコピー</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void copyPromptCapture()}
          className={`flex-1 min-w-[165px] min-h-[44px] px-3 rounded-lg border text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${captureBtnCls}`}
        >
          {copiedImage ? (
            <>
              <Check className="w-4 h-4 shrink-0" />
              <span>画像コピー済み</span>
            </>
          ) : (
            <>
              <Camera className="w-4 h-4 shrink-0" />
              <span>キャプチャ画像コピー</span>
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
              追加で聞きたいポイント（任意・URLプリセットとキャプチャ両方に反映）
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
                自動生成プロンプト（簡潔版・URL先頭）
              </span>
              <span className="es-numeric">{fullPrompt.length}文字</span>
            </div>
            <pre className="rounded-lg bg-[#f2f2f2] border border-[#949494] p-3 text-[12px] text-[#1a1a1a] whitespace-pre-wrap break-words leading-relaxed max-h-[240px] overflow-y-auto font-sans">
              {fullPrompt}
            </pre>
            <p className="text-[11px] text-[#4d4d4d]">
              ※「キャプチャ画像コピー」を押すと上記プロンプトをPNG画像としてクリップボードへコピーします。ChatGPT / Claude / Perplexity 等の入力欄で Ctrl+V（Macは ⌘+V）してそのまま貼り付けられます。
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

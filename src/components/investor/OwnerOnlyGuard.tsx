'use client';

import Link from 'next/link';
import { Lock, ArrowLeft } from 'lucide-react';
import { useInvestorApp } from '@/components/investor/InvestorProvider';

export default function OwnerOnlyGuard({
  featureName,
}: {
  featureName: string;
}) {
  const { openAuthModal, role } = useInvestorApp();

  return (
    <div className="max-w-[640px] mx-auto my-8 bg-white border border-[#7f7f7f] rounded-xl p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-lg bg-[#f1eafa] border border-[#6f23d0] text-[#5109ad] flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#f1eafa] text-[#5109ad] text-[12px] font-bold">
            OWNER 専用エリア
          </span>
          <h1 className="text-[20px] font-bold text-[#1a1a1a] leading-snug">
            {featureName}はオーナー専用機能です
          </h1>
          <p className="text-[14px] text-[#4d4d4d] leading-relaxed">
            現在のロールは{' '}
            <strong className="text-[#1a1a1a]">
              {role === 'member' ? '一般会員（Member）' : 'ゲスト（Guest）'}
            </strong>{' '}
            です。トリアージ仕分け・融資/30:35:35税務試算・即席URL診断・比較決裁ボード・管理設定はオーナー権限ログイン時のみ利用できます。
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() =>
            openAuthModal(`${featureName}を利用するにはオーナー権限でのログインが必要です。`)
          }
          className="min-h-[44px] px-5 rounded-lg bg-[#5109ad] hover:bg-[#3f0786] text-white text-[14px] font-bold cursor-pointer"
        >
          オーナーアカウントでログイン
        </button>
        <Link
          href="/triage"
          className="min-h-[44px] px-4 rounded-lg border border-[#4d4d4d] bg-white hover:bg-[#f2f2f2] text-[#1a1a1a] text-[14px] font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>日次フィードへ戻る</span>
        </Link>
      </div>
    </div>
  );
}

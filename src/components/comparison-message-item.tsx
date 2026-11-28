'use client';

import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Crown,
  Eye,
  RefreshCw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThinkingAccordion } from '@/components/thinking-accordion';
import { ComparisonResponse, Message } from '@/lib/chat-sessions';
import {
  formatEstimatedCost,
  formatTokenCount,
  MARKDOWN_COMPONENTS,
  REHYPE_PLUGINS,
  REMARK_PLUGINS,
} from './chat-message-item';
import { cn } from '@/lib/utils';

export interface ComparisonModelInfo {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
}

export interface ComparisonMessageItemProps {
  message: Message;
  index: number;
  models: ComparisonModelInfo[];
  onCopy: (text: string) => void;
  onPickWinner?: (messageIndex: number, modelId: string) => void;
  onRetryModel?: (messageIndex: number, modelId: string) => void;
  isLoading?: boolean;
}

const MODEL_COLOR_BADGES = [
  {
    bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
    text: 'text-indigo-600 dark:text-indigo-400',
    border: 'border-indigo-500/30',
    ring: 'ring-indigo-500/20',
    label: 'Model A',
  },
  {
    bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
    text: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-emerald-500/30',
    ring: 'ring-emerald-500/20',
    label: 'Model B',
  },
  {
    bg: 'bg-amber-500/10 dark:bg-amber-500/20',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-500/30',
    ring: 'ring-amber-500/20',
    label: 'Model C',
  },
];

export function ComparisonMessageItemComponent({
  message,
  index,
  models,
  onCopy,
  onPickWinner,
  onRetryModel,
  isLoading,
}: ComparisonMessageItemProps) {
  const responses = message.comparisonResponses || [];
  const [activeTab, setActiveTab] = useState<string>(responses[0]?.modelId || '');
  const [showAllAfterWinner, setShowAllAfterWinner] = useState(false);

  if (responses.length === 0) return null;

  const resolvedActiveTab = responses.some((r) => r.modelId === activeTab)
    ? activeTab
    : responses[0]?.modelId || '';
  const winnerId = message.winnerModelId;
  const isWinnerViewActive = winnerId && !showAllAfterWinner;
  const winnerModel = models.find((m) => m.id === winnerId);

  // Helper to get friendly name
  const getModelName = (modelId: string) => {
    return models.find((m) => m.id === modelId)?.name || modelId;
  };

  const getModelContext = (modelId: string) => {
    const model = models.find((m) => m.id === modelId);
    if (!model?.context_length) return null;
    return `${Math.round(model.context_length / 1024)}k`;
  };

  // Determine grid columns based on count
  const columnCount = responses.length;
  const gridClasses =
    columnCount === 2
      ? 'grid-cols-1 lg:grid-cols-2'
      : columnCount === 3
        ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
        : 'grid-cols-1';

  return (
    <div className="group relative flex w-full flex-col space-y-3">
      {/* Comparison Arena Header Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 items-center gap-1.5 rounded-full border border-border/60 bg-muted/40 px-2.5 text-[11px] font-semibold text-foreground backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)] dark:border-white/10 dark:bg-white/[0.04]">
            <Trophy className="h-3 w-3 text-amber-500" />
            <span>Model Comparison ({columnCount} models)</span>
          </div>

          {winnerId && (
            <div className="flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 backdrop-blur-md">
              <Crown className="h-3 w-3" />
              <span>Winner: {winnerModel?.name || winnerId}</span>
            </div>
          )}
        </div>

        {winnerId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowAllAfterWinner((prev) => !prev)}
            className="h-6 gap-1 rounded-lg px-2 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <Eye className="h-3 w-3" />
            <span>{showAllAfterWinner ? 'Show winner only' : 'View all models'}</span>
          </Button>
        )}

        {/* Mobile View Tab Switcher (Visible on small screens) */}
        {!isWinnerViewActive && columnCount > 1 && (
          <div className="flex items-center gap-1 lg:hidden">
            {responses.map((resp, i) => {
              const badgeStyle = MODEL_COLOR_BADGES[i % MODEL_COLOR_BADGES.length];
              const isActive = resolvedActiveTab === resp.modelId;
              return (
                <button
                  key={`${resp.modelId}-${i}`}
                  type="button"
                  onClick={() => setActiveTab(resp.modelId)}
                  className={cn(
                    'rounded-lg px-2 py-0.5 text-[10px] font-semibold transition-all',
                    isActive
                      ? 'border border-border/70 bg-card font-bold text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span className={badgeStyle.text}>{badgeStyle.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Comparison Grid View */}
      <div
        className={cn(
          'grid gap-3.5 items-stretch',
          isWinnerViewActive ? 'grid-cols-1' : gridClasses
        )}
      >
        {responses.map((resp, i) => {
          const isWinner = winnerId === resp.modelId;
          if (isWinnerViewActive && !isWinner) {
            return null;
          }

          const badgeStyle = MODEL_COLOR_BADGES[i % MODEL_COLOR_BADGES.length];
          const isSelectedTabOnMobile = resolvedActiveTab === resp.modelId;

          const isStreamingThisResponse = Boolean(resp.isStreaming);
          const hasReasoning = Boolean(resp.reasoning);
          const isThinkingStreaming = isStreamingThisResponse && !resp.content && hasReasoning;

          return (
            <div
              key={`${resp.modelId}-${i}`}
              className={cn(
                'relative flex flex-col justify-between rounded-2xl border transition-all duration-200',
                isWinner
                  ? 'border-amber-500/50 bg-card/85 shadow-[0_8px_32px_rgba(245,158,11,0.1),inset_0_1px_1px_rgba(255,255,255,0.2)] dark:border-amber-500/40 dark:bg-zinc-900/80'
                  : 'border-border/60 bg-card/65 shadow-[0_8px_32px_rgba(0,0,0,0.04),inset_0_1px_1px_rgba(255,255,255,0.2)] dark:border-white/10 dark:bg-zinc-900/50',
                'backdrop-blur-xl',
                // On mobile, hide non-selected tab if not winner view
                !isWinnerViewActive && !isSelectedTabOnMobile && 'hidden lg:flex'
              )}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between border-b border-border/40 px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      'flex h-5 items-center rounded-md border px-1.5 text-[10px] font-bold uppercase tracking-wider',
                      badgeStyle.bg,
                      badgeStyle.text,
                      badgeStyle.border
                    )}
                  >
                    {badgeStyle.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-xs font-semibold text-foreground"
                      title={resp.modelId}
                    >
                      {getModelName(resp.modelId)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {getModelContext(resp.modelId) && (
                    <span className="rounded border border-border/50 bg-muted/30 px-1.5 py-0.2 font-mono text-[9px] text-muted-foreground">
                      {getModelContext(resp.modelId)}
                    </span>
                  )}
                  {isStreamingThisResponse && (
                    <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </div>
              </div>

              {/* Column Body */}
              <div className="flex-1 p-3.5">
                {/* Error Banner if model failed */}
                {resp.error ? (
                  <div className="my-2 flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-semibold">Generation Failed</p>
                        <p className="text-[11px] opacity-90 leading-relaxed">{resp.error}</p>
                      </div>
                    </div>
                    {onRetryModel && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onRetryModel(index, resp.modelId)}
                        disabled={isLoading}
                        className="self-start h-6 gap-1 rounded-md border-destructive/30 bg-destructive/15 px-2 text-[10px] text-destructive hover:bg-destructive/25"
                      >
                        <RefreshCw className="h-2.5 w-2.5" />
                        <span>Retry this model</span>
                      </Button>
                    )}
                  </div>
                ) : null}

                {/* Reasoning Accordion */}
                {hasReasoning ? (
                  <ThinkingAccordion
                    thinking={resp.reasoning}
                    isStreaming={isThinkingStreaming}
                    durationMs={resp.reasoningTimeMs}
                  />
                ) : null}

                {/* Markdown Content */}
                {resp.content ? (
                  <div className="prose prose-zinc dark:prose-invert max-w-none text-[13px] leading-relaxed break-words">
                    <ReactMarkdown
                      remarkPlugins={REMARK_PLUGINS}
                      rehypePlugins={REHYPE_PLUGINS}
                      components={MARKDOWN_COMPONENTS}
                    >
                      {resp.content}
                    </ReactMarkdown>
                  </div>
                ) : isStreamingThisResponse && !hasReasoning ? (
                  <div className="flex items-center gap-1.5 py-4 text-xs text-muted-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-foreground animate-ping" />
                    <span>Thinking & generating...</span>
                  </div>
                ) : null}
              </div>

              {/* Column Footer */}
              <div className="mt-auto flex items-center justify-between border-t border-border/40 bg-muted/20 px-3.5 py-2 text-xs">
                {/* Usage Telemetry */}
                <div>
                  {resp.usage ? (
                    <span
                      className="font-mono text-[10px] text-muted-foreground/80"
                      title={`In: ${resp.usage.inputTokens.toLocaleString()} · Out: ${resp.usage.outputTokens.toLocaleString()}`}
                    >
                      {formatTokenCount(resp.usage.inputTokens)} in · {formatTokenCount(resp.usage.outputTokens)} out
                      {resp.usage.estimatedCost !== null
                        ? ` · ≈ ${formatEstimatedCost(resp.usage.estimatedCost)}`
                        : ''}
                    </span>
                  ) : (
                    <span />
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1">
                  {onPickWinner && !isWinner && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onPickWinner(index, resp.modelId)}
                      disabled={isLoading || !resp.content}
                      className="h-6 gap-1 rounded-lg px-2 text-[10.5px] font-medium text-muted-foreground hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
                      title="Select this answer as the winner"
                    >
                      <Trophy className="h-3 w-3" />
                      <span>Pick Winner</span>
                    </Button>
                  )}

                  {onRetryModel && (
                    <button
                      type="button"
                      onClick={() => onRetryModel(index, resp.modelId)}
                      disabled={isLoading}
                      aria-label="Retry this model"
                      title="Retry this model"
                      className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onCopy(resp.content)}
                    disabled={!resp.content}
                    aria-label="Copy response"
                    title="Copy response"
                    className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const ComparisonMessageItem = React.memo(
  ComparisonMessageItemComponent,
  (prev, next) => {
    if (prev.message !== next.message) return false;
    if (prev.index !== next.index) return false;
    if (prev.isLoading !== next.isLoading) return false;
    if (prev.models !== next.models) return false;
    if (prev.onCopy !== next.onCopy) return false;
    if (prev.onPickWinner !== next.onPickWinner) return false;
    if (prev.onRetryModel !== next.onRetryModel) return false;
    return true;
  }
);

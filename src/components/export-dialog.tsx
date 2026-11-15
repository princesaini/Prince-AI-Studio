'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, FileJson, FileText, Split, Trophy } from 'lucide-react';
import { Message, ChatSession } from '@/lib/chat-sessions';
import { formatEstimatedCost, formatTokenCount, parseContentAndThinking } from './chat-message-item';

export interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: ChatSession | null;
  messages: Message[];
  models: { id: string; name?: string }[];
}

export function ExportDialog({
  open,
  onOpenChange,
  session,
  messages,
  models,
}: ExportDialogProps) {
  // Helper to get friendly model name
  const getModelName = (modelId?: string) => {
    if (!modelId) return 'Unknown';
    return models.find((m) => m.id === modelId)?.name || modelId;
  };

  // Find all distinct models involved in comparisons
  const comparisonModels: string[] = Array.from(
    new Set(
      messages.flatMap((m) =>
        m.comparisonResponses ? m.comparisonResponses.map((r) => r.modelId) : []
      )
    )
  );

  const downloadFile = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onOpenChange(false);
  };

  const titleSlug = session?.title
    ? session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)
    : 'prince-ai-studio';
  const dateStr = new Date().toISOString().slice(0, 10);

  // 1. Export Full Comparison Report (Markdown)
  const handleExportFullComparison = () => {
    const lines: string[] = [
      `# ${session?.title || 'Model Comparison Report'}`,
      '',
      `**Export Date:** ${new Date().toLocaleString()}`,
      `**Compared Models:** ${comparisonModels.map(getModelName).join(' vs ')}`,
      '',
      '---',
      '',
    ];

    let turnNumber = 1;

    for (const msg of messages) {
      if (msg.role === 'user') {
        lines.push(`## 🧑 Prompt ${turnNumber}`, '', msg.content, '');
        if (msg.attachments && msg.attachments.length > 0) {
          lines.push(`*Attachments: ${msg.attachments.map((a) => a.name).join(', ')}*`, '');
        }
        turnNumber++;
      } else if (msg.comparisonResponses && msg.comparisonResponses.length > 0) {
        lines.push('### 📊 Model Responses', '');
        for (const resp of msg.comparisonResponses) {
          const mName = getModelName(resp.modelId);
          const isWinner = msg.winnerModelId === resp.modelId;
          lines.push(`#### 🤖 ${mName} (${resp.modelId})${isWinner ? ' 🏆 [Selected Winner]' : ''}`);

          if (resp.usage) {
            lines.push(
              `*Usage: ${resp.usage.inputTokens.toLocaleString()} in · ${resp.usage.outputTokens.toLocaleString()} out${
                resp.usage.estimatedCost !== null
                  ? ` · Cost: ${formatEstimatedCost(resp.usage.estimatedCost)}`
                  : ''
              }*`,
              ''
            );
          }

          if (resp.reasoning) {
            lines.push(
              '> **Thinking Process:**',
              ...resp.reasoning.split('\n').map((l) => `> ${l}`),
              ''
            );
          }

          lines.push(resp.content || '*(No response)*', '');
          lines.push('---', '');
        }
      } else {
        // Standard assistant message
        const modelLabel = getModelName(msg.modelId);
        lines.push(`### 🤖 ${modelLabel}`, '');
        const { displayReasoning, displayContent } = parseContentAndThinking(msg);
        if (displayReasoning) {
          lines.push(
            '> **Thinking Process:**',
            ...displayReasoning.split('\n').map((l) => `> ${l}`),
            ''
          );
        }
        lines.push(displayContent, '');
      }
    }

    downloadFile(lines.join('\n'), `${titleSlug}-comparison-${dateStr}.md`, 'text/markdown');
  };

  // 2. Export Single Model Thread (Markdown)
  const handleExportSingleModel = (targetModelId: string) => {
    const targetName = getModelName(targetModelId);
    const lines: string[] = [
      `# ${session?.title || 'Chat'} (${targetName})`,
      '',
      `**Model:** ${targetName} (${targetModelId})`,
      `**Export Date:** ${new Date().toLocaleString()}`,
      '',
      '---',
      '',
    ];

    for (const msg of messages) {
      if (msg.role === 'user') {
        lines.push('## 🧑 You', '', msg.content, '');
      } else if (msg.comparisonResponses && msg.comparisonResponses.length > 0) {
        const resp = msg.comparisonResponses.find((r) => r.modelId === targetModelId);
        if (resp) {
          lines.push(`## 🤖 ${targetName}`, '');
          if (resp.reasoning) {
            lines.push(
              '> **Thinking Process:**',
              ...resp.reasoning.split('\n').map((l) => `> ${l}`),
              ''
            );
          }
          lines.push(resp.content, '');
          if (resp.usage) {
            lines.push(
              `> *${resp.usage.inputTokens.toLocaleString()} in · ${resp.usage.outputTokens.toLocaleString()} out${
                resp.usage.estimatedCost !== null
                  ? ` · ≈ ${formatEstimatedCost(resp.usage.estimatedCost)}`
                  : ''
              }*`,
              ''
            );
          }
        }
      } else {
        const modelLabel = getModelName(msg.modelId);
        lines.push(`## 🤖 ${modelLabel}`, '');
        const { displayReasoning, displayContent } = parseContentAndThinking(msg);
        if (displayReasoning) {
          lines.push(
            '> **Thinking Process:**',
            ...displayReasoning.split('\n').map((l) => `> ${l}`),
            ''
          );
        }
        lines.push(displayContent, '');
      }
    }

    const modelSlug = targetName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20);
    downloadFile(lines.join('\n'), `${titleSlug}-${modelSlug}-${dateStr}.md`, 'text/markdown');
  };

  // 3. Export as Structured JSON (Evaluation Dataset)
  const handleExportJSON = () => {
    const exportData = {
      title: session?.title,
      exportedAt: new Date().toISOString(),
      modelsCompared: comparisonModels,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
        reasoning: m.reasoning,
        modelId: m.modelId,
        usage: m.usage,
        comparisonResponses: m.comparisonResponses,
        winnerModelId: m.winnerModelId,
      })),
    };

    downloadFile(
      JSON.stringify(exportData, null, 2),
      `${titleSlug}-data-${dateStr}.json`,
      'application/json'
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl border border-border/60 bg-popover/85 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.2),inset_0_1px_1px_rgba(255,255,255,0.25)] backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/85">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Download className="h-4 w-4 text-primary" />
            <span>Export Conversation</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            This conversation contains side-by-side model comparisons. Choose how you would like to export it:
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {/* Option 1: Full Comparison Report */}
          <button
            type="button"
            onClick={handleExportFullComparison}
            className="flex w-full items-start gap-3 rounded-xl border border-border/60 bg-muted/30 p-3 text-left transition-all hover:border-primary/40 hover:bg-muted/60 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-background/80 text-primary">
              <Split className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-foreground">
                  Full Comparison Report (.md)
                </span>
                <span className="rounded bg-primary/10 px-1.5 py-0.2 text-[9px] font-semibold text-primary">
                  Recommended
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground leading-relaxed">
                Includes all models, side-by-side answers, thinking processes, token metrics, and cost comparisons.
              </p>
            </div>
          </button>

          {/* Option 2: Individual Model Threads */}
          {comparisonModels.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-1 text-[11px] font-medium text-muted-foreground">
                Or export an individual model&apos;s transcript:
              </p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {comparisonModels.map((mId) => (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => handleExportSingleModel(mId)}
                    className="flex items-center gap-2 rounded-xl border border-border/50 bg-background/50 px-3 py-2 text-left text-xs transition-colors hover:border-border hover:bg-muted/40 dark:border-white/10 dark:bg-white/[0.02]"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium text-foreground">{getModelName(mId)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Option 3: Raw JSON Data */}
          <button
            type="button"
            onClick={handleExportJSON}
            className="flex w-full items-center gap-3 rounded-xl border border-border/50 bg-background/40 px-3 py-2.5 text-left transition-colors hover:border-border hover:bg-muted/40 dark:border-white/10 dark:bg-white/[0.02]"
          >
            <FileJson className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-foreground">Evaluation Dataset (.json)</p>
              <p className="text-[10px] text-muted-foreground">
                Raw structured JSON containing all prompts, responses, thinking tokens, and metadata.
              </p>
            </div>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

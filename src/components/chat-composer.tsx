'use client';

import React from 'react';
import { UseFormReturn } from 'react-hook-form';
import {
  ArrowUp,
  Brain,
  FileText,
  Globe,
  Image as ImageIcon,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import { Attachment, ReasoningEffort } from '@/lib/chat-sessions';
import { formatFileSize, getDocumentCategoryLabel } from '@/lib/document-utils';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';

export interface ChatComposerProps {
  form: UseFormReturn<{ message: string }>;
  isLoading: boolean;
  openRouterApiKey: string;
  selectedModelOutputsImage: boolean;
  selectedModelSupportsAttachments: boolean;
  selectedModelSupportsImageInput: boolean;
  selectedModelSupportsDocumentInput: boolean;
  attachmentAccept: string;
  pendingAttachments: Attachment[];
  onRemoveAttachment: (id: string) => void;
  onAttachmentChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFilesDrop?: (files: File[]) => void;
  attachmentInputRef: React.RefObject<HTMLInputElement>;
  composerTextareaRef: React.RefObject<HTMLTextAreaElement>;
  webSearchEnabled: boolean;
  onToggleWebSearch: () => void;
  selectedModelSupportsReasoningEffort: boolean;
  reasoningEffortOptions: ReasoningEffort[];
  effectiveReasoningEffort: ReasoningEffort | '';
  modelDefaultEffort: ReasoningEffort | '';
  formatEffortLabel: (effort?: string | null) => string;
  onSelectReasoningEffort: (effort: ReasoningEffort) => void;
  onSubmit: (values: { message: string }) => void;
  onStop: () => void;
}

function getDocumentAccentClass(label: string): string {
  switch (label) {
    case 'PDF':
      return 'text-rose-500';
    case 'DOCX':
      return 'text-blue-500';
    case 'XLSX':
    case 'CSV':
    case 'TSV':
      return 'text-emerald-500';
    case 'PPTX':
      return 'text-orange-500';
    case 'JSON':
    case 'JSONL':
    case 'NDJSON':
    case 'XML':
    case 'YAML':
    case 'YML':
      return 'text-sky-500';
    default:
      return 'text-amber-500';
  }
}

export function ChatComposer({
  form,
  isLoading,
  openRouterApiKey,
  selectedModelOutputsImage,
  selectedModelSupportsAttachments,
  selectedModelSupportsImageInput,
  selectedModelSupportsDocumentInput,
  attachmentAccept,
  pendingAttachments,
  onRemoveAttachment,
  onAttachmentChange,
  onFilesDrop,
  attachmentInputRef,
  composerTextareaRef,
  webSearchEnabled,
  onToggleWebSearch,
  selectedModelSupportsReasoningEffort,
  reasoningEffortOptions,
  effectiveReasoningEffort,
  modelDefaultEffort,
  formatEffortLabel,
  onSelectReasoningEffort,
  onSubmit,
  onStop,
}: ChatComposerProps) {
  const [isDraggingFiles, setIsDraggingFiles] = React.useState(false);
  const dragDepthRef = React.useRef(0);

  const canAttach =
    !isLoading && selectedModelSupportsAttachments && Boolean(openRouterApiKey.trim());

  const attachTooltip = !selectedModelSupportsAttachments
    ? 'Select a model to attach files'
    : selectedModelSupportsImageInput && selectedModelSupportsDocumentInput
      ? 'Attach images or documents (PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, JSON, code)'
      : selectedModelSupportsDocumentInput
        ? 'Attach documents (PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, JSON, code)'
        : 'Attach images';

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop || !canAttach || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop || !canAttach || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop || dragDepthRef.current === 0) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onFilesDrop || !e.dataTransfer.files?.length) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    if (!canAttach) return;
    onFilesDrop(Array.from(e.dataTransfer.files));
  };

  return (
    <footer className="shrink-0 bg-gradient-to-t from-background via-background/80 to-transparent pb-3 pt-2">
      <div className="mx-auto w-full max-w-3xl px-3 sm:px-4">
        {/* Pending Attachments Tray */}
        {pendingAttachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2 px-1">
            {pendingAttachments.map((att) => {
              const docLabel = att.kind === 'file' ? getDocumentCategoryLabel(att) : '';
              const sizeLabel = formatFileSize(att.sizeBytes);
              return (
                <div
                  key={att.id}
                  title={sizeLabel ? `${att.name} (${sizeLabel})` : att.name}
                  className="group relative flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/60 py-1 pl-2 pr-1.5 text-xs text-foreground shadow-2xs backdrop-blur-sm"
                >
                  {att.kind === 'image' ? (
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-violet-500" />
                  ) : (
                    <FileText
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        getDocumentAccentClass(docLabel)
                      )}
                    />
                  )}
                  <span className="max-w-[140px] truncate text-[11px] font-medium sm:max-w-[180px]">
                    {att.name}
                  </span>
                  {att.kind === 'file' && (
                    <span className="rounded bg-background/70 px-1 py-px font-mono text-[9px] font-semibold text-muted-foreground">
                      {docLabel}
                    </span>
                  )}
                  {sizeLabel && (
                    <span className="hidden text-[10px] text-muted-foreground/80 sm:inline">
                      {sizeLabel}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    disabled={isLoading}
                    className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Remove attachment"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="relative">
            <input
              ref={attachmentInputRef}
              type="file"
              accept={attachmentAccept}
              multiple
              onChange={onAttachmentChange}
              className="sr-only"
              aria-hidden="true"
              tabIndex={-1}
            />
            <FormField
              control={form.control}
              name="message"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <div
                      onDragEnter={handleDragEnter}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      className={cn(
                        'rounded-2xl border bg-card/75 p-2 shadow-[0_8px_32px_rgba(0,0,0,0.06),inset_0_1px_1px_rgba(255,255,255,0.25)] backdrop-blur-2xl transition-all focus-within:border-foreground/30 focus-within:shadow-[0_12px_40px_rgba(0,0,0,0.1),inset_0_1px_1px_rgba(255,255,255,0.35)] dark:bg-zinc-900/60 dark:shadow-[0_8px_32px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.08)] dark:focus-within:border-white/20',
                        isDraggingFiles
                          ? 'border-primary/70 ring-2 ring-primary/30'
                          : 'border-border/60 dark:border-white/10'
                      )}
                    >
                      {/* Auto-expanding Multi-line Textarea */}
                      <Textarea
                        {...field}
                        ref={(node) => {
                          field.ref(node);
                          if (composerTextareaRef) {
                            (composerTextareaRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
                          }
                        }}
                        placeholder={
                          isDraggingFiles
                            ? 'Drop documents or images to attach...'
                            : selectedModelOutputsImage && !selectedModelSupportsDocumentInput
                              ? 'Describe the image you want to generate...'
                              : selectedModelSupportsImageInput && selectedModelSupportsDocumentInput
                                ? 'Send a message or attach images / documents...'
                                : selectedModelSupportsDocumentInput
                                  ? 'Send a message or attach documents...'
                                  : 'Send a message...'
                        }
                        disabled={isLoading}
                        rows={1}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void form.handleSubmit(onSubmit)();
                          }
                        }}
                        onChange={(e) => {
                          field.onChange(e);
                          const target = e.target;
                          target.style.height = 'auto';
                          target.style.height = `${Math.min(target.scrollHeight, 180)}px`;
                        }}
                        className="min-h-[44px] max-h-44 w-full resize-none border-0 bg-transparent px-2.5 py-1 text-sm shadow-none placeholder:text-muted-foreground/60 focus-visible:ring-0 focus-visible:ring-offset-0"
                      />

                      {/* Composer Toolbar */}
                      <div className="mt-1 flex items-center justify-between border-t border-border/30 pt-1.5">
                        {/* Left Tools */}
                        <div className="flex items-center gap-1">
                          {/* Attachment Button */}
                          <button
                            type="button"
                            onClick={() => attachmentInputRef.current?.click()}
                            disabled={!canAttach}
                            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
                            title={attachTooltip}
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                            <span className="hidden text-[11px] sm:inline">Attach</span>
                          </button>

                          {/* Web Search Quick Toggle */}
                          <button
                            type="button"
                            onClick={onToggleWebSearch}
                            className={cn(
                              'inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs transition-all backdrop-blur-md',
                              webSearchEnabled
                                ? 'border-sky-500/40 bg-sky-500/15 text-sky-600 shadow-[0_2px_8px_rgba(14,165,233,0.15),inset_0_1px_1px_rgba(255,255,255,0.2)] dark:border-sky-400/30 dark:bg-sky-500/20 dark:text-sky-300'
                                : 'border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground dark:hover:bg-white/[0.04]'
                            )}
                            title="Toggle Web Search tool"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            <span className="text-[11px]">Search</span>
                          </button>
                        </div>

                        {/* Right: Reasoning Effort & Submit / Stop */}
                        <div className="flex items-center gap-1.5">
                          {selectedModelSupportsReasoningEffort && reasoningEffortOptions.length > 0 ? (
                            <Select
                              value={effectiveReasoningEffort}
                              onValueChange={(val) => onSelectReasoningEffort(val as ReasoningEffort)}
                              disabled={isLoading}
                            >
                              <SelectTrigger
                                className="h-7 w-auto gap-1.5 rounded-full border border-border/50 bg-background/50 px-2.5 text-xs font-medium text-foreground backdrop-blur-xl shadow-[0_2px_8px_rgba(0,0,0,0.03),inset_0_1px_1px_rgba(255,255,255,0.2)] transition-all hover:border-border/80 hover:bg-background/80 hover:text-foreground focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-40 [&>svg:last-child]:h-3 [&>svg:last-child]:w-3 [&>svg:last-child]:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-[0_2px_10px_rgba(0,0,0,0.2),inset_0_1px_1px_rgba(255,255,255,0.06)] dark:hover:bg-white/[0.08]"
                                title="Reasoning effort"
                                aria-label={`Reasoning effort: ${formatEffortLabel(effectiveReasoningEffort)}`}
                              >
                                <Brain className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                <span className="text-[11px] font-medium">
                                  {formatEffortLabel(effectiveReasoningEffort)}
                                </span>
                              </SelectTrigger>
                              <SelectContent align="end" className="min-w-[150px]">
                                {reasoningEffortOptions.map((effort) => (
                                  <SelectItem key={effort} value={effort} className="py-2">
                                    <span className="flex w-full items-center justify-between gap-3">
                                      <span className="font-medium">{formatEffortLabel(effort)}</span>
                                      {effort === modelDefaultEffort ? (
                                        <span className="rounded-md border border-border/40 bg-muted/60 px-1.5 py-0.2 text-[9px] text-muted-foreground font-mono">
                                          Default
                                        </span>
                                      ) : null}
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : null}

                          {isLoading ? (
                            <button
                              type="button"
                              onClick={onStop}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background shadow-[0_2px_8px_rgba(0,0,0,0.15)] ring-1 ring-white/20 transition-all hover:opacity-90 active:scale-95"
                              aria-label="Stop generation"
                            >
                              <Square className="h-3 w-3 fill-current" />
                            </button>
                          ) : (
                            <button
                              type="submit"
                              disabled={
                                (!field.value.trim() && pendingAttachments.length === 0) || isLoading
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background shadow-[0_2px_8px_rgba(0,0,0,0.15)] ring-1 ring-white/20 transition-all hover:opacity-90 hover:scale-105 active:scale-95 disabled:opacity-20 disabled:hover:scale-100"
                              aria-label="Send prompt"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </FormControl>
                </FormItem>
              )}
            />
          </form>
        </Form>
      </div>
    </footer>
  );
}

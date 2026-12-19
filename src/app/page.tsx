'use client';

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Brain,
  Check,
  ChevronDown,
  Coins,
  Columns2,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Split,
  Square,
  Timer,
  Trophy,
  Wallet,
  X,
  PanelLeft,
} from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { ChatSidebar } from '@/components/chat-sidebar';
import { ChatComposer } from '@/components/chat-composer';
import {
  ChatMessageItem,
  parseContentAndThinking,
  formatEstimatedCost,
} from '@/components/chat-message-item';
import { ComparisonMessageItem } from '@/components/comparison-message-item';
import { ExportDialog } from '@/components/export-dialog';
import { ScrollToBottomButton } from '@/components/scroll-to-bottom-button';
import { SearchChatsDialog } from '@/components/search-chats-dialog';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  fetchOpenRouterKeyInfo,
  OpenRouterKeyInfo,
} from '@/lib/openrouter-key';
import {
  Attachment,
  ChatSession,
  ComparisonResponse,
  Message,
  MessageUsage,
  ReasoningEffort,
  generateChatTitle,
  generateSessionId,
  getAllSessions,
  getSession,
  saveSession,
  deleteSession,
  clearAllSessions,
  stripHeavyPayload,
  ACTIVE_SESSION_STORAGE_KEY,
  SIDEBAR_OPEN_STORAGE_KEY,
} from '@/lib/chat-sessions';
import { OpenRouterPlugin, streamChatCompletion } from '@/lib/openrouter-stream';
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_SIZE,
  MAX_TEXT_FILE_SIZE,
  classifyFile,
  formatTextDocumentForModel,
  getAttachmentAccept,
  isImageAttachment,
  isPdfAttachment,
  isTextDocumentAttachment,
  readAttachmentFromFile,
} from '@/lib/document-utils';

type OpenRouterModel = {
  id: string;
  name: string;
  context_length?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
  reasoning?: {
    supported_efforts?: ReasoningEffort[] | null;
    default_effort?: ReasoningEffort;
    default_enabled?: boolean;
    mandatory?: boolean;
  };
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
  };
  supported_parameters?: string[];
};

const REASONING_EFFORTS: ReasoningEffort[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

const formatEffortLabel = (effort?: string | null): string => {
  switch (effort) {
    case 'none':
      return 'None';
    case 'minimal':
      return 'Minimal';
    case 'low':
      return 'Low';
    case 'medium':
      return 'Medium';
    case 'high':
      return 'High';
    case 'xhigh':
      return 'Extra High';
    case 'max':
      return 'Max';
    default:
      return effort ? effort[0].toUpperCase() + effort.slice(1) : '';
  }
};

const getModelReasoningEffortOptions = (
  model?: OpenRouterModel
): ReasoningEffort[] => {
  if (!model) return [];
  const supported = model.reasoning?.supported_efforts;
  if (Array.isArray(supported) && supported.length > 0) {
    const valid = supported.filter((e): e is ReasoningEffort =>
      REASONING_EFFORTS.includes(e as ReasoningEffort)
    );
    return valid.sort(
      (a, b) => REASONING_EFFORTS.indexOf(a) - REASONING_EFFORTS.indexOf(b)
    );
  }
  const hasReasoning = Boolean(
    model.reasoning ||
      model.supported_parameters?.includes('reasoning_effort') ||
      model.supported_parameters?.includes('reasoning')
  );
  if (hasReasoning) {
    return ['low', 'medium', 'high'];
  }
  return [];
};

const getModelDefaultReasoningEffort = (
  model?: OpenRouterModel,
  options?: ReasoningEffort[]
): ReasoningEffort | '' => {
  if (!model) return '';
  const availableOptions = options ?? getModelReasoningEffortOptions(model);
  if (availableOptions.length === 0) return '';

  if (
    model.reasoning?.default_effort &&
    availableOptions.includes(model.reasoning.default_effort as ReasoningEffort)
  ) {
    return model.reasoning.default_effort as ReasoningEffort;
  }
  if (availableOptions.includes('medium')) {
    return 'medium';
  }
  return availableOptions[0] || '';
};

const formSchema = z.object({
  message: z.string(),
});

const SUGGESTED_PROMPTS = [
  {
    title: 'Explain a complex concept',
    prompt: 'Explain quantum computing simply with a real-world analogy.',
  },
  {
    title: 'Write clean code',
    prompt: 'Write a TypeScript custom React hook for debouncing input with cleanup.',
  },
  {
    title: 'System architecture',
    prompt: 'Compare SQL vs NoSQL: tradeoffs in latency, consistency, and scalability.',
  },
];

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === 'AbortError'
  );
}

function getComparisonFallbackContent(message: Message): string {
  if (!message.comparisonResponses?.length) {
    return message.content;
  }
  if (message.winnerModelId) {
    const winner = message.comparisonResponses.find(
      (cr) => cr.modelId === message.winnerModelId && cr.content
    );
    if (winner) return winner.content;
  }
  const firstNonEmpty = message.comparisonResponses.find((cr) => cr.content);
  return firstNonEmpty?.content || message.content;
}

function toOpenRouterMessage(
  message: Message,
  options?: { supportsImages?: boolean }
) {
  if (message.role === 'assistant' && message.comparisonResponses?.length) {
    return {
      role: 'assistant' as const,
      content: getComparisonFallbackContent(message),
    };
  }

  if (!message.attachments?.length) {
    return { role: message.role, content: message.content };
  }

  const allowImages = options?.supportsImages ?? true;
  const textDocs = message.attachments.filter(isTextDocumentAttachment);
  const imageAttachments = allowImages
    ? message.attachments.filter((a) => isImageAttachment(a) && Boolean(a.dataUrl))
    : [];
  const pdfAttachments = message.attachments.filter(
    (a) => isPdfAttachment(a) && Boolean(a.dataUrl)
  );

  const combinedTextParts: string[] = [];
  if (message.content) {
    combinedTextParts.push(message.content);
  }
  if (textDocs.length > 0) {
    if (!message.content && imageAttachments.length === 0 && pdfAttachments.length === 0) {
      combinedTextParts.push('Please analyze the attached document(s).');
    }
    combinedTextParts.push(...textDocs.map(formatTextDocumentForModel));
  }
  const combinedText = combinedTextParts.join('\n\n');

  // When there are no binary image/PDF parts, send plain string content for maximum model compatibility
  if (imageAttachments.length === 0 && pdfAttachments.length === 0) {
    return {
      role: message.role,
      content: combinedText || message.content,
    };
  }

  return {
    role: message.role,
    content: [
      {
        type: 'text',
        text: combinedText || 'Please analyze the attached file(s).',
      },
      ...imageAttachments.map((attachment) => ({
        type: 'image_url',
        image_url: { url: attachment.dataUrl },
      })),
      ...pdfAttachments.map((attachment) => ({
        type: 'file',
        file: {
          filename: attachment.name,
          file_data: attachment.dataUrl,
        },
      })),
    ],
  };
}

function getOpenRouterPluginsForMessages(
  conversationMessages: Message[],
  modelMeta?: OpenRouterModel
): OpenRouterPlugin[] | undefined {
  const hasPdf = conversationMessages.some(
    (msg) =>
      msg.role === 'user' &&
      msg.attachments?.some((att) => isPdfAttachment(att) && Boolean(att.dataUrl))
  );
  if (!hasPdf) return undefined;

  const supportsNativeFiles =
    modelMeta?.architecture?.input_modalities?.includes('file') ?? false;
  if (supportsNativeFiles) {
    return undefined;
  }

  // Use OpenRouter's free pdf-text extraction engine for models without native PDF input
  return [{ id: 'file-parser', pdf: { engine: 'pdf-text' } }];
}

function toComparisonHistoryMessage(
  message: Message,
  modelId: string,
  supportsImages: boolean
) {
  if (message.role === 'user') {
    return toOpenRouterMessage(message, { supportsImages });
  }
  if (message.comparisonResponses?.length) {
    const matching = message.comparisonResponses.find((cr) => cr.modelId === modelId);
    return {
      role: 'assistant' as const,
      content: matching?.content || getComparisonFallbackContent(message),
    };
  }
  return { role: 'assistant' as const, content: message.content };
}

const STORAGE_KEYS = {
  openRouterApiKey: 'prince-ai-studio-openrouter-api-key',
  openRouterModel: 'prince-ai-studio-openrouter-model',
  webSearchEnabled: 'prince-ai-studio-web-search-enabled',
  reasoningEffort: 'prince-ai-studio-reasoning-effort',
  systemPrompt: 'prince-ai-studio-system-prompt',
  activeSessionId: ACTIVE_SESSION_STORAGE_KEY,
  sidebarOpen: SIDEBAR_OPEN_STORAGE_KEY,
  comparisonMode: 'prince-ai-studio-comparison-mode',
  comparisonModelB: 'prince-ai-studio-comparison-model-b',
  comparisonModelC: 'prince-ai-studio-comparison-model-c',
};

function formatPricePerMillion(price?: string) {
  const pricePerToken = Number(price);

  if (!Number.isFinite(pricePerToken)) {
    return null;
  }

  const pricePerMillion = pricePerToken * 1_000_000;
  const formattedPrice = pricePerMillion.toLocaleString(undefined, {
    maximumFractionDigits: pricePerMillion >= 1 ? 2 : 4,
  });

  return `$${formattedPrice}/M`;
}

function toFiniteNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function getMessageUsage(
  usage: unknown,
  pricing?: OpenRouterModel['pricing']
): MessageUsage | null {
  const rawUsage = usage as {
    prompt_tokens?: unknown;
    input_tokens?: unknown;
    completion_tokens?: unknown;
    output_tokens?: unknown;
    cost?: unknown;
  };
  const inputTokens = toFiniteNumber(rawUsage?.prompt_tokens ?? rawUsage?.input_tokens);
  const outputTokens = toFiniteNumber(
    rawUsage?.completion_tokens ?? rawUsage?.output_tokens
  );

  if (inputTokens === null || outputTokens === null) {
    return null;
  }

  const reportedCost = toFiniteNumber(rawUsage?.cost);
  const inputPrice = toFiniteNumber(pricing?.prompt);
  const outputPrice = toFiniteNumber(pricing?.completion);
  const estimatedCost =
    reportedCost ??
    (inputPrice !== null && outputPrice !== null
      ? inputTokens * inputPrice + outputTokens * outputPrice
      : null);

  return { inputTokens, outputTokens, estimatedCost };
}

type ActiveChat = { id: string; isTemporary: boolean };

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeChat, setActiveChat] = useState<ActiveChat>(() => ({
    id: generateSessionId(),
    isTemporary: false,
  }));
  const { id: activeSessionId, isTemporary: isTemporaryChat } = activeChat;
  const activeChatRef = useRef(activeChat);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const isMobile = useIsMobile();
  const [openRouterKeyInfo, setOpenRouterKeyInfo] = useState<OpenRouterKeyInfo | null>(null);
  const [isLoadingKeyInfo, setIsLoadingKeyInfo] = useState(false);
  const reasoningStartRef = useRef<number | null>(null);
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModel[]>([]);
  const [selectedOpenRouterModel, setSelectedOpenRouterModel] = useState<string>('');
  const [openRouterApiKey, setOpenRouterApiKey] = useState('');
  const [openRouterModelSearch, setOpenRouterModelSearch] = useState('');
  const [modelCategory, setModelCategory] = useState<'all' | 'vision' | 'image' | 'file'>('all');
  const [isOpenRouterDialogOpen, setIsOpenRouterDialogOpen] = useState(false);
  const [isSearchDialogOpen, setIsSearchDialogOpen] = useState(false);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [comparisonMode, setComparisonMode] = useState<'single' | 'dual' | 'triple'>('single');
  const [comparisonModelB, setComparisonModelB] = useState<string>('');
  const [comparisonModelC, setComparisonModelC] = useState<string>('');
  const [activeModelPickerSlot, setActiveModelPickerSlot] = useState<number | null>(null);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [isRetryModelPickerOpen, setIsRetryModelPickerOpen] = useState(false);
  const [retryTargetIndex, setRetryTargetIndex] = useState<number | null>(null);
  const [retryModelSearch, setRetryModelSearch] = useState('');
  const [isFetchingOpenRouterModels, setIsFetchingOpenRouterModels] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort | ''>('');
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [editingMessageIndex, setEditingMessageIndex] = useState<number | null>(null);
  const [editingMessageContent, setEditingMessageContent] = useState('');
  const { toast } = useToast();
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const sessionsRef = useRef<ChatSession[]>([]);
  const selectedModelRef = useRef<string>('');
  const comparisonModelBRef = useRef<string>('');
  const comparisonModelCRef = useRef<string>('');
  const persistRequestRef = useRef<string | null>(null);
  const [persistNonce, setPersistNonce] = useState(0);

  sessionsRef.current = sessions;
  selectedModelRef.current = selectedOpenRouterModel;
  comparisonModelBRef.current = comparisonModelB;
  comparisonModelCRef.current = comparisonModelC;

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      message: '',
    },
  });

  const prevIsLoading = useRef(false);

  const selectedModel = selectedOpenRouterModel;
  const selectedModelMetadata = openRouterModels.find(
    (model) => model.id === selectedModel
  );
  const selectedModelOutputsImage =
    selectedModelMetadata?.architecture?.output_modalities?.includes('image') ??
    false;
  const selectedModelOutputsText =
    !selectedModelMetadata?.architecture?.output_modalities?.length ||
    selectedModelMetadata.architecture.output_modalities.includes('text');
  const selectedModelSupportsImageInput =
    selectedModelMetadata?.architecture?.input_modalities?.includes('image') ??
    false;
  const selectedModelSupportsFileInput =
    selectedModelMetadata?.architecture?.input_modalities?.includes('file') ??
    false;
  // Text/Office documents are extracted client-side and PDFs use OpenRouter's free pdf-text plugin when needed
  const selectedModelSupportsDocumentInput =
    Boolean(selectedModel) && (selectedModelOutputsText || selectedModelSupportsFileInput);
  const selectedModelSupportsAttachments =
    selectedModelSupportsImageInput || selectedModelSupportsDocumentInput;
  const attachmentAccept = getAttachmentAccept(
    selectedModelSupportsImageInput,
    selectedModelSupportsDocumentInput
  );
  const selectedModelReasoning = selectedModelMetadata?.reasoning;
  const reasoningEffortOptions = getModelReasoningEffortOptions(selectedModelMetadata);
  const modelDefaultEffort = getModelDefaultReasoningEffort(
    selectedModelMetadata,
    reasoningEffortOptions
  );
  const selectedModelSupportsReasoningEffort = reasoningEffortOptions.length > 0;
  const effectiveReasoningEffort =
    reasoningEffort && reasoningEffortOptions.includes(reasoningEffort)
      ? reasoningEffort
      : modelDefaultEffort;
  const selectedReasoningEffortIsAvailable =
    !effectiveReasoningEffort || reasoningEffortOptions.includes(effectiveReasoningEffort);

  const filteredOpenRouterModels = useMemo(() => {
    return openRouterModels.filter((model) => {
      const inputModalities = model.architecture?.input_modalities ?? [];
      const outputModalities = model.architecture?.output_modalities ?? [];

      if (modelCategory === 'vision' && !inputModalities.includes('image')) return false;
      if (modelCategory === 'image' && !outputModalities.includes('image')) return false;
      if (modelCategory === 'file' && !inputModalities.includes('file')) return false;

      const query = openRouterModelSearch.trim().toLowerCase();
      if (!query) {
        return true;
      }

      const searchableModelDetails = [
        model.id,
        model.name,
        ...inputModalities,
        ...outputModalities,
        ...(inputModalities.includes('image') ? ['vision'] : []),
        ...(inputModalities.includes('file') ? ['document', 'pdf'] : []),
        ...(outputModalities.includes('image') ? ['image generation'] : []),
      ]
        .join(' ')
        .toLowerCase();

      return searchableModelDetails.includes(query);
    });
  }, [openRouterModels, modelCategory, openRouterModelSearch]);

  const retryTargetMessage =
    retryTargetIndex === null ? undefined : messages[retryTargetIndex];
  const retryPromptMessage = useMemo(() => {
    if (retryTargetIndex === null) return undefined;
    return [...messages.slice(0, retryTargetIndex)]
      .reverse()
      .find((message) => message.role === 'user');
  }, [messages, retryTargetIndex]);

  const retryModels = useMemo(() => {
    return openRouterModels.filter((model) => {
      const query = retryModelSearch.trim().toLowerCase();
      const inputModalities = model.architecture?.input_modalities ?? [];
      const outputModalities = model.architecture?.output_modalities ?? [];
      const supportsPromptAttachments =
        !retryPromptMessage?.attachments?.some(
          (attachment) =>
            attachment.kind === 'image' && !inputModalities.includes('image')
        );
      const supportsTextOutput =
        outputModalities.length === 0 || outputModalities.includes('text');
      const searchableModelDetails = [model.id, model.name, ...inputModalities, ...outputModalities]
        .join(' ')
        .toLowerCase();

      return (
        model.id !== retryTargetMessage?.modelId &&
        supportsPromptAttachments &&
        supportsTextOutput &&
        (!query || searchableModelDetails.includes(query))
      );
    });
  }, [openRouterModels, retryModelSearch, retryTargetMessage?.modelId, retryPromptMessage]);

  const appendAssistantReasoning = (reasoningChunk: string) => {
    if (!reasoningStartRef.current) {
      reasoningStartRef.current = Date.now();
    }

    setMessages((prev) => {
      const updatedMessages = [...prev];
      const lastMessage = updatedMessages[updatedMessages.length - 1];

      if (lastMessage && lastMessage.role === 'assistant') {
        updatedMessages[updatedMessages.length - 1] = {
          ...lastMessage,
          reasoning: (lastMessage.reasoning || '') + reasoningChunk,
        };
      }

      return updatedMessages;
    });
  };

  const appendAssistantText = (text: string) => {
    let finalizedReasoningTime: number | undefined;
    if (reasoningStartRef.current) {
      finalizedReasoningTime = Date.now() - reasoningStartRef.current;
      reasoningStartRef.current = null;
    }

    setMessages((prev) => {
      const updatedMessages = [...prev];
      const lastMessage = updatedMessages[updatedMessages.length - 1];

      if (lastMessage && lastMessage.role === 'assistant') {
        updatedMessages[updatedMessages.length - 1] = {
          ...lastMessage,
          content: lastMessage.content + text,
          reasoningTimeMs: lastMessage.reasoningTimeMs ?? finalizedReasoningTime,
        };
      }

      return updatedMessages;
    });
  };

  const loadKeyInfo = async (key: string) => {
    if (!key.trim()) {
      setOpenRouterKeyInfo(null);
      return;
    }
    setIsLoadingKeyInfo(true);
    try {
      const info = await fetchOpenRouterKeyInfo(key);
      setOpenRouterKeyInfo(info);
    } catch (err) {
      console.warn('Could not load OpenRouter key info', err);
    } finally {
      setIsLoadingKeyInfo(false);
    }
  };

  const updateAssistantUsage = (
    usage: unknown,
    pricing?: OpenRouterModel['pricing']
  ) => {
    const messageUsage = getMessageUsage(usage, pricing);
    if (!messageUsage) {
      return;
    }

    setMessages((prev) => {
      const updatedMessages = [...prev];
      const lastMessage = updatedMessages[updatedMessages.length - 1];

      if (lastMessage?.role === 'assistant') {
        updatedMessages[updatedMessages.length - 1] = {
          ...lastMessage,
          usage: messageUsage,
        };
      }

      return updatedMessages;
    });
  };

  const fetchOpenRouterModels = async (apiKey: string) => {
    if (!apiKey.trim()) {
      setOpenRouterModels([]);
      return;
    }

    setIsFetchingOpenRouterModels(true);

    try {
      const response = await fetch(
        '/api/openrouter/api/v1/models?output_modalities=all&sort=most-popular',
        {
          headers: {
            'x-openrouter-api-key': apiKey.trim(),
          },
        }
      );

      if (!response.ok) {
        throw new Error('Failed to fetch models from OpenRouter.');
      }

      const data = await response.json();
      const fetchedModels = Array.isArray(data.data) ? data.data : [];
      setOpenRouterModels(fetchedModels);

      const currentModel = selectedModelRef.current;
      const storedModel = localStorage.getItem(STORAGE_KEYS.openRouterModel);
      let chosen = currentModel;
      if (
        currentModel &&
        fetchedModels.some((model: OpenRouterModel) => model.id === currentModel)
      ) {
        chosen = currentModel;
      } else if (
        storedModel &&
        fetchedModels.some((model: OpenRouterModel) => model.id === storedModel)
      ) {
        chosen = storedModel;
      } else {
        chosen = currentModel || storedModel || '';
      }

      setSelectedOpenRouterModel(chosen);

      const modelMeta = fetchedModels.find((model: OpenRouterModel) => model.id === chosen);
      if (modelMeta) {
        const opts = getModelReasoningEffortOptions(modelMeta);
        const def = getModelDefaultReasoningEffort(modelMeta, opts);
        setReasoningEffort((currentEffort) =>
          currentEffort && opts.includes(currentEffort) ? currentEffort : def
        );
      }

      const currentB = comparisonModelBRef.current;
      const storedB = localStorage.getItem(STORAGE_KEYS.comparisonModelB);
      const resolvedB =
        currentB &&
        currentB !== chosen &&
        fetchedModels.some((m: OpenRouterModel) => m.id === currentB)
          ? currentB
          : storedB &&
              storedB !== chosen &&
              fetchedModels.some((m: OpenRouterModel) => m.id === storedB)
            ? storedB
            : fetchedModels.find((m: OpenRouterModel) => m.id !== chosen)?.id || '';
      setComparisonModelB(resolvedB);

      const currentC = comparisonModelCRef.current;
      const storedC = localStorage.getItem(STORAGE_KEYS.comparisonModelC);
      const resolvedC =
        currentC &&
        currentC !== chosen &&
        currentC !== resolvedB &&
        fetchedModels.some((m: OpenRouterModel) => m.id === currentC)
          ? currentC
          : storedC &&
              storedC !== chosen &&
              storedC !== resolvedB &&
              fetchedModels.some((m: OpenRouterModel) => m.id === storedC)
            ? storedC
            : fetchedModels.find(
                (m: OpenRouterModel) => m.id !== chosen && m.id !== resolvedB
              )?.id || '';
      setComparisonModelC(resolvedC);
    } catch (error) {
      console.error(error);
      toast({
        variant: 'destructive',
        title: 'Failed to fetch OpenRouter models.',
        description: 'Check that your OpenRouter API key is valid and try again.',
      });
    } finally {
      setIsFetchingOpenRouterModels(false);
    }
  };

  useEffect(() => {
    if (prevIsLoading.current && !isLoading) {
      composerTextareaRef.current?.focus();
    }
    prevIsLoading.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    let isMounted = true;

    const storedOpenRouterApiKey =
      localStorage.getItem(STORAGE_KEYS.openRouterApiKey) ??
      localStorage.getItem('prince-chat-openrouter-api-key') ??
      '';
    const storedOpenRouterModel =
      localStorage.getItem(STORAGE_KEYS.openRouterModel) ??
      localStorage.getItem('prince-chat-openrouter-model') ??
      '';
    const storedWebSearchEnabled =
      localStorage.getItem(STORAGE_KEYS.webSearchEnabled) ??
      localStorage.getItem('prince-chat-web-search-enabled');
    const storedReasoningEffort =
      localStorage.getItem(STORAGE_KEYS.reasoningEffort) ??
      localStorage.getItem('prince-chat-reasoning-effort');
    const storedSystemPrompt =
      localStorage.getItem(STORAGE_KEYS.systemPrompt) ??
      localStorage.getItem('prince-chat-system-prompt');

    setOpenRouterApiKey(storedOpenRouterApiKey);
    setSelectedOpenRouterModel(storedOpenRouterModel);
    setWebSearchEnabled(storedWebSearchEnabled === 'true');
    setReasoningEffort(
      REASONING_EFFORTS.includes(storedReasoningEffort as ReasoningEffort)
        ? (storedReasoningEffort as ReasoningEffort)
        : ''
    );
    setSystemPrompt(storedSystemPrompt ?? '');

    const storedComparisonMode = localStorage.getItem(STORAGE_KEYS.comparisonMode);
    if (storedComparisonMode === 'dual' || storedComparisonMode === 'triple') {
      setComparisonMode(storedComparisonMode);
    }
    const storedModelB = localStorage.getItem(STORAGE_KEYS.comparisonModelB);
    if (storedModelB) setComparisonModelB(storedModelB);
    const storedModelC = localStorage.getItem(STORAGE_KEYS.comparisonModelC);
    if (storedModelC) setComparisonModelC(storedModelC);

    if (storedOpenRouterApiKey) {
      void fetchOpenRouterModels(storedOpenRouterApiKey);
      void loadKeyInfo(storedOpenRouterApiKey);
    }

    const initSessions = async () => {
      try {
        const storedSessions = await getAllSessions();
        if (!isMounted) return;

        setSessions(storedSessions.map(stripHeavyPayload));

        // Always start with a new chat on application load.
        // Clean up any previously stored active session id from localStorage.
        localStorage.removeItem(STORAGE_KEYS.activeSessionId);
        localStorage.removeItem('prince-chat-active-session-id');
      } catch (err) {
        console.error('Failed to initialize sessions', err);
      }
    };

    void initSessions();

    const storedSidebarOpen =
      localStorage.getItem(STORAGE_KEYS.sidebarOpen) ??
      localStorage.getItem('prince-chat-sidebar-open');
    if (storedSidebarOpen !== null) {
      setIsSidebarOpen(storedSidebarOpen === 'true');
    }

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.comparisonMode, comparisonMode);
  }, [comparisonMode]);

  useEffect(() => {
    if (comparisonModelB) {
      localStorage.setItem(STORAGE_KEYS.comparisonModelB, comparisonModelB);
    }
  }, [comparisonModelB]);

  useEffect(() => {
    if (comparisonModelC) {
      localStorage.setItem(STORAGE_KEYS.comparisonModelC, comparisonModelC);
    }
  }, [comparisonModelC]);


  const handleToggleSidebar = useCallback(() => {
    if (isMobile) {
      setIsMobileSidebarOpen((prev) => !prev);
    } else {
      setIsSidebarOpen((prev) => {
        const next = !prev;
        localStorage.setItem(STORAGE_KEYS.sidebarOpen, String(next));
        return next;
      });
    }
  }, [isMobile]);

  const resetChat = useCallback(
    (chat: ActiveChat, nextMessages: Message[] = []) => {
      activeChatRef.current = chat;
      setActiveChat(chat);
      setMessages(nextMessages);
      setPendingAttachments([]);
      setEditingMessageIndex(null);
      setEditingMessageContent('');
      setIsExportDialogOpen(false);
      setIsRetryModelPickerOpen(false);
      setRetryTargetIndex(null);
      setRetryModelSearch('');
      form.reset();
      if (composerTextareaRef.current) {
        composerTextareaRef.current.style.height = 'auto';
      }
    },
    [form]
  );

  const startChat = useCallback(
    (isTemporary: boolean) => {
      if (isLoading || abortControllerRef.current) {
        toast({
          title: 'Generation in progress',
          description: 'Please stop generation or wait for it to finish first.',
        });
        return;
      }

      resetChat({ id: generateSessionId(), isTemporary });
      if (isMobile) {
        setIsMobileSidebarOpen(false);
      }
    },
    [isLoading, isMobile, resetChat, toast]
  );

  const handleNewChat = useCallback(() => startChat(false), [startChat]);
  const handleNewTemporaryChat = () => startChat(true);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleSidebar();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchDialogOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleSidebar, handleNewChat]);

  const persistCurrentSession = useCallback(
    async (
      updatedMessages: Message[],
      overrideTitle?: string,
      targetId?: string
    ) => {
      const sessionId = targetId || activeSessionId;
      const currentChat = activeChatRef.current;
      if (currentChat.id !== sessionId || currentChat.isTemporary || updatedMessages.length === 0) {
        return;
      }

      const existing = sessionsRef.current.find((s) => s.id === sessionId);
      const firstUserMsg = updatedMessages.find((m) => m.role === 'user');
      const defaultTitle = firstUserMsg
        ? generateChatTitle(
            firstUserMsg.content ||
              firstUserMsg.attachments?.[0]?.name ||
              'New Chat'
          )
        : 'New Chat';
      const title = overrideTitle || existing?.title || defaultTitle;

      const updatedSession: ChatSession = {
        id: sessionId,
        title,
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),
        messages: updatedMessages,
        modelId: selectedModel,
        systemPrompt,
        webSearchEnabled,
        reasoningEffort,
        comparisonMode,
        comparisonModelIds: [selectedModel, comparisonModelB, comparisonModelC].filter(Boolean),
      };

      const strippedSession = stripHeavyPayload(updatedSession);
      setSessions((prevSessions) => {
        const filtered = prevSessions.filter((s) => s.id !== sessionId);
        const nextSessions = [strippedSession, ...filtered];
        nextSessions.sort((a, b) => b.updatedAt - a.updatedAt);
        return nextSessions;
      });

      await saveSession(updatedSession);
    },
    [
      activeSessionId,
      selectedModel,
      systemPrompt,
      webSearchEnabled,
      reasoningEffort,
      comparisonMode,
      comparisonModelB,
      comparisonModelC,
    ]
  );

  const requestPersist = useCallback((sessionId: string) => {
    persistRequestRef.current = sessionId;
    setPersistNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const targetId = persistRequestRef.current;
    if (!targetId) return;
    persistRequestRef.current = null;
    void persistCurrentSession(messages, undefined, targetId);
  }, [messages, persistNonce, persistCurrentSession]);

  const applyLoadedSession = useCallback(
    (target: ChatSession) => {
      resetChat({ id: target.id, isTemporary: false }, target.messages);

      if (target.modelId) {
        setSelectedOpenRouterModel(target.modelId);
      }
      if (target.systemPrompt !== undefined) {
        setSystemPrompt(target.systemPrompt);
      }
      if (target.webSearchEnabled !== undefined) {
        setWebSearchEnabled(target.webSearchEnabled);
      }
      if (target.reasoningEffort !== undefined) {
        setReasoningEffort(target.reasoningEffort);
      }
      if (target.comparisonMode) {
        setComparisonMode(target.comparisonMode);
      } else {
        setComparisonMode('single');
      }
      if (target.comparisonModelIds && target.comparisonModelIds.length > 0) {
        if (target.comparisonModelIds[0]) setSelectedOpenRouterModel(target.comparisonModelIds[0]);
        if (target.comparisonModelIds[1]) setComparisonModelB(target.comparisonModelIds[1]);
        if (target.comparisonModelIds[2]) setComparisonModelC(target.comparisonModelIds[2]);
      }
    },
    [resetChat]
  );

  const handleSelectSession = async (id: string) => {
    if (id === activeSessionId) {
      if (isMobile) setIsMobileSidebarOpen(false);
      return;
    }

    if (isLoading) {
      toast({
        title: 'Generation in progress',
        description: 'Please stop generation or wait for it to finish before switching chats.',
      });
      return;
    }

    const previousChat = activeChatRef.current;
    const fullTarget = await getSession(id);
    if (activeChatRef.current !== previousChat || abortControllerRef.current) return;

    const target = fullTarget || sessionsRef.current.find((s) => s.id === id);
    if (!target) return;

    applyLoadedSession(target);

    if (isMobile) {
      setIsMobileSidebarOpen(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    if (isLoading) {
      toast({
        title: 'Generation in progress',
        description: 'Please stop generation or wait for it to finish before deleting chats.',
      });
      return;
    }

    try {
      await deleteSession(id);
      const remaining = sessionsRef.current.filter((s) => s.id !== id);
      setSessions(remaining);

      if (activeChatRef.current.id === id && !abortControllerRef.current) {
        if (remaining.length > 0) {
          const nextSession = remaining[0];
          const fullNext = await getSession(nextSession.id);
          if (activeChatRef.current.id === id && !abortControllerRef.current) {
            applyLoadedSession(fullNext || nextSession);
          }
        } else {
          handleNewChat();
        }
      }

      toast({
        title: 'Conversation deleted',
        duration: 2000,
      });
    } catch (err) {
      console.error('Failed to delete session', err);
      toast({
        variant: 'destructive',
        title: 'Failed to delete conversation',
      });
    }
  };

  const handleRenameSession = async (id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;

    try {
      const fullTarget = await getSession(id);
      const fallbackTarget = sessionsRef.current.find((s) => s.id === id);
      const baseSession = fullTarget || fallbackTarget;
      if (!baseSession) return;

      const updated: ChatSession = {
        ...baseSession,
        title: trimmed,
        updatedAt: Date.now(),
      };

      await saveSession(updated);
      const stripped = stripHeavyPayload(updated);
      setSessions((prev) => prev.map((s) => (s.id === id ? stripped : s)));

      toast({
        title: 'Conversation renamed',
        duration: 2000,
      });
    } catch (err) {
      console.error('Failed to rename session', err);
      toast({
        variant: 'destructive',
        title: 'Failed to rename conversation',
      });
    }
  };

  const handleClearAllSessions = async () => {
    if (isLoading) {
      toast({
        title: 'Generation in progress',
        description: 'Please stop generation or wait for it to finish before clearing history.',
      });
      return;
    }

    const previousChat = activeChatRef.current;
    try {
      await clearAllSessions();
      setSessions([]);
      if (activeChatRef.current === previousChat && !previousChat.isTemporary) {
        handleNewChat();
      }
      toast({
        title: 'All conversations cleared',
        duration: 2000,
      });
    } catch (err) {
      console.error('Failed to clear sessions', err);
      toast({
        variant: 'destructive',
        title: 'Failed to clear conversations',
      });
    }
  };

  useEffect(() => {
    if (selectedOpenRouterModel) {
      localStorage.setItem(STORAGE_KEYS.openRouterModel, selectedOpenRouterModel);
    }
  }, [selectedOpenRouterModel]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.webSearchEnabled,
      String(webSearchEnabled)
    );
  }, [webSearchEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reasoningEffort, reasoningEffort);
  }, [reasoningEffort]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.systemPrompt, systemPrompt);
  }, [systemPrompt]);

  useEffect(() => {
    const unsupportedAttachments = pendingAttachments.filter(
      (attachment) =>
        (attachment.kind === 'image' && !selectedModelSupportsImageInput) ||
        (attachment.kind === 'file' && !selectedModelSupportsDocumentInput)
    );

    if (unsupportedAttachments.length) {
      setPendingAttachments((current) =>
        current.filter(
          (attachment) =>
            !((attachment.kind === 'image' && !selectedModelSupportsImageInput) ||
              (attachment.kind === 'file' && !selectedModelSupportsDocumentInput))
        )
      );
      toast({
        title: 'Attachments removed',
        description:
          unsupportedAttachments.every((a) => a.kind === 'image')
            ? 'The newly selected model does not support image attachments.'
            : 'The newly selected model does not support those attachment types.',
        duration: 3000,
      });
    }
  }, [
    pendingAttachments,
    selectedModelSupportsDocumentInput,
    selectedModelSupportsImageInput,
    toast,
  ]);

  useEffect(() => {
    if (!messages.length) return;

    const viewport = scrollAreaRef.current?.querySelector<HTMLDivElement>(
      '[data-radix-scroll-area-viewport]'
    );
    if (!viewport) return;

    const distanceFromBottom =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const isNearBottom = distanceFromBottom < 150;
    const lastMessage = messages[messages.length - 1];
    const isUserMessage = lastMessage?.role === 'user';

    if (isNearBottom || isUserMessage) {
      viewport.scrollTo({
        top: viewport.scrollHeight,
        behavior: isLoading ? 'auto' : 'smooth',
      });
    }
  }, [messages, isLoading]);

  const removePendingAttachment = (id: string) => {
    setPendingAttachments((current) =>
      current.filter((attachment) => attachment.id !== id)
    );
  };

  const attachFiles = async (files: File[]) => {
    if (!files.length) {
      return;
    }

    const capturedChat = activeChatRef.current;
    const availableSlots = MAX_ATTACHMENTS - pendingAttachments.length;
    if (availableSlots <= 0) {
      toast({
        variant: 'destructive',
        title: `You can attach up to ${MAX_ATTACHMENTS} files.`,
      });
      return;
    }

    const acceptedItems = files
      .slice(0, availableSlots)
      .flatMap((file) => {
        const classification = classifyFile(file);

        if (classification === 'legacy-office') {
          toast({
            variant: 'destructive',
            title: 'Legacy Office format not supported',
            description: `${file.name}: please convert it to .docx, .xlsx, .pptx, .pdf, or .txt first.`,
          });
          return [];
        }

        if (classification === 'unsupported') {
          toast({
            variant: 'destructive',
            title: 'Unsupported attachment',
            description: `${file.name} is not a supported image or document (PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, JSON, code).`,
          });
          return [];
        }

        if (classification === 'image' && !selectedModelSupportsImageInput) {
          toast({
            variant: 'destructive',
            title: 'Model does not support images',
            description: `${selectedModelMetadata?.name || 'This model'} cannot receive image attachments.`,
          });
          return [];
        }

        if (classification !== 'image' && !selectedModelSupportsDocumentInput) {
          toast({
            variant: 'destructive',
            title: 'Model does not support documents',
            description: `${selectedModelMetadata?.name || 'This model'} cannot receive document attachments.`,
          });
          return [];
        }

        const sizeLimit =
          classification === 'text' ? MAX_TEXT_FILE_SIZE : MAX_ATTACHMENT_SIZE;
        if (file.size > sizeLimit) {
          const limitLabel = classification === 'text' ? '2 MB' : '10 MB';
          toast({
            variant: 'destructive',
            title: 'Attachment is too large',
            description: `${file.name} must be ${limitLabel} or smaller.`,
          });
          return [];
        }

        return [{ file, classification }];
      });

    if (!acceptedItems.length) {
      return;
    }

    const results = await Promise.allSettled(
      acceptedItems.map(({ file, classification }) =>
        readAttachmentFromFile(file, classification)
      )
    );

    if (activeChatRef.current !== capturedChat) return;

    const newAttachments: Attachment[] = [];
    for (const result of results) {
      if (result.status === 'fulfilled') {
        newAttachments.push(result.value);
      } else {
        const err = result.reason;
        console.error('Failed to read attachment', err);
        toast({
          variant: 'destructive',
          title: 'Failed to attach file',
          description:
            err instanceof Error ? err.message : 'Unable to read selected file.',
        });
      }
    }

    if (newAttachments.length > 0) {
      setPendingAttachments((current) => [...current, ...newAttachments]);
    }
  };

  const handleAttachmentChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    await attachFiles(files);
  };

  const handleFilesDrop = (files: File[]) => {
    void attachFiles(files);
  };

  const handleStopGenerating = () => {
    abortControllerRef.current?.abort();
  };

  const handleSaveOpenRouterSettings = async () => {
    const sanitizedApiKey = openRouterApiKey.trim();

    localStorage.setItem(STORAGE_KEYS.openRouterApiKey, sanitizedApiKey);
    setIsOpenRouterDialogOpen(false);

    if (sanitizedApiKey) {
      await fetchOpenRouterModels(sanitizedApiKey);
      void loadKeyInfo(sanitizedApiKey);
    } else {
      setOpenRouterModels([]);
      setOpenRouterKeyInfo(null);
    }

    toast({
      title: 'OpenRouter API key saved',
      description: 'Your key is stored locally in this browser.',
      duration: 2000,
    });
  };

  const finalizeSingleModeReasoningTime = () => {
    if (!reasoningStartRef.current) return;
    const duration = Date.now() - reasoningStartRef.current;
    reasoningStartRef.current = null;
    setMessages((prev) => {
      const updated = [...prev];
      const last = updated[updated.length - 1];
      if (last && last.role === 'assistant') {
        updated[updated.length - 1] = {
          ...last,
          reasoningTimeMs: last.reasoningTimeMs ?? duration,
        };
      }
      return updated;
    });
  };

  const getActiveComparisonModels = () => {
    const raw =
      comparisonMode === 'dual'
        ? [selectedModel, comparisonModelB]
        : [selectedModel, comparisonModelB, comparisonModelC];
    return Array.from(new Set(raw.filter(Boolean)));
  };

  const runSingleModelGeneration = async ({
    conversationMessages,
    modelId,
    sessionId,
    errorTitle,
    errorDescription,
  }: {
    conversationMessages: Message[];
    modelId: string;
    sessionId: string;
    errorTitle: string;
    errorDescription: string;
  }) => {
    setIsLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const targetModelMeta = openRouterModels.find((m) => m.id === modelId);
    const targetOutputsImage =
      targetModelMeta?.architecture?.output_modalities?.includes('image') ?? false;
    const lastUserMsg = [...conversationMessages]
      .reverse()
      .find((m) => m.role === 'user');
    const lastMessageHasAttachments = Boolean(lastUserMsg?.attachments?.length);

    try {
      if (targetOutputsImage && !lastMessageHasAttachments) {
        const response = await fetch('/api/openrouter/api/v1/images', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-openrouter-api-key': openRouterApiKey.trim(),
          },
          body: JSON.stringify({
            model: modelId,
            prompt: lastUserMsg?.content || '',
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error('The image generation request failed.');
        }

        const data = await response.json();
        const images = Array.isArray(data.data)
          ? data.data
              .filter((item: { b64_json?: string }) => Boolean(item?.b64_json))
              .map((item: { b64_json: string; media_type?: string }) => ({
                url: `data:${item.media_type || 'image/png'};base64,${item.b64_json}`,
                mediaType: item.media_type || 'image/png',
              }))
          : [];

        if (images.length === 0) {
          throw new Error('The image generation response did not contain any images.');
        }

        const imageAssistantMsg: Message = {
          role: 'assistant',
          content: `Generated ${images.length} image${images.length > 1 ? 's' : ''}.`,
          images,
          modelId,
        };
        setMessages([...conversationMessages, imageAssistantMsg]);
        requestPersist(sessionId);
      } else {
        const requestPricing = targetModelMeta?.pricing;
        const targetEffortOptions = getModelReasoningEffortOptions(targetModelMeta);
        const targetModelDefault = getModelDefaultReasoningEffort(
          targetModelMeta,
          targetEffortOptions
        );
        const targetReasoningEffort =
          effectiveReasoningEffort &&
          targetEffortOptions.includes(effectiveReasoningEffort)
            ? effectiveReasoningEffort
            : targetModelDefault;

        setMessages([
          ...conversationMessages,
          { role: 'assistant', content: '', modelId },
        ]);

        await streamChatCompletion({
          apiKey: openRouterApiKey,
          modelId,
          messages: conversationMessages.map((msg) => toOpenRouterMessage(msg)),
          systemPrompt,
          webSearchEnabled,
          reasoningEffort:
            targetReasoningEffort && targetEffortOptions.length > 0
              ? targetReasoningEffort
              : undefined,
          plugins: getOpenRouterPluginsForMessages(conversationMessages, targetModelMeta),
          signal: controller.signal,
          onTextChunk: appendAssistantText,
          onReasoningChunk: appendAssistantReasoning,
          onUsage: (usage) => updateAssistantUsage(usage, requestPricing),
        });

        finalizeSingleModeReasoningTime();
        requestPersist(sessionId);
      }
    } catch (error: unknown) {
      if (isAbortError(error)) {
        finalizeSingleModeReasoningTime();
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (
            last &&
            last.role === 'assistant' &&
            !last.content &&
            !last.reasoning &&
            !last.images?.length
          ) {
            return prev.slice(0, -1);
          }
          return prev;
        });
        requestPersist(sessionId);
      } else {
        setMessages((prev) =>
          prev[prev.length - 1]?.role === 'assistant' ? prev.slice(0, -1) : prev
        );
        requestPersist(sessionId);
        toast({
          variant: 'destructive',
          title: errorTitle,
          description: errorDescription,
        });
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
      reasoningStartRef.current = null;
      void loadKeyInfo(openRouterApiKey);
    }
  };

  const runComparisonGeneration = async ({
    conversationMessages,
    activeModels,
    sessionId,
  }: {
    conversationMessages: Message[];
    activeModels: string[];
    sessionId: string;
  }) => {
    setIsLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const initialComparisonResponses: ComparisonResponse[] = activeModels.map((mId) => ({
        modelId: mId,
        content: '',
        reasoning: '',
        isStreaming: true,
      }));

      const comparisonAssistantMsg: Message = {
        role: 'assistant',
        content: '',
        comparisonResponses: initialComparisonResponses,
      };

      setMessages([...conversationMessages, comparisonAssistantMsg]);

      await Promise.allSettled(
        activeModels.map(async (mId, modelIndex) => {
          let reasoningStartTime: number | null = null;
          const modelMeta = openRouterModels.find((m) => m.id === mId);
          const pricing = modelMeta?.pricing;
          const modelOpts = modelMeta ? getModelReasoningEffortOptions(modelMeta) : [];
          const modelEffort = modelMeta
            ? getModelDefaultReasoningEffort(modelMeta, modelOpts)
            : undefined;

          const supportsImages =
            modelMeta?.architecture?.input_modalities?.includes('image') ?? false;

          const modelHistory = conversationMessages.map((msg) =>
            toComparisonHistoryMessage(msg, mId, supportsImages)
          );

          try {
            await streamChatCompletion({
              apiKey: openRouterApiKey,
              modelId: mId,
              messages: modelHistory,
              systemPrompt,
              webSearchEnabled,
              reasoningEffort: modelEffort,
              plugins: getOpenRouterPluginsForMessages(conversationMessages, modelMeta),
              signal: controller.signal,
              onTextChunk(chunk) {
                setMessages((prev) => {
                  const updated = [...prev];
                  const last = updated[updated.length - 1];
                  if (!last || !last.comparisonResponses) return prev;
                  const nextComp = [...last.comparisonResponses];
                  if (nextComp[modelIndex]) {
                    nextComp[modelIndex] = {
                      ...nextComp[modelIndex],
                      content: nextComp[modelIndex].content + chunk,
                      isStreaming: true,
                    };
                  }
                  updated[updated.length - 1] = {
                    ...last,
                    comparisonResponses: nextComp,
                  };
                  return updated;
                });
              },
              onReasoningChunk(chunk) {
                if (!reasoningStartTime) reasoningStartTime = Date.now();
                setMessages((prev) => {
                  const updated = [...prev];
                  const last = updated[updated.length - 1];
                  if (!last || !last.comparisonResponses) return prev;
                  const nextComp = [...last.comparisonResponses];
                  if (nextComp[modelIndex]) {
                    nextComp[modelIndex] = {
                      ...nextComp[modelIndex],
                      reasoning: (nextComp[modelIndex].reasoning || '') + chunk,
                      isStreaming: true,
                    };
                  }
                  updated[updated.length - 1] = {
                    ...last,
                    comparisonResponses: nextComp,
                  };
                  return updated;
                });
              },
              onUsage(usage) {
                const messageUsage = getMessageUsage(usage, pricing);
                if (!messageUsage) return;
                setMessages((prev) => {
                  const updated = [...prev];
                  const last = updated[updated.length - 1];
                  if (!last || !last.comparisonResponses) return prev;
                  const nextComp = [...last.comparisonResponses];
                  if (nextComp[modelIndex]) {
                    nextComp[modelIndex] = {
                      ...nextComp[modelIndex],
                      usage: messageUsage,
                    };
                  }
                  updated[updated.length - 1] = {
                    ...last,
                    comparisonResponses: nextComp,
                  };
                  return updated;
                });
              },
            });

            const finalDuration = reasoningStartTime
              ? Date.now() - reasoningStartTime
              : undefined;
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (!last || !last.comparisonResponses) return prev;
              const nextComp = [...last.comparisonResponses];
              if (nextComp[modelIndex]) {
                nextComp[modelIndex] = {
                  ...nextComp[modelIndex],
                  isStreaming: false,
                  reasoningTimeMs: nextComp[modelIndex].reasoningTimeMs ?? finalDuration,
                };
              }
              updated[updated.length - 1] = {
                ...last,
                comparisonResponses: nextComp,
              };
              return updated;
            });
          } catch (err: unknown) {
            const aborted = isAbortError(err);
            const finalDuration = reasoningStartTime
              ? Date.now() - reasoningStartTime
              : undefined;
            const errMsg = err instanceof Error ? err.message : 'Generation failed';
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (!last || !last.comparisonResponses) return prev;
              const nextComp = [...last.comparisonResponses];
              if (nextComp[modelIndex]) {
                nextComp[modelIndex] = {
                  ...nextComp[modelIndex],
                  isStreaming: false,
                  reasoningTimeMs: nextComp[modelIndex].reasoningTimeMs ?? finalDuration,
                  ...(aborted ? {} : { error: errMsg }),
                };
              }
              updated[updated.length - 1] = {
                ...last,
                comparisonResponses: nextComp,
              };
              return updated;
            });
          }
        })
      );

      requestPersist(sessionId);
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
      reasoningStartRef.current = null;
      void loadKeyInfo(openRouterApiKey);
    }
  };

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    if (isLoading || abortControllerRef.current || activeChatRef.current !== activeChat) {
      return;
    }

    const hasApiKey = Boolean(openRouterApiKey.trim());
    if (!hasApiKey || !selectedModel) {
      toast({
        title: 'Finish setup first',
        description:
          !hasApiKey && !selectedModel
            ? 'Add your OpenRouter API key and select a model before sending a message.'
            : !hasApiKey
              ? 'Add your OpenRouter API key before sending a message.'
              : 'Select an OpenRouter model before sending a message.',
      });

      if (!hasApiKey) {
        setIsOpenRouterDialogOpen(true);
      } else {
        setIsModelPickerOpen(true);
      }

      return;
    }

    const userInput = values.message.trim();
    if (!userInput && pendingAttachments.length === 0) {
      return;
    }

    const newMessages: Message[] = [
      ...messages,
      { role: 'user', content: userInput, attachments: pendingAttachments },
    ];

    setMessages(newMessages);
    void persistCurrentSession(newMessages);
    setPendingAttachments([]);
    form.reset();
    if (composerTextareaRef.current) {
      composerTextareaRef.current.style.height = 'auto';
    }

    const activeModels = getActiveComparisonModels();
    if (comparisonMode !== 'single' && activeModels.length > 1) {
      await runComparisonGeneration({
        conversationMessages: newMessages,
        activeModels,
        sessionId: activeSessionId,
      });
      return;
    }

    await runSingleModelGeneration({
      conversationMessages: newMessages,
      modelId: selectedModel,
      sessionId: activeSessionId,
      errorTitle: 'An error occurred.',
      errorDescription:
        'Failed to get a response from OpenRouter. Check your API key and model.',
    });
  };

  const handlePickWinner = (messageIndex: number, winnerModelId: string) => {
    let wasSelected = true;
    setMessages((prev) => {
      const updated = [...prev];
      const target = updated[messageIndex];
      if (target) {
        const nextWinner =
          target.winnerModelId === winnerModelId ? undefined : winnerModelId;
        wasSelected = Boolean(nextWinner);
        updated[messageIndex] = {
          ...target,
          winnerModelId: nextWinner,
        };
      }
      return updated;
    });
    requestPersist(activeSessionId);

    const modelName = openRouterModels.find((m) => m.id === winnerModelId)?.name || winnerModelId;
    toast({
      title: wasSelected ? 'Winner Selected' : 'Winner Cleared',
      description: wasSelected
        ? `Selected ${modelName} as the preferred response.`
        : `Cleared ${modelName} as the preferred response.`,
      duration: 2000,
    });
  };

  const handleRetryComparisonModel = async (messageIndex: number, modelId: string) => {
    if (isLoading || !openRouterApiKey.trim()) return;
    const targetMsg = messages[messageIndex];
    if (!targetMsg || !targetMsg.comparisonResponses) return;

    const modelIndex = targetMsg.comparisonResponses.findIndex((cr) => cr.modelId === modelId);
    if (modelIndex === -1) return;

    const sessionId = activeSessionId;

    setMessages((prev) => {
      const updated = [...prev];
      const target = updated[messageIndex];
      if (!target || !target.comparisonResponses) return prev;
      const nextComp = [...target.comparisonResponses];
      nextComp[modelIndex] = {
        modelId,
        content: '',
        reasoning: '',
        isStreaming: true,
        error: undefined,
      };
      updated[messageIndex] = { ...target, comparisonResponses: nextComp };
      return updated;
    });

    setIsLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const modelMeta = openRouterModels.find((m) => m.id === modelId);
    const pricing = modelMeta?.pricing;
    const modelOpts = modelMeta ? getModelReasoningEffortOptions(modelMeta) : [];
    const modelEffort = modelMeta ? getModelDefaultReasoningEffort(modelMeta, modelOpts) : undefined;
    const supportsImages =
      modelMeta?.architecture?.input_modalities?.includes('image') ?? false;

    const priorMessages = messages.slice(0, messageIndex);
    const historyUpTo = priorMessages.map((msg) =>
      toComparisonHistoryMessage(msg, modelId, supportsImages)
    );

    let reasoningStartTime: number | null = null;

    try {
      await streamChatCompletion({
        apiKey: openRouterApiKey,
        modelId,
        messages: historyUpTo,
        systemPrompt,
        webSearchEnabled,
        reasoningEffort: modelEffort,
        plugins: getOpenRouterPluginsForMessages(priorMessages, modelMeta),
        signal: controller.signal,
        onTextChunk(chunk) {
          setMessages((prev) => {
            const updated = [...prev];
            const target = updated[messageIndex];
            if (!target || !target.comparisonResponses) return prev;
            const nextComp = [...target.comparisonResponses];
            if (nextComp[modelIndex]) {
              nextComp[modelIndex] = {
                ...nextComp[modelIndex],
                content: nextComp[modelIndex].content + chunk,
                isStreaming: true,
              };
            }
            updated[messageIndex] = { ...target, comparisonResponses: nextComp };
            return updated;
          });
        },
        onReasoningChunk(chunk) {
          if (!reasoningStartTime) reasoningStartTime = Date.now();
          setMessages((prev) => {
            const updated = [...prev];
            const target = updated[messageIndex];
            if (!target || !target.comparisonResponses) return prev;
            const nextComp = [...target.comparisonResponses];
            if (nextComp[modelIndex]) {
              nextComp[modelIndex] = {
                ...nextComp[modelIndex],
                reasoning: (nextComp[modelIndex].reasoning || '') + chunk,
                isStreaming: true,
              };
            }
            updated[messageIndex] = { ...target, comparisonResponses: nextComp };
            return updated;
          });
        },
        onUsage(usage) {
          const messageUsage = getMessageUsage(usage, pricing);
          if (!messageUsage) return;
          setMessages((prev) => {
            const updated = [...prev];
            const target = updated[messageIndex];
            if (!target || !target.comparisonResponses) return prev;
            const nextComp = [...target.comparisonResponses];
            if (nextComp[modelIndex]) {
              nextComp[modelIndex] = { ...nextComp[modelIndex], usage: messageUsage };
            }
            updated[messageIndex] = { ...target, comparisonResponses: nextComp };
            return updated;
          });
        },
      });

      const finalDuration = reasoningStartTime ? Date.now() - reasoningStartTime : undefined;
      setMessages((prev) => {
        const updated = [...prev];
        const target = updated[messageIndex];
        if (!target || !target.comparisonResponses) return prev;
        const nextComp = [...target.comparisonResponses];
        if (nextComp[modelIndex]) {
          nextComp[modelIndex] = {
            ...nextComp[modelIndex],
            isStreaming: false,
            reasoningTimeMs: nextComp[modelIndex].reasoningTimeMs ?? finalDuration,
          };
        }
        updated[messageIndex] = { ...target, comparisonResponses: nextComp };
        return updated;
      });
      requestPersist(sessionId);
    } catch (err: unknown) {
      const aborted = isAbortError(err);
      const finalDuration = reasoningStartTime ? Date.now() - reasoningStartTime : undefined;
      const errMsg = err instanceof Error ? err.message : 'Retry failed';
      setMessages((prev) => {
        const updated = [...prev];
        const target = updated[messageIndex];
        if (!target || !target.comparisonResponses) return prev;
        const nextComp = [...target.comparisonResponses];
        if (nextComp[modelIndex]) {
          nextComp[modelIndex] = {
            ...nextComp[modelIndex],
            isStreaming: false,
            reasoningTimeMs: nextComp[modelIndex].reasoningTimeMs ?? finalDuration,
            ...(aborted ? {} : { error: errMsg }),
          };
        }
        updated[messageIndex] = { ...target, comparisonResponses: nextComp };
        return updated;
      });
      requestPersist(sessionId);
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
      void loadKeyInfo(openRouterApiKey);
    }
  };

  const handleOpenRetryPicker = (messageIndex: number) => {
    if (isLoading) {
      return;
    }

    const promptMessage = [...messages.slice(0, messageIndex)]
      .reverse()
      .find((message) => message.role === 'user');

    if (!promptMessage) {
      toast({
        variant: 'destructive',
        title: 'Unable to retry this response.',
        description: 'The original prompt is no longer available.',
      });
      return;
    }

    setRetryTargetIndex(messageIndex);
    setRetryModelSearch('');
    setIsRetryModelPickerOpen(true);
  };

  const handleRetryWithModel = async (modelId: string) => {
    if (isLoading || retryTargetIndex === null || !openRouterApiKey.trim()) {
      return;
    }

    const retryMessages = messages.slice(0, retryTargetIndex);
    setMessages(retryMessages);
    setIsRetryModelPickerOpen(false);
    setRetryTargetIndex(null);

    await runSingleModelGeneration({
      conversationMessages: retryMessages,
      modelId,
      sessionId: activeSessionId,
      errorTitle: 'Retry failed.',
      errorDescription: 'Unable to get a response from the selected model.',
    });
  };

  const handleRegenerate = async (messageIndex: number) => {
    if (isLoading || !openRouterApiKey.trim()) return;

    const targetMessage = messages[messageIndex];
    if (!targetMessage || targetMessage.role !== 'assistant') return;

    const modelId = targetMessage.modelId || selectedModel;
    if (!modelId) return;

    const baseMessages = messages.slice(0, messageIndex);
    setMessages(baseMessages);

    await runSingleModelGeneration({
      conversationMessages: baseMessages,
      modelId,
      sessionId: activeSessionId,
      errorTitle: 'Regeneration failed.',
      errorDescription: 'Unable to regenerate the response.',
    });
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: 'Copied to clipboard',
      description: 'The message has been copied to your clipboard.',
      duration: 2000,
    });
  };

  const handleSelectSuggestedPrompt = (prompt: string) => {
    form.setValue('message', prompt);
    if (composerTextareaRef.current) {
      composerTextareaRef.current.focus();
      composerTextareaRef.current.style.height = 'auto';
      composerTextareaRef.current.style.height = `${composerTextareaRef.current.scrollHeight}px`;
    }
  };

  const handleEditMessage = (index: number) => {
    if (isLoading) return;
    const message = messages[index];
    if (!message || message.role !== 'user') return;
    setEditingMessageIndex(index);
    setEditingMessageContent(message.content);
  };

  const handleCancelEdit = () => {
    setEditingMessageIndex(null);
    setEditingMessageContent('');
  };

  const handleSaveEdit = async () => {
    if (editingMessageIndex === null || isLoading) return;

    const hasApiKey = Boolean(openRouterApiKey.trim());
    if (!hasApiKey || !selectedModel) return;

    const editedContent = editingMessageContent.trim();
    if (!editedContent) return;

    const originalMessage = messages[editingMessageIndex];
    const truncatedMessages: Message[] = messages.slice(0, editingMessageIndex);
    const editedUserMessage: Message = {
      ...originalMessage,
      content: editedContent,
    };
    const newMessages = [...truncatedMessages, editedUserMessage];

    setMessages(newMessages);
    void persistCurrentSession(newMessages);
    setEditingMessageIndex(null);
    setEditingMessageContent('');

    const activeModels = getActiveComparisonModels();
    if (comparisonMode !== 'single' && activeModels.length > 1) {
      await runComparisonGeneration({
        conversationMessages: newMessages,
        activeModels,
        sessionId: activeSessionId,
      });
      return;
    }

    await runSingleModelGeneration({
      conversationMessages: newMessages,
      modelId: selectedModel,
      sessionId: activeSessionId,
      errorTitle: 'An error occurred.',
      errorDescription: 'Failed to get a response after editing.',
    });
  };

  const handleErrorRetry = async () => {
    if (isLoading || messages.length === 0) return;
    const lastMessage = messages[messages.length - 1];
    if (lastMessage.role !== 'user') return;

    const hasApiKey = Boolean(openRouterApiKey.trim());
    if (!hasApiKey || !selectedModel) {
      toast({
        title: 'Finish setup first',
        description: !hasApiKey ? 'Add your OpenRouter API key.' : 'Select a model.',
      });
      return;
    }

    const activeModels = getActiveComparisonModels();
    if (comparisonMode !== 'single' && activeModels.length > 1) {
      await runComparisonGeneration({
        conversationMessages: messages,
        activeModels,
        sessionId: activeSessionId,
      });
      return;
    }

    await runSingleModelGeneration({
      conversationMessages: messages,
      modelId: selectedModel,
      sessionId: activeSessionId,
      errorTitle: 'Retry failed.',
      errorDescription: 'Failed to get a response from OpenRouter.',
    });
  };

  const messageHandlersRef = useRef({
    handleEditMessage,
    handleSaveEdit,
    handleCancelEdit,
    handleCopy,
    handleRegenerate,
    handleOpenRetryPicker,
    handlePickWinner,
    handleRetryComparisonModel,
  });
  messageHandlersRef.current = {
    handleEditMessage,
    handleSaveEdit,
    handleCancelEdit,
    handleCopy,
    handleRegenerate,
    handleOpenRetryPicker,
    handlePickWinner,
    handleRetryComparisonModel,
  };

  const stableOnEditMessage = useCallback(
    (index: number) => messageHandlersRef.current.handleEditMessage(index),
    []
  );
  const stableOnSaveEdit = useCallback(
    () => void messageHandlersRef.current.handleSaveEdit(),
    []
  );
  const stableOnCancelEdit = useCallback(
    () => messageHandlersRef.current.handleCancelEdit(),
    []
  );
  const stableOnEditingContentChange = useCallback(
    (val: string) => setEditingMessageContent(val),
    []
  );
  const stableOnCopy = useCallback(
    (text: string) => messageHandlersRef.current.handleCopy(text),
    []
  );
  const stableOnRegenerate = useCallback(
    (idx: number) => void messageHandlersRef.current.handleRegenerate(idx),
    []
  );
  const stableOnOpenRetryPicker = useCallback(
    (idx: number) => messageHandlersRef.current.handleOpenRetryPicker(idx),
    []
  );
  const stableOnPickWinner = useCallback(
    (messageIndex: number, modelId: string) =>
      messageHandlersRef.current.handlePickWinner(messageIndex, modelId),
    []
  );
  const stableOnRetryModel = useCallback(
    (messageIndex: number, modelId: string) =>
      void messageHandlersRef.current.handleRetryComparisonModel(messageIndex, modelId),
    []
  );

  const handleExportConversation = () => {
    if (messages.length === 0) {
      toast({
        title: 'Nothing to export',
        description: 'Start a conversation before exporting.',
        duration: 2000,
      });
      return;
    }

    const hasComparisons = messages.some(
      (m) => m.comparisonResponses && m.comparisonResponses.length > 0
    );

    if (hasComparisons) {
      setIsExportDialogOpen(true);
      return;
    }

    const currentSession = sessions.find((s) => s.id === activeSessionId);
    const sessionTitle = currentSession?.title || 'Prince AI Studio Export';

    const lines: string[] = [
      `# ${sessionTitle}`,
      '',
      `**Model:** ${selectedModelMetadata?.name || selectedModel || 'Unknown'}`,
      `**Date:** ${new Date().toLocaleString()}`,
      '',
      '---',
      '',
    ];

    for (const message of messages) {
      if (message.role === 'user') {
        lines.push('## 🧑 You', '', message.content, '');
        if (message.attachments && message.attachments.length > 0) {
          lines.push(
            `*Attachments: ${message.attachments.map((a) => a.name).join(', ')}*`,
            ''
          );
        }
      } else {
        const modelLabel = message.modelId
          ? openRouterModels.find((m) => m.id === message.modelId)?.name || message.modelId
          : 'Assistant';
        lines.push(`## 🤖 ${modelLabel}`, '');
        const { displayReasoning, displayContent } = parseContentAndThinking(message);
        if (displayReasoning) {
          lines.push(
            '> **Thinking Process:**',
            ...displayReasoning.split('\n').map((l) => `> ${l}`),
            ''
          );
        }
        lines.push(displayContent, '');
        if (message.usage) {
          lines.push(
            `> *${message.usage.inputTokens.toLocaleString()} in · ${message.usage.outputTokens.toLocaleString()} out${
              message.usage.estimatedCost !== null
                ? ` · ≈ ${formatEstimatedCost(message.usage.estimatedCost)}`
                : ''
            }*`,
            ''
          );
        }
      }
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const titleSlug = currentSession?.title
      ? currentSession.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)
      : 'prince-ai-studio';
    link.download = `${titleSlug}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast({
      title: 'Conversation exported',
      description: 'Your conversation has been downloaded as Markdown.',
      duration: 2000,
    });
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-background text-foreground">
      {/* Ambient Liquid Glass Mesh Glow Orbs */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-[480px] w-[480px] rounded-full bg-gradient-to-br from-indigo-500/10 via-purple-500/5 to-transparent blur-3xl dark:from-indigo-500/15 dark:via-purple-600/10" />
        <div className="absolute -right-32 top-1/4 h-[520px] w-[520px] rounded-full bg-gradient-to-bl from-sky-400/10 via-cyan-500/5 to-transparent blur-3xl dark:from-sky-500/12 dark:via-cyan-500/8" />
        <div className="absolute bottom-8 left-1/3 h-[420px] w-[420px] rounded-full bg-gradient-to-tr from-violet-500/8 via-pink-500/5 to-transparent blur-3xl dark:from-violet-500/10 dark:via-pink-500/5" />
      </div>

      {/* Sidebar */}
      <ChatSidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        isTemporaryChat={isTemporaryChat}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onNewTemporaryChat={handleNewTemporaryChat}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSession}
        onClearAllSessions={handleClearAllSessions}
        isOpen={isMobile ? isMobileSidebarOpen : isSidebarOpen}
        onToggleOpen={handleToggleSidebar}
        isMobile={isMobile}
        isLoading={isLoading}
      />

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <header className="z-10 flex h-14 shrink-0 items-center justify-between border-b border-border/30 bg-background/60 px-3 backdrop-blur-xl sm:px-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)] dark:border-white/5 dark:bg-background/40">
          {/* Left: Sidebar Toggle, Quick Actions & Brand */}
          <div className="flex items-center gap-1.5">
            {/* When sidebar is collapsed (or on mobile), show Toggle, New Chat, and Search buttons */}
            {(!isSidebarOpen || isMobile) && (
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleToggleSidebar}
                  aria-label="Expand sidebar"
                  title="Expand sidebar (Ctrl+B)"
                  className="h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                >
                  <PanelLeft className="h-4 w-4" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleNewChat}
                  disabled={isLoading}
                  aria-label="Start new chat"
                  title="New chat (Ctrl+Shift+O)"
                  className="h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsSearchDialogOpen(true)}
                  aria-label="Search conversations"
                  title="Search conversations (Ctrl+K)"
                  className="h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                >
                  <Search className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

            <div className={cn('flex items-center gap-2', (!isSidebarOpen || isMobile) && 'pl-1')}>
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-foreground text-background shadow-sm ring-1 ring-white/20">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-foreground">
                Prince AI Studio
              </span>
            </div>
          </div>

        {/* Center: Comparison Mode Toggle + Model Selector Pills */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Mode Selector (1x Single / 2x Dual / 3x Triple Arena) */}
          <div className="flex items-center rounded-full border border-border/50 bg-muted/40 p-0.5 backdrop-blur-xl shadow-xs dark:border-white/10 dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setComparisonMode('single')}
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-semibold transition-all',
                comparisonMode === 'single'
                  ? 'bg-foreground text-background shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="Single chat mode (1x)"
            >
              1x
            </button>
            <button
              type="button"
              onClick={() => {
                setComparisonMode('dual');
                if (
                  (!comparisonModelB || comparisonModelB === selectedModel) &&
                  openRouterModels.length > 1
                ) {
                  const fallbackB = openRouterModels.find((m) => m.id !== selectedModel);
                  if (fallbackB) setComparisonModelB(fallbackB.id);
                }
              }}
              className={cn(
                'flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-all',
                comparisonMode === 'dual'
                  ? 'bg-foreground text-background shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="Dual model comparison (2x Arena)"
            >
              <Columns2 className="h-3 w-3" />
              <span>2x</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setComparisonMode('triple');
                let nextB = comparisonModelB;
                if ((!nextB || nextB === selectedModel) && openRouterModels.length > 1) {
                  nextB = openRouterModels.find((m) => m.id !== selectedModel)?.id || '';
                  if (nextB) setComparisonModelB(nextB);
                }
                if (
                  (!comparisonModelC ||
                    comparisonModelC === selectedModel ||
                    comparisonModelC === nextB) &&
                  openRouterModels.length > 2
                ) {
                  const fallbackC = openRouterModels.find(
                    (m) => m.id !== selectedModel && m.id !== nextB
                  );
                  if (fallbackC) setComparisonModelC(fallbackC.id);
                }
              }}
              className={cn(
                'flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-all',
                comparisonMode === 'triple'
                  ? 'bg-foreground text-background shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="Triple model comparison (3x Arena)"
            >
              <Columns3 className="h-3 w-3" />
              <span>3x</span>
            </button>
          </div>

          <Popover open={isModelPickerOpen} onOpenChange={setIsModelPickerOpen}>
            <PopoverAnchor asChild>
              <div className="flex items-center gap-1">
                {/* Slot 0: Model A */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveModelPickerSlot(0);
                    setIsModelPickerOpen(true);
                  }}
                  className={cn(
                    'group inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-xl shadow-[0_2px_12px_rgba(0,0,0,0.03),inset_0_1px_1px_rgba(255,255,255,0.2)] transition-all dark:border-white/10 dark:shadow-[0_2px_16px_rgba(0,0,0,0.3),inset_0_1px_1px_rgba(255,255,255,0.08)]',
                    comparisonMode === 'single'
                      ? 'max-w-[180px] sm:max-w-[260px]'
                      : comparisonMode === 'dual'
                      ? 'max-w-[120px] sm:max-w-[170px]'
                      : 'max-w-[100px] sm:max-w-[130px]',
                    isModelPickerOpen && (activeModelPickerSlot === 0 || activeModelPickerSlot === null)
                      ? 'border-primary/80 bg-primary/10 text-primary ring-1 ring-primary/30'
                      : 'border-border/50 bg-card/60 text-foreground hover:border-border/80 hover:bg-card/90 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
                  )}
                  aria-label="Choose Model A"
                >
                  {comparisonMode !== 'single' ? (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/20 text-[9px] font-bold text-primary">
                      A
                    </span>
                  ) : (
                    <Bot className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate">
                    {selectedModelMetadata?.name || selectedOpenRouterModel || 'Choose model'}
                  </span>
                  <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform" />
                </button>

                {/* Slot 1: Model B (Dual or Triple) */}
                {comparisonMode !== 'single' && (
                  <>
                    <span className="text-[10px] font-extrabold text-muted-foreground/50">VS</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModelPickerSlot(1);
                        setIsModelPickerOpen(true);
                      }}
                      className={cn(
                        'group inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-xl shadow-[0_2px_12px_rgba(0,0,0,0.03),inset_0_1px_1px_rgba(255,255,255,0.2)] transition-all dark:border-white/10 dark:shadow-[0_2px_16px_rgba(0,0,0,0.3),inset_0_1px_1px_rgba(255,255,255,0.08)]',
                        comparisonMode === 'dual'
                          ? 'max-w-[120px] sm:max-w-[170px]'
                          : 'max-w-[100px] sm:max-w-[130px]',
                        isModelPickerOpen && activeModelPickerSlot === 1
                          ? 'border-indigo-500/80 bg-indigo-500/10 text-indigo-500 ring-1 ring-indigo-500/30'
                          : 'border-border/50 bg-card/60 text-foreground hover:border-border/80 hover:bg-card/90 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
                      )}
                      aria-label="Choose Model B"
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[9px] font-bold text-indigo-500">
                        B
                      </span>
                      <span className="truncate">
                        {openRouterModels.find((m) => m.id === comparisonModelB)?.name || comparisonModelB || 'Model B'}
                      </span>
                      <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform" />
                    </button>
                  </>
                )}

                {/* Slot 2: Model C (Triple) */}
                {comparisonMode === 'triple' && (
                  <>
                    <span className="text-[10px] font-extrabold text-muted-foreground/50">VS</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModelPickerSlot(2);
                        setIsModelPickerOpen(true);
                      }}
                      className={cn(
                        'group inline-flex max-w-[100px] sm:max-w-[130px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-xl shadow-[0_2px_12px_rgba(0,0,0,0.03),inset_0_1px_1px_rgba(255,255,255,0.2)] transition-all dark:border-white/10 dark:shadow-[0_2px_16px_rgba(0,0,0,0.3),inset_0_1px_1px_rgba(255,255,255,0.08)]',
                        isModelPickerOpen && activeModelPickerSlot === 2
                          ? 'border-emerald-500/80 bg-emerald-500/10 text-emerald-500 ring-1 ring-emerald-500/30'
                          : 'border-border/50 bg-card/60 text-foreground hover:border-border/80 hover:bg-card/90 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
                      )}
                      aria-label="Choose Model C"
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[9px] font-bold text-emerald-500">
                        C
                      </span>
                      <span className="truncate">
                        {openRouterModels.find((m) => m.id === comparisonModelC)?.name || comparisonModelC || 'Model C'}
                      </span>
                      <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform" />
                    </button>
                  </>
                )}
              </div>
            </PopoverAnchor>
            <PopoverContent
              align="center"
              className="w-[min(94vw,34rem)] rounded-2xl border border-border/60 bg-popover/80 p-3.5 shadow-[0_20px_60px_rgba(0,0,0,0.15),inset_0_1px_1px_rgba(255,255,255,0.2)] backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80 dark:shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.08)]"
            >
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {activeModelPickerSlot === 1
                      ? 'Select Model B (Arena)'
                      : activeModelPickerSlot === 2
                      ? 'Select Model C (Arena)'
                      : comparisonMode !== 'single'
                      ? 'Select Model A (Arena)'
                      : 'Select Model'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Search available OpenRouter models</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => fetchOpenRouterModels(openRouterApiKey)}
                  disabled={isFetchingOpenRouterModels || !openRouterApiKey.trim()}
                  className="h-7 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className={cn('h-3 w-3', isFetchingOpenRouterModels && 'animate-spin')} />
                  <span>Refresh</span>
                </Button>
              </div>

              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={openRouterModelSearch}
                  onChange={(event) => setOpenRouterModelSearch(event.target.value)}
                  placeholder="Search by name, provider, or ID..."
                  className="h-9 rounded-xl border-border/60 bg-muted/30 pl-8 text-xs"
                />
              </div>

              {/* Category Filter Chips */}
              <div className="mb-2 flex flex-wrap gap-1 px-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'vision', label: 'Vision' },
                    { id: 'image', label: 'Image Output' },
                    { id: 'file', label: 'Documents' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setModelCategory(cat.id)}
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                      modelCategory === cat.id
                        ? 'bg-foreground text-background'
                        : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="max-h-[min(50vh,24rem)] overflow-y-auto rounded-xl border border-border/50 bg-background/50 divide-y divide-border/40">
                {filteredOpenRouterModels.length > 0 ? (
                  filteredOpenRouterModels.map((model) => {
                    const activeSlotModelId =
                      activeModelPickerSlot === 1
                        ? comparisonModelB
                        : activeModelPickerSlot === 2
                        ? comparisonModelC
                        : selectedOpenRouterModel;
                    const isSelected = model.id === activeSlotModelId;
                    const inputPrice = formatPricePerMillion(model.pricing?.prompt);
                    const outputPrice = formatPricePerMillion(model.pricing?.completion);

                    return (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => {
                          if (comparisonMode !== 'single') {
                            const otherSlotModels =
                              activeModelPickerSlot === 1
                                ? [
                                    selectedOpenRouterModel,
                                    comparisonMode === 'triple' ? comparisonModelC : '',
                                  ]
                                : activeModelPickerSlot === 2
                                  ? [selectedOpenRouterModel, comparisonModelB]
                                  : [
                                      comparisonModelB,
                                      comparisonMode === 'triple' ? comparisonModelC : '',
                                    ];
                            if (otherSlotModels.filter(Boolean).includes(model.id)) {
                              toast({
                                title: 'Model already selected',
                                description:
                                  'Choose a different model for each Arena comparison slot.',
                                duration: 2500,
                              });
                              return;
                            }
                          }
                          if (activeModelPickerSlot === 1) {
                            setComparisonModelB(model.id);
                          } else if (activeModelPickerSlot === 2) {
                            setComparisonModelC(model.id);
                          } else {
                            setSelectedOpenRouterModel(model.id);
                            const nextOptions = getModelReasoningEffortOptions(model);
                            const nextDefault = getModelDefaultReasoningEffort(model, nextOptions);
                            setReasoningEffort(nextDefault);
                          }
                          setIsModelPickerOpen(false);
                        }}
                        className={cn(
                          'flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60',
                          isSelected && 'bg-muted/80'
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-foreground">
                              {model.name || model.id}
                            </span>
                            {model.architecture?.output_modalities?.includes('image') ? (
                              <span className="rounded-md bg-amber-500/10 px-1.5 py-0.2 text-[9px] font-medium text-amber-600 dark:text-amber-400">
                                Image
                              </span>
                            ) : null}
                            {model.architecture?.input_modalities?.includes('image') ? (
                              <span className="rounded-md bg-violet-500/10 px-1.5 py-0.2 text-[9px] font-medium text-violet-600 dark:text-violet-400">
                                Vision
                              </span>
                            ) : null}
                            {model.architecture?.input_modalities?.includes('file') ? (
                              <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.2 text-[9px] font-medium text-emerald-600 dark:text-emerald-400">
                                File
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-[10px] text-muted-foreground font-mono mt-0.5">
                            {model.id}
                          </p>
                          {inputPrice || outputPrice ? (
                            <div className="mt-1 flex gap-2 text-[10px] text-muted-foreground/80 font-mono">
                              {inputPrice ? <span>In: {inputPrice}</span> : null}
                              {outputPrice ? <span>Out: {outputPrice}</span> : null}
                            </div>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {model.context_length ? (
                            <span className="rounded border border-border/60 bg-muted/40 px-1.5 py-0.5 text-[9px] text-muted-foreground font-mono">
                              {Math.round(model.context_length / 1024)}k
                            </span>
                          ) : null}
                          {isSelected ? (
                            <Check className="h-3.5 w-3.5 text-foreground" />
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    {openRouterApiKey.trim()
                      ? 'No models match your filter.'
                      : 'Add an API key to load models.'}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1">
          {/* Response Controls */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Response controls"
                title="Response controls"
                className="relative h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {systemPrompt.trim() ? (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-foreground" />
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-[min(92vw,22rem)] rounded-2xl border border-border/60 bg-popover/80 p-4 shadow-[0_20px_60px_rgba(0,0,0,0.15),inset_0_1px_1px_rgba(255,255,255,0.2)] backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80 dark:shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.08)]"
            >
              <div className="mb-3">
                <p className="text-xs font-semibold text-foreground">Response Controls</p>
                <p className="text-[11px] text-muted-foreground">Settings applied to following messages</p>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="popover-system-prompt" className="text-xs font-medium">
                      System instructions
                    </Label>
                    {systemPrompt.trim() ? (
                      <button
                        type="button"
                        onClick={() => setSystemPrompt('')}
                        className="text-[10px] text-muted-foreground hover:text-foreground"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  <Textarea
                    id="popover-system-prompt"
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                    placeholder="e.g. Provide direct, concise answers with minimal boilerplate."
                    className="min-h-[68px] max-h-32 resize-y rounded-xl border-border/60 bg-muted/30 p-2 text-xs"
                  />
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* Export Conversation */}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleExportConversation}
            disabled={messages.length === 0}
            aria-label="Export conversation as Markdown"
            title="Export conversation as Markdown"
            className="h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground disabled:opacity-30"
          >
            <Download className="h-3.5 w-3.5" />
          </Button>

          {/* Theme Toggle */}
          <ThemeToggle />

          {/* Account Balance / Credits Pill */}
          <button
            type="button"
            onClick={() => setIsOpenRouterDialogOpen(true)}
            title={
              openRouterApiKey.trim()
                ? 'OpenRouter account credits & key details'
                : 'Enter OpenRouter API key'
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/50 bg-card/50 px-2.5 text-xs text-muted-foreground backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_1px_rgba(255,255,255,0.15)] transition-all hover:border-border hover:bg-card/80 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:shadow-[0_2px_12px_rgba(0,0,0,0.3),inset_0_1px_1px_rgba(255,255,255,0.06)] dark:hover:bg-white/[0.08]"
          >
            <Wallet
              className={cn(
                'h-3.5 w-3.5',
                openRouterApiKey.trim() ? 'text-emerald-500' : 'text-amber-500'
              )}
            />
            {!openRouterApiKey.trim() ? (
              <span className="text-[11px] font-medium text-foreground">API Key</span>
            ) : isLoadingKeyInfo && !openRouterKeyInfo ? (
              <span className="text-[11px] font-mono">...</span>
            ) : openRouterKeyInfo?.remaining_credits !== undefined &&
              openRouterKeyInfo.remaining_credits !== null ? (
              <span className="font-mono text-[11px] font-medium text-foreground">
                ${Math.max(0, openRouterKeyInfo.remaining_credits).toFixed(2)}
              </span>
            ) : openRouterKeyInfo?.usage !== undefined ? (
              <span className="font-mono text-[11px] font-medium text-foreground">
                ${openRouterKeyInfo.usage.toFixed(2)} used
              </span>
            ) : (
              <span className="text-[11px]">Credits</span>
            )}
          </button>
        </div>
      </header>

      {isTemporaryChat && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/50 bg-muted/50 px-4 py-2 sm:px-6">
          <div role="status" className="flex items-start gap-2 text-xs">
            <Timer aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-semibold">Temporary chat</p>
              <p className="mt-0.5 text-muted-foreground">
                This chat disappears when you leave or reload. Prompts still go to OpenRouter.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleNewChat}
            disabled={isLoading}
            className="h-7 rounded-lg px-2 text-xs"
          >
            End temporary chat
          </Button>
        </div>
      )}

      {/* Main Conversation Area */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <ScrollArea ref={scrollAreaRef} className="h-full">
          <div
            className={cn(
              'mx-auto min-h-full w-full space-y-6 px-4 py-6 transition-all duration-200 sm:px-6 sm:py-8',
              comparisonMode === 'triple'
                ? 'max-w-7xl'
                : comparisonMode === 'dual'
                ? 'max-w-6xl'
                : 'max-w-3xl'
            )}
          >
            {/* Empty State */}
            {messages.length === 0 ? (
              <div className="flex min-h-[calc(100vh-220px)] flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-border/80 bg-muted/40 text-foreground shadow-2xs">
                  {comparisonMode === 'single' ? (
                    <Bot className="h-5 w-5" />
                  ) : (
                    <Split className="h-5 w-5 text-primary" />
                  )}
                </div>
                <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {comparisonMode === 'single'
                    ? 'What would you like to explore?'
                    : comparisonMode === 'dual'
                    ? 'Dual Model Arena'
                    : 'Triple Model Arena'}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground max-w-md">
                  {comparisonMode === 'single'
                    ? selectedModelMetadata?.name || selectedOpenRouterModel
                      ? `Ready with ${selectedModelMetadata?.name || selectedOpenRouterModel}`
                      : 'Choose a model from the top to begin'
                    : comparisonMode === 'dual'
                    ? `Comparing ${selectedModelMetadata?.name || selectedOpenRouterModel || 'Model A'} vs ${
                        openRouterModels.find((m) => m.id === comparisonModelB)?.name || comparisonModelB || 'Model B'
                      }`
                    : `Comparing ${selectedModelMetadata?.name || selectedOpenRouterModel || 'Model A'} vs ${
                        openRouterModels.find((m) => m.id === comparisonModelB)?.name || comparisonModelB || 'Model B'
                      } vs ${
                        openRouterModels.find((m) => m.id === comparisonModelC)?.name || comparisonModelC || 'Model C'
                      }`}
                </p>

                {!openRouterApiKey.trim() ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsOpenRouterDialogOpen(true)}
                    className="mt-5 h-8 gap-1.5 rounded-full border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    <KeyRound className="h-3 w-3 text-amber-500" />
                    <span>Enter OpenRouter API key</span>
                  </Button>
                ) : (
                  <div className="mt-6 grid w-full max-w-lg gap-2 text-left sm:grid-cols-3">
                    {SUGGESTED_PROMPTS.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => handleSelectSuggestedPrompt(item.prompt)}
                        className="group flex flex-col justify-between rounded-xl border border-border/60 bg-muted/20 p-3 transition-all hover:border-border hover:bg-muted/50"
                      >
                        <span className="text-xs font-semibold text-foreground group-hover:text-primary">
                          {item.title}
                        </span>
                        <span className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                          {item.prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {!isTemporaryChat && (!isSidebarOpen || isMobile) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleNewTemporaryChat}
                    disabled={isLoading}
                    className="mt-3 h-8 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground"
                  >
                    <Timer aria-hidden="true" className="h-3.5 w-3.5" />
                    Temporary chat
                  </Button>
                )}
              </div>
            ) : null}

            {/* Messages */}
            {messages.map((message, index) => {
              if (message.comparisonResponses && message.comparisonResponses.length > 0) {
                return (
                  <ComparisonMessageItem
                    key={index}
                    message={message}
                    index={index}
                    models={openRouterModels}
                    isLoading={isLoading}
                    onPickWinner={stableOnPickWinner}
                    onRetryModel={stableOnRetryModel}
                    onCopy={stableOnCopy}
                  />
                );
              }

              return (
                <ChatMessageItem
                  key={index}
                  message={message}
                  index={index}
                  totalMessages={messages.length}
                  isCurrentlyStreaming={isLoading && index === messages.length - 1}
                  isLoading={isLoading}
                  isEditing={editingMessageIndex === index}
                  editingMessageContent={editingMessageContent}
                  onEditMessage={stableOnEditMessage}
                  onSaveEdit={stableOnSaveEdit}
                  onCancelEdit={stableOnCancelEdit}
                  onEditingContentChange={stableOnEditingContentChange}
                  onCopy={stableOnCopy}
                  onRegenerate={stableOnRegenerate}
                  onOpenRetryPicker={stableOnOpenRetryPicker}
                />
              );
            })}

            {/* Inline Error & Retry Banner */}
            {!isLoading &&
            messages.length > 0 &&
            messages[messages.length - 1].role === 'user' ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                <div className="flex items-center gap-2 min-w-0">
                  <Bot className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Failed to get a response. Check your API key or model.</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleErrorRetry()}
                  className="h-6 gap-1 rounded-md border-destructive/30 bg-destructive/10 px-2 text-[11px] text-destructive hover:bg-destructive/20"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  <span>Retry</span>
                </Button>
              </div>
            ) : null}
          </div>
        </ScrollArea>

        {/* Floating Scroll-to-Bottom Button */}
        <ScrollToBottomButton scrollAreaRef={scrollAreaRef} />
      </main>

      {/* Floating Modern Composer */}
      {/* Message Composer */}
      <ChatComposer
        form={form}
        isLoading={isLoading}
        openRouterApiKey={openRouterApiKey}
        selectedModelOutputsImage={selectedModelOutputsImage}
        selectedModelSupportsAttachments={selectedModelSupportsAttachments}
        selectedModelSupportsImageInput={selectedModelSupportsImageInput}
        selectedModelSupportsDocumentInput={selectedModelSupportsDocumentInput}
        attachmentAccept={attachmentAccept}
        pendingAttachments={pendingAttachments}
        onRemoveAttachment={removePendingAttachment}
        onAttachmentChange={handleAttachmentChange}
        onFilesDrop={handleFilesDrop}
        attachmentInputRef={attachmentInputRef}
        composerTextareaRef={composerTextareaRef}
        webSearchEnabled={webSearchEnabled}
        onToggleWebSearch={() => setWebSearchEnabled((prev) => !prev)}
        selectedModelSupportsReasoningEffort={selectedModelSupportsReasoningEffort}
        reasoningEffortOptions={reasoningEffortOptions}
        effectiveReasoningEffort={effectiveReasoningEffort}
        modelDefaultEffort={modelDefaultEffort}
        formatEffortLabel={formatEffortLabel}
        onSelectReasoningEffort={(effort) => setReasoningEffort(effort)}
        onSubmit={onSubmit}
        onStop={handleStopGenerating}
      />
      </div>

      {/* OpenRouter API Key Dialog */}
      <Dialog
        open={isOpenRouterDialogOpen}
        onOpenChange={setIsOpenRouterDialogOpen}
      >
        <DialogContent className="rounded-2xl border border-border/60 bg-popover/85 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.2),inset_0_1px_1px_rgba(255,255,255,0.25)] backdrop-blur-2xl sm:max-w-md dark:border-white/10 dark:bg-zinc-900/85 dark:shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.08)]">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              OpenRouter API Key
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Stored locally in this browser. Requests are securely forwarded through your local proxy.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="openrouter-api-key" className="text-xs font-medium">
                  API Key
                </Label>
                <a
                  href="https://openrouter.ai/keys"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-foreground hover:underline"
                >
                  <span>Get OpenRouter key</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <Input
                id="openrouter-api-key"
                type="password"
                value={openRouterApiKey}
                onChange={(event) => setOpenRouterApiKey(event.target.value)}
                placeholder="sk-or-v1-..."
                className="h-9 rounded-xl border-border/60 bg-muted/40 font-mono text-xs backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]"
              />
            </div>

            {/* Live Account & Key Health Card */}
            {openRouterApiKey.trim() ? (
              <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/30 p-3 text-xs backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.06)]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium text-foreground">
                    <Wallet className="h-3.5 w-3.5 text-emerald-500" />
                    Account & Usage Monitor
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadKeyInfo(openRouterApiKey)}
                    disabled={isLoadingKeyInfo}
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                    title="Refresh balance and key info"
                  >
                    <RefreshCw className={cn('h-3 w-3', isLoadingKeyInfo && 'animate-spin')} />
                    <span>Refresh</span>
                  </button>
                </div>

                {isLoadingKeyInfo && !openRouterKeyInfo ? (
                  <div className="py-2 text-center text-[11px] text-muted-foreground">
                    Fetching OpenRouter account balance...
                  </div>
                ) : openRouterKeyInfo ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="rounded-xl border border-border/50 bg-background/50 p-2.5 backdrop-blur-sm shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[10px] text-muted-foreground">Remaining Credits</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                        {openRouterKeyInfo.remaining_credits !== null && openRouterKeyInfo.remaining_credits !== undefined
                          ? `$${Math.max(0, openRouterKeyInfo.remaining_credits).toFixed(4)}`
                          : openRouterKeyInfo.is_free_tier
                            ? 'Free Tier'
                            : 'Unlimited'}
                      </p>
                    </div>

                    <div className="rounded-xl border border-border/50 bg-background/50 p-2.5 backdrop-blur-sm shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[10px] text-muted-foreground">Key Usage</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-foreground">
                        ${(openRouterKeyInfo.usage ?? 0).toFixed(4)}
                        {openRouterKeyInfo.limit ? (
                          <span className="text-[10px] font-normal text-muted-foreground">
                            {' '}/ ${openRouterKeyInfo.limit.toFixed(2)}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    {openRouterKeyInfo.label ? (
                      <div className="col-span-2 flex items-center justify-between border-t border-border/40 px-0.5 pt-1.5 text-[11px] text-muted-foreground">
                        <span>Key label:</span>
                        <span className="max-w-[200px] truncate font-mono font-medium text-foreground">
                          {openRouterKeyInfo.label}
                        </span>
                      </div>
                    ) : null}

                    {openRouterKeyInfo.rate_limit?.requests ? (
                      <div className="col-span-2 flex items-center justify-between px-0.5 text-[11px] text-muted-foreground">
                        <span>Rate limit:</span>
                        <span className="font-mono text-foreground">
                          {openRouterKeyInfo.rate_limit.requests} req / {openRouterKeyInfo.rate_limit.interval || 'sec'}
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Unable to fetch account credits. Check that your API key is valid.
                  </p>
                )}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              onClick={handleSaveOpenRouterSettings}
              className="h-8 rounded-lg px-3 text-xs font-medium"
            >
              Save Key
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Retry With Another Model Dialog */}
      <Dialog
        open={isRetryModelPickerOpen}
        onOpenChange={(open) => {
          setIsRetryModelPickerOpen(open);
          if (!open) {
            setRetryTargetIndex(null);
            setRetryModelSearch('');
          }
        }}
      >
        <DialogContent className="rounded-2xl border border-border/60 bg-popover/85 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.2),inset_0_1px_1px_rgba(255,255,255,0.25)] backdrop-blur-2xl sm:max-w-lg dark:border-white/10 dark:bg-zinc-900/85 dark:shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.08)]">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Retry with Another Model
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Send the same prompt to a different model.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {retryTargetMessage?.modelId ? (
              <p className="rounded-xl border border-border/60 bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]">
                Original:{' '}
                <span className="font-semibold text-foreground">
                  {openRouterModels.find((m) => m.id === retryTargetMessage.modelId)?.name || retryTargetMessage.modelId}
                </span>
              </p>
            ) : null}

            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={retryModelSearch}
                onChange={(event) => setRetryModelSearch(event.target.value)}
                placeholder="Search another model..."
                className="h-9 rounded-xl border-border/60 bg-muted/40 pl-8 text-xs backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]"
              />
            </div>

            <div className="max-h-[min(50vh,20rem)] overflow-y-auto rounded-xl border border-border/50 bg-background/50 divide-y divide-border/40 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.02]">
              {retryModels.length > 0 ? (
                retryModels.map((model) => {
                  const inputPrice = formatPricePerMillion(model.pricing?.prompt);
                  const outputPrice = formatPricePerMillion(model.pricing?.completion);

                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => void handleRetryWithModel(model.id)}
                      className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-foreground">{model.name || model.id}</p>
                        <p className="text-[10px] text-muted-foreground font-mono">{model.id}</p>
                        {inputPrice || outputPrice ? (
                          <div className="mt-1 flex gap-2 text-[10px] font-mono text-muted-foreground/80">
                            {inputPrice ? <span>In {inputPrice}</span> : null}
                            {outputPrice ? <span>Out {outputPrice}</span> : null}
                          </div>
                        ) : null}
                      </div>
                      {model.context_length ? (
                        <span className="rounded border border-border/60 bg-muted/40 px-1.5 py-0.5 text-[9px] font-mono text-muted-foreground">
                          {Math.round(model.context_length / 1024)}k
                        </span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                  {openRouterModels.length
                    ? 'No compatible models found.'
                    : 'Add an API key to load models.'}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Comparison Export Dialog */}
      <ExportDialog
        open={isExportDialogOpen}
        onOpenChange={setIsExportDialogOpen}
        session={sessions.find((s) => s.id === activeSessionId) || null}
        messages={messages}
        models={openRouterModels}
      />

      {/* Search Conversations Modal (Accessible via Header Button or Ctrl+K) */}
      <SearchChatsDialog
        open={isSearchDialogOpen}
        onOpenChange={setIsSearchDialogOpen}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
      />
    </div>
  );
}

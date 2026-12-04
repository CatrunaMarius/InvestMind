/**
 * Gestionarea contextului mic pentru modele locale (GGUF / Ollama / LM Studio / llama.cpp):
 * - estimare tokeni
 * - împărțire în bucăți (chunking) la granițe curate de linii/paragrafe
 * - rezumarea conversațiilor vechi păstrând ultimele schimburi intacte
 * - compactarea rezultatelor mari de la unelte fără a pierde sursa, data sau cifrele esențiale
 */

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.8);
}

/**
 * Împarte un text lung în bucăți de cel mult `maxChunkChars`, preferând granițe de linii.
 */
export function chunkText(text: string, maxChunkChars = 1400): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const safeMax = Math.max(250, maxChunkChars);
  if (clean.length <= safeMax) return [clean];

  const lines = clean.split('\n');
  const chunks: string[] = [];
  let buffer = '';

  for (const line of lines) {
    if (line.length > safeMax) {
      if (buffer.trim()) {
        chunks.push(buffer.trim());
        buffer = '';
      }
      // Dacă o singură linie depășește limita, o împărțim pe cuvinte
      const words = line.split(/\s+/);
      let wordBuf = '';
      for (const word of words) {
        if ((wordBuf ? `${wordBuf} ${word}` : word).length > safeMax) {
          if (wordBuf.trim()) chunks.push(wordBuf.trim());
          wordBuf = word;
        } else {
          wordBuf = wordBuf ? `${wordBuf} ${word}` : word;
        }
      }
      if (wordBuf.trim()) {
        buffer = wordBuf;
      }
      continue;
    }

    const candidate = buffer ? `${buffer}\n${line}` : line;
    if (candidate.length > safeMax) {
      if (buffer.trim()) chunks.push(buffer.trim());
      buffer = line;
    } else {
      buffer = candidate;
    }
  }

  if (buffer.trim()) {
    chunks.push(buffer.trim());
  }

  if (chunks.length <= 1) return chunks;
  return chunks.map((chunk, idx) => `[Bucata ${idx + 1}/${chunks.length}]\n${chunk}`);
}

/**
 * Rezumă mesajele mai vechi din conversație atunci când bugetul de context al modelului local este mic,
 * păstrând ultimele `keepLastCount` mesaje în format complet.
 */
export function summarizeConversationHistory(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  maxTotalChars = 2200,
  keepLastCount = 3,
): {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  summarizedCount: number;
} {
  if (messages.length === 0) {
    return { messages: [], summarizedCount: 0 };
  }

  const totalLen = messages.reduce((sum, m) => sum + m.content.length, 0);
  if (totalLen <= maxTotalChars && messages.length <= keepLastCount + 1) {
    return { messages, summarizedCount: 0 };
  }

  const safeKeep = Math.max(1, Math.min(keepLastCount, messages.length));
  const older = messages.slice(0, messages.length - safeKeep);
  const recent = messages.slice(messages.length - safeKeep).map((m) => ({
    role: m.role,
    content:
      m.content.length > Math.floor(maxTotalChars * 0.55)
        ? `${m.content.slice(0, Math.floor(maxTotalChars * 0.55))}... [rezumat pentru context local]`
        : m.content,
  }));

  if (older.length === 0) {
    return { messages: recent, summarizedCount: 0 };
  }

  const perOldBudget = Math.max(90, Math.floor(maxTotalChars * 0.3 / older.length));
  const summaryBullets = older.map((m) => {
    const firstLine = m.content.replace(/\s+/g, ' ').trim().slice(0, perOldBudget);
    const prefix = m.role === 'user' ? 'Întrebare anterioară' : 'Concluzie anterioară';
    return `- ${prefix}: ${firstLine}${m.content.length > perOldBudget ? '...' : ''}`;
  });

  const summaryMessage = {
    role: 'assistant' as const,
    content: `Rezumat compact al schimburilor anterioare (${older.length} mesaje):\n${summaryBullets.join('\n')}`,
  };

  return {
    messages: [summaryMessage, ...recent],
    summarizedCount: older.length,
  };
}

/**
 * Compactează și, dacă e necesar, împarte în bucăți un payload de la o unealtă pentru modelele locale.
 */
export function compactToolPayload(
  rawText: string,
  maxChars = 1500,
): {
  text: string;
  chunked: boolean;
  chunksCount: number;
} {
  const clean = rawText.trim();
  if (clean.length <= maxChars) {
    return { text: clean, chunked: false, chunksCount: 1 };
  }

  // Împărțim în bucăți de dimensiune sigură și păstrăm primele bucăți esențiale + rezumatul restului
  const chunkSize = Math.max(350, Math.floor(maxChars * 0.6));
  const chunks = chunkText(clean, chunkSize);

  if (chunks.length <= 2) {
    const joined = chunks.join('\n\n');
    return {
      text: joined.slice(0, maxChars),
      chunked: true,
      chunksCount: chunks.length,
    };
  }

  // Păstrăm prima bucată + ultima bucată (care conține sursa/sumarul), și comprimăm bucățile intermediare
  const firstChunk = chunks[0];
  const lastChunk = chunks[chunks.length - 1];
  const middleSummary = `[Rezumat bucăți intermediare 2..${chunks.length - 1} omise parțial pentru fereastra de context mică]`;

  const combined = `${firstChunk}\n\n${middleSummary}\n\n${lastChunk}`;
  return {
    text:
      combined.length > maxChars
        ? `${combined.slice(0, maxChars - 60)}\n...[trunchiat la limita de context local]`
        : combined,
    chunked: true,
    chunksCount: chunks.length,
  };
}

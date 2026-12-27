import { useState, type FormEvent, type KeyboardEvent } from "react";
import { MessageCircleQuestion, Send, X } from "lucide-react";
import { Icon } from "@/components/ui/Icon";
import { BRAND_CONFIG } from "@shared/brand";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const STARTER_PROMPTS = [
  "How does late cancel & Up for grabs work?",
  "Which live circles are open right now?",
  "When do I check in at the pickup point?",
];

export function AssistantChatbot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [interactionId, setInteractionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Namaste! Ask me anything about ${BRAND_CONFIG.name}—live Indore circles, wallet locks, fair pickup points, or late-cancel rules.`,
    },
  ]);

  const sendPrompt = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          previousInteractionId: interactionId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: "assistant",
            text: data.error ?? "Assistant is temporarily unavailable. Check GEMINI_API_KEY configuration.",
          },
        ]);
        return;
      }
      if (data.interactionId) setInteractionId(data.interactionId);
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: "assistant", text: data.reply },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          text: "Could not reach the assistant endpoint. Please retry.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendPrompt(input);
    }
  };

  return (
    <div className="fixed bottom-20 right-4 md:bottom-5 md:right-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Open ${BRAND_CONFIG.name} Assistant`}
          className="inline-flex min-h-12 items-center gap-2 rounded-[var(--cc-radius-pill)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3] shadow-[var(--cc-shadow-lg)] hover:bg-[var(--cc-green-hover)] cursor-pointer border border-[#1d5e49]"
        >
          <Icon icon={MessageCircleQuestion} size={18} className="text-[var(--cc-amber)]" />
          <span>Ask {BRAND_CONFIG.name}</span>
        </button>
      ) : (
        <section
          aria-label={`${BRAND_CONFIG.name} Gemini Assistant`}
          className="w-[min(92vw,23rem)] rounded-[var(--cc-radius-lg)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] shadow-[var(--cc-shadow-lg)] flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 bg-[var(--cc-green)] px-4 py-3 text-[#FAF8F3]">
            <div className="flex items-center gap-2">
              <Icon icon={MessageCircleQuestion} size={18} className="text-[var(--cc-amber)]" />
              <div>
                <p className="text-sm font-semibold leading-none">{BRAND_CONFIG.name} Helper</p>
                <p className="text-[11px] text-[#EAF5EE]/80 mt-0.5">Powered by Gemini</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--cc-radius-md)] hover:bg-white/10 cursor-pointer"
            >
              <Icon icon={X} size={18} />
            </button>
          </div>

          <div className="p-3.5 space-y-2.5 max-h-80 overflow-y-auto bg-[var(--cc-bg)]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={[
                  "rounded-[var(--cc-radius-md)] px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap",
                  m.role === "user"
                    ? "ml-6 bg-[var(--cc-green)] text-[#FAF8F3]"
                    : "mr-4 bg-[var(--cc-surface)] border border-[var(--cc-border)] text-[var(--cc-ink)]",
                ].join(" ")}
              >
                {m.text}
              </div>
            ))}
            {loading ? (
              <div className="mr-8 rounded-[var(--cc-radius-md)] bg-[var(--cc-surface-warm)] px-3 py-2 text-xs text-[var(--cc-ink-muted)]">
                Checking live circle rules...
              </div>
            ) : null}

            {messages.length <= 2 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendPrompt(q)}
                    className="rounded-[var(--cc-radius-pill)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--cc-green)] hover:bg-[var(--cc-surface-mint)] cursor-pointer text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2 border-t border-[var(--cc-border)] bg-[var(--cc-surface)] p-2.5">
            <label htmlFor="cc-assistant-input" className="visually-hidden">
              Ask CartCircle assistant
            </label>
            <input
              id="cc-assistant-input"
              type="text"
              maxLength={600}
              value={input}
              onKeyDown={handleKeyDown}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about fees, rules, or circles..."
              className="flex-1 min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-xs text-[var(--cc-ink)]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--cc-radius-md)] bg-[var(--cc-amber)] text-[#12211B] hover:bg-[#e59617] disabled:opacity-50 cursor-pointer"
            >
              <Icon icon={Send} size={16} />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

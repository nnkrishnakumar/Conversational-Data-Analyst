import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatSuccessResponse } from "@cda/shared";
import { sendQuestion } from "./api.js";
import { CopyButton } from "./components/CopyButton.js";
import { ResultRenderer } from "./components/ResultRenderer.js";

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  result?: ChatSuccessResponse["data"];
}

const examples = [
  "Show monthly onboarding applications by customer segment",
  "Which branches have the highest rejection rate?",
  "Compare retail and SME onboarding volumes",
  "Show the top five customers by transaction value"
];

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 0,
      role: "assistant",
      text: "Ask a question about onboarding, customers, or transactions. I’ll query the sample banking data and show the result."
    }
  ]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [nextId, setNextId] = useState(1);
  const endOfMessages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  async function submitQuestion(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const submittedQuestion = question.trim();
    if (submittedQuestion.length === 0 || loading) {
      return;
    }
    if (submittedQuestion.length > 500) {
      setMessages((current) => [...current, {
        id: nextId,
        role: "assistant",
        text: "Keep your question under 500 characters and try again."
      }]);
      setNextId((current) => current + 1);
      return;
    }

    const userId = nextId;
    const assistantId = nextId + 1;
    setNextId(nextId + 2);
    setQuestion("");
    setLoading(true);
    setMessages((current) => [...current, { id: userId, role: "user", text: submittedQuestion }]);

    const response = await sendQuestion(submittedQuestion);
    if (response.success) {
      setMessages((current) => [...current, {
        id: assistantId,
        role: "assistant",
        text: response.data.answer,
        result: response.data
      }]);
    } else {
      setMessages((current) => [...current, {
        id: assistantId,
        role: "assistant",
        text: friendlyError(response.error.code, response.error.message)
      }]);
    }
    setLoading(false);
  }

  function chooseExample(example: string): void {
    setQuestion(example);
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Conversational Data Analyst home">
          <span className="brand-mark">C</span>
          <span>Conversational Analyst</span>
        </a>
        <span className="data-badge"><span /> Sample banking data</span>
      </header>

      <section className="workspace">
        <div className="intro">
          <p className="eyebrow">DATA, IN CONVERSATION</p>
          <h1>Your business data,<br /><span>made clear.</span></h1>
          <p className="intro-copy">
            Ask a question in plain language. Get a clear answer, backed by your data.
          </p>
        </div>

        <section className="chat-panel" aria-label="Analytics conversation">
          <div className="conversation">
            {messages.map((message) => (
              <article className={`message message-${message.role}`} key={message.id}>
                <div className="message-avatar" aria-hidden="true">
                  {message.role === "assistant" ? "C" : "Y"}
                </div>
                <div className="message-content">
                  {message.role === "user" ? (
                    <p className="user-bubble">{message.text}</p>
                  ) : (
                    <div className="assistant-message">
                      {message.result ? (
                        <ResultRenderer result={message.result} />
                      ) : (
                        <>
                          <p className="assistant-text">{message.text}</p>
                          <CopyButton label="Copy answer" value={message.text} />
                        </>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
            {loading && (
              <div className="loading-message" role="status">
                <span className="loading-dots"><i /><i /><i /></span>
                <span>Analyzing your question…</span>
              </div>
            )}
            <div ref={endOfMessages} />
          </div>

          <div className="composer-area">
            <div className="examples" aria-label="Example questions">
              <span className="example-label">TRY ASKING</span>
              {examples.map((example) => (
                <button
                  type="button"
                  className="example-chip"
                  key={example}
                  onClick={() => chooseExample(example)}
                  disabled={loading}
                >
                  {example}
                </button>
              ))}
            </div>
            <form className="composer" onSubmit={submitQuestion}>
              <label className="sr-only" htmlFor="question">Ask your data a question</label>
              <textarea
                id="question"
                rows={1}
                maxLength={500}
                placeholder="Ask a question about your data…"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                disabled={loading}
              />
              <span className="character-count">{question.length}/500</span>
              <button
                className="send-button"
                type="submit"
                aria-label="Send question"
                disabled={loading || question.trim().length === 0}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
            </form>
            <p className="privacy-note">Answers are generated from the connected sample database.</p>
          </div>
        </section>
      </section>
    </main>
  );
}

function friendlyError(code: string, message: string): string {
  if (code === "UNSUPPORTED_QUERY") {
    return "I can help with onboarding applications, customers, and transactions. Try one of the example questions below.";
  }
  if (code === "INVALID_QUESTION") {
    return "Please enter a question with up to 500 characters.";
  }
  if (code === "VALIDATION_ERROR") {
    return "I couldn't safely interpret that question. Try rephrasing it or use an example.";
  }
  return message || "Something went wrong. Please try again.";
}

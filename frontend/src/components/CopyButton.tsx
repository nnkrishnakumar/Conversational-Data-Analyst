import { useState } from "react";

interface CopyButtonProps {
  label: string;
  value: string;
}

export function CopyButton({ label, value }: CopyButtonProps) {
  const [status, setStatus] = useState("");

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Copy unavailable");
    }
  }

  return (
    <span className="copy-control">
      <button className="copy-button" type="button" onClick={copy} aria-label={`Copy ${label}`}>
        {label}
      </button>
      {status && <span className="copy-status" role="status">{status}</span>}
    </span>
  );
}

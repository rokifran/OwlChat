import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

// Blok kode dengan header: label bahasa + tombol salin.
export default function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Fallback untuk konteks non-secure (mis. akses via IP http).
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="md-codeblock">
      <div className="md-codeblock-head">
        <span className="md-codeblock-lang">{lang || 'kode'}</span>
        <button
          type="button"
          className="md-codeblock-copy"
          onClick={() => void copy()}
          aria-label={copied ? 'Tersalin' : 'Salin kode'}
          title={copied ? 'Tersalin' : 'Salin kode'}
        >
          {copied ? (
            <>
              <Check className="icon" size={13} aria-hidden="true" /> Tersalin
            </>
          ) : (
            <>
              <Copy className="icon" size={13} aria-hidden="true" /> Salin
            </>
          )}
        </button>
      </div>
      <pre className="md-pre md-pre-flat">
        <code>{code}</code>
      </pre>
    </div>
  );
}
